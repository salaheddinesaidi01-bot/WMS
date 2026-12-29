"use server";

import { revalidatePath } from "next/cache";
import { Prisma, PurchasePaymentStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { checkRole, requireSession } from "@/lib/auth";
import { applyWarehouseStockMovement, CodStockError } from "@/lib/cod-stock";
import { computeWeightedAverageCost } from "@/lib/production-units";
import type { ActionResult } from "@/lib/types/cod";

export interface CreatePurchaseItemInput {
  productId?: string;
  newProduct?: {
    name: string;
    category?: string;
    unit?: string;
    salePrice: number;
    alertLevel?: number;
  };
  quantity: number;
  unitCost: number;
  salePrice?: number;
  alertLevel?: number;
}

export interface CreatePurchaseInput {
  purchaseType?: "STOCK" | "EXPENSE";
  expenseLabel?: string;
  expenseCategory?: string;
  expenseAmount?: number;
  expenseQuantity?: number;
  expenseUnit?: string;
  supplierName?: string;
  supplierPhone?: string;
  supplierAddress?: string;
  warehouseId?: string | null;
  amountPaid: number;
  account: string;
  notes?: string | null;
  items: CreatePurchaseItemInput[];
}

async function allocatePurchaseNumber(
  tx: Prisma.TransactionClient,
  workspaceId: string
): Promise<string> {
  const year = new Date().getFullYear();
  const seq = await tx.purchaseSequence.upsert({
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
  return `ACH-${year}-${String(seq.lastNumber).padStart(4, "0")}`;
}

async function allocateNextProductSku(
  tx: Prisma.TransactionClient,
  workspaceId: string
): Promise<string> {
  const existing = await tx.product.findMany({
    where: { workspaceId, sku: { startsWith: "PR" } },
    select: { sku: true },
  });
  let maxNum = 0;
  for (const item of existing) {
    const m = /^PR(\d+)$/i.exec(item.sku);
    if (m?.[1]) {
      maxNum = Math.max(maxNum, Number(m[1]));
    }
  }
  return `PR${String(maxNum + 1).padStart(2, "0")}`;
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
    throw new CodStockError("Aucun entrepôt configuré dans cet espace.");
  }
  return fallback.id;
}

function revalidatePurchasePaths() {
  revalidatePath("/achats");
  revalidatePath("/stock");
  revalidatePath("/commandes");
  revalidatePath("/finance");
  revalidatePath("/");
}

export async function createPurchase(
  input: CreatePurchaseInput
): Promise<ActionResult<{ id: string; purchaseNumber: string }>> {
  const session = await requireSession();
  const denied = checkRole(
    session,
    ["OWNER", "ADMIN"],
    "Accès refusé : la gestion des achats et fournisseurs est réservée à l'administrateur."
  );
  if (denied) return denied;
  const rawSupName = (input.supplierName ?? "").trim();
  const rawSupPhone = (input.supplierPhone ?? "").trim();
  const hasSupplier = Boolean(rawSupName || rawSupPhone);
  const supplierName = rawSupName || (hasSupplier ? "Fournisseur" : "Fournisseur divers");
  const supplierPhone = rawSupPhone || "-";

  const purchaseType = input.purchaseType === "EXPENSE" ? "EXPENSE" : "STOCK";

  if (purchaseType === "EXPENSE") {
    const label = (input.expenseLabel ?? "").trim();
    const category = (input.expenseCategory ?? "").trim() || "Achat non vendu";
    const totalAmount = Number(input.expenseAmount ?? 0);
    const rawQty = Number(input.expenseQuantity ?? 1);
    const qty = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 1;
    const unit = (input.expenseUnit ?? "").trim() || "pièce";
    const unitCost = Math.round((totalAmount / qty) * 100) / 100;
    if (!label) {
      return { ok: false, error: "Indiquez la désignation de l'achat non vendu." };
    }
    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      return { ok: false, error: "Le montant doit être supérieur à 0." };
    }
    const paid = Math.max(0, Math.min(totalAmount, Number(input.amountPaid ?? totalAmount)));
    const paymentStatus: PurchasePaymentStatus =
      paid >= totalAmount ? "PAID" : paid > 0 ? "PARTIAL" : "UNPAID";

    try {
      const created = await prisma.$transaction(async (tx) => {
        let supplierId: string | null = null;
        if (hasSupplier && rawSupPhone) {
          const sup = await tx.supplier.upsert({
            where: { workspaceId_phone: { workspaceId: session.workspaceId, phone: rawSupPhone } },
            update: { name: supplierName },
            create: {
              workspaceId: session.workspaceId,
              name: supplierName,
              phone: rawSupPhone,
              address: (input.supplierAddress ?? "").trim(),
            },
            select: { id: true },
          });
          supplierId = sup.id;
        }

        const purchaseNumber = await allocatePurchaseNumber(tx, session.workspaceId);
        const noteText = `${category} — ${label} (${qty} ${unit})${input.notes?.trim() ? ` · ${input.notes.trim()}` : ""}`;

        const purchase = await tx.purchase.create({
          data: {
            workspaceId: session.workspaceId,
            purchaseNumber,
            supplierId,
            supplierName,
            supplierPhone,
            status: "RECEIVED",
            purchaseType: "EXPENSE",
            paymentStatus,
            totalAmount,
            amountPaid: paid,
            stockAdded: true,
            notes: noteText,
            receivedAt: new Date(),
          },
          select: { id: true, purchaseNumber: true },
        });

        // Synchroniser automatiquement avec Stock Achats / Consommables (category = "SUPPLY")
        const existingSupply = await tx.rawMaterial.findFirst({
          where: {
            workspaceId: session.workspaceId,
            category: "SUPPLY",
            name: { equals: label, mode: "insensitive" },
          },
        });

        let supplyId: string;
        if (existingSupply) {
          const oldStock = Number(existingSupply.stock);
          const oldCost = Number(existingSupply.costPrice);
          const nextCost = computeWeightedAverageCost(oldStock, oldCost, qty, unitCost);
          await tx.rawMaterial.update({
            where: { id: existingSupply.id },
            data: {
              stock: { increment: qty },
              costPrice: nextCost,
            },
          });
          supplyId = existingSupply.id;
        } else {
          const embRows = await tx.rawMaterial.findMany({
            where: { workspaceId: session.workspaceId, code: { startsWith: "EMB" } },
            select: { code: true },
          });
          let maxN = 0;
          const re = /^EMB(\d+)$/i;
          for (const r of embRows) {
            const m = re.exec(r.code);
            if (m?.[1]) maxN = Math.max(maxN, Number(m[1]));
          }
          const code = `EMB${String(maxN + 1).padStart(2, "0")}`;
          const createdSupply = await tx.rawMaterial.create({
            data: {
              workspaceId: session.workspaceId,
              code,
              name: label,
              category: "SUPPLY",
              unit,
              stock: qty,
              costPrice: unitCost,
              alertLevel: 5,
            },
            select: { id: true },
          });
          supplyId = createdSupply.id;
        }

        await tx.rawMaterialMovement.create({
          data: {
            workspaceId: session.workspaceId,
            rawMaterialId: supplyId,
            purchaseId: purchase.id,
            userId: session.sub,
            type: "IN",
            quantity: qty,
            unitCost,
            reason: "Achat non vendu",
            note: `${purchase.purchaseNumber} — ${category}${hasSupplier ? ` (${supplierName})` : ""}`,
          },
        });

        if (paid > 0) {
          await tx.codLedgerEntry.create({
            data: {
              workspaceId: session.workspaceId,
              purchaseId: purchase.id,
              type: "EXPENSE",
              direction: "DEBIT",
              category,
              account: input.account || "Espèces",
              reference: purchase.purchaseNumber,
              amount: paid,
              cogs: 0,
              entryDate: new Date(),
              note: `Achat non vendu : ${label}${hasSupplier ? ` (${supplierName})` : ""}`,
            },
          });
        }

        await tx.auditLog.create({
          data: {
            workspaceId: session.workspaceId,
            userId: session.sub,
            action: "PURCHASE_EXPENSE_CREATED",
            entityType: "Purchase",
            entityId: purchase.id,
            afterData: {
              purchaseNumber: purchase.purchaseNumber,
              category,
              label,
              quantity: qty,
              unit,
              totalAmount,
              amountPaid: paid,
            },
          },
        });

        return purchase;
      });

      revalidatePurchasePaths();
      return { ok: true, data: created };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Erreur lors de l'enregistrement.",
      };
    }
  }

  if (!input.items || input.items.length === 0) {
    return { ok: false, error: "Ajoutez au moins un produit à l'achat." };
  }

  try {
    const created = await prisma.$transaction(async (tx) => {
      const warehouseId = await resolveDefaultWarehouseId(
        tx,
        session.workspaceId,
        input.warehouseId
      );

      const existingIds = Array.from(
        new Set(
          input.items
            .map((i) => i.productId)
            .filter((id): id is string => Boolean(id))
        )
      );
      const existingProducts =
        existingIds.length > 0
          ? await tx.product.findMany({
              where: { workspaceId: session.workspaceId, id: { in: existingIds } },
            })
          : [];
      const productMap = new Map(existingProducts.map((p) => [p.id, p]));

      const preparedItems: Array<{
        productId: string;
        title: string;
        quantity: number;
        unitCost: number;
        totalLine: number;
        isNew: boolean;
        salePrice?: number;
        alertLevel?: number;
      }> = [];

      let totalAmount = 0;
      for (const item of input.items) {
        const qty = Number(item.quantity);
        const unitCost = Math.max(0, Number(item.unitCost) || 0);
        if (!Number.isFinite(qty) || qty <= 0) {
          throw new CodStockError("Les quantités doivent être strictement positives.");
        }

        let resolvedId: string;
        let resolvedTitle: string;
        let isNew = false;

        if (item.newProduct) {
          const prodName = item.newProduct.name.trim();
          if (prodName.length < 2) {
            throw new CodStockError("Le nom du nouveau produit est obligatoire.");
          }
          const sku = await allocateNextProductSku(tx, session.workspaceId);
          const createdProd = await tx.product.create({
            data: {
              workspaceId: session.workspaceId,
              sku,
              name: prodName,
              unit: item.newProduct.unit?.trim() || "pièce",
              category: item.newProduct.category?.trim() || "Général",
              costPrice: unitCost,
              salePrice: Math.max(0, Number(item.newProduct.salePrice) || 0),
              alertLevel: Math.max(0, Number(item.newProduct.alertLevel ?? 5) || 0),
            },
          });
          resolvedId = createdProd.id;
          resolvedTitle = createdProd.name;
          isNew = true;
        } else if (item.productId) {
          const product = productMap.get(item.productId);
          if (!product) {
            throw new CodStockError("Produit introuvable.");
          }
          resolvedId = product.id;
          resolvedTitle = product.name;
        } else {
          throw new CodStockError("Sélectionnez un produit ou créez-en un nouveau.");
        }

        const totalLine = qty * unitCost;
        totalAmount += totalLine;
        preparedItems.push({
          productId: resolvedId,
          title: resolvedTitle,
          quantity: qty,
          unitCost,
          totalLine,
          isNew,
          salePrice: item.salePrice,
          alertLevel: item.alertLevel,
        });
      }

      const amountPaid = Math.min(
        totalAmount,
        Math.max(0, Number(input.amountPaid) || 0)
      );
      const paymentStatus: PurchasePaymentStatus =
        amountPaid >= totalAmount
          ? "PAID"
          : amountPaid > 0
          ? "PARTIAL"
          : "UNPAID";

      let supplierId: string | null = null;
      if (hasSupplier && rawSupPhone) {
        const supplier = await tx.supplier.upsert({
          where: {
            workspaceId_phone: {
              workspaceId: session.workspaceId,
              phone: rawSupPhone,
            },
          },
          update: {
            name: supplierName,
            ...(input.supplierAddress?.trim()
              ? { address: input.supplierAddress.trim() }
              : {}),
          },
          create: {
            workspaceId: session.workspaceId,
            name: supplierName,
            phone: rawSupPhone,
            address: input.supplierAddress?.trim() ?? "",
          },
          select: { id: true },
        });
        supplierId = supplier.id;
      }

      const purchaseNumber = await allocatePurchaseNumber(tx, session.workspaceId);

      const purchase = await tx.purchase.create({
        data: {
          workspaceId: session.workspaceId,
          purchaseNumber,
          supplierId,
          supplierName,
          supplierPhone,
          warehouseId,
          status: "RECEIVED",
          paymentStatus,
          totalAmount,
          amountPaid,
          stockAdded: true,
          notes: input.notes?.trim() || null,
          receivedAt: new Date(),
          items: {
            create: preparedItems.map(({ productId, title, quantity, unitCost, totalLine }) => ({
              productId,
              title,
              quantity,
              unitCost,
              totalLine,
            })),
          },
        },
        select: { id: true, purchaseNumber: true },
      });

      // Entrée automatique en stock + calcul du Coût Moyen Pondéré (PMP)
      for (const line of preparedItems) {
        let nextCostPrice = line.unitCost;
        if (!line.isNew && line.unitCost > 0) {
          const [stockAgg, prodRow] = await Promise.all([
            tx.warehouseStock.aggregate({
              where: { productId: line.productId },
              _sum: { quantityAvailable: true },
            }),
            tx.product.findUnique({
              where: { id: line.productId },
              select: { costPrice: true },
            }),
          ]);
          const oldQty = Math.max(0, stockAgg._sum.quantityAvailable ?? 0);
          const oldCost = Number(prodRow?.costPrice ?? 0);
          if (oldQty > 0 && oldCost > 0) {
            nextCostPrice =
              Math.round(
                ((oldQty * oldCost + line.quantity * line.unitCost) /
                  (oldQty + line.quantity)) *
                  100
              ) / 100;
          }
        }

        await applyWarehouseStockMovement(tx, {
          workspaceId: session.workspaceId,
          warehouseId,
          productId: line.productId,
          type: "IN",
          quantity: line.quantity,
          userId: session.sub,
          note: `Achat ${purchase.purchaseNumber} (${supplierName})`,
        });

        await tx.stockMovement.updateMany({
          where: {
            workspaceId: session.workspaceId,
            productId: line.productId,
            note: `Achat ${purchase.purchaseNumber} (${supplierName})`,
            purchaseId: null,
          },
          data: { purchaseId: purchase.id },
        });

        if (!line.isNew) {
          const updateData: Prisma.ProductUpdateInput = {};
          if (line.unitCost > 0) updateData.costPrice = nextCostPrice;
          if (line.salePrice !== undefined && Number.isFinite(line.salePrice) && line.salePrice >= 0) {
            updateData.salePrice = line.salePrice;
          }
          if (line.alertLevel !== undefined && Number.isFinite(line.alertLevel) && line.alertLevel >= 0) {
            updateData.alertLevel = line.alertLevel;
          }
          if (Object.keys(updateData).length > 0) {
            await tx.product.update({
              where: { id: line.productId },
              data: updateData,
            });
          }
        }
      }

      // Enregistrement automatique en Finance si un montant est payé
      if (amountPaid > 0) {
        await tx.codLedgerEntry.create({
          data: {
            workspaceId: session.workspaceId,
            purchaseId: purchase.id,
            type: "EXPENSE",
            direction: "DEBIT",
            category: "Achat marchandise",
            account: input.account || "Espèces",
            reference: purchase.purchaseNumber,
            amount: amountPaid,
            cogs: 0,
            entryDate: new Date(),
            note: `Achat fournisseur ${supplierName}`,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          workspaceId: session.workspaceId,
          userId: session.sub,
          action: "PURCHASE_CREATED",
          entityType: "Purchase",
          entityId: purchase.id,
          afterData: {
            purchaseNumber: purchase.purchaseNumber,
            supplierName,
            totalAmount,
            amountPaid,
          },
        },
      });

      return purchase;
    });

    revalidatePurchasePaths();
    return { ok: true, data: created };
  } catch (err) {
    if (err instanceof CodStockError) {
      return { ok: false, error: err.message };
    }
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Erreur lors de l'enregistrement de l'achat.",
    };
  }
}

