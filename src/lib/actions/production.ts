"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { checkRole, requireSession } from "@/lib/auth";
import { applyWarehouseStockMovement } from "@/lib/cod-stock";
import {
  computeWeightedAverageCost,
  convertProductionQty,
  isLossOrScrapReason,
} from "@/lib/production-units";
import type { ActionResult } from "@/lib/types/cod";

function revalidateProductionViews() {
  revalidatePath("/", "layout");
  revalidatePath("/produits-finis");
  revalidatePath("/stock");
  revalidatePath("/achats");
  revalidatePath("/fournisseurs");
  revalidatePath("/commandes");
  revalidatePath("/finance");
}

const buyMpSchema = z.object({
  rawMaterialId: z.string().default("NEW"),
  category: z.enum(["MP", "SUPPLY"]).optional().default("MP"),
  name: z.string().trim().max(150).optional().default(""),
  unit: z.string().trim().min(1).max(20).optional().default("pièce"),
  alertLevel: z.coerce.number().min(0).optional().default(10),
  quantity: z.coerce.number().positive("La quantité doit être > 0."),
  priceMode: z.enum(["UNIT", "GLOBAL"]).default("UNIT"),
  price: z.coerce.number().positive("Le prix doit être > 0."),
  supplierId: z.string().optional().default(""),
  paymentMode: z.enum(["FULL", "PARTIAL", "CREDIT"]).default("FULL"),
  partialAmount: z.coerce.number().min(0).optional().default(0),
  account: z.string().trim().max(60).optional().default("Espèces"),
});

