import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPersonnelData } from "@/lib/queries/personnel";
import { PersonnelView } from "@/components/personnel/personnel-view";

export const dynamic = "force-dynamic";

export default async function PersonnelPage() {
  const session = await requireSession();
  const workspace = await prisma.workspace.findUnique({
    where: { id: session.workspaceId },
    select: {
      currency: true,
      enablePersonnelModule: true,
      storeName: true,
      name: true,
      address: true,
      phone: true,
      rc: true,
      nif: true,
    },
  });
  if (workspace && !workspace.enablePersonnelModule) {
    redirect("/");
  }
  const data = await getPersonnelData(session.workspaceId);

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
