import { Prisma, type StockMovementType } from "@prisma/client";

export class StockIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StockIntegrityError";
  }
}

export interface ApplyStockMovementInput {
  productId: string;
  type: StockMovementType;
  /**
   * Pour IN / OUT : quantité strictement positive.
   * Pour ADJUSTMENT : delta signé (+/-), non nul (ignoré si countedQuantity est fourni).
   */
  quantity: number;
  /** Mode inventaire : fixe le stock réel compté en calculant le delta côté serveur. */
  countedQuantity?: number;
  note?: string | null;
  supplierId?: string | null;
  documentId?: string | null;
  /** Si false (ex: validation de document si besoin spécifique), interdit un stock négatif. */
  allowNegative?: boolean;
}

/**
 * Règle métier critique : toute modification de Product.quantity passe
 * exclusivement par cette fonction à l'intérieur d'une prisma.$transaction.
 * Verrouille la ligne Product (FOR UPDATE) pour garantir la cohérence en réseau local.
 */
export async function applyStockMovement(
  tx: Prisma.TransactionClient,
  input: ApplyStockMovementInput
) {
  const lockedRows = await tx.$queryRaw<
    Array<{ id: string; name: string; unit: string; quantity: Prisma.Decimal }>
  >`
    SELECT "id", "name", "unit", "quantity"
    FROM "Product"
    WHERE "id" = ${input.productId}
    FOR UPDATE
  `;

  const locked = lockedRows[0];
  if (!locked) {
    throw new StockIntegrityError("Produit introuvable.");
  }

  const previousQty = new Prisma.Decimal(locked.quantity);
  let movementQty: Prisma.Decimal;
  let newQty: Prisma.Decimal;

  if (input.type === "IN") {
    const qty = new Prisma.Decimal(input.quantity);
    if (qty.lte(0)) {
      throw new StockIntegrityError(
        "La quantité d'entrée doit être strictement positive."
      );
    }
    movementQty = qty.toDecimalPlaces(3);
    newQty = previousQty.plus(movementQty).toDecimalPlaces(3);
  } else if (input.type === "OUT") {
    const qty = new Prisma.Decimal(input.quantity);
    if (qty.lte(0)) {
      throw new StockIntegrityError(
        "La quantité de sortie doit être strictement positive."
      );
    }
    movementQty = qty.toDecimalPlaces(3);
    newQty = previousQty.minus(movementQty).toDecimalPlaces(3);
  } else {
    // ADJUSTMENT : delta signé OU quantité comptée en inventaire
    if (typeof input.countedQuantity === "number") {
      const target = new Prisma.Decimal(input.countedQuantity).toDecimalPlaces(3);
      if (target.lt(0)) {
        throw new StockIntegrityError(
          "Le stock compté ne peut pas être négatif."
        );
      }
      movementQty = target.minus(previousQty).toDecimalPlaces(3);
      if (movementQty.eq(0)) {
        throw new StockIntegrityError(
          "Aucun écart détecté : le stock saisi est identique au stock actuel."
        );
      }
      newQty = target;
    } else {
      const delta = new Prisma.Decimal(input.quantity).toDecimalPlaces(3);
      if (delta.eq(0)) {
        throw new StockIntegrityError(
          "L'ajustement doit être différent de zéro."
        );
      }
      movementQty = delta;
      newQty = previousQty.plus(delta).toDecimalPlaces(3);
    }
  }

  if (!input.allowNegative && newQty.lt(0)) {
    throw new StockIntegrityError(
      `Stock insuffisant pour « ${locked.name} » (disponible : ${previousQty.toNumber()} ${locked.unit}).`
    );
  }

  const movement = await tx.stockMovement.create({
    data: {
      productId: locked.id,
      type: input.type,
      quantity: movementQty,
      previousQuantity: previousQty,
      newQuantity: newQty,
      note: input.note?.trim() || null,
      supplierId: input.supplierId || null,
      documentId: input.documentId || null,
    },
  });

  await tx.product.update({
    where: { id: locked.id },
    data: { quantity: newQty },
  });

  return { movement, previousQuantity: previousQty, newQuantity: newQty };
}
