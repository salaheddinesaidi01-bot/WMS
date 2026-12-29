import { prisma } from "@/lib/prisma";
import type { CustomerDTO, OrderDTO } from "@/lib/types/cod";

export async function getCustomers(workspaceId: string): Promise<CustomerDTO[]> {
  const rows = await prisma.customer.findMany({
    where: { workspaceId },
    orderBy: { name: "asc" },
  });

  return rows.map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    wilayaCode: c.wilayaCode,
    wilayaName: c.wilayaName,
    commune: c.commune,
    address: c.address,
    rc: c.rc,
    nif: c.nif,
    nis: c.nis,
    ai: c.ai,
  }));
}

export async function getOrders(workspaceId: string): Promise<OrderDTO[]> {
  const rows = await prisma.order.findMany({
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
    orderNumber: row.orderNumber,
    externalRef: row.externalRef,
    source: row.source,
    status: row.status,
    customerName: row.customerName,
    customerPhone: row.customerPhone,
    customerRc: row.customerRc,
    customerNif: row.customerNif,
    customerNis: row.customerNis,
    customerAi: row.customerAi,
    wilayaCode: row.wilayaCode,
    wilayaName: row.wilayaName,
    commune: row.commune,
    address: row.address,
    subtotal: Number(row.subtotal),
    shippingFee: Number(row.shippingFee),
    discount: Number(row.discount),
    totalCOD: Number(row.totalCOD),
    amountPaid: Number(row.amountPaid),
    paymentStatus: row.paymentStatus,
    returnedAmount: Number(row.returnedAmount),
    warehouseId: row.warehouseId,
    warehouseName: row.warehouse?.name ?? null,
    suggestedCourier: row.suggestedCourier,
    stockReserved: row.stockReserved,
    stockDeducted: row.stockDeducted,
    priceTier: row.priceTier,
    isCustomOrder: row.isCustomOrder,
    depositAmount: Number(row.depositAmount ?? 0),
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
    items: row.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productSku: item.product.sku,
      title: item.title,
      quantity: Number(item.quantity),
      unitPrice: Number(item.unitPrice),
      totalLine: Number(item.totalLine),
    })),
  }));
}
