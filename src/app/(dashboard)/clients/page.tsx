import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getClientsPortalData } from "@/lib/queries/clients";
import { ClientsView } from "@/components/clients/clients-view";

export const dynamic = "force-dynamic";

export default async function ClientsPage() {
  const session = await requireSession();
  const workspace = await prisma.workspace.findUnique({
    where: { id: session.workspaceId },
    select: { currency: true, enableClientsModule: true },
  });
  if (workspace && !workspace.enableClientsModule) {
    redirect("/");
  }
  const data = await getClientsPortalData(session.workspaceId);

  return (
    <ClientsView
      clients={data.clients}
      returns={data.returns}
      returnableOrders={data.returnableOrders}
      currency={workspace?.currency ?? "DZD"}
    />
  );
}
