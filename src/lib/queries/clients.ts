import { prisma } from "@/lib/prisma";

export interface ClientOrderSummaryDTO {
  id: string;
  orderNumber: string;
  status: string;
  totalCOD: number;
  returnedAmount: number;
  amountPaid: number;
  remaining: number;
  createdAt: string;
  items: {
    productId: string;
    title: string;
    quantity: number;
    unitPrice: number;
  }[];
}

export interface ClientReturnDTO {
  id: string;
  number: string;
  orderId: string | null;
  partyName: string;
  partyPhone: string;
  reason: string;
  totalAmount: number;
  createdAt: string;
  items: {
    productId: string;
    title: string;
    quantity: number;
    unitPrice: number;
    totalLine: number;
  }[];
}

export interface ClientDetailDTO {
  id: string;
  name: string;
  phone: string;
  wilayaCode: string;
  wilayaName: string;
  commune: string;
  address: string;
  rc: string;
  nif: string;
  nis: string;
  ai: string;
  ordersCount: number;
  totalSales: number;
  totalPaid: number;
  totalDebt: number;
  totalReturned: number;
  orders: ClientOrderSummaryDTO[];
}

export async function getClientsPortalData(workspaceId: string) {
  const [customers, orders, creditNotes] = await Promise.all([
    prisma.customer.findMany({
      where: { workspaceId },
      orderBy: { name: "asc" },
    }),
    prisma.order.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
      include: { items: true },
    }),
    prisma.creditNote.findMany({
      where: { workspaceId, partyType: "CLIENT" },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const ordersByPhone = new Map<string, ClientOrderSummaryDTO[]>();
  const returnableOrders: ClientOrderSummaryDTO[] = [];

  for (const o of orders) {
    const net = Math.max(0, Number(o.totalCOD) - Number(o.returnedAmount));
    const paid = Number(o.amountPaid);
    const remaining =
      !["CANCELLED", "RETURNED"].includes(o.status) ? Math.max(0, net - paid) : 0;

    const dto: ClientOrderSummaryDTO = {
      id: o.id,
      orderNumber: o.orderNumber,
      status: o.status,
      totalCOD: Number(o.totalCOD),
      returnedAmount: Number(o.returnedAmount),
      amountPaid: paid,
      remaining,
      createdAt: o.createdAt.toISOString(),
      items: o.items.map((it) => ({
        productId: it.productId,
        title: it.title,
        quantity: it.quantity,
        unitPrice: Number(it.unitPrice),
      })),
    };

    const list = ordersByPhone.get(o.customerPhone) ?? [];
    list.push(dto);
    ordersByPhone.set(o.customerPhone, list);

    if (["CONFIRMED", "PREPARED", "SHIPPED", "DELIVERED"].includes(o.status)) {
      returnableOrders.push(dto);
    }
  }

  const clients: ClientDetailDTO[] = customers.map((c) => {
    const cOrders = ordersByPhone.get(c.phone) ?? [];
    const activeOrders = cOrders.filter(
      (o) => !["CANCELLED", "RETURNED"].includes(o.status)
    );
    const totalSales = activeOrders.reduce((s, o) => s + o.totalCOD, 0);
    const totalPaid = activeOrders.reduce((s, o) => s + o.amountPaid, 0);
    const totalDebt = activeOrders.reduce((s, o) => s + o.remaining, 0);
    const totalReturned = activeOrders.reduce((s, o) => s + o.returnedAmount, 0);

    return {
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
      ordersCount: cOrders.length,
      totalSales,
      totalPaid,
      totalDebt,
      totalReturned,
      orders: cOrders,
    };
  });

  const returns: ClientReturnDTO[] = creditNotes.map((cn) => ({
    id: cn.id,
    number: cn.number,
    orderId: cn.orderId,
    partyName: cn.partyName,
    partyPhone: cn.partyPhone,
    reason: cn.reason,
    totalAmount: Number(cn.totalAmount),
    createdAt: cn.createdAt.toISOString(),
    items: Array.isArray(cn.items)
      ? (cn.items as unknown as ClientReturnDTO["items"])
      : [],
  }));

  return { clients, returns, returnableOrders };
}
