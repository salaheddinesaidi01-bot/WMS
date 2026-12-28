"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Pencil, X } from "lucide-react";
import {
  adjustRawMaterialStock,
  updateRawMaterial,
} from "@/lib/actions/production";
import { ALL_PRODUCTION_UNITS } from "@/lib/production-units";
import { formatCurrency as formatDZD } from "@/lib/utils";
import { showErpToast } from "@/components/ui/erp-toast";

export interface RawMaterialStockRow {
  id: string;
  code: string;
  name: string;
  unit: string;
  stock: number;
  costPrice: number;
  alertLevel: number;
}

export interface RawMaterialMovRow {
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
  rawMaterials: RawMaterialStockRow[];
  movements: RawMaterialMovRow[];
}

export function RawMaterialsPanel({ rawMaterials, movements }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = React.useTransition();
  const [view, setView] = React.useState<"STOCK" | "MOVS">("STOCK");

  // Modal Ajuster / Déstocker / Chute & Perte
  const [adjTarget, setAdjTarget] = React.useState<RawMaterialStockRow | null>(null);
  const [adjType, setAdjType] = React.useState<"OUT" | "IN">("OUT");
  const [adjQty, setAdjQty] = React.useState("");
  const [adjReason, setAdjReason] = React.useState("Déstockage manuel (après vente)");
  const [adjNote, setAdjNote] = React.useState("");

  // Modal Modifier MP
  const [editTarget, setEditTarget] = React.useState<RawMaterialStockRow | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editUnit, setEditUnit] = React.useState("pièce");
  const [editAlert, setEditAlert] = React.useState("10");

  function openAdjust(m: RawMaterialStockRow) {
    setAdjTarget(m);
    setAdjType("OUT");
    setAdjQty("");
    setAdjReason("Déstockage manuel (après vente)");
    setAdjNote("");
  }

  function openEdit(m: RawMaterialStockRow) {
    setEditTarget(m);
    setEditName(m.name);
    setEditUnit(m.unit);
    setEditAlert(String(m.alertLevel));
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
      showErpToast("ok", res.message ?? "Ajustement MP enregistré.");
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
      showErpToast("ok", res.message ?? "MP mise à jour.");
      setEditTarget(null);
      router.refresh();
    });
  }

  const totalValue = rawMaterials.reduce((s, m) => s + m.stock * m.costPrice, 0);

  return (
    <div className="mt-8 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight">
            Stock Matières Premières (MP)
          </h2>
          <p className="text-xs text-muted-foreground">
            Valeur totale : <strong className="tabular-nums">{formatDZD(totalValue)}</strong> —
            les achats se font uniquement dans <strong>Achats</strong>.
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-border bg-card p-1 text-xs">
          <button
            onClick={() => setView("STOCK")}
            className={`rounded-md px-3 py-1 font-medium ${
              view === "STOCK" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
            }`}
          >
            Stock MP ({rawMaterials.length})
          </button>
          <button
            onClick={() => setView("MOVS")}
            className={`rounded-md px-3 py-1 font-medium ${
              view === "MOVS" ? "bg-primary text-primary-foreground" : "text-muted-foreground"
            }`}
          >
            Mouvements MP ({movements.length})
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
                  <th className="px-4 py-3">Matière première</th>
                  <th className="px-4 py-3 text-right">Stock actuel</th>
                  <th className="px-4 py-3 text-right">PMP</th>
                  <th className="px-4 py-3 text-right">Valeur</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rawMaterials.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-xs text-muted-foreground"
                    >
                      Aucune matière première en stock. Achetez vos MP dans l&apos;onglet « Achats ».
                    </td>
                  </tr>
                ) : (
                  rawMaterials.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-primary">
                        {m.code}
                      </td>
                      <td className="px-4 py-3 font-medium">{m.name}</td>
                      <td
                        className={`px-4 py-3 text-right font-semibold tabular-nums ${
                          m.stock <= m.alertLevel ? "text-rose-600" : ""
                        }`}
                      >
                        {m.stock} {m.unit}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatDZD(m.costPrice)} / {m.unit}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">
                        {formatDZD(m.stock * m.costPrice)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            onClick={() => openAdjust(m)}
                            className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            Ajuster / Chute
                          </button>
                          <button
                            onClick={() => openEdit(m)}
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
                  <th className="px-4 py-3">MP</th>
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
                      Aucun mouvement MP enregistré.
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
                        {formatDZD(mv.quantity * mv.unitCost)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Ajuster / Déstocker / Chute & Perte */}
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
                Ajuster MP : {adjTarget.name} ({adjTarget.code})
              </h3>
              <button type="button" onClick={() => setAdjTarget(null)}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Opération
                  </label>
                  <select
                    value={adjType}
                    onChange={(e) => setAdjType(e.target.value as "OUT" | "IN")}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="OUT">Sortie (− Déstockage / Perte)</option>
                    <option value="IN">Entrée (+ Correction)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Quantité ({adjTarget.unit}) *
                  </label>
                  <input
                    type="number"
                    required
                    min="0.001"
                    step="any"
                    value={adjQty}
                    onChange={(e) => setAdjQty(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Motif *
                </label>
                <select
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="Déstockage manuel (après vente)">
                    Déstockage manuel (après vente)
                  </option>
                  <option value="Chutes / Pertes">Chutes / Pertes (→ Dépense)</option>
                  <option value="Casse">Casse (→ Dépense)</option>
                  <option value="Rebut">Rebut (→ Dépense)</option>
                  <option value="Erreur de stock">Erreur de stock / Inventaire</option>
                </select>
              </div>
              {adjType === "OUT" &&
                (adjReason.includes("Chutes") ||
                  adjReason.includes("Casse") ||
                  adjReason.includes("Rebut")) && (
                  <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      Cette sortie sera comptabilisée automatiquement en{" "}
                      <strong>Dépense (Chutes &amp; Pertes)</strong> dans Finance :{" "}
                      <strong className="tabular-nums">
                        {formatDZD((Number(adjQty) || 0) * adjTarget.costPrice)}
                      </strong>
                      .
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
                {isPending ? "Validation..." : "Valider"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Modifier MP */}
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
              <h3 className="text-base font-bold">Modifier MP ({editTarget.code})</h3>
              <button type="button" onClick={() => setEditTarget(null)}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Nom *
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Unité
                  </label>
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
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Seuil alerte
                  </label>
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
