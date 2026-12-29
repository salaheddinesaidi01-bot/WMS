import type {
  CourierProvider,
  OrderSource,
  OrderStatus,
  StockMovementType,
} from "@prisma/client";

export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string };

export interface WarehouseDTO {
  id: string;
  name: string;
  wilaya: string;
  isDefault: boolean;
}

export interface ProductStockItemDTO {
  warehouseId: string;
  warehouseName: string;
  quantityAvailable: number;
  quantityReserved: number;
}

export interface ProductDTO {
  id: string;
  sku: string;
  name: string;
  category: string;
  costPrice: number;
  salePrice: number;
  semiWholesalePrice?: number;
  wholesalePrice?: number;
  alertLevel: number;
  isActive: boolean;
  totalAvailable: number;
  totalReserved: number;
  status: "ok" | "low" | "out";
  stocks: ProductStockItemDTO[];
}

export interface StockMovementDTO {
  id: string;
  type: StockMovementType;
  quantity: number;
  reason: string;
  note: string | null;
  createdAt: string;
  product: { id: string; sku: string; name: string };
  warehouse: { id: string; name: string };
  order: { id: string; orderNumber: string; status: OrderStatus } | null;
  user: { id: string; name: string } | null;
}

export interface OrderItemDTO {
  id: string;
  productId: string;
  productSku: string;
  title: string;
  quantity: number;
  unitPrice: number;
  totalLine: number;
}

export interface CustomerDTO {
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
}

export interface OrderDTO {
  id: string;
  orderNumber: string;
  externalRef: string | null;
  source: OrderSource;
  status: OrderStatus;
  customerName: string;
  customerPhone: string;
  customerRc: string;
  customerNif: string;
  customerNis: string;
  customerAi: string;
  wilayaCode: string;
  wilayaName: string;
  commune: string;
  address: string;
  subtotal: number;
  shippingFee: number;
  discount: number;
  totalCOD: number;
  amountPaid: number;
  paymentStatus: string;
  returnedAmount: number;
  warehouseId: string | null;
  warehouseName: string | null;
  suggestedCourier: CourierProvider;
  stockReserved: boolean;
  stockDeducted: boolean;
  priceTier?: string;
  isCustomOrder?: boolean;
  depositAmount?: number;
  notes: string | null;
  createdAt: string;
  items: OrderItemDTO[];
}

export interface CreditNoteDTO {
  id: string;
  number: string;
  partyType: string;
  orderId: string | null;
  purchaseId: string | null;
  partyName: string;
  partyPhone: string;
  reason: string;
  totalAmount: number;
  createdAt: string;
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  NEW: "Nouvelle",
  CALLBACK: "À rappeler",
  CONFIRMED: "Confirmée",
  CANCELLED: "Annulée",
  PREPARED: "Préparée",
  SHIPPED: "Expédiée",
  DELIVERED: "Livrée",
  RETURNED: "Retournée",
};

export const ORDER_SOURCE_LABELS: Record<OrderSource, string> = {
  MANUAL: "Manuel",
  CSV: "CSV / Excel",
  GOOGLE_SHEETS: "Google Sheets",
  SHOPIFY: "Shopify",
  WOOCOMMERCE: "WooCommerce",
  YOUCAN: "YouCan",
  API: "API",
};

export const MOVEMENT_TYPE_LABELS: Record<StockMovementType, string> = {
  IN: "Entrée (Achat)",
  OUT: "Sortie (Vente)",
  RESERVE: "Réservation",
  RELEASE: "Libération",
  RETURN: "Entrée (Retour)",
  ADJUSTMENT: "Ajustement",
};

export const COURIER_LABELS: Record<CourierProvider, string> = {
  YALIDINE: "Yalidine Express",
  ZREXPRESS: "ZR Express",
  CUSTOM: "Autre transporteur",
};
