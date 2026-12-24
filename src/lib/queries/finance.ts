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
}> {
  const rows = await prisma.codLedgerEntry.findMany({
    where: { workspaceId },
    orderBy: [{ entryDate: "desc" }, { createdAt: "desc" }],
  });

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

  const map = new Map<string, MonthlyFinanceSummary>();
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
      };
      map.set(e.monthKey, bucket);
    }

    if (e.direction === "CREDIT") {
      bucket.ventes += e.amount;
      bucket.cogs += e.cogs;
    } else if (e.type === "CHARGE") {
      bucket.charges += e.amount;
    } else {
      bucket.depenses += e.amount;
    }
    bucket.beneficeReel =
      bucket.ventes - bucket.cogs - bucket.depenses - bucket.charges;
  }

  const monthlySummary = Array.from(map.values()).sort((a, b) =>
    b.monthKey.localeCompare(a.monthKey)
  );

  return { entries, monthlySummary };
}