export async function buyRawMaterial(input: unknown): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  const denied = checkRole(session, ["OWNER", "ADMIN", "PREPARATEUR"]);
  if (denied) return denied;

  const parsed = buyMpSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Données invalides." };
  }
  const d = parsed.data;
  const isSupply = d.category === "SUPPLY";
  const unitCost =
    d.priceMode === "GLOBAL"
      ? Math.round((d.price / d.quantity) * 100) / 100
      : Math.round(d.price * 100) / 100;
  const totalAmount = Math.round(d.priceMode === "GLOBAL" ? d.price : d.quantity * d.price);
  const amountPaid =
    d.paymentMode === "FULL"
      ? totalAmount
      : d.paymentMode === "CREDIT"
        ? 0
        : Math.min(totalAmount, Math.max(0, d.partialAmount));
  const paymentStatus =
    amountPaid >= totalAmount ? "PAID" : amountPaid > 0 ? "PARTIAL" : "UNPAID";

  try {
    const result = await prisma.$transaction(async (tx) => {
      let mp;
      if (d.rawMaterialId === "NEW") {
        if (!d.name) {
          throw new Error(
            isSupply
              ? "Le nom de l'emballage / fourniture est obligatoire."
              : "Le nom de la matière première est obligatoire."
          );
        }
        const prefix = isSupply ? "EMB" : "MP";
        const existing = await tx.rawMaterial.findMany({
          where: { workspaceId: session.workspaceId, code: { startsWith: prefix } },
          select: { code: true },
        });
        let maxN = 0;
        const re = new RegExp(`^${prefix}(\\d+)$`, "i");
        for (const r of existing) {
          const m = re.exec(r.code);
          if (m?.[1]) maxN = Math.max(maxN, Number(m[1]));
        }
        const code = `${prefix}${String(maxN + 1).padStart(2, "0")}`;
        mp = await tx.rawMaterial.create({
          data: {
            workspaceId: session.workspaceId,
            code,
            name: d.name,
            category: d.category,
            unit: d.unit,
            stock: d.quantity,
            costPrice: unitCost,
            alertLevel: d.alertLevel,
          },
        });
      } else {
        const cur = await tx.rawMaterial.findFirst({
          where: { id: d.rawMaterialId, workspaceId: session.workspaceId },
        });
        if (!cur) throw new Error("Matière première introuvable.");
        const newCost = computeWeightedAverageCost(
          Number(cur.stock),
          Number(cur.costPrice),
          d.quantity,
          unitCost
        );
        mp = await tx.rawMaterial.update({
          where: { id: cur.id },
          data: {
            stock: Math.round((Number(cur.stock) + d.quantity) * 1000) / 1000,
            costPrice: newCost,
          },
        });
      }

      const sup = d.supplierId
        ? await tx.supplier.findFirst({
            where: { id: d.supplierId, workspaceId: session.workspaceId },
          })
        : null;

      const year = new Date().getFullYear();
      const seq = await tx.purchaseSequence.upsert({
        where: { workspaceId_year: { workspaceId: session.workspaceId, year } },
        update: { lastNumber: { increment: 1 } },
        create: { workspaceId: session.workspaceId, year, lastNumber: 1 },
      });
      const purchaseNumber = `ACH-${year}-${String(seq.lastNumber).padStart(4, "0")}`;

      const purchase = await tx.purchase.create({
        data: {
          workspaceId: session.workspaceId,
          purchaseNumber,
          supplierId: sup?.id ?? null,
          supplierName: sup?.name ?? "Fournisseur divers",
          supplierPhone: sup?.phone ?? "-",
          status: "RECEIVED",
          purchaseType: "MP",
          paymentStatus,
          totalAmount,
          amountPaid,
          stockAdded: true,
          notes: `MP : ${d.quantity} ${mp.unit} ${mp.name} (${d.priceMode === "GLOBAL" ? "prix global" : "prix unitaire"})`,
        },
      });

      await tx.rawMaterialMovement.create({
        data: {
          workspaceId: session.workspaceId,
          rawMaterialId: mp.id,
          purchaseId: purchase.id,
          userId: session.sub,
          type: "IN",
          quantity: d.quantity,
          unitCost,
          reason: "Achat Matière Première",
          note: `${purchaseNumber} — ${sup?.name ?? "Fournisseur divers"}`,
        },
      });

      if (amountPaid > 0) {
        await tx.codLedgerEntry.create({
          data: {
            workspaceId: session.workspaceId,
            purchaseId: purchase.id,
            type: "EXPENSE",
            direction: "DEBIT",
            category: "Achat Matière Première",
            account: d.account,
            reference: purchaseNumber,
            amount: amountPaid,
            cogs: 0,
            entryDate: new Date(),
            note: `Achat MP : ${d.quantity} ${mp.unit} ${mp.name}`,
          },
        });
      }

      return { mp, purchaseNumber };
    });

    revalidateProductionViews();
    return {
      ok: true,
      data: { id: result.mp.id },
      message: `Achat MP ${result.purchaseNumber} enregistré (+${d.quantity} ${result.mp.unit}).`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur lors de l'achat MP.",
    };
  }
}

const updateMpSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1, "Nom obligatoire.").max(150),
  unit: z.string().trim().min(1).max(20),
  alertLevel: z.coerce.number().min(0),
});

export async function updateRawMaterial(input: unknown): Promise<ActionResult> {
  const session = await requireSession();
  const denied = checkRole(session, ["OWNER", "ADMIN", "PREPARATEUR"]);
  if (denied) return denied;

  const parsed = updateMpSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Données invalides." };
  }
  const d = parsed.data;
  await prisma.rawMaterial.updateMany({
    where: { id: d.id, workspaceId: session.workspaceId },
    data: { name: d.name, unit: d.unit, alertLevel: d.alertLevel },
  });
  revalidateProductionViews();
  return { ok: true, message: "Matière première mise à jour." };
}

const adjustMpSchema = z.object({
  rawMaterialId: z.string().min(1),
  type: z.enum(["OUT", "IN"]),
  quantity: z.coerce.number().positive("La quantité doit être > 0."),
  reason: z.string().trim().min(2, "Le motif est obligatoire.").max(120),
  note: z.string().trim().max(300).optional().default(""),
});

