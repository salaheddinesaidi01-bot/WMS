"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { applyStockMovement, StockIntegrityError } from "@/lib/stock";
import {
  computeDocumentTotals,
  DocumentWorkflowError,
  generateDocumentNumber,
  lockDocumentRow,
  recalculateDocumentPayments,
} from "@/lib/documents";
import { isPrismaUniqueError, type ActionResult } from "@/lib/types/stock";

function revalidateErpPaths(documentId?: string, clientId?: string) {
  revalidatePath("/", "layout");
  revalidatePath("/");
  revalidatePath("/produits");
  revalidatePath("/mouvements");
  revalidatePath("/clients");
  revalidatePath("/documents");
  if (documentId) revalidatePath(`/documents/${documentId}`);
  if (clientId) revalidatePath(`/clients/${clientId}`);
}

const documentLineSchema = z.object({
  productId: z.string().min(1, "Sélectionnez un produit pour chaque ligne."),
  designation: z.string().trim().min(1, "La désignation est obligatoire."),
  quantity: z.coerce
    .number({ invalid_type_error: "Quantité invalide." })
    .positive("La quantité doit être supérieure à 0."),
  unitPrice: z.coerce
    .number({ invalid_type_error: "Prix unitaire invalide." })
    .min(0, "Le prix unitaire ne peut pas être négatif."),
});

const documentDraftSchema = z.object({
  type: z.enum(["BL", "INVOICE"]),
  clientId: z.string().min(1, "Veuillez sélectionner un client."),
  date: z.string().min(1, "La date du document est obligatoire."),
  vatRate: z.coerce
    .number({ invalid_type_error: "Taux de TVA invalide." })
    .min(0, "TVA invalide.")
    .max(100, "TVA invalide."),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
  items: z
    .array(documentLineSchema)
    .min(1, "Ajoutez au moins une ligne article."),
});

export async function createDocumentDraft(
  input: unknown
): Promise<ActionResult<{ id: string; number: string }>> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  const parsed = documentDraftSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données document invalides.",
    };
  }

  const data = parsed.data;
  const docDate = new Date(data.date);
  if (Number.isNaN(docDate.getTime())) {
    return { ok: false, error: "Date du document invalide." };
  }

  try {
    const created = await prisma.$transaction(async (tx) => {
      const settings = await tx.companySettings.findUnique({
        where: { id: "default" },
      });
      const prefix =
        data.type === "BL"
          ? settings?.blPrefix ?? "BL"
          : settings?.invoicePrefix ?? "FAC";

      const number = await generateDocumentNumber(tx, data.type, docDate, prefix);
      const totals = computeDocumentTotals(data.items, data.vatRate);

      return tx.document.create({
        data: {
          type: data.type,
          number,
          status: "DRAFT",
          paymentStatus: "UNPAID",
          date: docDate,
          notes: data.notes || null,
          subtotalHT: totals.subtotalHT,
          vatRate: totals.vatRate,
          vatAmount: totals.vatAmount,
          totalTTC: totals.totalTTC,
          amountPaid: 0,
          stockDeducted: false,
          clientId: data.clientId,
          items: {
            create: totals.lines,
          },
        },
        select: { id: true, number: true, clientId: true },
      });
    });

    revalidateErpPaths(created.id, created.clientId);
    return {
      ok: true,
      data: { id: created.id, number: created.number },
      message: `Brouillon ${created.number} créé.`,
    };
  } catch (error) {
    if (error instanceof DocumentWorkflowError) {
      return { ok: false, error: error.message };
    }
    console.error("[createDocumentDraft]", error);
    return { ok: false, error: "Erreur lors de la création du document." };
  }
}

export async function updateDocumentDraft(
  id: string,
  input: unknown
): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  const parsed = documentDraftSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données document invalides.",
    };
  }

  const data = parsed.data;
  const docDate = new Date(data.date);
  if (Number.isNaN(docDate.getTime())) {
    return { ok: false, error: "Date du document invalide." };
  }

  try {
    const clientId = await prisma.$transaction(async (tx) => {
      await lockDocumentRow(tx, id);
      const existing = await tx.document.findUnique({ where: { id } });
      if (!existing) {
        throw new DocumentWorkflowError("Document introuvable.");
      }
      if (existing.status !== "DRAFT") {
        throw new DocumentWorkflowError(
          "Seuls les documents en brouillon peuvent être modifiés."
        );
      }

      const totals = computeDocumentTotals(data.items, data.vatRate);

      await tx.documentItem.deleteMany({ where: { documentId: id } });
      await tx.document.update({
        where: { id },
        data: {
          clientId: data.clientId,
          date: docDate,
          notes: data.notes || null,
          subtotalHT: totals.subtotalHT,
          vatRate: totals.vatRate,
          vatAmount: totals.vatAmount,
          totalTTC: totals.totalTTC,
          items: {
            create: totals.lines,
          },
        },
      });

      return data.clientId;
    });

    revalidateErpPaths(id, clientId);
    return { ok: true, message: "Brouillon mis à jour." };
  } catch (error) {
    if (error instanceof DocumentWorkflowError) {
      return { ok: false, error: error.message };
    }
    console.error("[updateDocumentDraft]", error);
    return { ok: false, error: "Erreur lors de la mise à jour." };
  }
}

