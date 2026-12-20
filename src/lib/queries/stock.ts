import { Prisma, type StockMovementType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  getStockStatus,
  type CategoryDTO,
  type MovementDTO,
  type ProductDTO,
  type StockStatus,
  type SupplierOptionDTO,
} from "@/lib/types/stock";

export async function getCategories(): Promise<CategoryDTO[]> {
  const categories = await prisma.category.findMany({
    orderBy: { name: "asc" },
    include: {
      _count: { select: { products: true } },
    },
  });

  return categories.map((cat) => ({
    id: cat.id,
    name: cat.name,
    description: cat.description,
    productCount: cat._count.products,
  }));
}

export interface ProductFilters {
  search?: string;
  categoryId?: string;
  status?: StockStatus | "all";
}

export async function getProducts(
  filters: ProductFilters = {}
): Promise<ProductDTO[]> {
  const where: Prisma.ProductWhereInput = {};

  const search = filters.search?.trim();
  if (search) {
    where.OR = [
      { sku: { contains: search, mode: "insensitive" } },
      { name: { contains: search, mode: "insensitive" } },
      { description: { contains: search, mode: "insensitive" } },
    ];
  }

  if (filters.categoryId && filters.categoryId !== "all") {
    if (filters.categoryId === "none") {
      where.categoryId = null;
    } else {
      where.categoryId = filters.categoryId;
    }
  }

  const products = await prisma.product.findMany({
    where,
    orderBy: { name: "asc" },
    include: { category: { select: { id: true, name: true } } },
  });

  const mapped: ProductDTO[] = products.map((product) => {
    const purchasePrice = Number(product.purchasePrice);
    const salePrice = Number(product.salePrice);
    const quantity = Number(product.quantity);
    const alertLevel = Number(product.alertLevel);
    const marginPercent =
      purchasePrice > 0
        ? Number((((salePrice - purchasePrice) / purchasePrice) * 100).toFixed(1))
        : null;

    return {
      id: product.id,
      sku: product.sku,
      name: product.name,
      description: product.description,
      unit: product.unit,
      purchasePrice,
      salePrice,
      quantity,
      alertLevel,
      categoryId: product.categoryId,
      categoryName: product.category?.name ?? null,
      status: getStockStatus(quantity, alertLevel),
      marginPercent,
    };
  });

  if (filters.status && filters.status !== "all") {
    return mapped.filter((p) => p.status === filters.status);
  }

  return mapped;
}

export async function getSupplierOptions(): Promise<SupplierOptionDTO[]> {
  return prisma.supplier.findMany({
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

export interface MovementFilters {
  search?: string;
  type?: StockMovementType | "all";
  productId?: string;
  limit?: number;
}

export async function getMovements(
  filters: MovementFilters = {}
): Promise<MovementDTO[]> {
  const where: Prisma.StockMovementWhereInput = {};

  if (filters.type && filters.type !== "all") {
    where.type = filters.type;
  }

  if (filters.productId && filters.productId !== "all") {
    where.productId = filters.productId;
  }

  const search = filters.search?.trim();
  if (search) {
    where.OR = [
      { note: { contains: search, mode: "insensitive" } },
      { product: { name: { contains: search, mode: "insensitive" } } },
      { product: { sku: { contains: search, mode: "insensitive" } } },
      { supplier: { name: { contains: search, mode: "insensitive" } } },
      { document: { number: { contains: search, mode: "insensitive" } } },
    ];
  }

  const movements = await prisma.stockMovement.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: filters.limit ?? 150,
    include: {
      product: { select: { id: true, sku: true, name: true, unit: true } },
      supplier: { select: { id: true, name: true } },
      document: { select: { id: true, number: true, type: true } },
    },
  });

  return movements.map((m) => ({
    id: m.id,
    type: m.type,
    quantity: Number(m.quantity),
    previousQuantity:
      m.previousQuantity !== null ? Number(m.previousQuantity) : null,
    newQuantity: m.newQuantity !== null ? Number(m.newQuantity) : null,
    note: m.note,
    createdAt: m.createdAt.toISOString(),
    product: m.product,
    supplier: m.supplier,
    document: m.document,
  }));
}

export interface DashboardStockData {
  totalProducts: number;
  totalCategories: number;
  stockValuePurchase: number;
  stockValueSale: number;
  lowStockCount: number;
  outOfStockCount: number;
  movementsLast30Days: number;
  alertProducts: ProductDTO[];
  recentMovements: MovementDTO[];
}

export async function getDashboardStockData(): Promise<DashboardStockData> {
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const [products, totalCategories, movementsLast30Days, recentMovements] =
    await Promise.all([
      prisma.product.findMany({
        orderBy: [{ quantity: "asc" }, { name: "asc" }],
        include: { category: { select: { id: true, name: true } } },
      }),
      prisma.category.count(),
      prisma.stockMovement.count({
        where: { createdAt: { gte: thirtyDaysAgo } },
      }),
      getMovements({ limit: 8 }),
    ]);

  let stockValuePurchase = 0;
  let stockValueSale = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  const alertProducts: ProductDTO[] = [];

  for (const product of products) {
    const qty = Number(product.quantity);
    const alertLevel = Number(product.alertLevel);
    const purchasePrice = Number(product.purchasePrice);
    const salePrice = Number(product.salePrice);

    if (qty > 0) {
      stockValuePurchase += qty * purchasePrice;
      stockValueSale += qty * salePrice;
    }

    const status = getStockStatus(qty, alertLevel);
    if (status === "out") {
      outOfStockCount += 1;
      lowStockCount += 1;
    } else if (status === "low") {
      lowStockCount += 1;
    }

    if (status !== "ok") {
      alertProducts.push({
        id: product.id,
        sku: product.sku,
        name: product.name,
        description: product.description,
        unit: product.unit,
        purchasePrice,
        salePrice,
        quantity: qty,
        alertLevel,
        categoryId: product.categoryId,
        categoryName: product.category?.name ?? null,
        status,
        marginPercent:
          purchasePrice > 0
            ? Number((((salePrice - purchasePrice) / purchasePrice) * 100).toFixed(1))
            : null,
      });
    }
  }

  return {
    totalProducts: products.length,
    totalCategories,
    stockValuePurchase,
    stockValueSale,
    lowStockCount,
    outOfStockCount,
    movementsLast30Days,
    alertProducts: alertProducts.slice(0, 10),
    recentMovements,
  };
}