export async function recordPurchasePayment(
  purchaseId: string,
  amount: number,
  account: string
): Promise<ActionResult> {
  const session = await requireSession();
  const denied = checkRole(
    session,
    ["OWNER", "ADMIN"],
    "Accès refusé : la gestion des achats et fournisseurs est réservée à l'administrateur."
  );
  if (denied) return denied;
  const payAmount = Number(amount);
  if (!Number.isFinite(payAmount) || payAmount <= 0) {
    return { ok: false, error: "Le montant du règlement doit être positif." };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const purchase = await tx.purchase.findFirst({
        where: { id: purchaseId, workspaceId: session.workspaceId },
      });
      if (!purchase) throw new CodStockError("Achat introuvable.");
      if (purchase.status === "CANCELLED") {
        throw new CodStockError("Impossible de régler un achat annulé.");
      }

      const remaining = Math.max(
        0,
        Number(purchase.totalAmount) - Number(purchase.amountPaid)
      );
      const applied = Math.min(remaining, payAmount);
      if (applied <= 0) {
        throw new CodStockError("Cet achat est déjà intégralement payé.");
      }

      const nextPaid = Number(purchase.amountPaid) + applied;
      const nextStatus: PurchasePaymentStatus =
        nextPaid >= Number(purchase.totalAmount) ? "PAID" : "PARTIAL";

      await tx.purchase.update({
        where: { id: purchase.id },
        data: {
          amountPaid: nextPaid,
          paymentStatus: nextStatus,
        },
      });

      await tx.codLedgerEntry.create({
        data: {
          workspaceId: session.workspaceId,
          purchaseId: purchase.id,
          type: "EXPENSE",
          direction: "DEBIT",
          category: "Achat marchandise",
          account: account || "Espèces",
          reference: purchase.purchaseNumber,
          amount: applied,
          cogs: 0,
          entryDate: new Date(),
          note: `Règlement fournisseur ${purchase.supplierName}`,
        },
      });

      await tx.auditLog.create({
        data: {
          workspaceId: session.workspaceId,
          userId: session.sub,
          action: "PURCHASE_PAYMENT",
          entityType: "Purchase",
          entityId: purchase.id,
          afterData: {
            purchaseNumber: purchase.purchaseNumber,
            applied,
            nextPaid,
          },
        },
      });
    });

    revalidatePurchasePaths();
    return { ok: true };
  } catch (err) {
    if (err instanceof CodStockError) {
      return { ok: false, error: err.message };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur de paiement.",
    };
  }
}

