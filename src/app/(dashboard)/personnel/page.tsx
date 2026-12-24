import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPersonnelData } from "@/lib/queries/personnel";
import { PersonnelView } from "@/components/personnel/personnel-view";

export const dynamic = "force-dynamic";

export default async function PersonnelPage() {
  const session = await requireSession();
  const [data, workspace] = await Promise.all([
    getPersonnelData(session.workspaceId),
    prisma.workspace.findUnique({
      where: { id: session.workspaceId },
      select: { currency: true, storeName: true, name: true },
    }),
  ]);

  return (
    <PersonnelView
      currentMonthKey={data.currentMonthKey}
      employees={data.employees}
      payments={data.payments}
      currency={workspace?.currency ?? "DZD"}
      companyName={workspace?.storeName || workspace?.name || "Mon Entreprise"}
    />
  );
}