export async function adjustRawMaterialStock(input: unknown): Promise<ActionResult> {
  const session = await requireSession();
  const denied = checkRole(session, ["OWNER", "ADMIN", "PREPARATEUR"]);
  if (denied) return denied;

  const parsed = adjustMpSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Données invalides." };
  }
  const d = parsed.data;

  try {
    let loggedLoss = 0;
    await prisma.$transaction(async (tx) => {
      const mp = await tx.rawMaterial.findFirst({
        where: { id: d.rawMaterialId, workspaceId: session.workspaceId },
      });
      if (!mp) throw new Error("Matière première introuvable.");
      const curStock = Number(mp.stock);
      if (d.type === "OUT" && curStock < d.quantity) {
        throw new Error(`Stock MP insuffisant (${curStock} ${mp.unit} disponible).`);
      }
      const nextStock =
        Math.round((d.type === "OUT" ? curStock - d.quantity : curStock + d.quantity) * 1000) /
        1000;
      await tx.rawMaterial.update({
        where: { id: mp.id },
        data: { stock: nextStock },
      });

      await tx.rawMaterialMovement.create({
        data: {
          workspaceId: session.workspaceId,
          rawMaterialId: mp.id,
          userId: session.sub,
          type: d.type,
          quantity: d.quantity,
          unitCost: mp.costPrice,
          reason: d.reason,
          note: d.note || d.reason,
        },
      });

      // Chutes / pertes / casse comptabilisées automatiquement comme Dépense en Finance
      if (d.type === "OUT" && isLossOrScrapReason(d.reason)) {
        const lossAmount = Math.round(d.quantity * Number(mp.costPrice) * 100) / 100;
        if (lossAmount > 0) {
          loggedLoss = lossAmount;
          await tx.codLedgerEntry.create({
            data: {
              workspaceId: session.workspaceId,
              type: "EXPENSE",
              direction: "DEBIT",
              category: "Chutes & Pertes (MP)",
              account: "Stock / Perte",
              reference: mp.code,
              amount: lossAmount,
              cogs: 0,
              entryDate: new Date(),
              note: `${d.reason} : ${d.quantity} ${mp.unit} ${mp.name}${d.note ? ` — ${d.note}` : ""}`,
            },
          });
        }
      }
    });

    revalidateProductionViews();
    return {
      ok: true,
      message:
        loggedLoss > 0
          ? `Sortie MP enregistrée et comptabilisée en Dépense (${loggedLoss.toLocaleString("fr-DZ")} DA).`
          : "Ajustement MP enregistré.",
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur lors de l'ajustement MP.",
    };
  }
}

const finishedProductSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Nom du produit fini obligatoire.").max(150),
  unit: z.string().trim().min(1).max(20).optional().default("pièce"),
  isCustomProduct: z.boolean().optional().default(false),
  costMode: z.enum(["DETAILED", "INCLUDED"]).optional().default("DETAILED"),
  salePrice: z.coerce.number().min(0),
  semiWholesalePrice: z.coerce.number().min(0).optional().default(0),
  wholesalePrice: z.coerce.number().min(0).optional().default(0),
  alertLevel: z.coerce.number().int().min(0).optional().default(5),
  initialStock: z.coerce.number().int().min(0).optional().default(0),
  laborCost: z.coerce.number().min(0).optional().default(0),
  energyCost: z.coerce.number().min(0).optional().default(0),
  otherCost: z.coerce.number().min(0).optional().default(0),
  recipeItems: z
    .array(
      z.object({
        rawMaterialId: z.string().min(1),
        quantity: z.coerce.number().positive(),
        unit: z.string().min(1),
      })
    )
    .optional()
    .default([]),
});