export async function cancelPurchase(purchaseId: string): Promise<ActionResult> {
  const session = await requireSession();
  const denied = checkRole(
    session,
    ["OWNER", "ADMIN"],
    "Accès refusé : la gestion des achats et fournisseurs est réservée à l'administrateur."
  );
  if (denied) return denied;

  try {
    await prisma.$transaction(async (tx) => {
      const purchase = await tx.purchase.findFirst({
        where: { id: purchaseId, workspaceId: session.workspaceId },
        include: { items: true },
      });
      if (!purchase) throw new CodStockError("Achat introuvable.");
      if (purchase.status === "CANCELLED") return;

      if (purchase.stockAdded && purchase.warehouseId) {
        for (const item of purchase.items) {
          await applyWarehouseStockMovement(tx, {
            workspaceId: session.workspaceId,
            warehouseId: purchase.warehouseId,
            productId: item.productId,
            type: "OUT",
            quantity: Number(item.quantity),
            userId: session.sub,
            note: `Annulation achat ${purchase.purchaseNumber}`,
          });
        }
      }

      await tx.codLedgerEntry.deleteMany({
        where: { purchaseId: purchase.id },
      });

      await tx.purchase.update({
        where: { id: purchase.id },
        data: {
          status: "CANCELLED",
          stockAdded: false,
        },
      });

      await tx.auditLog.create({
        data: {
          workspaceId: session.workspaceId,
          userId: session.sub,
          action: "PURCHASE_CANCELLED",
          entityType: "Purchase",
          entityId: purchase.id,
          afterData: { purchaseNumber: purchase.purchaseNumber },
        },
      });
    });

    revalidatePurchasePaths();
    return { ok: true };
  } catch (err) {
    if (err instanceof CodStockError) {
      return { ok: false, error: err.message };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Annulation impossible.",
    };
  }
}

