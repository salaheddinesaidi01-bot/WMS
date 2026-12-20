"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { applyStockMovement, StockIntegrityError } from "@/lib/stock";
import {
  isPrismaForeignKeyError,
  isPrismaUniqueError,
  type ActionResult,
} from "@/lib/types/stock";

function revalidateStockPaths() {
  revalidatePath("/", "layout");
  revalidatePath("/");
  revalidatePath("/produits");
  revalidatePath("/mouvements");
}

const categorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Le nom de la catégorie doit contenir au moins 2 caractères.")
    .max(80, "Le nom est trop long (80 caractères max)."),
  description: z
    .string()
    .trim()
    .max(250, "Description trop longue (250 caractères max).")
    .optional()
    .or(z.literal("")),
});

export async function createCategory(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  const parsed = categorySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données invalides.",
    };
  }

  try {
    const category = await prisma.category.create({
      data: {
        name: parsed.data.name,
        description: parsed.data.description || null,
      },
    });
    revalidateStockPaths();
    return {
      ok: true,
      data: { id: category.id },
      message: "Catégorie créée avec succès.",
    };
  } catch (error) {
    if (isPrismaUniqueError(error)) {
      return { ok: false, error: "Une catégorie porte déjà ce nom." };
    }
    console.error("[createCategory]", error);
    return { ok: false, error: "Erreur lors de la création de la catégorie." };
  }
}

export async function updateCategory(
  id: string,
  input: unknown
): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  const parsed = categorySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données invalides.",
    };
  }

  try {
    await prisma.category.update({
      where: { id },
      data: {
        name: parsed.data.name,
        description: parsed.data.description || null,
      },
    });
    revalidateStockPaths();
    return { ok: true, message: "Catégorie mise à jour." };
  } catch (error) {
    if (isPrismaUniqueError(error)) {
      return { ok: false, error: "Une catégorie porte déjà ce nom." };
    }
    console.error("[updateCategory]", error);
    return { ok: false, error: "Impossible de modifier cette catégorie." };
  }
}

export async function deleteCategory(id: string): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  try {
    await prisma.category.delete({ where: { id } });
    revalidateStockPaths();
    return { ok: true, message: "Catégorie supprimée." };
  } catch (error) {
    console.error("[deleteCategory]", error);
    return { ok: false, error: "Impossible de supprimer cette catégorie." };
  }
}

const baseProductSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(1, "La référence (SKU) est obligatoire.")
    .max(50, "SKU trop long (50 caractères max)."),
  name: z
    .string()
    .trim()
    .min(2, "Le nom du produit doit contenir au moins 2 caractères.")
    .max(150, "Nom trop long (150 caractères max)."),
  description: z
    .string()
    .trim()
    .max(500, "Description trop longue.")
    .optional()
    .or(z.literal("")),
  unit: z
    .string()
    .trim()
    .min(1, "L'unité est obligatoire.")
    .max(30, "Unité trop longue."),
  purchasePrice: z.coerce
    .number({ invalid_type_error: "Prix d'achat invalide." })
    .min(0, "Le prix d'achat ne peut pas être négatif."),
  salePrice: z.coerce
    .number({ invalid_type_error: "Prix de vente invalide." })
    .min(0, "Le prix de vente ne peut pas être négatif."),
  alertLevel: z.coerce
    .number({ invalid_type_error: "Seuil d'alerte invalide." })
    .min(0, "Le seuil d'alerte ne peut pas être négatif."),
  categoryId: z.string().trim().optional().or(z.literal("")),
});

const createProductSchema = baseProductSchema.extend({
  initialQuantity: z.coerce
    .number({ invalid_type_error: "Stock initial invalide." })
    .min(0, "Le stock initial ne peut pas être négatif.")
    .default(0),
});

export async function createProduct(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  const parsed = createProductSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données produit invalides.",
    };
  }

  const data = parsed.data;

  try {
    const product = await prisma.$transaction(async (tx) => {
      // Le produit démarre toujours à 0 ; le stock initial crée un StockMovement IN.
      const created = await tx.product.create({
        data: {
          sku: data.sku.toUpperCase(),
          name: data.name,
          description: data.description || null,
          unit: data.unit,
          purchasePrice: data.purchasePrice,
          salePrice: data.salePrice,
          quantity: 0,
          alertLevel: data.alertLevel,
          categoryId: data.categoryId || null,
        },
      });

      if (data.initialQuantity > 0) {
        await applyStockMovement(tx, {
          productId: created.id,
          type: "IN",
          quantity: data.initialQuantity,
          note: "Stock initial à la création du produit",
        });
      }

      return created;
    });

    revalidateStockPaths();
    return {
      ok: true,
      data: { id: product.id },
      message: "Produit créé avec succès.",
    };
  } catch (error) {
    if (isPrismaUniqueError(error)) {
      return { ok: false, error: "Cette référence SKU existe déjà." };
    }
    if (error instanceof StockIntegrityError) {
      return { ok: false, error: error.message };
    }
    console.error("[createProduct]", error);
    return { ok: false, error: "Erreur lors de la création du produit." };
  }
}

export async function updateProduct(
  id: string,
  input: unknown
): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  const parsed = baseProductSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données produit invalides.",
    };
  }

  const data = parsed.data;

  try {
    // Règle métier : ne modifie JAMAIS `quantity` ici.
    await prisma.product.update({
      where: { id },
      data: {
        sku: data.sku.toUpperCase(),
        name: data.name,
        description: data.description || null,
        unit: data.unit,
        purchasePrice: data.purchasePrice,
        salePrice: data.salePrice,
        alertLevel: data.alertLevel,
        categoryId: data.categoryId || null,
      },
    });

    revalidateStockPaths();
    return { ok: true, message: "Produit mis à jour." };
  } catch (error) {
    if (isPrismaUniqueError(error)) {
      return { ok: false, error: "Cette référence SKU existe déjà." };
    }
    console.error("[updateProduct]", error);
    return { ok: false, error: "Impossible de modifier ce produit." };
  }
}

export async function deleteProduct(id: string): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  try {
    await prisma.product.delete({ where: { id } });
    revalidateStockPaths();
    return { ok: true, message: "Produit supprimé." };
  } catch (error) {
    if (isPrismaForeignKeyError(error)) {
      return {
        ok: false,
        error:
          "Suppression impossible : ce produit est déjà référencé dans des mouvements ou documents.",
      };
    }
    console.error("[deleteProduct]", error);
    return { ok: false, error: "Impossible de supprimer ce produit." };
  }
}
