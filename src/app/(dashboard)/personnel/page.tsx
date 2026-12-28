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
      select: {
        currency: true,
        storeName: true,
        name: true,
        address: true,
        phone: true,
        rc: true,
        nif: true,
      },
    }),
  ]);

  return (
    <PersonnelView
      currentMonthKey={data.currentMonthKey}
      employees={data.employees}
      payments={data.payments}
      attendances={data.attendances}
      leaves={data.leaves}
      currency={workspace?.currency ?? "DZD"}
      companyName={workspace?.storeName || workspace?.name || "Mon Entreprise"}
      companyAddress={workspace?.address ?? ""}
      companyPhone={workspace?.phone ?? ""}
      companyRc={workspace?.rc ?? ""}
      companyNif={workspace?.nif ?? ""}
    />
  );
}