export async function saveSupplier(input: {
  id?: string;
  name: string;
  phone: string;
  address?: string;
  rc?: string;
  nif?: string;
  nis?: string;
}): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  const denied = checkRole(
    session,
    ["OWNER", "ADMIN"],
    "Accès refusé : la gestion des achats et fournisseurs est réservée à l'administrateur."
  );
  if (denied) return denied;
  const name = input.name.trim();
  const phone = input.phone.trim();
  if (!name || !phone) {
    return { ok: false, error: "Nom et téléphone du fournisseur obligatoires." };
  }

  try {
    if (input.id) {
      await prisma.supplier.update({
        where: { id: input.id, workspaceId: session.workspaceId },
        data: {
          name,
          phone,
          address: input.address?.trim() ?? "",
          rc: input.rc?.trim() ?? "",
          nif: input.nif?.trim() ?? "",
          nis: input.nis?.trim() ?? "",
        },
      });
      revalidatePurchasePaths();
      return { ok: true, data: { id: input.id } };
    }

    const sup = await prisma.supplier.upsert({
      where: {
        workspaceId_phone: {
          workspaceId: session.workspaceId,
          phone,
        },
      },
      update: {
        name,
        address: input.address?.trim() ?? "",
        rc: input.rc?.trim() ?? "",
        nif: input.nif?.trim() ?? "",
        nis: input.nis?.trim() ?? "",
      },
      create: {
        workspaceId: session.workspaceId,
        name,
        phone,
        address: input.address?.trim() ?? "",
        rc: input.rc?.trim() ?? "",
        nif: input.nif?.trim() ?? "",
        nis: input.nis?.trim() ?? "",
      },
      select: { id: true },
    });

    revalidatePurchasePaths();
    return { ok: true, data: { id: sup.id } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Impossible d'enregistrer le fournisseur.",
    };
  }
}

