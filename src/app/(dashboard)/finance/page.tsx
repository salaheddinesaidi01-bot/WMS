import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getFinanceData } from "@/lib/queries/finance";
import { FinanceView } from "@/components/finance/finance-view";

export const dynamic = "force-dynamic";

export default async function FinancePage() {
  const session = await requireSession();
  const [finance, workspace] = await Promise.all([
    getFinanceData(session.workspaceId),
    prisma.workspace.findUnique({
      where: { id: session.workspaceId },
      select: { currency: true },
    }),
  ]);

  return (
    <FinanceView
      entries={finance.entries}
      monthlySummary={finance.monthlySummary}
      currency={workspace?.currency ?? "DZD"}
    />
  );
}