export async function deleteDocumentDraft(id: string): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  try {
    const clientId = await prisma.$transaction(async (tx) => {
      await lockDocumentRow(tx, id);
      const existing = await tx.document.findUnique({
        where: { id },
        select: { status: true, clientId: true },
      });
      if (!existing) {
        throw new DocumentWorkflowError("Document introuvable.");
      }
      if (existing.status !== "DRAFT") {
        throw new DocumentWorkflowError(
          "Seul un brouillon peut être supprimé. Utilisez l'annulation."
        );
      }

      await tx.document.delete({ where: { id } });
      return existing.clientId;
    });

    revalidateErpPaths(undefined, clientId);
    return { ok: true, message: "Brouillon supprimé." };
  } catch (error) {
    if (error instanceof DocumentWorkflowError) {
      return { ok: false, error: error.message };
    }
    console.error("[deleteDocumentDraft]", error);
    return { ok: false, error: "Impossible de supprimer ce document." };
  }
}

/**
 * Validation d'un document (protégée par verrou FOR UPDATE contre les doubles clics LAN) :
 * - Verrouille le document (DRAFT -> VALIDATED)
 * - Si stockDeducted === false, crée les StockMovement (OUT) et déduit le stock
 * - Passe stockDeducted = true dans la même prisma.$transaction
 */
export async function validateDocument(id: string): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  try {
    const clientId = await prisma.$transaction(async (tx) => {
      await lockDocumentRow(tx, id);
      const doc = await tx.document.findUnique({
        where: { id },
        include: { items: true },
      });
      if (!doc) {
        throw new DocumentWorkflowError("Document introuvable.");
      }
      if (doc.status !== "DRAFT") {
        throw new DocumentWorkflowError(
          "Ce document n'est plus en brouillon."
        );
      }
      if (doc.items.length === 0) {
        throw new DocumentWorkflowError(
          "Impossible de valider un document vide."
        );
      }

      if (!doc.stockDeducted) {
        for (const item of doc.items) {
          await applyStockMovement(tx, {
            productId: item.productId,
            type: "OUT",
            quantity: Number(item.quantity),
            documentId: doc.id,
            note: `Validation ${doc.number}`,
            allowNegative: false,
          });
        }
      }

      await tx.document.update({
        where: { id: doc.id },
        data: {
          status: "VALIDATED",
          stockDeducted: true,
        },
      });

      return doc.clientId;
    });

    revalidateErpPaths(id, clientId);
    return { ok: true, message: "Document validé et stock déduit." };
  } catch (error) {
    if (
      error instanceof DocumentWorkflowError ||
      error instanceof StockIntegrityError
    ) {
      return { ok: false, error: error.message };
    }
    console.error("[validateDocument]", error);
    return { ok: false, error: "Erreur lors de la validation du document." };
  }
}

/**
 * Conversion BL validé -> Facture liée (verrou FOR UPDATE + contrainte unique sourceBlId) :
 * - Crée la Facture avec sourceBlId = bl.id, status = VALIDATED, stockDeducted = true
 * - Ne déduit JAMAIS le stock une seconde fois
 * - Transfère les éventuels règlements déjà enregistrés sur le BL vers la Facture
 */
