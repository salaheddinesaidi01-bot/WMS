import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { FinishedProductsView } from "@/components/production/finished-products-view";

export const dynamic = "force-dynamic";

export default async function ProduitsFinisPage() {
  const session = await requireSession();

  const ws = await prisma.workspace.findUnique({
    where: { id: session.workspaceId },
    select: { enableProductionModule: true },
  });
  if (!ws?.enableProductionModule) {
    redirect("/");
  }

  const [products, rawMaterials, customOrders, runs] = await Promise.all([
    prisma.product.findMany({
      where: { workspaceId: session.workspaceId, isFinishedProduct: true },
      include: {
        stocks: { select: { quantityAvailable: true } },
        recipeItems: {
          include: { rawMaterial: true },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.rawMaterial.findMany({
      where: { workspaceId: session.workspaceId, category: "MP" },
      orderBy: { code: "asc" },
    }),
    prisma.order.findMany({
      where: {
        workspaceId: session.workspaceId,
        isCustomOrder: true,
        status: { notIn: ["CANCELLED", "RETURNED", "DELIVERED"] },
      },
      select: {
        id: true,
        orderNumber: true,
        customerName: true,
        depositAmount: true,
        totalCOD: true,
      },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    prisma.productionRun.findMany({
      where: { workspaceId: session.workspaceId },
      include: {
        product: { select: { sku: true, name: true } },
        order: { select: { orderNumber: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);

  return (
    <FinishedProductsView
      products={products.map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        unit: p.unit,
        category: p.category,
        costPrice: Number(p.costPrice),
        salePrice: Number(p.salePrice),
        semiWholesalePrice: Number(p.semiWholesalePrice),
        wholesalePrice: Number(p.wholesalePrice),
        alertLevel: p.alertLevel,
        isCustomProduct: p.isCustomProduct,
        costMode: p.costMode === "INCLUDED" ? "INCLUDED" : "DETAILED",
        laborCost: Number(p.laborCost),
        energyCost: Number(p.energyCost),
        otherCost: Number(p.otherCost),
        stockQty: p.stocks.reduce((s, st) => s + st.quantityAvailable, 0),
        recipeItems: p.recipeItems.map((i) => ({
          rawMaterialId: i.rawMaterialId,
          rawMaterialName: i.rawMaterial.name,
          rawMaterialUnit: i.rawMaterial.unit,
          rawMaterialCost: Number(i.rawMaterial.costPrice),
          rawMaterialStock: Number(i.rawMaterial.stock),
          quantity: Number(i.quantity),
          unit: i.unit,
        })),
      }))}
      rawMaterials={rawMaterials.map((m) => ({
        id: m.id,
        code: m.code,
        name: m.name,
        unit: m.unit,
        stock: Number(m.stock),
        costPrice: Number(m.costPrice),
      }))}
      customOrders={customOrders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        customerName: o.customerName,
        depositAmount: Number(o.depositAmount),
        totalCOD: Number(o.totalCOD),
      }))}
      runs={runs.map((r) => ({
        id: r.id,
        productSku: r.product.sku,
        productName: r.product.name,
        orderNumber: r.order?.orderNumber ?? null,
        quantity: r.quantity,
        mpCost: Number(r.mpCost),
        extraCost: Number(r.extraCost),
        batchExtraCost: Number(r.batchExtraCost),
        wasteCost: Number(r.wasteCost),
        unitCost: Number(r.unitCost),
        totalCost: Number(r.totalCost),
        note: r.note ?? "",
        createdAt: r.createdAt.toISOString(),
      }))}
    />
  );
}
