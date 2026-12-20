"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isPrismaForeignKeyError, type ActionResult } from "@/lib/types/stock";

const partySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "La raison sociale / le nom doit contenir au moins 2 caractères.")
    .max(150, "Nom trop long (150 caractères max)."),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  email: z
    .string()
    .trim()
    .email("Adresse email invalide.")
    .max(120)
    .optional()
    .or(z.literal("")),
  address: z.string().trim().max(300).optional().or(z.literal("")),
  rc: z.string().trim().max(60).optional().or(z.literal("")),
  nif: z.string().trim().max(60).optional().or(z.literal("")),
  nis: z.string().trim().max(60).optional().or(z.literal("")),
  ai: z.string().trim().max(60).optional().or(z.literal("")),
});

function revalidatePartyPaths() {
  revalidatePath("/");
  revalidatePath("/clients");
  revalidatePath("/fournisseurs");
  revalidatePath("/documents");
  revalidatePath("/mouvements");
}

export async function createClient(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  const parsed = partySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données client invalides.",
    };
  }

  try {
    const client = await prisma.client.create({
      data: {
        name: parsed.data.name,
        phone: parsed.data.phone ?? "",
        email: parsed.data.email ?? "",
        address: parsed.data.address ?? "",
        rc: parsed.data.rc ?? "",
        nif: parsed.data.nif ?? "",
        nis: parsed.data.nis ?? "",
        ai: parsed.data.ai ?? "",
      },
    });
    revalidatePartyPaths();
    return { ok: true, data: { id: client.id }, message: "Client créé." };
  } catch (error) {
    console.error("[createClient]", error);
    return { ok: false, error: "Erreur lors de la création du client." };
  }
}

export async function updateClient(
  id: string,
  input: unknown
): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  const parsed = partySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données client invalides.",
    };
  }

  try {
    await prisma.client.update({
      where: { id },
      data: {
        name: parsed.data.name,
        phone: parsed.data.phone ?? "",
        email: parsed.data.email ?? "",
        address: parsed.data.address ?? "",
        rc: parsed.data.rc ?? "",
        nif: parsed.data.nif ?? "",
        nis: parsed.data.nis ?? "",
        ai: parsed.data.ai ?? "",
      },
    });
    revalidatePartyPaths();
    revalidatePath(`/clients/${id}`);
    return { ok: true, message: "Client mis à jour." };
  } catch (error) {
    console.error("[updateClient]", error);
    return { ok: false, error: "Impossible de modifier ce client." };
  }
}

export async function deleteClient(id: string): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  try {
    await prisma.client.delete({ where: { id } });
    revalidatePartyPaths();
    return { ok: true, message: "Client supprimé." };
  } catch (error) {
    if (isPrismaForeignKeyError(error)) {
      return {
        ok: false,
        error:
          "Suppression impossible : ce client possède déjà des BL ou factures.",
      };
    }
    console.error("[deleteClient]", error);
    return { ok: false, error: "Impossible de supprimer ce client." };
  }
}

export async function createSupplier(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  const parsed = partySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données fournisseur invalides.",
    };
  }

  try {
    const supplier = await prisma.supplier.create({
      data: {
        name: parsed.data.name,
        phone: parsed.data.phone ?? "",
        email: parsed.data.email ?? "",
        address: parsed.data.address ?? "",
        rc: parsed.data.rc ?? "",
        nif: parsed.data.nif ?? "",
        nis: parsed.data.nis ?? "",
        ai: parsed.data.ai ?? "",
      },
    });
    revalidatePartyPaths();
    return {
      ok: true,
      data: { id: supplier.id },
      message: "Fournisseur créé.",
    };
  } catch (error) {
    console.error("[createSupplier]", error);
    return { ok: false, error: "Erreur lors de la création du fournisseur." };
  }
}

export async function updateSupplier(
  id: string,
  input: unknown
): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  const parsed = partySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données fournisseur invalides.",
    };
  }

  try {
    await prisma.supplier.update({
      where: { id },
      data: {
        name: parsed.data.name,
        phone: parsed.data.phone ?? "",
        email: parsed.data.email ?? "",
        address: parsed.data.address ?? "",
        rc: parsed.data.rc ?? "",
        nif: parsed.data.nif ?? "",
        nis: parsed.data.nis ?? "",
        ai: parsed.data.ai ?? "",
      },
    });
    revalidatePartyPaths();
    return { ok: true, message: "Fournisseur mis à jour." };
  } catch (error) {
    console.error("[updateSupplier]", error);
    return { ok: false, error: "Impossible de modifier ce fournisseur." };
  }
}

export async function deleteSupplier(id: string): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  try {
    await prisma.supplier.delete({ where: { id } });
    revalidatePartyPaths();
    return { ok: true, message: "Fournisseur supprimé." };
  } catch (error) {
    console.error("[deleteSupplier]", error);
    return { ok: false, error: "Impossible de supprimer ce fournisseur." };
  }
}