export async function convertBlToInvoice(
  blId: string
): Promise<ActionResult<{ id: string; number: string }>> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  try {
    const created = await prisma.$transaction(async (tx) => {
      await lockDocumentRow(tx, blId);
      const bl = await tx.document.findUnique({
        where: { id: blId },
        include: {
          items: true,
          invoice: { select: { id: true, number: true } },
        },
      });

      if (!bl) {
        throw new DocumentWorkflowError("Bon de livraison introuvable.");
      }
      if (bl.type !== "BL") {
        throw new DocumentWorkflowError(
          "Seul un bon de livraison peut être converti en facture."
        );
      }
      if (bl.status !== "VALIDATED") {
        throw new DocumentWorkflowError(
          "Le bon de livraison doit être validé avant conversion."
        );
      }
      if (bl.invoice) {
        throw new DocumentWorkflowError(
          `Ce BL est déjà converti en facture (${bl.invoice.number}).`
        );
      }

      const settings = await tx.companySettings.findUnique({
        where: { id: "default" },
      });
      const now = new Date();
      const number = await generateDocumentNumber(
        tx,
        "INVOICE",
        now,
        settings?.invoicePrefix ?? "FAC"
      );

      const invoice = await tx.document.create({
        data: {
          type: "INVOICE",
          number,
          status: "VALIDATED",
          paymentStatus: "UNPAID",
          date: now,
          notes: bl.notes
            ? `${bl.notes}\n(Facture générée depuis ${bl.number})`
            : `Facture générée depuis le bon de livraison ${bl.number}.`,
          subtotalHT: bl.subtotalHT,
          vatRate: bl.vatRate,
          vatAmount: bl.vatAmount,
          totalTTC: bl.totalTTC,
          amountPaid: 0,
          // Critique : stock déjà déduit lors de la validation du BL.
          stockDeducted: true,
          clientId: bl.clientId,
          sourceBlId: bl.id,
          items: {
            create: bl.items.map((item) => ({
              productId: item.productId,
              designation: item.designation,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              totalLine: item.totalLine,
            })),
          },
        },
        select: { id: true, number: true, clientId: true },
      });

      const existingPayments = await tx.payment.count({
        where: { documentId: bl.id },
      });
      if (existingPayments > 0) {
        await tx.payment.updateMany({
          where: { documentId: bl.id },
          data: { documentId: invoice.id },
        });
        await recalculateDocumentPayments(tx, invoice.id);
        await recalculateDocumentPayments(tx, bl.id);
      }

      return invoice;
    });

    revalidateErpPaths(blId, created.clientId);
    revalidateErpPaths(created.id, created.clientId);
    return {
      ok: true,
      data: { id: created.id, number: created.number },
      message: `Facture ${created.number} créée sans double déduction de stock.`,
    };
  } catch (error) {
    if (error instanceof DocumentWorkflowError) {
      return { ok: false, error: error.message };
    }
    if (isPrismaUniqueError(error)) {
      return { ok: false, error: "Ce BL a déjà été converti en facture." };
    }
    console.error("[convertBlToInvoice]", error);
    return { ok: false, error: "Erreur lors de la conversion en facture." };
  }
}

/**
 * Annulation d'un document (protégée par verrou FOR UPDATE).
 */
export async function cancelDocument(id: string): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  try {
    const clientId = await prisma.$transaction(async (tx) => {
      await lockDocumentRow(tx, id);
      const doc = await tx.document.findUnique({
        where: { id },
        include: {
          items: true,
          invoice: { select: { id: true, number: true, status: true } },
          sourceBl: { select: { id: true, stockDeducted: true } },
        },
      });

      if (!doc) {
        throw new DocumentWorkflowError("Document introuvable.");
      }
      if (doc.status === "CANCELLED") {
        throw new DocumentWorkflowError("Ce document est déjà annulé.");
      }
      if (doc.invoice && doc.invoice.status !== "CANCELLED") {
        throw new DocumentWorkflowError(
          `Annulez d'abord la facture liée (${doc.invoice.number}).`
        );
      }

      if (doc.status === "VALIDATED" && doc.stockDeducted) {
        for (const item of doc.items) {
          await applyStockMovement(tx, {
            productId: item.productId,
            type: "IN",
            quantity: Number(item.quantity),
            documentId: doc.id,
            note: `Annulation ${doc.number} — réintégration du stock`,
          });
        }
      }

      await tx.document.update({
        where: { id: doc.id },
        data: {
          status: "CANCELLED",
          stockDeducted: false,
        },
      });

      if (doc.sourceBlId && doc.sourceBl?.stockDeducted) {
        await tx.document.update({
          where: { id: doc.sourceBlId },
          data: { stockDeducted: false },
        });
      }

      return doc.clientId;
    });

    revalidateErpPaths(id, clientId);
    return {
      ok: true,
      message: "Document annulé. Le stock a été réintégré si nécessaire.",
    };
  } catch (error) {
    if (
      error instanceof DocumentWorkflowError ||
      error instanceof StockIntegrityError
    ) {
      return { ok: false, error: error.message };
    }
    console.error("[cancelDocument]", error);
    return { ok: false, error: "Erreur lors de l'annulation du document." };
  }
}

const paymentSchema = z.object({
  documentId: z.string().min(1),
  amount: z.coerce
    .number({ invalid_type_error: "Montant invalide." })
    .positive("Le montant doit être strictement positif."),
  method: z.enum(["CASH", "CHECK", "TRANSFER", "OTHER"]),
  date: z.string().min(1, "La date du règlement est requise."),
  note: z.string().trim().max(300).optional().or(z.literal("")),
});

