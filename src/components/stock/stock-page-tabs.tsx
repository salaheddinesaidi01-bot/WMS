"use client";

import * as React from "react";
import { Box, Factory, Package } from "lucide-react";
import { StockView } from "@/components/stock/stock-view";
import {
  SuppliesPanel,
  type SupplyMovRow,
  type SupplyStockRow,
} from "@/components/stock/supplies-panel";
import {
  RawMaterialsPanel,
  type RawMaterialMovRow,
  type RawMaterialStockRow,
} from "@/components/production/raw-materials-panel";
import { cn } from "@/lib/utils";

type StockViewProps = React.ComponentProps<typeof StockView>;

interface Props {
  products: StockViewProps["products"];
  warehouses: StockViewProps["warehouses"];
  movements: StockViewProps["movements"];
  currency: string;
  enableProductionModule: boolean;
  supplies: SupplyStockRow[];
  supplyMovements: SupplyMovRow[];
  rawMaterials: RawMaterialStockRow[];
  mpMovements: RawMaterialMovRow[];
}

export function StockPageTabs({
  products,
  warehouses,
  movements,
  currency,
  enableProductionModule,
  supplies,
  supplyMovements,
  rawMaterials,
  mpMovements,
}: Props) {
  const [section, setSection] = React.useState<"CATALOG" | "SUPPLIES" | "MP">("CATALOG");

  return (
    <div className="flex flex-col">
      <div className="border-b border-border bg-card/60 px-6 pt-3 pb-2">
        <div className="inline-flex flex-wrap gap-1 rounded-lg border border-border bg-muted/40 p-1 text-xs">
          <button
            type="button"
            onClick={() => setSection("CATALOG")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 font-semibold transition-colors",
              section === "CATALOG"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Package className="h-3.5 w-3.5" />
            Produits &amp; Stock ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setSection("SUPPLIES")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 font-semibold transition-colors",
              section === "SUPPLIES"
                ? "bg-purple-600 text-white shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Box className="h-3.5 w-3.5" />
            Stock Achats / Consommables ({supplies.length})
          </button>
          {enableProductionModule && (
            <button
              type="button"
              onClick={() => setSection("MP")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 font-semibold transition-colors",
                section === "MP"
                  ? "bg-teal-600 text-white shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Factory className="h-3.5 w-3.5" />
              Stock MP ({rawMaterials.length})
            </button>
          )}
        </div>
      </div>

      {section === "CATALOG" && (
        <StockView
          products={products}
          warehouses={warehouses}
          movements={movements}
          currency={currency}
        />
      )}

      {section === "SUPPLIES" && (
        <div className="p-6">
          <SuppliesPanel supplies={supplies} movements={supplyMovements} />
        </div>
      )}

      {section === "MP" && enableProductionModule && (
        <div className="p-6">
          <RawMaterialsPanel rawMaterials={rawMaterials} movements={mpMovements} />
        </div>
      )}
    </div>
  );
}