export async function saveFinishedProduct(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  const denied = checkRole(session, ["OWNER", "ADMIN", "PREPARATEUR"]);
  if (denied) return denied;

  const parsed = finishedProductSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Données invalides." };
  }
  const d = parsed.data;
  const labor = d.costMode === "INCLUDED" ? 0 : d.laborCost;
  const energy = d.costMode === "INCLUDED" ? 0 : d.energyCost;
  const other = d.costMode === "INCLUDED" ? 0 : d.otherCost;

  try {
    const saved = await prisma.$transaction(async (tx) => {
      // Calcul du coût théorique MP
      let mpCost = 0;
      if (d.recipeItems.length > 0) {
        const mpIds = d.recipeItems.map((i) => i.rawMaterialId);
        const mps = await tx.rawMaterial.findMany({
          where: { id: { in: mpIds }, workspaceId: session.workspaceId },
        });
        const mpMap = new Map(mps.map((m) => [m.id, m]));
        for (const item of d.recipeItems) {
          const mp = mpMap.get(item.rawMaterialId);
          if (!mp) continue;
          const baseQty = convertProductionQty(item.quantity, item.unit, mp.unit);
          mpCost += baseQty * Number(mp.costPrice);
        }
      }
      const estimatedCost = Math.round((mpCost + labor + energy + other) * 100) / 100;

      if (d.id) {
        const existing = await tx.product.findFirst({
          where: { id: d.id, workspaceId: session.workspaceId },
        });
        if (!existing) throw new Error("Produit fini introuvable.");

        await tx.productionRecipeItem.deleteMany({ where: { productId: existing.id } });
        const updated = await tx.product.update({
          where: { id: existing.id },
          data: {
            name: d.name,
            unit: d.unit,
            category: d.isCustomProduct ? "Sur mesure" : "Production",
            isFinishedProduct: true,
            isCustomProduct: d.isCustomProduct,
            costMode: d.costMode,
            salePrice: d.salePrice,
            semiWholesalePrice: d.semiWholesalePrice,
            wholesalePrice: d.wholesalePrice,
            alertLevel: d.alertLevel,
            laborCost: labor,
            energyCost: energy,
            otherCost: other,
            costPrice: estimatedCost > 0 ? estimatedCost : existing.costPrice,
            recipeItems: {
              create: d.recipeItems.map((item) => ({
                rawMaterialId: item.rawMaterialId,
                quantity: item.quantity,
                unit: item.unit,
              })),
            },
          },
        });
        return updated;
      }

      const existingSkus = await tx.product.findMany({
        where: { workspaceId: session.workspaceId, sku: { startsWith: "PR" } },
        select: { sku: true },
      });
      let maxN = 0;
      const re = /^PR(\d+)$/i;
      for (const s of existingSkus) {
        const m = re.exec(s.sku);
        if (m?.[1]) maxN = Math.max(maxN, Number(m[1]));
      }
      const sku = `PR${String(maxN + 1).padStart(2, "0")}`;

      const created = await tx.product.create({
        data: {
          workspaceId: session.workspaceId,
          sku,
          name: d.name,
          unit: d.unit,
          category: d.isCustomProduct ? "Sur mesure" : "Production",
          isFinishedProduct: true,
          isCustomProduct: d.isCustomProduct,
          costMode: d.costMode,
          costPrice: estimatedCost,
          salePrice: d.salePrice,
          semiWholesalePrice: d.semiWholesalePrice,
          wholesalePrice: d.wholesalePrice,
          alertLevel: d.alertLevel,
          laborCost: labor,
          energyCost: energy,
          otherCost: other,
          recipeItems: {
            create: d.recipeItems.map((item) => ({
              rawMaterialId: item.rawMaterialId,
              quantity: item.quantity,
              unit: item.unit,
            })),
          },
        },
      });

      if (d.initialStock > 0) {
        const wh = await tx.warehouse.findFirst({
          where: { workspaceId: session.workspaceId },
          orderBy: { isDefault: "desc" },
          select: { id: true },
        });
        if (wh) {
          await applyWarehouseStockMovement(tx, {
            workspaceId: session.workspaceId,
            warehouseId: wh.id,
            productId: created.id,
            type: "IN",
            quantity: d.initialStock,
            userId: session.sub,
            reason: "Stock initial produit fini",
            note: `Création ${created.sku} (+${d.initialStock} ${created.unit})`,
          });
        }
      }

      return created;
    });

    revalidateProductionViews();
    return { ok: true, data: { id: saved.id }, message: `Produit fini « ${saved.name} » enregistré.` };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur lors de l'enregistrement.",
    };
  }
}

