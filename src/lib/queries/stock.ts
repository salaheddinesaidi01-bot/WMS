import { prisma } from "@/lib/prisma";
import type {
  ProductDTO,
  StockMovementDTO,
  WarehouseDTO,
} from "@/lib/types/cod";

export async function getWarehouses(
  workspaceId: string
): Promise<WarehouseDTO[]> {
  return prisma.warehouse.findMany({
    where: { workspaceId },
    orderBy: [{ isDefault: "desc" }, { name: "asc" }],
    select: { id: true, name: true, wilaya: true, isDefault: true },
  });
}

export async function getProductsWithStock(
  workspaceId: string
): Promise<ProductDTO[]> {
  const products = await prisma.product.findMany({
    where: { workspaceId },
    orderBy: { name: "asc" },
    include: {
      stocks: {
        include: { warehouse: { select: { id: true, name: true } } },
      },
    },
  });

  return products.map((p) => {
    const totalAvailable = p.stocks.reduce(
      (sum, s) => sum + s.quantityAvailable,
      0
    );
    const totalReserved = p.stocks.reduce(
      (sum, s) => sum + s.quantityReserved,
      0
    );
    const status: ProductDTO["status"] =
      totalAvailable <= 0
        ? "out"
        : totalAvailable <= p.alertLevel
          ? "low"
          : "ok";

    return {
      id: p.id,
      sku: p.sku,
      name: p.name,
      category: p.category,
      costPrice: Number(p.costPrice),
      salePrice: Number(p.salePrice),
      semiWholesalePrice: Number(p.semiWholesalePrice ?? 0),
      wholesalePrice: Number(p.wholesalePrice ?? 0),
      alertLevel: p.alertLevel,
      isActive: p.isActive,
      totalAvailable,
      totalReserved,
      status,
      stocks: p.stocks.map((s) => ({
        warehouseId: s.warehouseId,
        warehouseName: s.warehouse.name,
        quantityAvailable: s.quantityAvailable,
        quantityReserved: s.quantityReserved,
      })),
    };
  });
}

export async function getStockMovements(
  workspaceId: string,
  limit = 200
): Promise<StockMovementDTO[]> {
  const rows = await prisma.stockMovement.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      product: { select: { id: true, sku: true, name: true } },
      warehouse: { select: { id: true, name: true } },
      order: { select: { id: true, orderNumber: true, status: true } },
      user: { select: { id: true, name: true } },
    },
  });

  return rows.map((m) => ({
    id: m.id,
    type: m.type,
    quantity: m.quantity,
    reason: m.reason,
    note: m.note,
    createdAt: m.createdAt.toISOString(),
    product: m.product,
    warehouse: m.warehouse,
    order: m.order,
    user: m.user,
  }));
}