export async function createSupplierReturn(input: {
  purchaseId: string;
  reason: string;
  items: { productId: string; quantity: number }[];
  refundAccount?: string;
}): Promise<ActionResult<{ creditNoteNumber: string; totalAmount: number }>> {
  const session = await requireSession();
  const denied = checkRole(
    session,
    ["OWNER", "ADMIN"],
    "Accès refusé : la gestion des achats et fournisseurs est réservée à l'administrateur."
  );
  if (denied) return denied;
  const reason = input.reason.trim() || "Retour fournisseur";
  const validItems = input.items.filter(
    (i) => i.productId && Number.isInteger(Number(i.quantity)) && Number(i.quantity) > 0
  );
  if (validItems.length === 0) {
    return { ok: false, error: "Sélectionnez au moins un produit à retourner au fournisseur." };
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const purchase = await tx.purchase.findFirst({
        where: { id: input.purchaseId, workspaceId: session.workspaceId },
        include: { items: true },
      });
      if (!purchase) {
        throw new CodStockError("Achat introuvable.");
      }
      if (purchase.status === "CANCELLED") {
        throw new CodStockError("Impossible de faire un retour sur un achat annulé.");
      }

      const warehouseId = await resolveDefaultWarehouseId(
        tx,
        session.workspaceId,
        purchase.warehouseId
      );
      const itemMap = new Map(purchase.items.map((i) => [i.productId, i]));

      let returnTotal = 0;
      const returnLines: {
        productId: string;
        title: string;
        quantity: number;
        unitPrice: number;
        totalLine: number;
      }[] = [];

      for (const req of validItems) {
        const line = itemMap.get(req.productId);
        if (!line) {
          throw new CodStockError("Produit absent de cet achat.");
        }
        const qty = Number(req.quantity);
        if (qty > line.quantity) {
          throw new CodStockError(
            `Quantité retournée (${qty}) supérieure à la quantité achetée (${line.quantity}) pour « ${line.title} ».`
          );
        }

        const unitCost = Number(line.unitCost);
        const totalLine = qty * unitCost;
        returnTotal += totalLine;
        returnLines.push({
          productId: line.productId,
          title: line.title,
          quantity: qty,
          unitPrice: unitCost,
          totalLine,
        });

        await applyWarehouseStockMovement(tx, {
          workspaceId: session.workspaceId,
          warehouseId,
          productId: line.productId,
          type: "OUT",
          quantity: qty,
          purchaseId: purchase.id,
          userId: session.sub,
          reason: `Retour fournisseur (${reason})`,
          note: `Avoir fournisseur sur ${purchase.purchaseNumber} — ${reason}`,
        });
      }

      const year = new Date().getFullYear();
      const count = await tx.creditNote.count({
        where: { workspaceId: session.workspaceId, partyType: "SUPPLIER" },
      });
      const creditNoteNumber = `AV-FRN-${year}-${String(count + 1).padStart(4, "0")}`;

      await tx.creditNote.create({
        data: {
          workspaceId: session.workspaceId,
          number: creditNoteNumber,
          partyType: "SUPPLIER",
          purchaseId: purchase.id,
          partyName: purchase.supplierName,
          partyPhone: purchase.supplierPhone,
          reason,
          totalAmount: returnTotal,
          items: returnLines,
        },
      });

      const prevReturned = Number(purchase.returnedAmount);
      const nextReturned = prevReturned + returnTotal;
      const netTotal = Math.max(0, Number(purchase.totalAmount) - nextReturned);
      const prevPaid = Number(purchase.amountPaid);
      const nextPaid = Math.min(prevPaid, netTotal);
      const nextPaymentStatus: PurchasePaymentStatus =
        nextPaid >= netTotal ? "PAID" : nextPaid > 0 ? "PARTIAL" : "UNPAID";

      await tx.purchase.update({
        where: { id: purchase.id },
        data: {
          returnedAmount: nextReturned,
          amountPaid: nextPaid,
          paymentStatus: nextPaymentStatus,
        },
      });

      await tx.codLedgerEntry.create({
        data: {
          workspaceId: session.workspaceId,
          purchaseId: purchase.id,
          type: "SALE",
          direction: "CREDIT",
          category: "Avoirs & Retours fournisseurs",
          account: input.refundAccount || "Espèces",
          reference: creditNoteNumber,
          amount: returnTotal,
          cogs: 0,
          entryDate: new Date(),
          note: `Avoir fournisseur ${creditNoteNumber} (${purchase.purchaseNumber}) — ${reason}`,
        },
      });

      await tx.auditLog.create({
        data: {
          workspaceId: session.workspaceId,
          userId: session.sub,
          action: "SUPPLIER_RETURN_CREATED",
          entityType: "CreditNote",
          entityId: purchase.id,
          afterData: {
            creditNoteNumber,
            purchaseNumber: purchase.purchaseNumber,
            returnTotal,
            reason,
          },
        },
      });

      return { creditNoteNumber, totalAmount: returnTotal };
    });

    revalidatePurchasePaths();
    return { ok: true, data: result };
  } catch (err) {
    if (err instanceof CodStockError) {
      return { ok: false, error: err.message };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur lors du retour fournisseur.",
    };
  }
}
