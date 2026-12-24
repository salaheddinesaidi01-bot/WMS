"use server";

import { revalidatePath } from "next/cache";
import { CourierProvider, OrderSource, OrderStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { applyWarehouseStockMovement, CodStockError } from "@/lib/cod-stock";
import { findWilayaByInput } from "@/lib/wilayas";
import type { ActionResult } from "@/lib/types/cod";

export interface CreateOrderItemInput {
  productId: string;
  quantity: number;
  unitPrice?: number;
}

export interface CreateCodOrderInput {
  customerName: string;
  customerPhone: string;
  customerRc?: string;
  customerNif?: string;
  customerNis?: string;
  customerAi?: string;
  wilaya: string;
  commune: string;
  address: string;
  shippingFee: number;
  discount?: number;
  warehouseId?: string | null;
  suggestedCourier?: CourierProvider;
  source?: OrderSource;
  externalRef?: string | null;
  notes?: string | null;
  items: CreateOrderItemInput[];
  confirmImmediately?: boolean;
}

export interface CsvOrderRowInput {
  rowNumber: number;
  customerName: string;
  customerPhone: string;
  wilaya: string;
  commune: string;
  address: string;
  sku: string;
  quantity: number;
  shippingFee: number;
  externalRef?: string | null;
  notes?: string | null;
}

export interface CsvImportSummary {
  created: number;
  skippedDuplicates: number;
  errors: string[];
}

async function allocateOrderNumber(
  tx: Prisma.TransactionClient,
  workspaceId: string
): Promise<string> {
  const year = new Date().getFullYear();
  const seq = await tx.orderSequence.upsert({
    where: {
      workspaceId_year: { workspaceId, year },
    },
    update: {
      lastNumber: { increment: 1 },
    },
    create: {
      workspaceId,
      year,
      lastNumber: 1,
    },
  });
  return `CMD-${year}-${String(seq.lastNumber).padStart(4, "0")}`;
}

async function resolveDefaultWarehouseId(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  preferredId?: string | null
): Promise<string> {
  if (preferredId) {
    const found = await tx.warehouse.findFirst({
      where: { id: preferredId, workspaceId },
      select: { id: true },
    });
    if (found) return found.id;
  }

  const fallback = await tx.warehouse.findFirst({
    where: { workspaceId },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    select: { id: true },
  });
  if (!fallback) {
    throw new CodStockError(
      "Aucun entrepôt configuré dans cet espace. Créez un entrepôt dans Gestion de stock."
    );
  }
  return fallback.id;
}

function revalidateOrderPaths() {
  revalidatePath("/commandes");
  revalidatePath("/stock");
  revalidatePath("/finance");
  revalidatePath("/");
}

export async function createCodOrder(
  input: CreateCodOrderInput
): Promise<ActionResult<{ id: string; orderNumber: string }>> {
  const session = await requireSession();

  const customerName = input.customerName.trim();
  const customerPhone = input.customerPhone.trim();
  const commune = input.commune.trim();
  const address = input.address.trim();

  if (!customerName || !customerPhone) {
    return { ok: false, error: "Le nom et le téléphone du client sont obligatoires." };
  }
  if (!input.items || input.items.length === 0) {
    return { ok: false, error: "Ajoutez au moins un produit à la commande." };
  }

  const wilaya = findWilayaByInput(input.wilaya);
  const shippingFee = Math.max(0, Number(input.shippingFee) || 0);
  const discount = Math.max(0, Number(input.discount ?? 0) || 0);

  try {
    const created = await prisma.$transaction(async (tx) => {
      const warehouseId = await resolveDefaultWarehouseId(
        tx,
        session.workspaceId,
        input.warehouseId
      );

      if (input.externalRef?.trim()) {
        const dup = await tx.order.findFirst({
          where: {
            workspaceId: session.workspaceId,
            externalRef: input.externalRef.trim(),
          },
          select: { id: true, orderNumber: true },
        });
        if (dup) {
          throw new CodStockError(
            `Une commande avec la référence externe "${input.externalRef.trim()}" existe déjà (${dup.orderNumber}).`
          );
        }
      }

      const productIds = Array.from(new Set(input.items.map((i) => i.productId)));
      const products = await tx.product.findMany({
        where: { workspaceId: session.workspaceId, id: { in: productIds } },
      });
      const productMap = new Map(products.map((p) => [p.id, p]));

      const preparedItems: Array<{
        productId: string;
        title: string;
        quantity: number;
        unitPrice: number;
        totalLine: number;
      }> = [];

      let subtotal = 0;
      for (const item of input.items) {
        const qty = Number(item.quantity);
        if (!Number.isFinite(qty) || qty <= 0) {
          throw new CodStockError("Les quantités doivent être strictement positives.");
        }
        const product = productMap.get(item.productId);
        if (!product) {
          throw new CodStockError("Produit introuvable dans cet espace de travail.");
        }
        const unitPrice =
          item.unitPrice !== undefined && Number.isFinite(Number(item.unitPrice))
            ? Math.max(0, Number(item.unitPrice))
            : Number(product.salePrice);
        const totalLine = qty * unitPrice;
        subtotal += totalLine;
        preparedItems.push({
          productId: product.id,
          title: product.name,
          quantity: qty,
          unitPrice,
          totalLine,
        });
      }

      const totalCOD = Math.max(0, subtotal + shippingFee - discount);
      const orderNumber = await allocateOrderNumber(tx, session.workspaceId);
      const initialStatus: OrderStatus = input.confirmImmediately ? "CONFIRMED" : "NEW";

      const customer = await tx.customer.upsert({
        where: {
          workspaceId_phone: {
            workspaceId: session.workspaceId,
            phone: customerPhone,
          },
        },
        update: {
          name: customerName,
          wilayaCode: wilaya.code,
          wilayaName: wilaya.name,
          commune: commune || wilaya.name,
          address: address || wilaya.name,
          ...(input.customerRc !== undefined ? { rc: input.customerRc.trim() } : {}),
          ...(input.customerNif !== undefined ? { nif: input.customerNif.trim() } : {}),
          ...(input.customerNis !== undefined ? { nis: input.customerNis.trim() } : {}),
          ...(input.customerAi !== undefined ? { ai: input.customerAi.trim() } : {}),
        },
        create: {
          workspaceId: session.workspaceId,
          name: customerName,
          phone: customerPhone,
          wilayaCode: wilaya.code,
          wilayaName: wilaya.name,
          commune: commune || wilaya.name,
          address: address || wilaya.name,
          rc: input.customerRc?.trim() ?? "",
          nif: input.customerNif?.trim() ?? "",
          nis: input.customerNis?.trim() ?? "",
          ai: input.customerAi?.trim() ?? "",
        },
        select: { id: true },
      });

      const order = await tx.order.create({
        data: {
          workspaceId: session.workspaceId,
          customerId: customer.id,
          orderNumber,
          externalRef: input.externalRef?.trim() || null,
          source: input.source ?? "MANUAL",
          status: initialStatus,
          customerName,
          customerPhone,
          customerRc: input.customerRc?.trim() ?? "",
          customerNif: input.customerNif?.trim() ?? "",
          customerNis: input.customerNis?.trim() ?? "",
          customerAi: input.customerAi?.trim() ?? "",
          wilayaCode: wilaya.code,
          wilayaName: wilaya.name,
          commune: commune || wilaya.name,
          address: address || wilaya.name,
          subtotal,
          shippingFee,
          discount,
          totalCOD,
          warehouseId,
          suggestedCourier: input.suggestedCourier ?? "YALIDINE",
          stockReserved: Boolean(input.confirmImmediately),
          stockDeducted: false,
          confirmedAt: input.confirmImmediately ? new Date() : null,
          notes: input.notes?.trim() || null,
          items: {
            create: preparedItems,
          },
        },
        select: { id: true, orderNumber: true },
      });

      if (input.confirmImmediately) {
        for (const line of preparedItems) {
          await applyWarehouseStockMovement(tx, {
            workspaceId: session.workspaceId,
            warehouseId,
            productId: line.productId,
            type: "RESERVE",
            quantity: line.quantity,
            orderId: order.id,
            userId: session.sub,
            note: `Réservation confirmation immédiate ${order.orderNumber}`,
          });
        }
      }

      await tx.auditLog.create({
        data: {
          workspaceId: session.workspaceId,
          userId: session.sub,
          action: "ORDER_CREATED",
          entityType: "Order",
          entityId: order.id,
          afterData: {
            orderNumber: order.orderNumber,
            status: initialStatus,
            totalCOD,
          },
        },
      });

      return order;
    });

    revalidateOrderPaths();
    return { ok: true, data: created };
  } catch (err) {
    if (err instanceof CodStockError) {
      return { ok: false, error: err.message };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur lors de la création de la commande.",
    };
  }
}

export async function importOrdersCsv(
  rows: CsvOrderRowInput[],
  warehouseId?: string | null
): Promise<ActionResult<CsvImportSummary>> {
  const session = await requireSession();

  if (!rows || rows.length === 0) {
    return { ok: false, error: "Aucune ligne à importer." };
  }

  try {
    const summary = await prisma.$transaction(async (tx) => {
      const targetWarehouseId = await resolveDefaultWarehouseId(
        tx,
        session.workspaceId,
        warehouseId
      );

      const products = await tx.product.findMany({
        where: { workspaceId: session.workspaceId },
        select: { id: true, sku: true, name: true, salePrice: true },
      });
      const skuMap = new Map(products.map((p) => [p.sku.trim().toUpperCase(), p]));

      const incomingRefs = rows
        .map((r) => r.externalRef?.trim())
        .filter((r): r is string => Boolean(r));
      const existingRefs = new Set<string>();
      if (incomingRefs.length > 0) {
        const found = await tx.order.findMany({
          where: {
            workspaceId: session.workspaceId,
            externalRef: { in: incomingRefs },
          },
          select: { externalRef: true },
        });
        for (const f of found) {
          if (f.externalRef) existingRefs.add(f.externalRef);
        }
      }

      const seenInBatch = new Set<string>();
      let created = 0;
      let skippedDuplicates = 0;
      const errors: string[] = [];

      for (const row of rows) {
        const extRef = row.externalRef?.trim() || null;
        if (extRef) {
          if (existingRefs.has(extRef) || seenInBatch.has(extRef)) {
            skippedDuplicates += 1;
            continue;
          }
          seenInBatch.add(extRef);
        }

        const customerName = row.customerName.trim();
        const customerPhone = row.customerPhone.trim();
        if (!customerName || !customerPhone) {
          errors.push(`Ligne ${row.rowNumber} : nom ou téléphone manquant.`);
          continue;
        }

        const skuKey = row.sku.trim().toUpperCase();
        const product = skuMap.get(skuKey);
        if (!product) {
          errors.push(`Ligne ${row.rowNumber} : SKU "${row.sku}" introuvable.`);
          continue;
        }

        const qty = Number(row.quantity);
        if (!Number.isFinite(qty) || qty <= 0) {
          errors.push(`Ligne ${row.rowNumber} : quantité invalide (${row.quantity}).`);
          continue;
        }

        const wilaya = findWilayaByInput(row.wilaya);
        const shippingFee = Math.max(0, Number(row.shippingFee) || 0);
        const unitPrice = Number(product.salePrice);
        const subtotal = qty * unitPrice;
        const totalCOD = subtotal + shippingFee;
        const orderNumber = await allocateOrderNumber(tx, session.workspaceId);

        const order = await tx.order.create({
          data: {
            workspaceId: session.workspaceId,
            orderNumber,
            externalRef: extRef,
            source: "CSV",
            status: "NEW",
            customerName,
            customerPhone,
            wilayaCode: wilaya.code,
            wilayaName: wilaya.name,
            commune: row.commune.trim() || wilaya.name,
            address: row.address.trim() || wilaya.name,
            subtotal,
            shippingFee,
            discount: 0,
            totalCOD,
            warehouseId: targetWarehouseId,
            suggestedCourier: "YALIDINE",
            stockReserved: false,
            stockDeducted: false,
            notes: row.notes?.trim() || null,
            items: {
              create: [
                {
                  productId: product.id,
                  title: product.name,
                  quantity: qty,
                  unitPrice,
                  totalLine: subtotal,
                },
              ],
            },
          },
          select: { id: true },
        });

        await tx.auditLog.create({
          data: {
            workspaceId: session.workspaceId,
            userId: session.sub,
            action: "ORDER_IMPORTED_CSV",
            entityType: "Order",
            entityId: order.id,
            afterData: { orderNumber, externalRef: extRef, sku: product.sku, quantity: qty },
          },
        });

        created += 1;
      }

      return { created, skippedDuplicates, errors };
    });

    revalidateOrderPaths();
    return { ok: true, data: summary };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur lors de l'import CSV.",
    };
  }
}

