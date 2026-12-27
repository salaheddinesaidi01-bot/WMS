"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import type { ActionResult } from "@/lib/types/cod";

export async function createCustomer(input: {
  name: string;
  phone: string;
  wilayaCode?: string;
  wilayaName?: string;
  commune?: string;
  address?: string;
  rc?: string;
  nif?: string;
  nis?: string;
  ai?: string;
}): Promise<ActionResult<{ id: string; name: string }>> {
  try {
    const session = await requireSession();
    const name = input.name.trim();
    const phone = input.phone.trim();
    if (!name) return { ok: false, error: "Le nom du client est obligatoire." };
    if (!phone) return { ok: false, error: "Le téléphone du client est obligatoire." };

    const customer = await prisma.customer.create({
      data: {
        workspaceId: session.workspaceId,
        name,
        phone,
        wilayaCode: input.wilayaCode?.trim() || "16",
        wilayaName: input.wilayaName?.trim() || "Alger",
        commune: input.commune?.trim() || "",
        address: input.address?.trim() || "",
        rc: input.rc?.trim() || "",
        nif: input.nif?.trim() || "",
        nis: input.nis?.trim() || "",
        ai: input.ai?.trim() || "",
      },
      select: { id: true, name: true },
    });

    revalidatePath("/clients");
    revalidatePath("/commandes");
    return { ok: true, data: customer };
  } catch (err) {
    console.error("[createCustomer]", err);
    return {
      ok: false,
      error: "Impossible de créer ce client (numéro de téléphone peut-être déjà enregistré).",
    };
  }
}
