"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import type { ActionResult } from "@/lib/types/cod";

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
}

export async function updateWorkspaceSettings(
  input: UpdateWorkspaceSettingsInput
): Promise<ActionResult> {
  const session = await requireSession();
  const storeName = input.storeName.trim();
  if (!storeName) {
    return { ok: false, error: "Le nom de l'entreprise est obligatoire." };
  }

  try {
    await prisma.workspace.update({
      where: { id: session.workspaceId },
      data: {
        storeName,
        phone: input.phone.trim(),
        email: input.email.trim(),
        address: input.address.trim(),
        rc: input.rc.trim(),
        nif: input.nif.trim(),
        nis: input.nis.trim(),
        ai: input.ai.trim(),
        logoDataUrl: input.logoDataUrl ?? "",
        vatRate: Math.max(0, Math.min(100, Number(input.vatRate) || 0)),
        defaultShippingFee: Math.max(0, Number(input.defaultShippingFee) || 0),
        ...(input.requireSupplierOnPurchase !== undefined && {
          requireSupplierOnPurchase: input.requireSupplierOnPurchase,
        }),
        ...(input.requireClientOnSale !== undefined && {
          requireClientOnSale: input.requireClientOnSale,
        }),
        ...(input.showFiscalFields !== undefined && {
          showFiscalFields: input.showFiscalFields,
        }),
        ...(input.profitMode !== undefined && {
          profitMode: input.profitMode,
        }),
        ...(input.enableClientsModule !== undefined && {
          enableClientsModule: input.enableClientsModule,
        }),
        ...(input.enableSuppliersModule !== undefined && {
          enableSuppliersModule: input.enableSuppliersModule,
        }),
        ...(input.enablePersonnelModule !== undefined && {
          enablePersonnelModule: input.enablePersonnelModule,
        }),
      },
    });

    revalidatePath("/", "layout");
    revalidatePath("/parametres");
    revalidatePath("/commandes");
    revalidatePath("/finance");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur lors de l'enregistrement.",
    };
  }
}
