"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { checkRole, requireSession } from "@/lib/auth";
import type { ActionResult } from "@/lib/types/cod";

const updateWorkspaceSettingsSchema = z.object({
  storeName: z.string().trim().min(1, "Le nom de l'entreprise est obligatoire.").max(150),
  phone: z.string().trim().max(40).default(""),
  email: z.string().trim().max(150).default(""),
  address: z.string().trim().max(300).default(""),
  rc: z.string().trim().max(80).default(""),
  nif: z.string().trim().max(80).default(""),
  nis: z.string().trim().max(80).default(""),
  ai: z.string().trim().max(80).default(""),
  logoDataUrl: z.string().max(2_000_000).optional(),
  vatRate: z.coerce.number().min(0).max(100),
  defaultShippingFee: z.coerce.number().min(0).max(100_000),
  requireSupplierOnPurchase: z.boolean().optional(),
  requireClientOnSale: z.boolean().optional(),
  showFiscalFields: z.boolean().optional(),
  profitMode: z.enum(["REAL", "CASH"]).optional(),
  enableClientsModule: z.boolean().optional(),
  enableSuppliersModule: z.boolean().optional(),
  enablePersonnelModule: z.boolean().optional(),
  enableProductionModule: z.boolean().optional(),
});

export interface UpdateWorkspaceSettingsInput {
  storeName: string;
  phone: string;
  email: string;
  address: string;
  rc: string;
  nif: string;
  nis: string;
  ai: string;
  logoDataUrl?: string;
  vatRate: number;
  defaultShippingFee: number;
  requireSupplierOnPurchase?: boolean;
  requireClientOnSale?: boolean;
  showFiscalFields?: boolean;
  profitMode?: "REAL" | "CASH";
  enableClientsModule?: boolean;
  enableSuppliersModule?: boolean;
  enablePersonnelModule?: boolean;
  enableProductionModule?: boolean;
}

export async function updateWorkspaceSettings(
  input: UpdateWorkspaceSettingsInput
): Promise<ActionResult> {
  const session = await requireSession();
  const denied = checkRole(
    session,
    ["OWNER", "ADMIN"],
    "Seuls le propriétaire et l'administrateur peuvent modifier les paramètres."
  );
  if (denied) return denied;

  const parsed = updateWorkspaceSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Paramètres invalides.",
    };
  }
  const data = parsed.data;

  try {
    await prisma.workspace.update({
      where: { id: session.workspaceId },
      data: {
        storeName: data.storeName,
        phone: data.phone,
        email: data.email,
        address: data.address,
        rc: data.rc,
        nif: data.nif,
        nis: data.nis,
        ai: data.ai,
        logoDataUrl: data.logoDataUrl ?? "",
        vatRate: data.vatRate,
        defaultShippingFee: data.defaultShippingFee,
        ...(data.requireSupplierOnPurchase !== undefined && {
          requireSupplierOnPurchase: data.requireSupplierOnPurchase,
        }),
        ...(data.requireClientOnSale !== undefined && {
          requireClientOnSale: data.requireClientOnSale,
        }),
        ...(data.showFiscalFields !== undefined && {
          showFiscalFields: data.showFiscalFields,
        }),
        ...(data.profitMode !== undefined && {
          profitMode: data.profitMode,
        }),
        ...(data.enableClientsModule !== undefined && {
          enableClientsModule: data.enableClientsModule,
        }),
        ...(data.enableSuppliersModule !== undefined && {
          enableSuppliersModule: data.enableSuppliersModule,
        }),
        ...(data.enablePersonnelModule !== undefined && {
          enablePersonnelModule: data.enablePersonnelModule,
        }),
        ...(data.enableProductionModule !== undefined && {
          enableProductionModule: data.enableProductionModule,
        }),
      },
    });

    revalidatePath("/", "layout");
    revalidatePath("/parametres");
    revalidatePath("/commandes");
    revalidatePath("/finance");
    revalidatePath("/produits-finis");
    revalidatePath("/stock");
    revalidatePath("/achats");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur lors de l'enregistrement.",
    };
  }
}
