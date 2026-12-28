"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { checkRole, requireSession } from "@/lib/auth";
import type { ActionResult } from "@/lib/types/cod";

const createFinanceEntrySchema = z.object({
  kind: z.enum(["EXPENSE", "CHARGE"]),
  category: z.string().trim().min(1, "La catégorie est obligatoire.").max(100),
  account: z.string().trim().max(80).default("Espèces"),
  amount: z.coerce.number().finite().positive("Le montant doit être strictement positif."),
  entryDate: z.string().optional(),
  note: z.string().trim().max(400).nullable().optional(),
});

const deleteFinanceEntrySchema = z.string().trim().min(1, "Identifiant requis.");

export interface CreateFinanceEntryInput {
  kind: "EXPENSE" | "CHARGE";
  category: string;
  account: string;
  amount: number;
  entryDate?: string;
  note?: string | null;
}

export async function createFinanceEntry(
  input: CreateFinanceEntryInput
): Promise<ActionResult<{ id: string }>> {
  const session = await requireSession();
  const denied = checkRole(
    session,
    ["OWNER", "ADMIN"],
    "Accès refusé : gestion financière réservée à l'administrateur."
  );
  if (denied) return denied;

  const parsed = createFinanceEntrySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données financières invalides.",
    };
  }
  const { kind, category, account, amount, entryDate, note } = parsed.data;

  const parsedDate = entryDate ? new Date(entryDate) : new Date();
  if (Number.isNaN(parsedDate.getTime())) {
    return { ok: false, error: "Date invalide." };
  }

  const prefix = kind === "CHARGE" ? "CHG" : "DEP";
  const ref = `${prefix}-${Date.now().toString().slice(-5)}`;

  try {
    const created = await prisma.$transaction(async (tx) => {
      const entry = await tx.codLedgerEntry.create({
        data: {
          workspaceId: session.workspaceId,
          type: kind,
          direction: "DEBIT",
          category,
          account: account || "Espèces",
          reference: ref,
          amount,
          cogs: 0,
          entryDate: parsedDate,
          note: note || null,
        },
        select: { id: true },
      });

      await tx.auditLog.create({
        data: {
          workspaceId: session.workspaceId,
          userId: session.sub,
          action: "FINANCE_ENTRY_CREATED",
          entityType: "CodLedgerEntry",
          entityId: entry.id,
          afterData: {
            kind,
            category,
            amount,
            reference: ref,
          },
        },
      });

      return entry;
    });

    revalidatePath("/finance");
    revalidatePath("/");
    return { ok: true, data: created };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erreur lors de l'enregistrement.",
    };
  }
}

export async function deleteFinanceEntry(entryId: string): Promise<ActionResult> {
  const session = await requireSession();
  const denied = checkRole(
    session,
    ["OWNER", "ADMIN"],
    "Accès refusé : suppression financière réservée à l'administrateur."
  );
  if (denied) return denied;

  const parsedId = deleteFinanceEntrySchema.safeParse(entryId);
  if (!parsedId.success) {
    return { ok: false, error: "Écriture invalide." };
  }

  try {
    await prisma.$transaction(async (tx) => {
      const entry = await tx.codLedgerEntry.findFirst({
        where: { id: parsedId.data, workspaceId: session.workspaceId },
      });
      if (!entry) {
        throw new Error("Écriture introuvable.");
      }
      if (entry.orderId && entry.type === "SALE") {
        throw new Error(
          "Impossible de supprimer une vente liée à une commande livrée. Passez la commande en Retour ou Annulée."
        );
      }

      await tx.codLedgerEntry.delete({ where: { id: entry.id } });
      await tx.auditLog.create({
        data: {
          workspaceId: session.workspaceId,
          userId: session.sub,
          action: "FINANCE_ENTRY_DELETED",
          entityType: "CodLedgerEntry",
          entityId: entry.id,
          beforeData: {
            type: entry.type,
            category: entry.category,
            amount: Number(entry.amount),
          },
        },
      });
    });

    revalidatePath("/finance");
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Suppression impossible.",
    };
  }
}
