"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { checkRole, getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { applyWarehouseStockMovement, CodStockError } from "@/lib/cod-stock";
import { isLossOrScrapReason } from "@/lib/production-units";
import type { ActionResult } from "@/lib/types/cod";

function revalidateStockViews() {
  revalidatePath("/", "layout");
  revalidatePath("/");
  revalidatePath("/stock");
  revalidatePath("/commandes");
}

const productSchema = z.object({
  sku: z.string().trim().max(50).optional().default(""),
  name: z.string().trim().min(2, "Nom du produit obligatoire.").max(150),
  category: z.string().trim().min(1).max(80).default("Général"),
  costPrice: z.coerce.number().min(0, "Coût d'achat invalide."),
  salePrice: z.coerce.number().min(0, "Prix de vente invalide."),
  alertLevel: z.coerce.number().int().min(0, "Seuil d'alerte invalide."),
  initialStock: z.coerce.number().int().min(0).default(0),
  warehouseId: z.string().optional(),
});

export async function createCodProduct(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };
  const denied = checkRole(session, ["OWNER", "ADMIN", "PREPARATEUR"]);
  if (denied) return denied;

  const parsed = productSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données invalides.",
    };
  }

  const d = parsed.data;
  try {
    const created = await prisma.$transaction(async (tx) => {
      let finalSku = d.sku.trim().toUpperCase();
      if (!finalSku) {
        const existing = await tx.product.findMany({
          where: { workspaceId: session.workspaceId, sku: { startsWith: "PR" } },
          select: { sku: true },
        });
        let maxNum = 0;
        for (const item of existing) {
          const m = /^PR(\d+)$/i.exec(item.sku);
          if (m?.[1]) {
            maxNum = Math.max(maxNum, Number(m[1]));
          }
        }
        finalSku = `PR${String(maxNum + 1).padStart(2, "0")}`;
      }

      const product = await tx.product.create({
        data: {
          workspaceId: session.workspaceId,
          sku: finalSku,
          name: d.name,
          category: d.category,
          costPrice: d.costPrice,
          salePrice: d.salePrice,
          alertLevel: d.alertLevel,
        },
      });

      const targetWh =
        d.warehouseId ||
        (
          await tx.warehouse.findFirst({
            where: { workspaceId: session.workspaceId },
            orderBy: { isDefault: "desc" },
            select: { id: true },
          })
        )?.id;

      if (targetWh && d.initialStock > 0) {
        await applyWarehouseStockMovement(tx, {
          workspaceId: session.workspaceId,
          warehouseId: targetWh,
          productId: product.id,
          type: "IN",
          quantity: d.initialStock,
          userId: session.sub,
          note: "Stock initial à la création",
        });
      }

      return product;
    });

    revalidateStockViews();
    return { ok: true, data: { id: created.id }, message: "Produit créé." };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return { ok: false, error: "Ce SKU existe déjà dans votre boutique." };
    }
    if (error instanceof CodStockError) {
      return { ok: false, error: error.message };
    }
    console.error("[createCodProduct]", error);
    return { ok: false, error: "Erreur lors de la création du produit." };
  }
}

export async function updateCodProduct(
  id: string,
  input: unknown
): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };
  const denied = checkRole(session, ["OWNER", "ADMIN", "PREPARATEUR"]);
  if (denied) return denied;

  const parsed = productSchema.omit({ initialStock: true, warehouseId: true }).safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données invalides.",
    };
  }

  const d = parsed.data;
  try {
    await prisma.product.updateMany({
      where: { id, workspaceId: session.workspaceId },
      data: {
        sku: d.sku.toUpperCase(),
        name: d.name,
        category: d.category,
        costPrice: d.costPrice,
        salePrice: d.salePrice,
        alertLevel: d.alertLevel,
      },
    });
    revalidateStockViews();
    return { ok: true, message: "Produit mis à jour." };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return { ok: false, error: "Ce SKU est déjà utilisé." };
    }
    console.error("[updateCodProduct]", error);
    return { ok: false, error: "Impossible de modifier ce produit." };
  }
}

