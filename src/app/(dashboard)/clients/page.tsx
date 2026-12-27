import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getClientsPortalData } from "@/lib/queries/clients";
import { ClientsView } from "@/components/clients/clients-view";

export const dynamic = "force-dynamic";

export default async function ClientsPage() {
  const session = await requireSession();
  const [data, workspace] = await Promise.all([
    getClientsPortalData(session.workspaceId),
    prisma.workspace.findUnique({
      where: { id: session.workspaceId },
      select: { currency: true },
    }),
  ]);

  return (
    <ClientsView
      clients={data.clients}
      returns={data.returns}
      returnableOrders={data.returnableOrders}
      currency={workspace?.currency ?? "DZD"}
    />
  );
}
