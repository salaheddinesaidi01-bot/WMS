import { Prisma, type DocumentType, type PaymentStatus } from "@prisma/client";

export class DocumentWorkflowError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentWorkflowError";
  }
}

/**
 * Verrouille la ligne Document dans la transaction courante (FOR UPDATE)
 * afin d'éviter toute double validation, double conversion ou surpaiement
 * lorsque plusieurs postes du réseau local cliquent simultanément.
 */
export async function lockDocumentRow(
  tx: Prisma.TransactionClient,
  documentId: string
): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "Document" WHERE "id" = ${documentId} FOR UPDATE
  `;
  if (!rows[0]) {
    throw new DocumentWorkflowError("Document introuvable.");
  }
}

export interface ComputedLineInput {
  productId: string;
  designation: string;
  quantity: number;
  unitPrice: number;
}

export interface ComputedTotals {
  lines: Array<{
    productId: string;
    designation: string;
    quantity: Prisma.Decimal;
    unitPrice: Prisma.Decimal;
    totalLine: Prisma.Decimal;
  }>;
  subtotalHT: Prisma.Decimal;
  vatRate: Prisma.Decimal;
  vatAmount: Prisma.Decimal;
  totalTTC: Prisma.Decimal;
}

export function computeDocumentTotals(
  items: ComputedLineInput[],
  vatRateNumber: number
): ComputedTotals {
  if (items.length === 0) {
    throw new DocumentWorkflowError(
      "Le document doit contenir au moins une ligne article."
    );
  }

  let subtotalHT = new Prisma.Decimal(0);
  const lines = items.map((item) => {
    const qty = new Prisma.Decimal(item.quantity).toDecimalPlaces(3);
    const price = new Prisma.Decimal(item.unitPrice).toDecimalPlaces(2);
    if (qty.lte(0)) {
      throw new DocumentWorkflowError(
        "Chaque quantité de ligne doit être strictement positive."
      );
    }
    if (price.lt(0)) {
      throw new DocumentWorkflowError(
        "Le prix unitaire ne peut pas être négatif."
      );
    }
    const totalLine = qty.mul(price).toDecimalPlaces(2);
    subtotalHT = subtotalHT.plus(totalLine);

    return {
      productId: item.productId,
      designation: item.designation.trim(),
      quantity: qty,
      unitPrice: price,
      totalLine,
    };
  });

  const vatRate = new Prisma.Decimal(vatRateNumber).toDecimalPlaces(2);
  if (vatRate.lt(0) || vatRate.gt(100)) {
    throw new DocumentWorkflowError("Le taux de TVA doit être compris entre 0 et 100 %.");
  }

  subtotalHT = subtotalHT.toDecimalPlaces(2);
  const vatAmount = subtotalHT.mul(vatRate).div(100).toDecimalPlaces(2);
  const totalTTC = subtotalHT.plus(vatAmount).toDecimalPlaces(2);

  return { lines, subtotalHT, vatRate, vatAmount, totalTTC };
}

/**
 * Génère de manière atomique le prochain numéro de document (ex : BL-2026-0001).
 */
export async function generateDocumentNumber(
  tx: Prisma.TransactionClient,
  type: DocumentType,
  date: Date,
  prefix: string
): Promise<string> {
  const year = date.getFullYear();
  const seq = await tx.documentSequence.upsert({
    where: { type_year: { type, year } },
    update: { lastNumber: { increment: 1 } },
    create: { type, year, lastNumber: 1 },
  });

  const cleanPrefix = (prefix || (type === "BL" ? "BL" : "FAC")).toUpperCase();
  return `${cleanPrefix}-${year}-${String(seq.lastNumber).padStart(4, "0")}`;
}

export function resolvePaymentStatus(
  totalTTC: Prisma.Decimal,
  amountPaid: Prisma.Decimal
): PaymentStatus {
  if (amountPaid.lte(0)) return "UNPAID";
  if (amountPaid.gte(totalTTC)) return "PAID";
  return "PARTIAL";
}

/**
 * Recalcule amountPaid et paymentStatus d'un document à partir de ses règlements.
 */
export async function recalculateDocumentPayments(
  tx: Prisma.TransactionClient,
  documentId: string
): Promise<{ amountPaid: Prisma.Decimal; paymentStatus: PaymentStatus }> {
  const doc = await tx.document.findUnique({
    where: { id: documentId },
    select: { totalTTC: true },
  });
  if (!doc) {
    throw new DocumentWorkflowError("Document introuvable.");
  }

  const agg = await tx.payment.aggregate({
    where: { documentId },
    _sum: { amount: true },
  });

  const amountPaid = (agg._sum.amount ?? new Prisma.Decimal(0)).toDecimalPlaces(2);
  const paymentStatus = resolvePaymentStatus(
    new Prisma.Decimal(doc.totalTTC),
    amountPaid
  );

  await tx.document.update({
    where: { id: documentId },
    data: { amountPaid, paymentStatus },
  });

  return { amountPaid, paymentStatus };
}
