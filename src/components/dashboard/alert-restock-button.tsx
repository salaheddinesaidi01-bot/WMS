"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ProductDTO, SupplierOptionDTO } from "@/lib/types/stock";
import { MovementFormDialog } from "@/components/stock/movement-form-dialog";

interface AlertRestockButtonProps {
  product: ProductDTO;
  allProducts: ProductDTO[];
  suppliers: SupplierOptionDTO[];
}

export function AlertRestockButton({
  product,
  allProducts,
  suppliers,
}: AlertRestockButtonProps) {
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="h-7 px-2.5 text-xs"
        onClick={() => setOpen(true)}
      >
        <Plus className="h-3.5 w-3.5" />
        Réappro.
      </Button>
      <MovementFormDialog
        open={open}
        onOpenChange={setOpen}
        products={allProducts}
        suppliers={suppliers}
        defaultProductId={product.id}
        defaultType="IN"
      />
    </>
  );
}
