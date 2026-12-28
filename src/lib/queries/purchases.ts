import { prisma } from "@/lib/prisma";
import type { PurchasePaymentStatus, PurchaseStatus } from "@prisma/client";

export interface SupplierDTO {
  id: string;
  name: string;
  phone: string;
  address: string;
  rc: string;
  nif: string;
  nis: string;
}

export interface PurchaseItemDTO {
  id: string;
  productId: string;
  productSku: string;
  title: string;
  quantity: number;
  unitCost: number;
  totalLine: number;
}

export interface PurchaseDTO {
  id: string;
  purchaseNumber: string;
  supplierId: string | null;
  supplierName: string;
  supplierPhone: string;
  warehouseId: string | null;
  warehouseName: string | null;
  status: PurchaseStatus;
  purchaseType: string;
  paymentStatus: PurchasePaymentStatus;
  totalAmount: number;
  amountPaid: number;
  returnedAmount: number;
  stockAdded: boolean;
  notes: string | null;
  createdAt: string;
  items: PurchaseItemDTO[];
}

export async function getSuppliers(workspaceId: string): Promise<SupplierDTO[]> {
  const rows = await prisma.supplier.findMany({
    where: { workspaceId },
    orderBy: { name: "asc" },
  });

  return rows.map((s) => ({
    id: s.id,
    name: s.name,
    phone: s.phone,
    address: s.address,
    rc: s.rc,
    nif: s.nif,
    nis: s.nis,
  }));
}

export async function getPurchases(workspaceId: string): Promise<PurchaseDTO[]> {
  const rows = await prisma.purchase.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "desc" },
    include: {
      warehouse: { select: { name: true } },
      items: {
        include: {
          product: { select: { sku: true } },
        },
      },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    purchaseNumber: row.purchaseNumber,
    supplierId: row.supplierId,
    supplierName: row.supplierName,
    supplierPhone: row.supplierPhone,
    warehouseId: row.warehouseId,
    warehouseName: row.warehouse?.name ?? null,
    status: row.status,
    purchaseType: row.purchaseType || "STOCK",
    paymentStatus: row.paymentStatus,
    totalAmount: Number(row.totalAmount),
    amountPaid: Number(row.amountPaid),
    returnedAmount: Number(row.returnedAmount),
    stockAdded: row.stockAdded,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    items: row.items.map((it) => ({
      id: it.id,
      productId: it.productId,
      productSku: it.product.sku,
      title: it.title,
      quantity: Number(it.quantity),
      unitCost: Number(it.unitCost),
      totalLine: Number(it.totalLine),
    })),
  }));
}
