import { Prisma, type StockMovementType } from "@prisma/client";

export class CodStockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CodStockError";
  }
}

export interface WarehouseMovementInput {
  workspaceId: string;
  warehouseId: string;
  productId: string;
  type: StockMovementType;
  /**
   * Pour IN / OUT / RESERVE / RELEASE / RETURN : entier strictement positif.
   * Pour ADJUSTMENT : delta signé (+/-), non nul.
   */
  quantity: number;
  /** Si true avec type="OUT", déduit quantityReserved au lieu de quantityAvailable. */
  fromReserved?: boolean;
  orderId?: string | null;
  purchaseId?: string | null;
  userId?: string | null;
  reason?: string | null;
  note?: string | null;
}

/**
 * Moteur transactionnel du stock multi-entrepôts synchronisé aux commandes COD.
 * Verrouille la ligne WarehouseStock (FOR UPDATE) pour garantir 0 conflit.
 */
export async function applyWarehouseStockMovement(
  tx: Prisma.TransactionClient,
  input: WarehouseMovementInput
) {
  if (!Number.isInteger(input.quantity)) {
    throw new CodStockError("La quantité doit être un nombre entier.");
  }
  if (input.type !== "ADJUSTMENT" && input.quantity <= 0) {
    throw new CodStockError("La quantité doit être strictement positive.");
  }
  if (input.type === "ADJUSTMENT" && input.quantity === 0) {
    throw new CodStockError("L'ajustement doit être différent de zéro.");
  }

  const product = await tx.product.findFirst({
    where: { id: input.productId, workspaceId: input.workspaceId },
    select: { id: true, name: true, sku: true },
  });
  if (!product) {
    throw new CodStockError("Produit introuvable dans cet espace de travail.");
  }

  // S'assurer que la ligne WarehouseStock existe avant de la verrouiller
  await tx.warehouseStock.upsert({
    where: {
      warehouseId_productId: {
        warehouseId: input.warehouseId,
        productId: input.productId,
      },
    },
    update: {},
    create: {
      warehouseId: input.warehouseId,
      productId: input.productId,
      quantityAvailable: 0,
      quantityReserved: 0,
    },
  });

  const lockedRows = await tx.$queryRaw<
    Array<{ id: string; quantityAvailable: number; quantityReserved: number }>
  >`
    SELECT "id", "quantityAvailable", "quantityReserved"
    FROM "WarehouseStock"
    WHERE "warehouseId" = ${input.warehouseId} AND "productId" = ${input.productId}
    FOR UPDATE
  `;

  const stock = lockedRows[0];
  if (!stock) {
    throw new CodStockError("Ligne de stock introuvable.");
  }

  let nextAvailable = stock.quantityAvailable;
  let nextReserved = stock.quantityReserved;

  switch (input.type) {
    case "IN":
    case "RETURN":
      nextAvailable += input.quantity;
      break;
    case "OUT":
      if (input.fromReserved) {
        if (stock.quantityReserved < input.quantity) {
          throw new CodStockError(
            `Stock réservé insuffisant pour « ${product.name} » (${stock.quantityReserved} réservé).`
          );
        }
        nextReserved -= input.quantity;
      } else {
        if (stock.quantityAvailable < input.quantity) {
          throw new CodStockError(
            `Stock disponible insuffisant pour « ${product.name} » (${stock.quantityAvailable} dispo).`
          );
        }
        nextAvailable -= input.quantity;
      }
      break;
    case "RESERVE":
      if (stock.quantityAvailable < input.quantity) {
        throw new CodStockError(
          `Stock disponible insuffisant pour réserver « ${product.name} » (${stock.quantityAvailable} dispo, ${input.quantity} demandé).`
        );
      }
      nextAvailable -= input.quantity;
      nextReserved += input.quantity;
      break;
    case "RELEASE":
      if (stock.quantityReserved < input.quantity) {
        // Tolérance sécurisée si déjà libéré partiellement
        const releasable = Math.min(stock.quantityReserved, input.quantity);
        nextReserved -= releasable;
        nextAvailable += releasable;
      } else {
        nextReserved -= input.quantity;
        nextAvailable += input.quantity;
      }
      break;
    case "ADJUSTMENT":
      nextAvailable += input.quantity;
      if (nextAvailable < 0) {
        throw new CodStockError(
          `L'ajustement rendrait le stock disponible négatif pour « ${product.name} ».`
        );
      }
      break;
  }

  await tx.warehouseStock.update({
    where: { id: stock.id },
    data: {
      quantityAvailable: nextAvailable,
      quantityReserved: nextReserved,
    },
  });

  const movement = await tx.stockMovement.create({
    data: {
      workspaceId: input.workspaceId,
      warehouseId: input.warehouseId,
      productId: input.productId,
      orderId: input.orderId ?? null,
      purchaseId: input.purchaseId ?? null,
      userId: input.userId ?? null,
      type: input.type,
      quantity: input.quantity,
      reason: input.reason?.trim() || "",
      note: input.note?.trim() || null,
    },
  });

  return { movement, quantityAvailable: nextAvailable, quantityReserved: nextReserved };
}
