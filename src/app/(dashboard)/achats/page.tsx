import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getPurchases, getSuppliers } from "@/lib/queries/purchases";
import { getProductsWithStock, getWarehouses } from "@/lib/queries/stock";
import { PurchasesView } from "@/components/purchases/purchases-view";
import { BuyMpBar } from "@/components/production/buy-mp-button";

export const dynamic = "force-dynamic";

export default async function AchatsPage() {
  const session = await requireSession();
  const [purchases, suppliers, products, warehouses, workspace, rawMaterials] =
    await Promise.all([
      getPurchases(session.workspaceId),
      getSuppliers(session.workspaceId),
      getProductsWithStock(session.workspaceId),
      getWarehouses(session.workspaceId),
      prisma.workspace.findUnique({
        where: { id: session.workspaceId },
        select: { currency: true, enableProductionModule: true },
      }),
      prisma.rawMaterial.findMany({
        where: { workspaceId: session.workspaceId, category: "MP" },
        orderBy: { code: "asc" },
      }),
    ]);

  return (
    <>
      {workspace?.enableProductionModule && (
        <BuyMpBar
          rawMaterials={rawMaterials.map((m) => ({
            id: m.id,
            code: m.code,
            name: m.name,
            unit: m.unit,
            stock: Number(m.stock),
            costPrice: Number(m.costPrice),
          }))}
          suppliers={suppliers.map((s) => ({
            id: s.id,
            name: s.name,
            phone: s.phone,
          }))}
        />
      )}
      <PurchasesView
        initialPurchases={purchases}
        suppliers={suppliers}
        products={products}
        warehouses={warehouses}
        currency={workspace?.currency ?? "DZD"}
      />
    </>
  );
}
