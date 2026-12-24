import type { Metadata } from "next";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  getProductsWithStock,
  getStockMovements,
  getWarehouses,
} from "@/lib/queries/stock";
import { StockView } from "@/components/stock/stock-view";

export const metadata: Metadata = {
  title: "Gestion de stock",
};

export const dynamic = "force-dynamic";

export default async function StockPage() {
  const session = await requireSession();
  const [products, warehouses, movements, workspace] = await Promise.all([
    getProductsWithStock(session.workspaceId),
    getWarehouses(session.workspaceId),
    getStockMovements(session.workspaceId, 200),
    prisma.workspace.findUnique({
      where: { id: session.workspaceId },
      select: { currency: true },
    }),
  ]);

  return (
    <StockView
      products={products}
      warehouses={warehouses}
      movements={movements}
      currency={workspace?.currency ?? "DZD"}
    />
  );
}
