"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { X, PackagePlus } from "lucide-react";
import { buyRawMaterial } from "@/lib/actions/production";
import { ALL_PRODUCTION_UNITS } from "@/lib/production-units";
import { formatCurrency as formatDZD } from "@/lib/utils";
import { showErpToast } from "@/components/ui/erp-toast";

export interface RawMaterialOption {
  id: string;
  code: string;
  name: string;
  unit: string;
  stock: number;
  costPrice: number;
}

export interface SupplierOption {
  id: string;
  name: string;
  phone: string;
}

interface BuyMpModalProps {
  open: boolean;
  onClose: () => void;
  rawMaterials: RawMaterialOption[];
  suppliers: SupplierOption[];
}

export function BuyMpModal({
  open,
  onClose,
  rawMaterials,
  suppliers,
}: BuyMpModalProps) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();

  const [rawMaterialId, setRawMaterialId] = React.useState("NEW");
  const [name, setName] = React.useState("");
  const [unit, setUnit] = React.useState("pièce");
  const [alertLevel, setAlertLevel] = React.useState("10");
  const [priceMode, setPriceMode] = React.useState<"UNIT" | "GLOBAL">("UNIT");
  const [quantity, setQuantity] = React.useState("");
  const [price, setPrice] = React.useState("");
  const [supplierId, setSupplierId] = React.useState("");
  const [paymentMode, setPaymentMode] = React.useState<"FULL" | "PARTIAL" | "CREDIT">("FULL");
  const [partialAmount, setPartialAmount] = React.useState("");
  const [account, setAccount] = React.useState("Espèces");

  // Toujours remettre à neuf à chaque ouverture
  React.useEffect(() => {
    if (open) {
      setRawMaterialId("NEW");
      setName("");
      setUnit("pièce");
      setAlertLevel("");
      setPriceMode("UNIT");
      setQuantity("");
      setPrice("");
      setSupplierId("");
      setPaymentMode("FULL");
      setPartialAmount("");
      setAccount("Espèces");
    }
  }, [open]);

  if (!open) return null;

  const qtyNum = Number(quantity) || 0;
  const priceNum = Number(price) || 0;
  const unitCostPreview =
    priceMode === "GLOBAL" ? (qtyNum > 0 ? priceNum / qtyNum : 0) : priceNum;
  const totalPreview = priceMode === "GLOBAL" ? priceNum : qtyNum * priceNum;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await buyRawMaterial({
        rawMaterialId,
        name,
        unit,
        alertLevel: Number(alertLevel) || 0,
        quantity: qtyNum,
        priceMode,
        price: priceNum,
        supplierId,
        paymentMode,
        partialAmount: Number(partialAmount) || 0,
        account,
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur.");
        return;
      }
      showErpToast("ok", res.message ?? "Achat MP enregistré.");
      onClose();
      router.refresh();
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <PackagePlus className="h-4 w-4 text-teal-600" />
            <h3 className="text-base font-bold">Acheter Matière Première (MP)</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Matière première
            </label>
            <select
              value={rawMaterialId}
              onChange={(e) => {
                setRawMaterialId(e.target.value);
                if (e.target.value === "NEW") {
                  setName("");
                  setPrice("");
                  setAlertLevel("");
                }
              }}
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="NEW">+ Nouvelle matière première</option>
              {rawMaterials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.name} (Stock : {m.stock} {m.unit})
                </option>
              ))}
            </select>
          </div>

          {rawMaterialId === "NEW" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Nom de la MP *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Tissu coton, Farine T45..."
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Unité *
                </label>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                >
                  {ALL_PRODUCTION_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Seuil alerte
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={alertLevel}
                  onChange={(e) => setAlertLevel(e.target.value)}
                  placeholder="10"
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Mode de prix</span>
            <div className="inline-flex rounded-lg border border-border bg-muted p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPriceMode("UNIT")}
                className={`rounded-md px-3 py-1 font-medium ${
                  priceMode === "UNIT"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground"
                }`}
              >
                Prix unitaire
              </button>
              <button
                type="button"
                onClick={() => setPriceMode("GLOBAL")}
                className={`rounded-md px-3 py-1 font-medium ${
                  priceMode === "GLOBAL"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground"
                }`}
              >
                Prix global
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Quantité achetée *
              </label>
              <input
                type="number"
                required
                min="0.001"
                step="any"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="0"
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                {priceMode === "GLOBAL" ? "Prix global (DA) *" : "Prix unitaire (DA) *"}
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="any"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0"
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200">
            <span>
              Unitaire : <strong className="tabular-nums">{formatDZD(unitCostPreview)}</strong>
            </span>
            <span>
              Total : <strong className="tabular-nums">{formatDZD(totalPreview)}</strong>
            </span>
          </div>

          <div className="space-y-2.5 rounded-xl border border-border bg-muted/30 p-3 text-xs">
            <div>
              <label className="mb-1 block font-medium text-muted-foreground">
                Fournisseur (optionnel)
              </label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
              >
                <option value="">Sans fournisseur (divers)</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.phone})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block font-medium text-muted-foreground">Paiement</label>
                <select
                  value={paymentMode}
                  onChange={(e) =>
                    setPaymentMode(e.target.value as "FULL" | "PARTIAL" | "CREDIT")
                  }
                  className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="FULL">Payé totalement</option>
                  <option value="PARTIAL">Paiement partiel</option>
                  <option value="CREDIT">Dette fournisseur (Crédit)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-muted-foreground">Compte</label>
                <select
                  value={account}
                  onChange={(e) => setAccount(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="Espèces">Espèces</option>
                  <option value="CCP / BaridiMob">CCP / BaridiMob</option>
                  <option value="Banque">Banque</option>
                </select>
              </div>
            </div>
            {paymentMode === "PARTIAL" && (
              <div>
                <label className="mb-1 block font-medium text-muted-foreground">
                  Montant payé (DA)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={partialAmount}
                  onChange={(e) => setPartialAmount(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs tabular-nums"
                />
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-muted"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={isPending}
            className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
          >
            {isPending ? "Enregistrement..." : "Valider l'achat MP"}
          </button>
        </div>
      </form>
    </div>
  );
}
