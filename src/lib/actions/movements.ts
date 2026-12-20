"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { applyStockMovement, StockIntegrityError } from "@/lib/stock";
import type { ActionResult } from "@/lib/types/stock";

const movementSchema = z
  .object({
    productId: z.string().min(1, "Veuillez sélectionner un produit."),
    type: z.enum(["IN", "OUT", "ADJUSTMENT"]),
    adjustmentMode: z.enum(["delta", "counted"]).optional().default("delta"),
    quantity: z.coerce.number({ invalid_type_error: "Quantité invalide." }),
    supplierId: z.string().trim().optional().or(z.literal("")),
    note: z
      .string()
      .trim()
      .max(300, "Note trop longue (300 caractères max).")
      .optional()
      .or(z.literal("")),
  })
  .superRefine((val, ctx) => {
    if (val.type === "IN" || val.type === "OUT") {
      if (val.quantity <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["quantity"],
          message: "La quantité doit être strictement positive.",
        });
      }
    } else if (val.adjustmentMode === "counted") {
      if (val.quantity < 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["quantity"],
          message: "Le stock réel compté ne peut pas être négatif.",
        });
      }
    } else if (val.quantity === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["quantity"],
        message: "L'écart d'ajustement doit être différent de zéro.",
      });
    }
  });

export async function createStockMovement(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  const parsed = movementSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données de mouvement invalides.",
    };
  }

  const data = parsed.data;

  try {
    const result = await prisma.$transaction(async (tx) => {
      return applyStockMovement(tx, {
        productId: data.productId,
        type: data.type,
        quantity: data.quantity,
        countedQuantity:
          data.type === "ADJUSTMENT" && data.adjustmentMode === "counted"
            ? data.quantity
            : undefined,
        supplierId: data.type === "IN" ? data.supplierId || null : null,
        note: data.note || null,
        allowNegative: false,
      });
    });

    revalidatePath("/", "layout");
    revalidatePath("/");
    revalidatePath("/produits");
    revalidatePath("/mouvements");

    return {
      ok: true,
      data: { id: result.movement.id },
      message: "Mouvement de stock enregistré.",
    };
  } catch (error) {
    if (error instanceof StockIntegrityError) {
      return { ok: false, error: error.message };
    }
    console.error("[createStockMovement]", error);
    return {
      ok: false,
      error: "Erreur lors de l'enregistrement du mouvement.",
    };
  }
}
