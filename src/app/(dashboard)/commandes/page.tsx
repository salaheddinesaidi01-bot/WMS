import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getCustomers, getOrders } from "@/lib/queries/orders";
import { getProductsWithStock, getWarehouses } from "@/lib/queries/stock";
import { OrdersView } from "@/components/orders/orders-view";

export const dynamic = "force-dynamic";

export default async function CommandesPage() {
  const session = await requireSession();
  const [orders, products, warehouses, customers, workspace] = await Promise.all([
    getOrders(session.workspaceId),
    getProductsWithStock(session.workspaceId),
    getWarehouses(session.workspaceId),
    getCustomers(session.workspaceId),
    prisma.workspace.findUnique({
      where: { id: session.workspaceId },
      select: {
        storeName: true,
        phone: true,
        address: true,
        rc: true,
        nif: true,
        nis: true,
        ai: true,
        logoDataUrl: true,
        vatRate: true,
        enableProductionModule: true,
      },
    }),
  ]);

  return (
    <OrdersView
      initialOrders={orders}
      products={products}
      warehouses={warehouses}
      customers={customers}
      isProductionMode={Boolean(workspace?.enableProductionModule)}
      companyInfo={{
        storeName: workspace?.storeName ?? "Mon Entreprise",
        phone: workspace?.phone ?? "",
        address: workspace?.address ?? "",
        rc: workspace?.rc ?? "",
        nif: workspace?.nif ?? "",
        nis: workspace?.nis ?? "",
        ai: workspace?.ai ?? "",
        logoDataUrl: workspace?.logoDataUrl ?? "",
        vatRate: Number(workspace?.vatRate ?? 19),
      }}
    />
  );
}
