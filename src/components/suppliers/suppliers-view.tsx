"use client";

import React, { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, Pencil, Plus, Search, Users, X } from "lucide-react";
import { downloadCsv } from "@/lib/csv";
import { saveSupplier } from "@/lib/actions/purchases";
import { showErpToast } from "@/components/ui/erp-toast";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import type { PurchaseDTO, SupplierDTO } from "@/lib/queries/purchases";

interface SuppliersViewProps {
  suppliers: SupplierDTO[];
  purchases: PurchaseDTO[];
  currency: string;
}

export function SuppliersView({
  suppliers,
  purchases,
  currency,
}: SuppliersViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [rc, setRc] = useState("");
  const [nif, setNif] = useState("");
  const [nis, setNis] = useState("");

  const supplierRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers
      .map((s) => {
        const supPurchases = purchases.filter(
          (p) =>
            p.status !== "CANCELLED" &&
            (p.supplierId === s.id || (p.supplierPhone && p.supplierPhone === s.phone))
        );
        let totalQty = 0;
        let totalAmount = 0;
        let amountPaid = 0;
        const prodMap = new Map<
          string,
          { sku: string; title: string; qty: number; lastCost: number }
        >();
        for (const p of supPurchases) {
          totalAmount += p.totalAmount;
          amountPaid += p.amountPaid;
          for (const it of p.items) {
            totalQty += it.quantity;
            const ex = prodMap.get(it.productId);
            if (!ex) {
              prodMap.set(it.productId, {
                sku: it.productSku,
                title: it.title,
                qty: it.quantity,
                lastCost: it.unitCost,
              });
            } else {
              ex.qty += it.quantity;
            }
          }
        }
        return {
          ...s,
          purchasesCount: supPurchases.length,
          lastPurchaseDate: supPurchases[0]?.createdAt ?? null,
          totalQty,
          totalAmount,
          amountPaid,
          debt: Math.max(0, totalAmount - amountPaid),
          products: Array.from(prodMap.values()),
        };
      })
      .filter((s) => {
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.phone.toLowerCase().includes(q) ||
          s.address.toLowerCase().includes(q) ||
          s.products.some(
            (pr) =>
              pr.sku.toLowerCase().includes(q) ||
              pr.title.toLowerCase().includes(q)
          )
        );
      });
  }, [suppliers, purchases, search]);

  const kpis = useMemo(() => {
    const totalQty = supplierRows.reduce((s, r) => s + r.totalQty, 0);
    const totalAmount = supplierRows.reduce((s, r) => s + r.totalAmount, 0);
    const totalDebt = supplierRows.reduce((s, r) => s + r.debt, 0);
    return { count: suppliers.length, totalQty, totalAmount, totalDebt };
  }, [supplierRows, suppliers.length]);

  function openModal(s?: SupplierDTO) {
    if (s) {
      setEditingId(s.id);
      setName(s.name);
      setPhone(s.phone);
      setAddress(s.address);
      setRc(s.rc);
      setNif(s.nif);
      setNis(s.nis ?? "");
    } else {
      setEditingId(undefined);
      setName("");
      setPhone("");
      setAddress("");
      setRc("");
      setNif("");
      setNis("");
    }
    setModalOpen(true);
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveSupplier({
        id: editingId,
        name,
        phone,
        address,
        rc,
        nif,
        nis,
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur fournisseur.");
        return;
      }
      setModalOpen(false);
      showErpToast(
        "ok",
        editingId ? "Fournisseur mis à jour !" : "Fournisseur ajouté !"
      );
      router.refresh();
    });
  }

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Fournisseurs
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const date = new Date().toISOString().slice(0, 10);
              downloadCsv(
                `fournisseurs-${date}.csv`,
                ["Nom", "Téléphone", "Adresse", "Achats", "Quantité totale", "Montant total", "Payé", "Dette", "RC", "NIF", "NIS"],
                supplierRows.map((s) => [
                  s.name,
                  s.phone,
                  s.address,
                  s.purchasesCount,
                  s.totalQty,
                  s.totalAmount,
                  s.amountPaid,
                  s.debt,
                  s.rc,
                  s.nif,
                  s.nis ?? "",
                ])
              );
              showErpToast("ok", "Export Excel téléchargé.");
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3.5 py-2 text-sm font-semibold text-foreground hover:bg-muted"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => openModal()}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            Nouveau fournisseur
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Fournisseurs</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {kpis.count}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">
            Quantité totale achetée
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {kpis.totalQty} u
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Total Achats</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {formatCurrency(kpis.totalAmount, currency)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">
            Dettes Fournisseurs
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-rose-600">
            {formatCurrency(kpis.totalDebt, currency)}
          </p>
        </div>
      </div>

      {/* Recherche */}
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher fournisseur, téléphone, adresse, produit..."
            className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm text-foreground"
          />
        </div>
      </div>

      {/* Tableau Fournisseurs */}
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">Fournisseur &amp; Coordonnées</th>
                <th className="px-4 py-3 font-semibold">Produits achetés (Qté · Dernier prix)</th>
                <th className="px-4 py-3 text-right font-semibold">Bons</th>
                <th className="px-4 py-3 text-right font-semibold">Qté totale</th>
                <th className="px-4 py-3 text-right font-semibold">Total achats</th>
                <th className="px-4 py-3 text-right font-semibold">Payé / Dette</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {supplierRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-muted-foreground">
                    <Users className="mx-auto mb-2 h-8 w-8 opacity-40" />
                    Aucun fournisseur enregistré.
                  </td>
                </tr>
              ) : (
                supplierRows.map((s) => (
                  <tr key={s.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-foreground">{s.name}</div>
                      <div className="font-mono text-xs text-muted-foreground">{s.phone}</div>
                      {s.address && (
                        <div className="text-xs text-muted-foreground">{s.address}</div>
                      )}
                      {(s.rc || s.nif || s.nis) && (
                        <div className="font-mono text-[11px] text-muted-foreground">
                          {s.rc ? `RC: ${s.rc}` : ""} {s.nif ? `NIF: ${s.nif}` : ""} {s.nis ? `NIS: ${s.nis}` : ""}
                        </div>
                      )}
                      {s.lastPurchaseDate && (
                        <div className="text-[11px] text-muted-foreground">
                          Dernier achat : {formatDateTime(s.lastPurchaseDate)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {s.products.length === 0 ? (
                        <span className="text-muted-foreground">Aucun achat</span>
                      ) : (
                        <div className="space-y-1">
                          {s.products.map((pr) => (
                            <div key={pr.sku} className="flex items-center justify-between gap-2">
                              <span className="font-medium text-foreground">
                                <span className="font-mono text-primary">{pr.sku}</span> {pr.title}
                              </span>
                              <span className="font-mono text-muted-foreground">
                                {pr.qty} u · {formatCurrency(pr.lastCost, currency)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">{s.purchasesCount}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold">{s.totalQty}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-foreground">
                      {formatCurrency(s.totalAmount, currency)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs">
                      <div className="text-emerald-600">
                        {formatCurrency(s.amountPaid, currency)}
                      </div>
                      {s.debt > 0 && (
                        <div className="font-semibold text-rose-600">
                          Dette : {formatCurrency(s.debt, currency)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openModal(s)}
                        className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
                      >
                        <Pencil className="h-3 w-3" />
                        Modifier
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Ajouter / Modifier Fournisseur */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground">
                {editingId ? "Modifier le fournisseur" : "Nouveau fournisseur"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Nom fournisseur *
                  </label>
                  <input
                    required
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex: Grossiste El Eulma"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Téléphone *
                  </label>
                  <input
                    required
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0550 00 00 00"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Adresse
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Ex: Zone industrielle, Sétif"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    RC (optionnel)
                  </label>
                  <input
                    type="text"
                    value={rc}
                    onChange={(e) => setRc(e.target.value)}
                    placeholder="Facultatif"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    NIF (optionnel)
                  </label>
                  <input
                    type="text"
                    value={nif}
                    onChange={(e) => setNif(e.target.value)}
                    placeholder="Facultatif"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    NIS (optionnel)
                  </label>
                  <input
                    type="text"
                    value={nis}
                    onChange={(e) => setNis(e.target.value)}
                    placeholder="Facultatif"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-muted"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
                >
                  {isPending ? "Enregistrement..." : "Enregistrer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
