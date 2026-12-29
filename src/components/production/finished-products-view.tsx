"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Copy, Factory, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  deleteFinishedProduct,
  duplicateFinishedProduct,
  runProduction,
  saveFinishedProduct,
} from "@/lib/actions/production";
import {
  ALL_PRODUCTION_UNITS,
  computeWeightedAverageCost,
  convertProductionQty,
  getCompatibleUnits,
} from "@/lib/production-units";
import { formatCurrency as formatDZD } from "@/lib/utils";
import { showErpToast } from "@/components/ui/erp-toast";

export interface FinishedProductRow {
  id: string;
  sku: string;
  name: string;
  unit: string;
  category: string;
  costPrice: number;
  salePrice: number;
  semiWholesalePrice: number;
  wholesalePrice: number;
  alertLevel: number;
  isCustomProduct: boolean;
  costMode: "DETAILED" | "INCLUDED";
  laborCost: number;
  energyCost: number;
  otherCost: number;
  stockQty: number;
  recipeItems: Array<{
    rawMaterialId: string;
    rawMaterialName: string;
    rawMaterialUnit: string;
    rawMaterialCost: number;
    rawMaterialStock: number;
    quantity: number;
    unit: string;
  }>;
}

export interface RawMaterialLite {
  id: string;
  code: string;
  name: string;
  unit: string;
  stock: number;
  costPrice: number;
}

export interface CustomOrderLite {
  id: string;
  orderNumber: string;
  customerName: string;
  depositAmount: number;
  totalCOD: number;
}

export interface ProductionRunRow {
  id: string;
  productSku: string;
  productName: string;
  orderNumber: string | null;
  quantity: number;
  mpCost: number;
  extraCost: number;
  batchExtraCost: number;
  wasteCost: number;
  unitCost: number;
  totalCost: number;
  note: string;
  createdAt: string;
}

interface Props {
  products: FinishedProductRow[];
  rawMaterials: RawMaterialLite[];
  customOrders: CustomOrderLite[];
  runs: ProductionRunRow[];
}

