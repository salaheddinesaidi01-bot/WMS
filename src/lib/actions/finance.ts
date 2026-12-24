"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import type { ActionResult } from "@/lib/types/cod";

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
  const amount = Number(input.amount);

  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: "Le montant doit être strictement positif." };
  }
  if (!input.category.trim()) {
    return { ok: false, error: "La catégorie est obligatoire." };
  }

  const parsedDate = input.entryDate ? new Date(input.entryDate) : new Date();
  if (Number.isNaN(parsedDate.getTime())) {
    return { ok: false, error: "Date invalide." };
  }

  const prefix = input.kind === "CHARGE" ? "CHG" : "DEP";
  const ref = `${prefix}-${Date.now().toString().slice(-5)}`;

  try {
    const created = await prisma.$transaction(async (tx) => {
      const entry = await tx.codLedgerEntry.create({
        data: {
          workspaceId: session.workspaceId,
          type: input.kind,
          direction: "DEBIT",
          category: input.category.trim(),
          account: input.account.trim() || "Espèces",
          reference: ref,
          amount,
          cogs: 0,
          entryDate: parsedDate,
          note: input.note?.trim() || null,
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
            kind: input.kind,
            category: input.category,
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

  try {
    await prisma.$transaction(async (tx) => {
      const entry = await tx.codLedgerEntry.findFirst({
        where: { id: entryId, workspaceId: session.workspaceId },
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
