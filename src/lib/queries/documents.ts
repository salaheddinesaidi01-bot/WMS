import { prisma } from "@/lib/prisma";
import {
  countsTowardClientDebt,
  type DocumentDetailDTO,
  type DocumentListItemDTO,
} from "@/lib/types/erp";

export async function getDocuments(): Promise<DocumentListItemDTO[]> {
  const docs = await prisma.document.findMany({
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    include: {
      client: { select: { id: true, name: true } },
      sourceBl: { select: { id: true, number: true } },
      invoice: { select: { id: true, number: true } },
      _count: { select: { items: true } },
    },
  });

  return docs.map((doc) => {
    const totalTTC = Number(doc.totalTTC);
    const amountPaid = Number(doc.amountPaid);
    return {
      id: doc.id,
      type: doc.type,
      number: doc.number,
      status: doc.status,
      paymentStatus: doc.paymentStatus,
      date: doc.date.toISOString(),
      subtotalHT: Number(doc.subtotalHT),
      vatRate: Number(doc.vatRate),
      vatAmount: Number(doc.vatAmount),
      totalTTC,
      amountPaid,
      remainingAmount: Math.max(0, Number((totalTTC - amountPaid).toFixed(2))),
      stockDeducted: doc.stockDeducted,
      clientId: doc.clientId,
      clientName: doc.client.name,
      sourceBlId: doc.sourceBlId,
      sourceBlNumber: doc.sourceBl?.number ?? null,
      invoiceId: doc.invoice?.id ?? null,
      invoiceNumber: doc.invoice?.number ?? null,
      itemCount: doc._count.items,
    };
  });
}

export async function getDocumentDetail(
  id: string
): Promise<DocumentDetailDTO | null> {
  const doc = await prisma.document.findUnique({
    where: { id },
    include: {
      client: true,
      sourceBl: { select: { id: true, number: true } },
      invoice: { select: { id: true, number: true } },
      items: {
        include: {
          product: { select: { sku: true, unit: true } },
        },
      },
      payments: {
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      },
    },
  });

  if (!doc) return null;

  const totalTTC = Number(doc.totalTTC);
  const amountPaid = Number(doc.amountPaid);

  return {
    id: doc.id,
    type: doc.type,
    number: doc.number,
    status: doc.status,
    paymentStatus: doc.paymentStatus,
    date: doc.date.toISOString(),
    notes: doc.notes,
    subtotalHT: Number(doc.subtotalHT),
    vatRate: Number(doc.vatRate),
    vatAmount: Number(doc.vatAmount),
    totalTTC,
    amountPaid,
    remainingAmount: Math.max(0, Number((totalTTC - amountPaid).toFixed(2))),
    stockDeducted: doc.stockDeducted,
    clientId: doc.clientId,
    clientName: doc.client.name,
    sourceBlId: doc.sourceBlId,
    sourceBlNumber: doc.sourceBl?.number ?? null,
    invoiceId: doc.invoice?.id ?? null,
    invoiceNumber: doc.invoice?.number ?? null,
    itemCount: doc.items.length,
    client: {
      id: doc.client.id,
      name: doc.client.name,
      phone: doc.client.phone,
      email: doc.client.email,
      address: doc.client.address,
      rc: doc.client.rc,
      nif: doc.client.nif,
      nis: doc.client.nis,
      ai: doc.client.ai,
      createdAt: doc.client.createdAt.toISOString(),
    },
    items: doc.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productSku: item.product.sku,
      productUnit: item.product.unit,
      designation: item.designation,
      quantity: Number(item.quantity),
      unitPrice: Number(item.unitPrice),
      totalLine: Number(item.totalLine),
    })),
    payments: doc.payments.map((p) => ({
      id: p.id,
      documentId: p.documentId,
      amount: Number(p.amount),
      method: p.method,
      date: p.date.toISOString(),
      note: p.note,
      createdAt: p.createdAt.toISOString(),
    })),
  };
}

export interface ReceivablesSummary {
  totalDebt: number;
  totalRevenueValidated: number;
  unpaidCount: number;
  unpaidDocuments: DocumentListItemDTO[];
}

export async function getReceivablesSummary(): Promise<ReceivablesSummary> {
  const docs = await getDocuments();
  let totalDebt = 0;
  let totalRevenueValidated = 0;
  const unpaidDocuments: DocumentListItemDTO[] = [];

  for (const doc of docs) {
    if (!countsTowardClientDebt(doc)) continue;
    totalRevenueValidated += doc.totalTTC;
    if (doc.remainingAmount > 0.009) {
      totalDebt += doc.remainingAmount;
      unpaidDocuments.push(doc);
    }
  }

  return {
    totalDebt: Number(totalDebt.toFixed(2)),
    totalRevenueValidated: Number(totalRevenueValidated.toFixed(2)),
    unpaidCount: unpaidDocuments.length,
    unpaidDocuments: unpaidDocuments.slice(0, 6),
  };
}
