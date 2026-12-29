"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Box, Pencil, Plus, X } from "lucide-react";
import {
  adjustRawMaterialStock,
  buyRawMaterial,
  updateRawMaterial,
} from "@/lib/actions/production";
import { ALL_PRODUCTION_UNITS } from "@/lib/production-units";
import { formatCurrency } from "@/lib/utils";
import { showErpToast } from "@/components/ui/erp-toast";

export interface SupplyStockRow {
  id: string;
  code: string;
  name: string;
  unit: string;
  stock: number;
  costPrice: number;
  alertLevel: number;
}

export interface SupplyMovRow {
  id: string;
  code: string;
  name: string;
  unit: string;
  type: string;
  quantity: number;
  unitCost: number;
  reason: string;
  note: string;
  createdAt: string;
}

interface Props {
  supplies: SupplyStockRow[];
  movements: SupplyMovRow[];
}

export function SuppliesPanel({ supplies, movements }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [view, setView] = React.useState<"STOCK" | "MOVS">("STOCK");

  // Modal Ajouter / Approvisionner emballage ou fourniture
  const [addOpen, setAddOpen] = React.useState(false);
  const [targetId, setTargetId] = React.useState("NEW");
  const [name, setName] = React.useState("");
  const [unit, setUnit] = React.useState("pièce");
  const [alertLevel, setAlertLevel] = React.useState("10");
  const [priceMode, setPriceMode] = React.useState<"UNIT" | "GLOBAL">("UNIT");
  const [quantity, setQuantity] = React.useState("");
  const [price, setPrice] = React.useState("");
  const [account, setAccount] = React.useState("Espèces");

  // Modal Ajuster / Déstocker / Perte
  const [adjTarget, setAdjTarget] = React.useState<SupplyStockRow | null>(null);
  const [adjType, setAdjType] = React.useState<"OUT" | "IN">("OUT");
  const [adjQty, setAdjQty] = React.useState("");
  const [adjReason, setAdjReason] = React.useState("Utilisation / Consommation");
  const [adjNote, setAdjNote] = React.useState("");

  // Modal Modifier
  const [editTarget, setEditTarget] = React.useState<SupplyStockRow | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editUnit, setEditUnit] = React.useState("pièce");
  const [editAlert, setEditAlert] = React.useState("10");

  function openAddModal(preselect?: string) {
    setTargetId(preselect || "NEW");
    setName("");
    setUnit("pièce");
    setAlertLevel("");
    setPriceMode("UNIT");
    setQuantity("");
    setPrice("");
    setAccount("Espèces");
    setAddOpen(true);
  }

  function openAdjust(s: SupplyStockRow) {
    setAdjTarget(s);
    setAdjType("OUT");
    setAdjQty("");
    setAdjReason("Utilisation / Consommation");
    setAdjNote("");
  }

  function openEdit(s: SupplyStockRow) {
    setEditTarget(s);
    setEditName(s.name);
    setEditUnit(s.unit);
    setEditAlert(String(s.alertLevel));
  }

  function handleAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await buyRawMaterial({
        rawMaterialId: targetId,
        category: "SUPPLY",
        name,
        unit,
        alertLevel: Number(alertLevel) || 0,
        quantity: Number(quantity) || 0,
        priceMode,
        price: Number(price) || 0,
        paymentMode: "FULL",
        account,
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur.");
        return;
      }
      showErpToast("ok", res.message ?? "Stock emballage enregistré.");
      setAddOpen(false);
      router.refresh();
    });
  }

  function handleAdjustSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!adjTarget) return;
    startTransition(async () => {
      const res = await adjustRawMaterialStock({
        rawMaterialId: adjTarget.id,
        type: adjType,
        quantity: Number(adjQty) || 0,
        reason: adjReason,
        note: adjNote,
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur.");
        return;
      }
      showErpToast("ok", res.message ?? "Ajustement enregistré.");
      setAdjTarget(null);
      router.refresh();
    });
  }

  function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    startTransition(async () => {
      const res = await updateRawMaterial({
        id: editTarget.id,
        name: editName,
        unit: editUnit,
        alertLevel: Number(editAlert) || 0,
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur.");
        return;
      }
      showErpToast("ok", res.message ?? "Article mis à jour.");
      setEditTarget(null);
      router.refresh();
    });
  }

  const totalValue = supplies.reduce((s, m) => s + m.stock * m.costPrice, 0);

  return (
    <div className="mt-8 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Box className="h-5 w-5 text-purple-600" />
          <div>
            <h2 className="text-lg font-bold tracking-tight">
              Stock Achats (Emballages &amp; Fournitures)
            </h2>
            <p className="text-xs text-muted-foreground">
              Cartons, sacs, scotch, papier thermique, étiquettes… — Valeur :{" "}
              <strong className="tabular-nums">{formatCurrency(totalValue)}</strong>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-border bg-card p-1 text-xs">
            <button
              onClick={() => setView("STOCK")}
              className={`rounded-md px-3 py-1 font-medium ${
                view === "STOCK" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              }`}
            >
              Stock ({supplies.length})
            </button>
            <button
              onClick={() => setView("MOVS")}
              className={`rounded-md px-3 py-1 font-medium ${
                view === "MOVS" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
              }`}
            >
              Mouvements ({movements.length})
            </button>
          </div>
          <button
            type="button"
            onClick={() => openAddModal()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 px-3 py-2 text-xs font-semibold text-white hover:bg-purple-700"
          >
            <Plus className="h-3.5 w-3.5" /> Emballage / Fourniture
          </button>
        </div>
      </div>

      {view === "STOCK" ? (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/60 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Article (Emballage / Fourniture)</th>
                  <th className="px-4 py-3 text-right">Stock actuel</th>
                  <th className="px-4 py-3 text-right">Coût moyen (PMP)</th>
                  <th className="px-4 py-3 text-right">Valeur</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {supplies.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-xs text-muted-foreground"
                    >
                      Aucun emballage ou fourniture en stock. Cliquez sur « + Emballage / Fourniture ».
                    </td>
                  </tr>
                ) : (
                  supplies.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-purple-600">
                        {s.code}
                      </td>
                      <td className="px-4 py-3 font-medium">{s.name}</td>
                      <td
                        className={`px-4 py-3 text-right font-semibold tabular-nums ${
                          s.stock <= s.alertLevel ? "text-rose-600" : ""
                        }`}
                      >
                        {s.stock} {s.unit}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatCurrency(s.costPrice)} / {s.unit}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {formatCurrency(s.stock * s.costPrice)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            onClick={() => openAddModal(s.id)}
                            className="rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
                          >
                            + Entrée
                          </button>
                          <button
                            onClick={() => openAdjust(s)}
                            className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            Sortie / Perte
                          </button>
                          <button
                            onClick={() => openEdit(s)}
                            title="Modifier"
                            className="rounded-md border border-border p-1.5 hover:bg-muted"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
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
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Article</th>
                  <th className="px-4 py-3">Motif</th>
                  <th className="px-4 py-3 text-right">Qté</th>
                  <th className="px-4 py-3 text-right">Valeur</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {movements.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-xs text-muted-foreground"
                    >
                      Aucun mouvement enregistré.
                    </td>
                  </tr>
                ) : (
                  movements.map((mv) => (
                    <tr key={mv.id}>
                      <td className="px-4 py-3 text-xs tabular-nums text-muted-foreground">
                        {new Date(mv.createdAt).toLocaleDateString("fr-DZ")}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                            mv.type === "IN"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-amber-200 bg-amber-50 text-amber-700"
                          }`}
                        >
                          {mv.type === "IN" ? "Entrée" : "Sortie"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className="font-mono font-semibold">{mv.code}</span> — {mv.name}
                      </td>
                      <td className="px-4 py-3 text-xs">{mv.reason}</td>
                      <td
                        className={`px-4 py-3 text-right font-bold tabular-nums ${
                          mv.type === "IN" ? "text-emerald-600" : "text-amber-700"
                        }`}
                      >
                        {mv.type === "IN" ? "+" : "-"}
                        {mv.quantity} {mv.unit}
                      </td>
                      <td className="px-4 py-3 text-right text-xs tabular-nums">
                        {formatCurrency(mv.quantity * mv.unitCost)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Ajouter / Entrée Emballage ou Fourniture */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddOpen(false);
          }}
        >
          <form
            onSubmit={handleAddSubmit}
            className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold">Emballage / Fourniture</h3>
              <button type="button" onClick={() => setAddOpen(false)}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="NEW">+ Nouvel emballage / fourniture</option>
                {supplies.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name} (Stock : {s.stock} {s.unit})
                  </option>
                ))}
              </select>
              {targetId === "NEW" && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <label className="mb-1 block text-xs font-medium text-muted-foreground">
                      Nom *
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ex: Carton 30x20, Sac kraft, Scotch..."
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-foreground">
                      Unité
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
                <span className="text-xs text-muted-foreground">Mode de prix</span>
                <div className="inline-flex rounded-lg border border-border bg-muted p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setPriceMode("UNIT")}
                    className={`rounded-md px-2.5 py-1 font-medium ${
                      priceMode === "UNIT"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground"
                    }`}
                  >
                    Unitaire
                  </button>
                  <button
                    type="button"
                    onClick={() => setPriceMode("GLOBAL")}
                    className={`rounded-md px-2.5 py-1 font-medium ${
                      priceMode === "GLOBAL"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground"
                    }`}
                  >
                    Global
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Quantité *
                  </label>
                  <input
                    type="number"
                    required
                    min="0.001"
                    step="any"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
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
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Compte de paiement
                </label>
                <select
                  value={account}
                  onChange={(e) => setAccount(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="Espèces">Espèces</option>
                  <option value="CCP / BaridiMob">CCP / BaridiMob</option>
                  <option value="Banque">Banque</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="rounded-lg border border-border px-4 py-2 text-xs font-medium"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
              >
                {isPending ? "Enregistrement..." : "Valider"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Ajuster / Déstocker / Perte */}
      {adjTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAdjTarget(null);
          }}
        >
          <form
            onSubmit={handleAdjustSubmit}
            className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold">
                Sortie / Ajustement : {adjTarget.name}
              </h3>
              <button type="button" onClick={() => setAdjTarget(null)}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={adjType}
                  onChange={(e) => setAdjType(e.target.value as "OUT" | "IN")}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="OUT">Sortie (−)</option>
                  <option value="IN">Entrée (+)</option>
                </select>
                <input
                  type="number"
                  required
                  min="0.001"
                  step="any"
                  value={adjQty}
                  onChange={(e) => setAdjQty(e.target.value)}
                  placeholder={`Qté (${adjTarget.unit})`}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <select
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="Utilisation / Consommation">Utilisation / Consommation</option>
                <option value="Chutes / Pertes">Chutes / Pertes (→ Dépense)</option>
                <option value="Casse">Casse (→ Dépense)</option>
                <option value="Erreur de stock">Erreur de stock / Inventaire</option>
              </select>
              {adjType === "OUT" &&
                (adjReason.includes("Chutes") || adjReason.includes("Casse")) && (
                  <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      Comptabilisé automatiquement en <strong>Dépense</strong> :{" "}
                      <strong className="tabular-nums">
                        {formatCurrency((Number(adjQty) || 0) * adjTarget.costPrice)}
                      </strong>
                    </span>
                  </div>
                )}
              <input
                type="text"
                value={adjNote}
                onChange={(e) => setAdjNote(e.target.value)}
                placeholder="Note / détail..."
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjTarget(null)}
                className="rounded-lg border border-border px-4 py-2 text-xs font-medium"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
              >
                Valider
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Modifier */}
      {editTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditTarget(null);
          }}
        >
          <form
            onSubmit={handleEditSubmit}
            className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-bold">Modifier ({editTarget.code})</h3>
              <button type="button" onClick={() => setEditTarget(null)}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={editUnit}
                  onChange={(e) => setEditUnit(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                >
                  {ALL_PRODUCTION_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={editAlert}
                  onChange={(e) => setEditAlert(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="rounded-lg border border-border px-4 py-2 text-xs font-medium"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
              >
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
