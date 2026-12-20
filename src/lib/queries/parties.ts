import { prisma } from "@/lib/prisma";
import {
  countsTowardClientDebt,
  type ClientDetailDTO,
  type ClientListItemDTO,
  type DocumentListItemDTO,
  type PaymentDTO,
  type SupplierListItemDTO,
} from "@/lib/types/erp";

export async function getClients(): Promise<ClientListItemDTO[]> {
  const clients = await prisma.client.findMany({
    orderBy: { name: "asc" },
    include: {
      documents: {
        select: {
          id: true,
          type: true,
          status: true,
          totalTTC: true,
          amountPaid: true,
          invoice: { select: { id: true } },
        },
      },
    },
  });

  return clients.map((client) => {
    let totalBilled = 0;
    let totalDebt = 0;
    let unpaidDocumentCount = 0;

    for (const doc of client.documents) {
      const counts = countsTowardClientDebt({
        type: doc.type,
        status: doc.status,
        invoiceId: doc.invoice?.id ?? null,
      });
      if (!counts) continue;

      const ttc = Number(doc.totalTTC);
      const paid = Number(doc.amountPaid);
      const remaining = Math.max(0, Number((ttc - paid).toFixed(2)));
      totalBilled += ttc;
      totalDebt += remaining;
      if (remaining > 0.009) unpaidDocumentCount += 1;
    }

    return {
      id: client.id,
      name: client.name,
      phone: client.phone,
      email: client.email,
      address: client.address,
      rc: client.rc,
      nif: client.nif,
      nis: client.nis,
      ai: client.ai,
      createdAt: client.createdAt.toISOString(),
      documentCount: client.documents.length,
      unpaidDocumentCount,
      totalBilled: Number(totalBilled.toFixed(2)),
      totalDebt: Number(totalDebt.toFixed(2)),
    };
  });
}

export async function getClientDetail(
  id: string
): Promise<ClientDetailDTO | null> {
  const client = await prisma.client.findUnique({
    where: { id },
    include: {
      documents: {
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        include: {
          sourceBl: { select: { id: true, number: true } },
          invoice: { select: { id: true, number: true } },
          _count: { select: { items: true } },
          payments: {
            orderBy: [{ date: "desc" }, { createdAt: "desc" }],
          },
        },
      },
    },
  });

  if (!client) return null;

  let totalBilled = 0;
  let totalDebt = 0;
  let unpaidDocumentCount = 0;
  const documents: DocumentListItemDTO[] = [];
  const payments: PaymentDTO[] = [];

  for (const doc of client.documents) {
    const ttc = Number(doc.totalTTC);
    const paid = Number(doc.amountPaid);
    const remaining = Math.max(0, Number((ttc - paid).toFixed(2)));
    const invoiceId = doc.invoice?.id ?? null;

    if (countsTowardClientDebt({ type: doc.type, status: doc.status, invoiceId })) {
      totalBilled += ttc;
      totalDebt += remaining;
      if (remaining > 0.009) unpaidDocumentCount += 1;
    }

    documents.push({
      id: doc.id,
      type: doc.type,
      number: doc.number,
      status: doc.status,
      paymentStatus: doc.paymentStatus,
      date: doc.date.toISOString(),
      subtotalHT: Number(doc.subtotalHT),
      vatRate: Number(doc.vatRate),
      vatAmount: Number(doc.vatAmount),
      totalTTC: ttc,
      amountPaid: paid,
      remainingAmount: remaining,
      stockDeducted: doc.stockDeducted,
      clientId: client.id,
      clientName: client.name,
      sourceBlId: doc.sourceBlId,
      sourceBlNumber: doc.sourceBl?.number ?? null,
      invoiceId,
      invoiceNumber: doc.invoice?.number ?? null,
      itemCount: doc._count.items,
    });

    for (const p of doc.payments) {
      payments.push({
        id: p.id,
        documentId: p.documentId,
        documentNumber: doc.number,
        amount: Number(p.amount),
        method: p.method,
        date: p.date.toISOString(),
        note: p.note,
        createdAt: p.createdAt.toISOString(),
      });
    }
  }

  payments.sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  return {
    id: client.id,
    name: client.name,
    phone: client.phone,
    email: client.email,
    address: client.address,
    rc: client.rc,
    nif: client.nif,
    nis: client.nis,
    ai: client.ai,
    createdAt: client.createdAt.toISOString(),
    documentCount: client.documents.length,
    unpaidDocumentCount,
    totalBilled: Number(totalBilled.toFixed(2)),
    totalDebt: Number(totalDebt.toFixed(2)),
    documents,
    payments,
  };
}

export async function getSuppliers(): Promise<SupplierListItemDTO[]> {
  const suppliers = await prisma.supplier.findMany({
    orderBy: { name: "asc" },
    include: {
      _count: { select: { movements: true } },
    },
  });

  return suppliers.map((s) => ({
    id: s.id,
    name: s.name,
    phone: s.phone,
    email: s.email,
    address: s.address,
    rc: s.rc,
    nif: s.nif,
    nis: s.nis,
    ai: s.ai,
    createdAt: s.createdAt.toISOString(),
    movementCount: s._count.movements,
  }));
}