export async function duplicateFinishedProduct(productId: string): Promise<ActionResult> {
  const session = await requireSession();
  const denied = checkRole(session, ["OWNER", "ADMIN", "PREPARATEUR"]);
  if (denied) return denied;

  const src = await prisma.product.findFirst({
    where: { id: productId, workspaceId: session.workspaceId },
    include: { recipeItems: true },
  });
  if (!src) return { ok: false, error: "Produit fini introuvable." };

  const prefix = src.isCustomProduct ? "PS" : "PF";
  const existingSkus = await prisma.product.findMany({
    where: { workspaceId: session.workspaceId, sku: { startsWith: prefix } },
    select: { sku: true },
  });
  let maxN = 0;
  const re = new RegExp(`^${prefix}(\\d+)$`, "i");
  for (const s of existingSkus) {
    const m = re.exec(s.sku);
    if (m?.[1]) maxN = Math.max(maxN, Number(m[1]));
  }
  const sku = `${prefix}${String(maxN + 1).padStart(2, "0")}`;

  await prisma.product.create({
    data: {
      workspaceId: session.workspaceId,
      sku,
      name: `${src.name} (copie)`,
      unit: src.unit,
      category: src.category,
      isFinishedProduct: true,
      isCustomProduct: src.isCustomProduct,
      costMode: src.costMode,
      costPrice: src.costPrice,
      salePrice: src.salePrice,
      semiWholesalePrice: src.semiWholesalePrice,
      wholesalePrice: src.wholesalePrice,
      alertLevel: src.alertLevel,
      laborCost: src.laborCost,
      energyCost: src.energyCost,
      otherCost: src.otherCost,
      recipeItems: {
        create: src.recipeItems.map((i) => ({
          rawMaterialId: i.rawMaterialId,
          quantity: i.quantity,
          unit: i.unit,
        })),
      },
    },
  });
  revalidateProductionViews();
  return { ok: true, message: "Produit fini dupliqué." };
}

export async function deleteFinishedProduct(productId: string): Promise<ActionResult> {
  const session = await requireSession();
  const denied = checkRole(session, ["OWNER", "ADMIN"]);
  if (denied) return denied;
  try {
    await prisma.product.deleteMany({
      where: { id: productId, workspaceId: session.workspaceId },
    });
    revalidateProductionViews();
    return { ok: true, message: "Produit fini supprimé." };
  } catch {
    return {
      ok: false,
      error: "Suppression impossible : ce produit est utilisé dans des ventes ou mouvements.",
    };
  }
}

const runProductionSchema = z.object({
  productId: z.string().min(1),
  quantity: z.coerce.number().int().positive("La quantité produite doit être >= 1."),
  batchExtraCost: z.coerce.number().min(0).optional().default(0),
  wasteCost: z.coerce.number().min(0).optional().default(0),
  orderId: z.string().optional().default(""),
  note: z.string().trim().max(300).optional().default(""),
  materials: z
    .array(
      z.object({
        rawMaterialId: z.string().min(1),
        quantity: z.coerce.number().min(0),
        unit: z.string().min(1),
      })
    )
    .optional()
    .default([]),
});

