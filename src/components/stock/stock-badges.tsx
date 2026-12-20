import type { StockMovementType } from "@prisma/client";
import { ArrowDownLeft, ArrowUpRight, SlidersHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { StockStatus } from "@/lib/types/stock";
import { formatQuantity } from "@/lib/utils";

export function StockStatusBadge({ status }: { status: StockStatus }) {
  if (status === "out") {
    return <Badge variant="destructive">Rupture</Badge>;
  }
  if (status === "low") {
    return <Badge variant="warning">Stock faible</Badge>;
  }
  return <Badge variant="success">Normal</Badge>;
}

export function MovementTypeBadge({ type }: { type: StockMovementType }) {
  if (type === "IN") {
    return (
      <Badge variant="success" className="gap-1">
        <ArrowDownLeft className="h-3 w-3" />
        Entrée
      </Badge>
    );
  }
  if (type === "OUT") {
    return (
      <Badge variant="warning" className="gap-1">
        <ArrowUpRight className="h-3 w-3" />
        Sortie
      </Badge>
    );
  }
  return (
    <Badge
      variant="outline"
      className="gap-1 border-blue-200 bg-blue-50 text-blue-700"
    >
      <SlidersHorizontal className="h-3 w-3" />
      Ajustement
    </Badge>
  );
}

export function formatMovementSignedQuantity(
  type: StockMovementType,
  quantity: number,
  unit: string
): { label: string; className: string } {
  if (type === "IN") {
    return {
      label: `+${formatQuantity(quantity)} ${unit}`,
      className: "text-emerald-700 font-semibold tabular-nums",
    };
  }
  if (type === "OUT") {
    return {
      label: `-${formatQuantity(quantity)} ${unit}`,
      className: "text-amber-700 font-semibold tabular-nums",
    };
  }
  const sign = quantity > 0 ? "+" : "";
  return {
    label: `${sign}${formatQuantity(quantity)} ${unit}`,
    className:
      quantity >= 0
        ? "text-blue-700 font-semibold tabular-nums"
        : "text-red-700 font-semibold tabular-nums",
  };
}
