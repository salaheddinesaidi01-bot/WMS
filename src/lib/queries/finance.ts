import { prisma } from "@/lib/prisma";

export interface FinanceEntryDTO {
  id: string;
  type: string;
  direction: "CREDIT" | "DEBIT";
  category: string;
  account: string;
  reference: string;
  amount: number;
  cogs: number;
  entryDate: string;
  monthKey: string;
  note: string | null;
  orderId: string | null;
}

export interface MonthlyFinanceSummary {
  monthKey: string;
  label: string;
  ventes: number;
  cogs: number;
  depenses: number;
  charges: number;
  beneficeReel: number;
}

export interface ClientReceivableDTO {
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  totalNet: number;
  amountPaid: number;
  remaining: number;
  createdAt: string;
}

export interface SupplierDebtDTO {
  purchaseId: string;
  purchaseNumber: string;
  supplierName: string;
  supplierPhone: string;
  totalNet: number;
  amountPaid: number;
  remaining: number;
  createdAt: string;
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-");
  const date = new Date(Number(y), Number(m) - 1, 1);
  const raw = new Intl.DateTimeFormat("fr-FR", {
    month: "long",
    year: "numeric",
  }).format(date);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export async function getFinanceData(workspaceId: string): Promise<{
  entries: FinanceEntryDTO[];
  monthlySummary: MonthlyFinanceSummary[];
  clientReceivables: ClientReceivableDTO[];
  supplierDebts: SupplierDebtDTO[];
  totalClientReceivables: number;
  totalSupplierDebts: number;
}> {
  const [rows, orders, purchases] = await Promise.all([
    prisma.codLedgerEntry.findMany({
      where: { workspaceId },
      orderBy: [{ entryDate: "desc" }, { createdAt: "desc" }],
    }),
    prisma.order.findMany({
      where: {
        workspaceId,
        status: { in: ["CONFIRMED", "PREPARED", "SHIPPED", "DELIVERED"] },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        orderNumber: true,
        customerName: true,
        customerPhone: true,
        totalCOD: true,
        returnedAmount: true,
        amountPaid: true,
        createdAt: true,
      },
    }),
    prisma.purchase.findMany({
      where: {
        workspaceId,
        status: { not: "CANCELLED" },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        purchaseNumber: true,
        supplierName: true,
        supplierPhone: true,
        totalAmount: true,
        returnedAmount: true,
        amountPaid: true,
        createdAt: true,
      },
    }),
  ]);

  const entries: FinanceEntryDTO[] = rows.map((r) => {
    const dt = r.entryDate ?? r.createdAt;
    const monthKey = dt.toISOString().slice(0, 7);
    return {
      id: r.id,
      type: r.type,
      direction: r.direction,
      category: r.category,
      account: r.account,
      reference: r.reference,
      amount: Number(r.amount),
      cogs: Number(r.cogs),
      entryDate: dt.toISOString(),
      monthKey,
      note: r.note,
      orderId: r.orderId,
    };
  });

  const map = new Map<string, MonthlyFinanceSummary & { ventesBrutes: number; cogsBrut: number; avoirsClients: number; avoirsClientsCogs: number; avoirsFournisseurs: number; achatsStockBrut: number }>();
  for (const e of entries) {
    let bucket = map.get(e.monthKey);
    if (!bucket) {
      bucket = {
        monthKey: e.monthKey,
        label: formatMonthLabel(e.monthKey),
        ventes: 0,
        cogs: 0,
        depenses: 0,
        charges: 0,
        beneficeReel: 0,
        ventesBrutes: 0,
        cogsBrut: 0,
        avoirsClients: 0,
        avoirsClientsCogs: 0,
        avoirsFournisseurs: 0,
        achatsStockBrut: 0,
      };
      map.set(e.monthKey, bucket);
    }

    if (e.category === "Avoirs & Retours clients") {
      bucket.avoirsClients += e.amount;
      bucket.avoirsClientsCogs += e.cogs;
    } else if (e.category === "Avoirs & Retours fournisseurs") {
      bucket.avoirsFournisseurs += e.amount;
    } else if (
      e.category === "Achat marchandise" ||
      e.category === "Achat Matière Première"
    ) {
      // Option A : les achats de stock et de matières premières restent visibles dans le journal/dépenses
      // mais ne sont PAS déduits une 2e fois du bénéfice réel (déjà intégrés dans le COGS à la vente)
      bucket.achatsStockBrut += e.amount;
    } else if (e.direction === "CREDIT") {
      bucket.ventesBrutes += e.amount;
      bucket.cogsBrut += e.cogs;
    } else if (e.type === "CHARGE") {
      bucket.charges += e.amount;
    } else {
      bucket.depenses += e.amount;
    }

    bucket.ventes = Math.max(0, bucket.ventesBrutes - bucket.avoirsClients);
    bucket.cogs = Math.max(0, bucket.cogsBrut - bucket.avoirsClientsCogs);
    bucket.beneficeReel =
      bucket.ventes - bucket.cogs - bucket.depenses - bucket.charges;
  }

  const monthlySummary = Array.from(map.values()).sort((a, b) =>
    b.monthKey.localeCompare(a.monthKey)
  );

  const clientReceivables: ClientReceivableDTO[] = orders
    .map((o) => {
      const totalNet = Math.max(0, Number(o.totalCOD) - Number(o.returnedAmount));
      const paid = Number(o.amountPaid);
      const remaining = Math.max(0, totalNet - paid);
      return {
        orderId: o.id,
        orderNumber: o.orderNumber,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        totalNet,
        amountPaid: paid,
        remaining,
        createdAt: o.createdAt.toISOString(),
      };
    })
    .filter((r) => r.remaining > 0);

  const supplierDebts: SupplierDebtDTO[] = purchases
    .map((p) => {
      const totalNet = Math.max(0, Number(p.totalAmount) - Number(p.returnedAmount));
      const paid = Number(p.amountPaid);
      const remaining = Math.max(0, totalNet - paid);
      return {
        purchaseId: p.id,
        purchaseNumber: p.purchaseNumber,
        supplierName: p.supplierName,
        supplierPhone: p.supplierPhone,
        totalNet,
        amountPaid: paid,
        remaining,
        createdAt: p.createdAt.toISOString(),
      };
    })
    .filter((d) => d.remaining > 0);

  const totalClientReceivables = clientReceivables.reduce((s, r) => s + r.remaining, 0);
  const totalSupplierDebts = supplierDebts.reduce((s, d) => s + d.remaining, 0);

  return {
    entries,
    monthlySummary,
    clientReceivables,
    supplierDebts,
    totalClientReceivables,
    totalSupplierDebts,
  };
}