export function FinishedProductsView({
  products,
  rawMaterials,
  customOrders,
  runs,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [subTab, setSubTab] = React.useState<"PRODUCTS" | "HISTORY">("PRODUCTS");

  // Modal Créer / Modifier Produit fini
  const [bomOpen, setBomOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | undefined>(undefined);
  const [editingSku, setEditingSku] = React.useState<string>("");
  const [name, setName] = React.useState("");
  const [unit, setUnit] = React.useState("pièce");
  const [isCustomProduct, setIsCustomProduct] = React.useState(false);
  const [costMode, setCostMode] = React.useState<"DETAILED" | "INCLUDED">("DETAILED");
  const [salePrice, setSalePrice] = React.useState("");
  const [semiWholesalePrice, setSemiWholesalePrice] = React.useState("");
  const [wholesalePrice, setWholesalePrice] = React.useState("");
  const [alertLevel, setAlertLevel] = React.useState("");
  const [initialStock, setInitialStock] = React.useState("");
  const [laborCost, setLaborCost] = React.useState("0");
  const [energyCost, setEnergyCost] = React.useState("0");
  const [otherCost, setOtherCost] = React.useState("0");
  const [recipeLines, setRecipeLines] = React.useState<
    Array<{ rawMaterialId: string; quantity: string; unit: string }>
  >([]);

  // Modal Produire
  const [prodModalOpen, setProdModalOpen] = React.useState(false);
  const [activeProd, setActiveProd] = React.useState<FinishedProductRow | null>(null);
  const [prodQty, setProdQty] = React.useState("1");
  const [batchExtraCost, setBatchExtraCost] = React.useState("0");
  const [wasteCost, setWasteCost] = React.useState("0");
  const [orderId, setOrderId] = React.useState("");
  const [prodNote, setProdNote] = React.useState("");
  const [ofLines, setOfLines] = React.useState<
    Array<{ rawMaterialId: string; quantity: string; unit: string }>
  >([]);

  function openNewBom(custom: boolean) {
    setEditingId(undefined);
    setEditingSku("");
    setName("");
    setUnit("pièce");
    setIsCustomProduct(custom);
    setCostMode("DETAILED");
    setSalePrice("");
    setSemiWholesalePrice("");
    setWholesalePrice("");
    setAlertLevel("");
    setInitialStock("");
    setLaborCost("0");
    setEnergyCost("0");
    setOtherCost("0");
    setRecipeLines([]);
    setBomOpen(true);
  }

  function openEditBom(p: FinishedProductRow) {
    setEditingId(p.id);
    setEditingSku(p.sku);
    setName(p.name);
    setUnit(p.unit || "pièce");
    setIsCustomProduct(p.isCustomProduct);
    setCostMode(p.costMode);
    setSalePrice(String(p.salePrice));
    setSemiWholesalePrice(p.semiWholesalePrice > 0 ? String(p.semiWholesalePrice) : "");
    setWholesalePrice(p.wholesalePrice > 0 ? String(p.wholesalePrice) : "");
    setAlertLevel(String(p.alertLevel));
    setInitialStock("");
    setLaborCost(String(p.laborCost));
    setEnergyCost(String(p.energyCost));
    setOtherCost(String(p.otherCost));
    setRecipeLines(
      p.recipeItems.map((i) => ({
        rawMaterialId: i.rawMaterialId,
        quantity: String(i.quantity),
        unit: i.unit,
      }))
    );
    setBomOpen(true);
  }

  function openProduceModal(p: FinishedProductRow) {
    setActiveProd(p);
    setProdQty("1");
    setBatchExtraCost("0");
    setWasteCost("0");
    setOrderId("");
    setProdNote("");
    setOfLines(
      p.recipeItems.map((i) => ({
        rawMaterialId: i.rawMaterialId,
        quantity: String(i.quantity),
        unit: i.unit,
      }))
    );
    setProdModalOpen(true);
  }

  function syncOfLinesQty(newQtyStr: string) {
    setProdQty(newQtyStr);
    const q = Math.max(1, Number(newQtyStr) || 1);
    if (!activeProd) return;
    setOfLines(
      activeProd.recipeItems.map((i) => ({
        rawMaterialId: i.rawMaterialId,
        quantity: String(Math.round(i.quantity * q * 1000) / 1000),
        unit: i.unit,
      }))
    );
  }

  function computeMaxCap(p: FinishedProductRow): number | null {
    if (p.recipeItems.length === 0) return null;
    let maxU = Infinity;
    for (const item of p.recipeItems) {
      const needBase = convertProductionQty(item.quantity, item.unit, item.rawMaterialUnit);
      if (needBase <= 0) continue;
      maxU = Math.min(maxU, Math.floor(item.rawMaterialStock / needBase));
    }
    return maxU === Infinity ? null : Math.max(0, maxU);
  }

  function handleSaveBom(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveFinishedProduct({
        id: editingId,
        name,
        unit,
        isCustomProduct,
        costMode,
        salePrice: Number(salePrice) || 0,
        semiWholesalePrice: Number(semiWholesalePrice) || 0,
        wholesalePrice: Number(wholesalePrice) || 0,
        alertLevel: Number(alertLevel) || 5,
        initialStock: editingId ? 0 : Math.max(0, Number(initialStock) || 0),
        laborCost: Number(laborCost) || 0,
        energyCost: Number(energyCost) || 0,
        otherCost: Number(otherCost) || 0,
        recipeItems: recipeLines
          .filter((l) => l.rawMaterialId && Number(l.quantity) > 0)
          .map((l) => ({
            rawMaterialId: l.rawMaterialId,
            quantity: Number(l.quantity),
            unit: l.unit,
          })),
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur.");
        return;
      }
      showErpToast("ok", res.message ?? "Enregistré.");
      setBomOpen(false);
      router.refresh();
    });
  }

  function handleProduce(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProd) return;
    startTransition(async () => {
      const res = await runProduction({
        productId: activeProd.id,
        quantity: Number(prodQty) || 1,
        batchExtraCost: Number(batchExtraCost) || 0,
        wasteCost: Number(wasteCost) || 0,
        orderId,
        note: prodNote,
        materials: ofLines
          .filter((l) => l.rawMaterialId && Number(l.quantity) > 0)
          .map((l) => ({
            rawMaterialId: l.rawMaterialId,
            quantity: Number(l.quantity),
            unit: l.unit,
          })),
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur.");
        return;
      }
      showErpToast("ok", res.message ?? "Production enregistrée.");
      setProdModalOpen(false);
      router.refresh();
    });
  }

  const totalStockQty = products.reduce((s, p) => s + p.stockQty, 0);
  const totalStockVal = products.reduce((s, p) => s + p.stockQty * p.costPrice, 0);

  // Preview PMP inside Produce modal
  const prodPreview = React.useMemo(() => {
    if (!activeProd) return null;
    const q = Math.max(1, Number(prodQty) || 1);
    let mpTotal = 0;
    for (const l of ofLines) {
      const mp = rawMaterials.find((x) => x.id === l.rawMaterialId);
      if (!mp) continue;
      const baseQty = convertProductionQty(Number(l.quantity) || 0, l.unit, mp.unit);
      mpTotal += baseQty * mp.costPrice;
    }
    const baseExtra =
      activeProd.costMode === "INCLUDED"
        ? 0
        : (activeProd.laborCost + activeProd.energyCost + activeProd.otherCost) * q;
    const lotTotal = mpTotal + baseExtra + (Number(batchExtraCost) || 0);
    const lotUnit = lotTotal / q;
    const nextPmp = computeWeightedAverageCost(
      activeProd.stockQty,
      activeProd.costPrice,
      q,
      lotUnit
    );
    return { lotTotal, lotUnit, nextPmp };
  }, [activeProd, prodQty, ofLines, batchExtraCost, rawMaterials]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <Factory className="h-6 w-6 text-teal-600" />
          <h1 className="text-2xl font-bold tracking-tight">Produits finis</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => openNewBom(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 py-2 text-xs font-semibold hover:bg-muted"
          >
            <Plus className="h-3.5 w-3.5" /> Produit personnalisé
          </button>
          <button
            onClick={() => openNewBom(false)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" /> Ajouter à la gamme
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">Produits finis (Gamme)</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">{products.length}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">Quantité totale en stock</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-blue-600">
            {totalStockQty}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="text-xs text-muted-foreground">Valeur stock fini (PMP)</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-600">
            {formatDZD(totalStockVal)}
          </div>
        </div>
      </div>

      <div className="inline-flex rounded-lg border border-border bg-card p-1 text-xs">
        <button
          onClick={() => setSubTab("PRODUCTS")}
          className={`rounded-md px-3 py-1.5 font-medium ${
            subTab === "PRODUCTS"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Gamme &amp; Production ({products.length})
        </button>
        <button
          onClick={() => setSubTab("HISTORY")}
          className={`rounded-md px-3 py-1.5 font-medium ${
            subTab === "HISTORY"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Historique des lots ({runs.length})
        </button>
      </div>

      {subTab === "PRODUCTS" ? (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/60 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Réf / Produit</th>
                  <th className="px-4 py-3 text-right font-semibold">Coût (PMP)</th>
                  <th className="px-4 py-3 text-right font-semibold">Tarifs (D / DG / G)</th>
                  <th className="px-4 py-3 text-right font-semibold">Marge détail</th>
                  <th className="px-4 py-3 text-right font-semibold">Stock fini</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {products.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-12 text-center text-xs text-muted-foreground"
                    >
                      Aucun produit fini créé. Cliquez sur « + Ajouter à la gamme » ou « + Produit
                      personnalisé ».
                    </td>
                  </tr>
                ) : (
                  products.map((p) => {
                    const maxCap = computeMaxCap(p);
                    const margin = p.salePrice - p.costPrice;
                    const marginPct =
                      p.salePrice > 0 ? Math.round((margin / p.salePrice) * 1000) / 10 : 0;
                    return (
                      <tr key={p.id} className="hover:bg-muted/30">
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium">{p.name}</span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                p.isCustomProduct
                                  ? "border-purple-200 bg-purple-50 text-purple-700"
                                  : "border-blue-200 bg-blue-50 text-blue-700"
                              }`}
                            >
                              {p.isCustomProduct ? "Sur mesure" : "Gamme"}
                            </span>
                            {maxCap !== null && (
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                                  maxCap > 0
                                    ? "border-teal-200 bg-teal-50 text-teal-700"
                                    : "border-rose-200 bg-rose-50 text-rose-700"
                                }`}
                              >
                                Max : {maxCap} u
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-xs text-muted-foreground">
                            {p.sku} • {p.costMode === "INCLUDED" ? "Frais inclus PV" : "Coûts détaillés"}
                          </div>
                          {p.recipeItems.length > 0 && (
                            <div className="mt-0.5 text-[11px] text-muted-foreground">
                              MP/u :{" "}
                              {p.recipeItems
                                .map((m) => `${m.quantity} ${m.unit} ${m.rawMaterialName}`)
                                .join(" · ")}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                          {formatDZD(p.costPrice)}
                        </td>
                        <td className="px-4 py-3 text-right text-xs tabular-nums">
                          <div className="font-semibold text-foreground">
                            {formatDZD(p.salePrice)}
                          </div>
                          {(p.semiWholesalePrice > 0 || p.wholesalePrice > 0) && (
                            <div className="text-[10px] text-muted-foreground">
                              {p.semiWholesalePrice > 0 && `DG: ${formatDZD(p.semiWholesalePrice)} `}
                              {p.wholesalePrice > 0 && `· G: ${formatDZD(p.wholesalePrice)}`}
                            </div>
                          )}
                        </td>
                        <td
                          className={`px-4 py-3 text-right text-xs font-semibold tabular-nums ${
                            margin >= 0 ? "text-emerald-600" : "text-rose-600"
                          }`}
                        >
                          <div>
                            {margin >= 0 ? "+" : ""}
                            {formatDZD(margin)}
                          </div>
                          <div className="text-[10px] font-normal text-muted-foreground">
                            {marginPct}%
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums">
                          {p.stockQty}{" "}
                          <span className="text-xs font-normal text-muted-foreground">
                            {p.unit}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              onClick={() => openProduceModal(p)}
                              className="rounded-md bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
                            >
                              + Produire
                            </button>
                            <button
                              onClick={() => openEditBom(p)}
                              title="Modifier"
                              className="rounded-md border border-border p-1.5 hover:bg-muted"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() =>
                                startTransition(async () => {
                                  const res = await duplicateFinishedProduct(p.id);
                                  showErpToast(
                                    res.ok ? "ok" : "err",
                                    res.ok ? res.message ?? "Dupliqué." : res.error ?? "Erreur."
                                  );
                                  router.refresh();
                                })
                              }
                              title="Dupliquer"
                              className="rounded-md border border-border p-1.5 hover:bg-muted"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                if (!confirm(`Supprimer « ${p.name} » ?`)) return;
                                startTransition(async () => {
                                  const res = await deleteFinishedProduct(p.id);
                                  showErpToast(
                                    res.ok ? "ok" : "err",
                                    res.ok ? res.message ?? "Supprimé." : res.error ?? "Erreur."
                                  );
                                  router.refresh();
                                });
                              }}
                              title="Supprimer"
                              className="rounded-md border border-border p-1.5 text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/60 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Produit</th>
                  <th className="px-4 py-3 text-right">Qté</th>
                  <th className="px-4 py-3 text-right">Coût / u</th>
                  <th className="px-4 py-3 text-right">Chutes / Pertes</th>
                  <th className="px-4 py-3">Commande liée</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {runs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-xs text-muted-foreground">
                      Aucune production enregistrée.
                    </td>
                  </tr>
                ) : (
                  runs.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 text-xs tabular-nums text-muted-foreground">
                        {new Date(r.createdAt).toLocaleDateString("fr-DZ")}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-medium">{r.productName}</span>{" "}
                        <span className="font-mono text-xs text-muted-foreground">
                          ({r.productSku})
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums">+{r.quantity}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatDZD(r.unitCost)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-rose-600">
                        {r.wasteCost > 0 ? `-${formatDZD(r.wasteCost)}` : "—"}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                        {r.orderNumber ?? "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Créer / Modifier Produit fini */}
      {bomOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBomOpen(false);
          }}
        >
          <form
            onSubmit={handleSaveBom}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold">
                {editingId ? "Modifier le produit fini" : "Nouveau produit fini"}
              </h3>
              <button type="button" onClick={() => setBomOpen(false)}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Référence (auto)
                </label>
                <input
                  type="text"
                  readOnly
                  value={editingId ? editingSku : "Automatique (PR01, PR02...)"}
                  className="w-full rounded-lg border border-border bg-muted px-3 py-2 font-mono text-xs text-muted-foreground"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">Type</label>
                <select
                  value={isCustomProduct ? "CUSTOM" : "STANDARD"}
                  onChange={(e) => setIsCustomProduct(e.target.value === "CUSTOM")}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="STANDARD">Notre gamme (standard)</option>
                  <option value="CUSTOM">Produit personnalisé (sur mesure)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Unité de fabrication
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
              {!editingId ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Quantité en stock (initiale)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={initialStock}
                    onChange={(e) => setInitialStock(e.target.value)}
                    placeholder="0"
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              ) : (
                <div className="flex items-end">
                  <span className="text-xs text-muted-foreground pb-2">
                    Pour ajouter du stock, utilisez <strong>+ Produire</strong>.
                  </span>
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Nom du produit *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Prix détail (DA) *
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  step="any"
                  value={salePrice}
                  onChange={(e) => setSalePrice(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Seuil alerte stock
                </label>
                <input
                  type="number"
                  min="0"
                  value={alertLevel}
                  onChange={(e) => setAlertLevel(e.target.value)}
                  placeholder="5"
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Prix demi-gros (DA, opt.)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={semiWholesalePrice}
                  onChange={(e) => setSemiWholesalePrice(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Prix gros (DA, opt.)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={wholesalePrice}
                  onChange={(e) => setWholesalePrice(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase text-muted-foreground">
                  Matières premières (optionnel)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const first = rawMaterials[0];
                    if (!first) return;
                    setRecipeLines((prev) => [
                      ...prev,
                      { rawMaterialId: first.id, quantity: "1", unit: first.unit },
                    ]);
                  }}
                  className="rounded-md border border-border bg-card px-2 py-1 text-[11px] font-semibold"
                >
                  + Ajouter MP
                </button>
              </div>
              {recipeLines.length === 0 ? (
                <p className="text-xs italic text-muted-foreground">
                  Aucune MP liée (déstockage manuel possible dans Gestion de stock).
                </p>
              ) : (
                recipeLines.map((line, idx) => {
                  const mp = rawMaterials.find((x) => x.id === line.rawMaterialId);
                  const units = mp ? getCompatibleUnits(mp.unit) : ["pièce"];
                  return (
                    <div key={idx} className="flex items-center gap-2">
                      <div className="flex-1 min-w-0">
                        <select
                          value={line.rawMaterialId}
                          onChange={(e) => {
                            const m = rawMaterials.find((x) => x.id === e.target.value);
                            setRecipeLines((prev) =>
                              prev.map((x, i) =>
                                i === idx
                                  ? { ...x, rawMaterialId: e.target.value, unit: m?.unit ?? "pièce" }
                                  : x
                              )
                            );
                          }}
                          className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                        >
                          {rawMaterials.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.code} — {m.name} (Stock : {m.stock} {m.unit} · {formatDZD(m.costPrice)}/{m.unit})
                            </option>
                          ))}
                        </select>
                        {mp && (
                          <div className="mt-0.5 text-[10px] text-muted-foreground tabular-nums">
                            Stock disponible :{" "}
                            <span className={mp.stock > 0 ? "font-semibold text-emerald-700 dark:text-emerald-400" : "font-semibold text-rose-600"}>
                              {mp.stock} {mp.unit}
                            </span>
                          </div>
                        )}
                      </div>
                      <input
                        type="number"
                        min="0.001"
                        step="any"
                        value={line.quantity}
                        onChange={(e) =>
                          setRecipeLines((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, quantity: e.target.value } : x))
                          )
                        }
                        className="w-20 rounded-lg border border-input bg-background px-2 py-1.5 text-xs tabular-nums"
                      />
                      <select
                        value={line.unit}
                        onChange={(e) =>
                          setRecipeLines((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x))
                          )
                        }
                        className="w-20 rounded-lg border border-input bg-background px-1.5 py-1.5 text-xs"
                      >
                        {units.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => setRecipeLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="px-1.5 text-xs text-rose-600"
                      >
                        ✕
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase text-muted-foreground">
                  Coûts de production
                </span>
                <div className="inline-flex rounded-lg border border-border bg-card p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setCostMode("DETAILED")}
                    className={`rounded-md px-2.5 py-1 font-medium ${
                      costMode === "DETAILED"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground"
                    }`}
                  >
                    Détail des coûts
                  </button>
                  <button
                    type="button"
                    onClick={() => setCostMode("INCLUDED")}
                    className={`rounded-md px-2.5 py-1 font-medium ${
                      costMode === "INCLUDED"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground"
                    }`}
                  >
                    Inclus dans le prix de vente
                  </button>
                </div>
              </div>
              {costMode === "DETAILED" ? (
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-muted-foreground">
                      Main-d&apos;œuvre (DA)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={laborCost}
                      onChange={(e) => setLaborCost(e.target.value)}
                      className="w-full rounded-lg border border-input bg-background px-2 py-1.5 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-muted-foreground">
                      Énergie (DA)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={energyCost}
                      onChange={(e) => setEnergyCost(e.target.value)}
                      className="w-full rounded-lg border border-input bg-background px-2 py-1.5 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-muted-foreground">
                      Autres frais (DA)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={otherCost}
                      onChange={(e) => setOtherCost(e.target.value)}
                      className="w-full rounded-lg border border-input bg-background px-2 py-1.5 text-xs tabular-nums"
                    />
                  </div>
                </div>
              ) : (
                <p className="text-xs text-teal-800 dark:text-teal-300">
                  Les frais annexes sont considérés directement inclus dans le prix de vente.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBomOpen(false)}
                className="rounded-lg border border-border px-4 py-2 text-xs font-medium"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
              >
                {isPending ? "Enregistrement..." : "Enregistrer"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Produire */}
      {prodModalOpen && activeProd && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setProdModalOpen(false);
          }}
        >
          <form
            onSubmit={handleProduce}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold">
                Produire : {activeProd.name} ({activeProd.sku})
              </h3>
              <button type="button" onClick={() => setProdModalOpen(false)}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Quantité produite *
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  value={prodQty}
                  onChange={(e) => syncOfLinesQty(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Frais du lot (DA, opt.)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={batchExtraCost}
                  onChange={(e) => setBatchExtraCost(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-rose-700">
                  Chutes / Pertes (DA → Dépense)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={wasteCost}
                  onChange={(e) => setWasteCost(e.target.value)}
                  className="w-full rounded-lg border border-rose-300 bg-background px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Lier commande sur mesure
                </label>
                <select
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-2.5 py-2 text-xs"
                >
                  <option value="">Aucune (stock général)</option>
                  {customOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderNumber} — {o.customerName} (Acompte {formatDZD(o.depositAmount)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3 text-xs">
              <div className="font-semibold">MP réellement consommées (ajustables)</div>
              {ofLines.length === 0 ? (
                <p className="italic text-muted-foreground">
                  Aucune MP déduite automatiquement.
                </p>
              ) : (
                ofLines.map((l, idx) => {
                  const mp = rawMaterials.find((x) => x.id === l.rawMaterialId);
                  const needBase = mp
                    ? convertProductionQty(Number(l.quantity) || 0, l.unit, mp.unit)
                    : 0;
                  const ok = mp && mp.stock >= needBase;
                  const units = mp ? getCompatibleUnits(mp.unit) : [l.unit];
                  return (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5"
                    >
                      <div>
                        <div className="font-medium">{mp?.name ?? "MP"}</div>
                        <div
                          className={`text-[10px] tabular-nums ${
                            ok ? "text-emerald-700" : "text-rose-600"
                          }`}
                        >
                          Dispo : {mp?.stock ?? 0} {mp?.unit ?? ""}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={l.quantity}
                          onChange={(e) =>
                            setOfLines((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, quantity: e.target.value } : x
                              )
                            )
                          }
                          className="w-16 rounded border border-input bg-background px-1.5 py-1 text-xs tabular-nums"
                        />
                        <select
                          value={l.unit}
                          onChange={(e) =>
                            setOfLines((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, unit: e.target.value } : x
                              )
                            )
                          }
                          className="rounded border border-input bg-background px-1 py-1 text-xs"
                        >
                          {units.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {prodPreview && (
              <div className="grid grid-cols-3 gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/30 dark:text-blue-200">
                <div>
                  <div className="opacity-70">Coût total lot</div>
                  <div className="font-bold tabular-nums">{formatDZD(prodPreview.lotTotal)}</div>
                </div>
                <div>
                  <div className="opacity-70">Coût / u (lot)</div>
                  <div className="font-bold tabular-nums">{formatDZD(prodPreview.lotUnit)}</div>
                </div>
                <div>
                  <div className="opacity-70">Nouveau PMP</div>
                  <div className="font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                    {formatDZD(prodPreview.nextPmp)}
                  </div>
                </div>
              </div>
            )}

            <input
              type="text"
              value={prodNote}
              onChange={(e) => setProdNote(e.target.value)}
              placeholder="Note / commentaire sur le lot (optionnel)..."
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
            />

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setProdModalOpen(false)}
                className="rounded-lg border border-border px-4 py-2 text-xs font-medium"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
              >
                {isPending ? "Validation..." : "Valider la production"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
