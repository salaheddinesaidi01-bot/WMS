"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { checkRole, requireSession } from "@/lib/auth";
import type { ActionResult } from "@/lib/types/cod";

const createCustomerSchema = z.object({
  name: z.string().trim().min(1, "Le nom du client est obligatoire.").max(150),
  phone: z.string().trim().min(1, "Le téléphone du client est obligatoire.").max(40),
  wilayaCode: z.string().trim().max(10).optional(),
  wilayaName: z.string().trim().max(80).optional(),
  commune: z.string().trim().max(100).optional(),
  address: z.string().trim().max(300).optional(),
  rc: z.string().trim().max(80).optional(),
  nif: z.string().trim().max(80).optional(),
  nis: z.string().trim().max(80).optional(),
  ai: z.string().trim().max(80).optional(),
});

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
    const denied = checkRole(session, ["OWNER", "ADMIN", "CONFIRMATRICE"]);
    if (denied) return denied;

    const parsed = createCustomerSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Données client invalides.",
      };
    }
    const data = parsed.data;

    const customer = await prisma.customer.create({
      data: {
        workspaceId: session.workspaceId,
        name: data.name,
        phone: data.phone,
        wilayaCode: data.wilayaCode || "16",
        wilayaName: data.wilayaName || "Alger",
        commune: data.commune || "",
        address: data.address || "",
        rc: data.rc || "",
        nif: data.nif || "",
        nis: data.nis || "",
        ai: data.ai || "",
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