export async function transitionOrderStatus(
  orderId: string,
  targetStatus: OrderStatus,
  note?: string | null
): Promise<ActionResult<{ status: OrderStatus; stockReserved: boolean; stockDeducted: boolean }>> {
  const session = await requireSession();

  try {
    const updated = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT "id"
        FROM "Order"
        WHERE "id" = ${orderId} AND "workspaceId" = ${session.workspaceId}
        FOR UPDATE
      `;

      const order = await tx.order.findFirst({
        where: { id: orderId, workspaceId: session.workspaceId },
        include: { items: true },
      });

      if (!order) {
        throw new CodStockError("Commande introuvable.");
      }

      if (order.status === targetStatus) {
        return {
          status: order.status,
          stockReserved: order.stockReserved,
          stockDeducted: order.stockDeducted,
        };
      }

      const warehouseId = await resolveDefaultWarehouseId(
        tx,
        session.workspaceId,
        order.warehouseId
      );

      let nextReserved = order.stockReserved;
      let nextDeducted = order.stockDeducted;
      let confirmedAt = order.confirmedAt;
      let shippedAt = order.shippedAt;
      let deliveredAt = order.deliveredAt;

      if (targetStatus === "CONFIRMED" || targetStatus === "PREPARED") {
        if (!nextReserved && !nextDeducted) {
          for (const item of order.items) {
            await applyWarehouseStockMovement(tx, {
              workspaceId: session.workspaceId,
              warehouseId,
              productId: item.productId,
              type: "RESERVE",
              quantity: Number(item.quantity),
              orderId: order.id,
              userId: session.sub,
              note: note?.trim() || `Réservation auto (${order.orderNumber})`,
            });
          }
          nextReserved = true;
        }
        confirmedAt = confirmedAt ?? new Date();
      } else if (targetStatus === "SHIPPED" || targetStatus === "DELIVERED") {
        if (!nextDeducted) {
          for (const item of order.items) {
            await applyWarehouseStockMovement(tx, {
              workspaceId: session.workspaceId,
              warehouseId,
              productId: item.productId,
              type: "OUT",
              quantity: Number(item.quantity),
              fromReserved: nextReserved,
              orderId: order.id,
              userId: session.sub,
              note: note?.trim() || `Sortie expédition (${order.orderNumber})`,
            });
          }
          nextDeducted = true;
          nextReserved = false;
        }
        confirmedAt = confirmedAt ?? new Date();
        shippedAt = shippedAt ?? new Date();
        if (targetStatus === "DELIVERED") {
          deliveredAt = deliveredAt ?? new Date();
          const existingSale = await tx.codLedgerEntry.findFirst({
            where: { orderId: order.id, type: "SALE" },
            select: { id: true },
          });
          if (!existingSale) {
            const prods = await tx.product.findMany({
              where: { id: { in: order.items.map((i) => i.productId) } },
              select: { id: true, costPrice: true },
            });
            const costMap = new Map(prods.map((p) => [p.id, Number(p.costPrice)]));
            const totalCogs = order.items.reduce(
              (sum, i) => sum + (costMap.get(i.productId) ?? 0) * Number(i.quantity),
              0
            );
            await tx.codLedgerEntry.create({
              data: {
                workspaceId: session.workspaceId,
                orderId: order.id,
                type: "SALE",
                direction: "CREDIT",
                category: "Vente livrée",
                account: "Espèces",
                reference: order.orderNumber,
                amount: Number(order.totalCOD),
                cogs: totalCogs,
                entryDate: deliveredAt,
                note: `${order.customerName} (${order.wilayaCode} - ${order.wilayaName})`,
              },
            });
          }
        }
      } else if (targetStatus === "CANCELLED") {
        if (nextReserved && !nextDeducted) {
          for (const item of order.items) {
            await applyWarehouseStockMovement(tx, {
              workspaceId: session.workspaceId,
              warehouseId,
              productId: item.productId,
              type: "RELEASE",
              quantity: Number(item.quantity),
              orderId: order.id,
              userId: session.sub,
              note: note?.trim() || `Libération annulation (${order.orderNumber})`,
            });
          }
          nextReserved = false;
        } else if (nextDeducted) {
          for (const item of order.items) {
            await applyWarehouseStockMovement(tx, {
              workspaceId: session.workspaceId,
              warehouseId,
              productId: item.productId,
              type: "RETURN",
              quantity: Number(item.quantity),
              orderId: order.id,
              userId: session.sub,
              note: note?.trim() || `Réintégration annulation (${order.orderNumber})`,
            });
          }
          nextDeducted = false;
        }
        await tx.codLedgerEntry.deleteMany({
          where: { orderId: order.id, type: "SALE" },
        });
      } else if (targetStatus === "RETURNED") {
        if (nextDeducted) {
          for (const item of order.items) {
            await applyWarehouseStockMovement(tx, {
              workspaceId: session.workspaceId,
              warehouseId,
              productId: item.productId,
              type: "RETURN",
              quantity: Number(item.quantity),
              orderId: order.id,
              userId: session.sub,
              note: note?.trim() || `Retour colis (${order.orderNumber})`,
            });
          }
          nextDeducted = false;
        } else if (nextReserved) {
          for (const item of order.items) {
            await applyWarehouseStockMovement(tx, {
              workspaceId: session.workspaceId,
              warehouseId,
              productId: item.productId,
              type: "RELEASE",
              quantity: Number(item.quantity),
              orderId: order.id,
              userId: session.sub,
              note: note?.trim() || `Libération retour (${order.orderNumber})`,
            });
          }
          nextReserved = false;
        }
        await tx.codLedgerEntry.deleteMany({
          where: { orderId: order.id, type: "SALE" },
        });
      }

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: targetStatus,
          warehouseId,
          stockReserved: nextReserved,
          stockDeducted: nextDeducted,
          confirmedAt,
          shippedAt,
          deliveredAt,
        },
      });

      await tx.auditLog.create({
        data: {
          workspaceId: session.workspaceId,
          userId: session.sub,
          action: "ORDER_STATUS_CHANGED",
          entityType: "Order",
          entityId: order.id,
          beforeData: {
            status: order.status,
            stockReserved: order.stockReserved,
            stockDeducted: order.stockDeducted,
          },
          afterData: {
            status: targetStatus,
            stockReserved: nextReserved,
            stockDeducted: nextDeducted,
            note: note?.trim() || null,
          },
        },
      });

      return {
        status: targetStatus,
        stockReserved: nextReserved,
        stockDeducted: nextDeducted,
      };
    });

    revalidateOrderPaths();
    return { ok: true, data: updated };
  } catch (err) {
    if (err instanceof CodStockError) {
      return { ok: false, error: err.message };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur lors du changement de statut.",
    };
  }
}

export async function deleteDraftOrder(orderId: string): Promise<ActionResult> {
  const session = await requireSession();

  try {
    await prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id: orderId, workspaceId: session.workspaceId },
      });
      if (!order) {
        throw new CodStockError("Commande introuvable.");
      }
      if (order.stockReserved || order.stockDeducted) {
        throw new CodStockError(
          "Impossible de supprimer une commande qui impacte le stock. Annulez-la d'abord."
        );
      }
      if (!["NEW", "CALLBACK", "CANCELLED"].includes(order.status)) {
        throw new CodStockError(
          "Seules les commandes nouvelles, à rappeler ou annulées peuvent être supprimées."
        );
      }

      await tx.order.delete({ where: { id: order.id } });
      await tx.auditLog.create({
        data: {
          workspaceId: session.workspaceId,
          userId: session.sub,
          action: "ORDER_DELETED",
          entityType: "Order",
          entityId: order.id,
          beforeData: { orderNumber: order.orderNumber, status: order.status },
        },
      });
    });

    revalidateOrderPaths();
    return { ok: true };
  } catch (err) {
    if (err instanceof CodStockError) {
      return { ok: false, error: err.message };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Impossible de supprimer la commande.",
    };
  }
}
