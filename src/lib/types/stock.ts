import { Prisma, StockMovementType } from "@prisma/client";

export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string };

export interface CategoryDTO {
  id: string;
  name: string;
  description: string | null;
  productCount: number;
}

export type StockStatus = "ok" | "low" | "out";

export interface ProductDTO {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  unit: string;
  purchasePrice: number;
  salePrice: number;
  quantity: number;
  alertLevel: number;
  categoryId: string | null;
  categoryName: string | null;
  status: StockStatus;
  marginPercent: number | null;
}

export interface MovementDTO {
  id: string;
  type: StockMovementType;
  quantity: number;
  previousQuantity: number | null;
  newQuantity: number | null;
  note: string | null;
  createdAt: string;
  product: {
    id: string;
    sku: string;
    name: string;
    unit: string;
  };
  supplier: {
    id: string;
    name: string;
  } | null;
  document: {
    id: string;
    number: string;
    type: "BL" | "INVOICE";
  } | null;
}

export interface SupplierOptionDTO {
  id: string;
  name: string;
}

export function getStockStatus(quantity: number, alertLevel: number): StockStatus {
  if (quantity <= 0) return "out";
  if (quantity <= alertLevel) return "low";
  return "ok";
}

export function isPrismaUniqueError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

export function isPrismaForeignKeyError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2003"
  );
}

export const COMMON_UNITS = [
  "pièce",
  "kg",
  "g",
  "litre",
  "mètre",
  "carton",
  "boîte",
  "lot",
  "palette",
] as const;
