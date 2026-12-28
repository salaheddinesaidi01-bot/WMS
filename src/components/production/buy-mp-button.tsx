"use client";

import * as React from "react";
import { PackagePlus } from "lucide-react";
import {
  BuyMpModal,
  type RawMaterialOption,
  type SupplierOption,
} from "./buy-mp-modal";

interface Props {
  rawMaterials: RawMaterialOption[];
  suppliers: SupplierOption[];
}

export function BuyMpBar({ rawMaterials, suppliers }: Props) {
  const [open, setOpen] = React.useState(false);

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/50 px-4 py-3 dark:border-teal-900 dark:bg-teal-950/20">
      <div className="text-xs text-teal-900 dark:text-teal-200">
        <strong>Mode Production :</strong> achetez et approvisionnez vos{" "}
        <strong>Matières Premières (MP)</strong> ici (suivi fournisseur, dette &amp; PMP).
      </div>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-700"
      >
        <PackagePlus className="h-3.5 w-3.5" />+ Acheter MP
      </button>
      <BuyMpModal
        open={open}
        onClose={() => setOpen(false)}
        rawMaterials={rawMaterials}
        suppliers={suppliers}
      />
    </div>
  );
}