export async function recordPayment(input: unknown): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Données de règlement invalides.",
    };
  }

  const data = parsed.data;
  const paymentDate = new Date(data.date);
  if (Number.isNaN(paymentDate.getTime())) {
    return { ok: false, error: "Date de règlement invalide." };
  }

  try {
    const clientId = await prisma.$transaction(async (tx) => {
      await lockDocumentRow(tx, data.documentId);
      const doc = await tx.document.findUnique({
        where: { id: data.documentId },
        include: { invoice: { select: { number: true } } },
      });

      if (!doc) {
        throw new DocumentWorkflowError("Document introuvable.");
      }
      if (doc.status !== "VALIDATED") {
        throw new DocumentWorkflowError(
          "Seul un document validé peut recevoir un règlement."
        );
      }
      if (doc.type === "BL" && doc.invoice) {
        throw new DocumentWorkflowError(
          `Ce BL est converti : enregistrez le règlement sur la facture ${doc.invoice.number}.`
        );
      }

      const remaining = new Prisma.Decimal(doc.totalTTC)
        .minus(doc.amountPaid)
        .toDecimalPlaces(2);
      const amount = new Prisma.Decimal(data.amount).toDecimalPlaces(2);

      if (remaining.lte(0)) {
        throw new DocumentWorkflowError("Ce document est déjà intégralement payé.");
      }
      if (amount.gt(remaining)) {
        throw new DocumentWorkflowError(
          `Le montant dépasse le reste à payer (${remaining.toFixed(2)}).`
        );
      }

      await tx.payment.create({
        data: {
          documentId: doc.id,
          amount,
          method: data.method,
          date: paymentDate,
          note: data.note || null,
        },
      });

      await recalculateDocumentPayments(tx, doc.id);
      return doc.clientId;
    });

    revalidateErpPaths(data.documentId, clientId);
    return { ok: true, message: "Versement enregistré." };
  } catch (error) {
    if (error instanceof DocumentWorkflowError) {
      return { ok: false, error: error.message };
    }
    console.error("[recordPayment]", error);
    return { ok: false, error: "Erreur lors de l'enregistrement du paiement." };
  }
}

export async function markDocumentPaid(
  documentId: string,
  method: "CASH" | "CHECK" | "TRANSFER" | "OTHER" = "CASH"
): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  try {
    const clientId = await prisma.$transaction(async (tx) => {
      await lockDocumentRow(tx, documentId);
      const doc = await tx.document.findUnique({
        where: { id: documentId },
        include: { invoice: { select: { number: true } } },
      });
      if (!doc) {
        throw new DocumentWorkflowError("Document introuvable.");
      }
      if (doc.status !== "VALIDATED") {
        throw new DocumentWorkflowError("Le document doit être validé.");
      }
      if (doc.type === "BL" && doc.invoice) {
        throw new DocumentWorkflowError(
          `Réglez directement la facture liée (${doc.invoice.number}).`
        );
      }

      const remaining = new Prisma.Decimal(doc.totalTTC)
        .minus(doc.amountPaid)
        .toDecimalPlaces(2);
      if (remaining.lte(0)) {
        throw new DocumentWorkflowError("Ce document est déjà soldé.");
      }

      await tx.payment.create({
        data: {
          documentId: doc.id,
          amount: remaining,
          method,
          date: new Date(),
          note: "Règlement complet (marqué comme payé)",
        },
      });

      await recalculateDocumentPayments(tx, doc.id);
      return doc.clientId;
    });

    revalidateErpPaths(documentId, clientId);
    return { ok: true, message: "Document marqué comme payé." };
  } catch (error) {
    if (error instanceof DocumentWorkflowError) {
      return { ok: false, error: error.message };
    }
    console.error("[markDocumentPaid]", error);
    return { ok: false, error: "Erreur lors du règlement." };
  }
}

export async function deletePayment(paymentId: string): Promise<ActionResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Session expirée." };

  try {
    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: {
          document: {
            select: {
              id: true,
              clientId: true,
              status: true,
              type: true,
              invoice: { select: { number: true } },
            },
          },
        },
      });
      if (!payment) {
        throw new DocumentWorkflowError("Règlement introuvable.");
      }

      await lockDocumentRow(tx, payment.documentId);

      if (payment.document.status === "CANCELLED") {
        throw new DocumentWorkflowError(
          "Impossible de supprimer un règlement sur un document annulé."
        );
      }
      if (payment.document.type === "BL" && payment.document.invoice) {
        throw new DocumentWorkflowError(
          `Ce BL est converti : gérez les règlements sur la facture ${payment.document.invoice.number}.`
        );
      }

      await tx.payment.delete({ where: { id: paymentId } });
      await recalculateDocumentPayments(tx, payment.documentId);
      return {
        documentId: payment.documentId,
        clientId: payment.document.clientId,
      };
    });

    revalidateErpPaths(result.documentId, result.clientId);
    return { ok: true, message: "Règlement supprimé." };
  } catch (error) {
    if (error instanceof DocumentWorkflowError) {
      return { ok: false, error: error.message };
    }
    console.error("[deletePayment]", error);
    return { ok: false, error: "Impossible de supprimer ce règlement." };
  }
}
