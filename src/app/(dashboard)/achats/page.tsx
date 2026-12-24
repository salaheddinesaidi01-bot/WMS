import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPurchases, getSuppliers } from "@/lib/queries/purchases";
import { getProductsWithStock, getWarehouses } from "@/lib/queries/stock";
import { PurchasesView } from "@/components/purchases/purchases-view";

export const dynamic = "force-dynamic";

export default async function AchatsPage() {
  const session = await requireSession();
  const [purchases, suppliers, products, warehouses, workspace] =
    await Promise.all([
      getPurchases(session.workspaceId),
      getSuppliers(session.workspaceId),
      getProductsWithStock(session.workspaceId),
      getWarehouses(session.workspaceId),
      prisma.workspace.findUnique({
        where: { id: session.workspaceId },
        select: { currency: true },
      }),
    ]);

  return (
    <PurchasesView
      initialPurchases={purchases}
      suppliers={suppliers}
      products={products}
      warehouses={warehouses}
      currency={workspace?.currency ?? "DZD"}
    />
  );
}
