// Conversions d'unités, PMP et helpers de coût partagés (Mode Production)

export const PRODUCTION_UNIT_GROUPS = {
  weight: { kg: 1000, g: 1 },
  volume: { L: 1000, mL: 1 },
  length: { m: 1000, cm: 10, mm: 1 },
} as const;

export const ALL_PRODUCTION_UNITS = [
  "pièce",
  "kg",
  "g",
  "L",
  "mL",
  "m",
  "cm",
  "mm",
] as const;

export function getUnitGroup(unit: string): keyof typeof PRODUCTION_UNIT_GROUPS | null {
  for (const [groupName, map] of Object.entries(PRODUCTION_UNIT_GROUPS)) {
    if (Object.prototype.hasOwnProperty.call(map, unit)) {
      return groupName as keyof typeof PRODUCTION_UNIT_GROUPS;
    }
  }
  return null;
}

export function getCompatibleUnits(baseUnit: string): string[] {
  const group = getUnitGroup(baseUnit);
  if (!group) return [baseUnit || "pièce"];
  return Object.keys(PRODUCTION_UNIT_GROUPS[group]);
}

export function convertProductionQty(
  qty: number,
  fromUnit: string,
  toUnit: string
): number {
  const value = Number(qty) || 0;
  if (!fromUnit || !toUnit || fromUnit === toUnit) return value;
  const gFrom = getUnitGroup(fromUnit);
  const gTo = getUnitGroup(toUnit);
  if (!gFrom || gFrom !== gTo) return value;
  const map = PRODUCTION_UNIT_GROUPS[gFrom] as Record<string, number>;
  const fromFactor = map[fromUnit];
  const toFactor = map[toUnit];
  if (!fromFactor || !toFactor) return value;
  return Math.round(((value * fromFactor) / toFactor) * 10000) / 10000;
}

/**
 * Calcule le nouveau coût moyen pondéré (PMP).
 * Si l'ancien stock est <= 0, retourne simplement le nouveau coût unitaire.
 */
export function computeWeightedAverageCost(
  oldStock: number,
  oldCost: number,
  addedQty: number,
  addedUnitCost: number
): number {
  if (addedQty <= 0) return Math.round(oldCost * 100) / 100;
  if (oldStock <= 0) return Math.round(addedUnitCost * 100) / 100;
  const totalQty = oldStock + addedQty;
  const totalValue = oldStock * oldCost + addedQty * addedUnitCost;
  return Math.round((totalValue / totalQty) * 100) / 100;
}

/**
 * Détermine si un motif de mouvement stock correspond à une chute / perte / casse
 * qui doit être comptabilisée automatiquement comme Dépense en Finance.
 */
export function isLossOrScrapReason(reason: string): boolean {
  const r = reason.trim().toLowerCase();
  return (
    r.includes("chute") ||
    r.includes("perte") ||
    r.includes("casse") ||
    r.includes("rebut") ||
    r.includes("vol") ||
    r.includes("péremption") ||
    r.includes("peremption")
  );
}

export function getPriceForTier(
  product: {
    salePrice: number;
    semiWholesalePrice?: number;
    wholesalePrice?: number;
  },
  tier: string
): number {
  if (tier === "WHOLESALE" && (product.wholesalePrice ?? 0) > 0) {
    return Number(product.wholesalePrice);
  }
  if (tier === "SEMI_WHOLESALE" && (product.semiWholesalePrice ?? 0) > 0) {
    return Number(product.semiWholesalePrice);
  }
  return Number(product.salePrice);
}