export async function deleteCodProduct(id: string): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };
  const denied = checkRole(
    session,
    ["OWNER", "ADMIN"],
    "Accès refusé : suppression de produit réservée à l'administrateur."
  );
  if (denied) return denied;

  try {
    await prisma.product.deleteMany({
      where: { id, workspaceId: session.workspaceId },
    });
    revalidateStockViews();
    return { ok: true, message: "Produit supprimé." };
  } catch {
    return {
      ok: false,
      error:
        "Suppression impossible : ce produit est déjà utilisé dans des commandes ou mouvements.",
    };
  }
}

const manualMovementSchema = z.object({
  warehouseId: z.string().min(1, "Sélectionnez un entrepôt."),
  productId: z.string().min(1, "Sélectionnez un produit."),
  type: z.enum(["IN", "OUT", "ADJUSTMENT"]),
  quantity: z.coerce.number().int("La quantité doit être un entier."),
  reason: z.string().trim().min(2, "Le motif est obligatoire (ex: Casse, Erreur, Perte...).").max(100),
  note: z.string().trim().max(300).optional().or(z.literal("")),
});

export async function createManualStockMovement(
  input: unknown
): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };
  const denied = checkRole(session, ["OWNER", "ADMIN", "PREPARATEUR"]);
  if (denied) return denied;

  const parsed = manualMovementSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données invalides.",
    };
  }

  const d = parsed.data;
  try {
    let loggedLossAmount = 0;
    await prisma.$transaction(async (tx) => {
      await applyWarehouseStockMovement(tx, {
        workspaceId: session.workspaceId,
        warehouseId: d.warehouseId,
        productId: d.productId,
        type: d.type,
        quantity: d.quantity,
        userId: session.sub,
        reason: d.reason,
        note: d.note || d.reason,
      });

      if (d.type === "OUT" && isLossOrScrapReason(d.reason)) {
        const prod = await tx.product.findFirst({
          where: { id: d.productId, workspaceId: session.workspaceId },
          select: { sku: true, name: true, costPrice: true },
        });
        if (prod) {
          const lossAmt = Math.round(Math.abs(d.quantity) * Number(prod.costPrice) * 100) / 100;
          if (lossAmt > 0) {
            loggedLossAmount = lossAmt;
            await tx.codLedgerEntry.create({
              data: {
                workspaceId: session.workspaceId,
                type: "EXPENSE",
                direction: "DEBIT",
                category: "Chutes & Pertes (Stock)",
                account: "Stock / Perte",
                reference: prod.sku,
                amount: lossAmt,
                cogs: 0,
                entryDate: new Date(),
                note: `${d.reason} : ${Math.abs(d.quantity)}× ${prod.name}${d.note ? ` — ${d.note}` : ""}`,
              },
            });
          }
        }
      }
    });

    revalidateStockViews();
    revalidatePath("/finance");
    return {
      ok: true,
      message:
        loggedLossAmount > 0
          ? `Sortie enregistrée et comptabilisée en Dépense (${loggedLossAmount.toLocaleString("fr-DZ")} DA).`
          : "Mouvement de stock enregistré.",
    };
  } catch (error) {
    if (error instanceof CodStockError) {
      return { ok: false, error: error.message };
    }
    console.error("[createManualStockMovement]", error);
    return { ok: false, error: "Erreur lors de l'enregistrement." };
  }
}

const warehouseSchema = z.object({
  name: z.string().trim().min(2, "Nom d'entrepôt requis.").max(80),
  wilaya: z.string().trim().min(2, "Wilaya requise.").max(60),
});

export async function createWarehouse(
  input: unknown
): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };
  const denied = checkRole(session, ["OWNER", "ADMIN", "PREPARATEUR"]);
  if (denied) return denied;

  const parsed = warehouseSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données invalides.",
    };
  }

  try {
    await prisma.warehouse.create({
      data: {
        workspaceId: session.workspaceId,
        name: parsed.data.name,
        wilaya: parsed.data.wilaya,
      },
    });
    revalidateStockViews();
    return { ok: true, message: "Entrepôt ajouté." };
  } catch {
    return { ok: false, error: "Un entrepôt porte déjà ce nom." };
  }
}
