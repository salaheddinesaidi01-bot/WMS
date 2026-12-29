import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPurchases, getSuppliers } from "@/lib/queries/purchases";
import { SuppliersView } from "@/components/suppliers/suppliers-view";

export const dynamic = "force-dynamic";

export default async function FournisseursPage() {
  const session = await requireSession();
  const workspace = await prisma.workspace.findUnique({
    where: { id: session.workspaceId },
    select: { currency: true, enableSuppliersModule: true },
  });
  if (workspace && !workspace.enableSuppliersModule) {
    redirect("/");
  }
  const [suppliers, purchases] = await Promise.all([
    getSuppliers(session.workspaceId),
    getPurchases(session.workspaceId),
  ]);

  return (
    <SuppliersView
      suppliers={suppliers}
      purchases={purchases}
      currency={workspace?.currency ?? "DZD"}
    />
  );
}