export async function runProduction(input: unknown): Promise<ActionResult> {
  const session = await requireSession();
  const denied = checkRole(session, ["OWNER", "ADMIN", "PREPARATEUR"]);
  if (denied) return denied;

  const parsed = runProductionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Données invalides." };
  }
  const d = parsed.data;

  try {
    const out = await prisma.$transaction(async (tx) => {
      const product = await tx.product.findFirst({
        where: { id: d.productId, workspaceId: session.workspaceId },
        include: { stocks: true },
      });
      if (!product) throw new Error("Produit fini introuvable.");

      const wh = await tx.warehouse.findFirst({
        where: { workspaceId: session.workspaceId },
        orderBy: { isDefault: "desc" },
        select: { id: true },
      });
      if (!wh) throw new Error("Aucun entrepôt configuré.");

      // Vérifier & consommer les MP (avec conversion d'unité)
      let mpCost = 0;
      const toConsume: Array<{
        mpId: string;
        mpName: string;
        baseQty: number;
        unitCost: number;
        oldStock: number;
      }> = [];

      for (const line of d.materials) {
        if (line.quantity <= 0) continue;
        const mp = await tx.rawMaterial.findFirst({
          where: { id: line.rawMaterialId, workspaceId: session.workspaceId },
        });
        if (!mp) throw new Error("Matière première introuvable.");
        const baseQty =
          Math.round(convertProductionQty(line.quantity, line.unit, mp.unit) * 1000) / 1000;
        const oldStock = Number(mp.stock);
        if (oldStock < baseQty) {
          throw new Error(
            `Stock MP insuffisant pour ${mp.name} (requis: ${baseQty} ${mp.unit}, dispo: ${oldStock} ${mp.unit}).`
          );
        }
        mpCost += baseQty * Number(mp.costPrice);
        toConsume.push({
          mpId: mp.id,
          mpName: mp.name,
          baseQty,
          unitCost: Number(mp.costPrice),
          oldStock,
        });
      }

      const baseExtra =
        product.costMode === "INCLUDED"
          ? 0
          : (Number(product.laborCost) + Number(product.energyCost) + Number(product.otherCost)) *
            d.quantity;
      const totalCost = Math.round((mpCost + baseExtra + d.batchExtraCost) * 100) / 100;
      const batchUnitCost = Math.round((totalCost / d.quantity) * 100) / 100;

      // Calcul du PMP réel sur le produit fini
      const currentPfStock = product.stocks.reduce((s, st) => s + st.quantityAvailable, 0);
      const newPmpCost = computeWeightedAverageCost(
        currentPfStock,
        Number(product.costPrice),
        d.quantity,
        batchUnitCost
      );

      const run = await tx.productionRun.create({
        data: {
          workspaceId: session.workspaceId,
          productId: product.id,
          orderId: d.orderId || null,
          quantity: d.quantity,
          mpCost: Math.round(mpCost * 100) / 100,
          extraCost: Math.round(baseExtra * 100) / 100,
          batchExtraCost: d.batchExtraCost,
          wasteCost: d.wasteCost,
          unitCost: batchUnitCost,
          totalCost,
          note: d.note || null,
        },
      });

      for (const c of toConsume) {
        await tx.rawMaterial.update({
          where: { id: c.mpId },
          data: { stock: Math.round((c.oldStock - c.baseQty) * 1000) / 1000 },
        });
        await tx.rawMaterialMovement.create({
          data: {
            workspaceId: session.workspaceId,
            rawMaterialId: c.mpId,
            productionRunId: run.id,
            userId: session.sub,
            type: "OUT",
            quantity: c.baseQty,
            unitCost: c.unitCost,
            reason: "Consommation MP",
            note: `Production ${d.quantity}× ${product.name}`,
          },
        });
      }

      // Entrée produit fini en stock + mise à jour du PMP
      await applyWarehouseStockMovement(tx, {
        workspaceId: session.workspaceId,
        warehouseId: wh.id,
        productId: product.id,
        type: "IN",
        quantity: d.quantity,
        userId: session.sub,
        reason: "Entrée produit fini (Production)",
        note: `Lot +${d.quantity} (Coût lot ${batchUnitCost} DA/u, PMP ${newPmpCost} DA/u)`,
      });

      await tx.product.update({
        where: { id: product.id },
        data: { costPrice: newPmpCost },
      });

      // Chutes & pertes du lot -> Dépense automatique en Finance
      if (d.wasteCost > 0) {
        await tx.codLedgerEntry.create({
          data: {
            workspaceId: session.workspaceId,
            orderId: d.orderId || null,
            type: "EXPENSE",
            direction: "DEBIT",
            category: "Chutes & Pertes (Production)",
            account: "Stock / Perte",
            reference: product.sku,
            amount: d.wasteCost,
            cogs: 0,
            entryDate: new Date(),
            note: `Chutes/pertes lot ${d.quantity}× ${product.name}${d.note ? ` — ${d.note}` : ""}`,
          },
        });
      }

      return { sku: product.sku, newPmpCost };
    });

    revalidateProductionViews();
    return {
      ok: true,
      message: `Production enregistrée : +${d.quantity}× ${out.sku} (PMP ${out.newPmpCost.toLocaleString("fr-DZ")} DA/u).`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur lors de la production.",
    };
  }
}
