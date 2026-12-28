"use client";

import React, { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Eye,
  FileSpreadsheet,
  RotateCcw,
  Search,
  UserPlus,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { downloadCsv } from "@/lib/csv";
import { createCustomer } from "@/lib/actions/clients";
import {
  createClientReturn,
  recordClientOrderPayment,
} from "@/lib/actions/orders";
import { showErpToast } from "@/components/ui/erp-toast";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { ALGERIA_WILAYAS } from "@/lib/wilayas";
import type {
  ClientDetailDTO,
  ClientOrderSummaryDTO,
  ClientReturnDTO,
} from "@/lib/queries/clients";

interface ClientsViewProps {
  clients: ClientDetailDTO[];
  returns: ClientReturnDTO[];
  returnableOrders: ClientOrderSummaryDTO[];
  currency: string;
}

export function ClientsView({
  clients,
  returns,
  returnableOrders,
  currency,
}: ClientsViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [subTab, setSubTab] = useState<"CLIENTS" | "RETURNS">("CLIENTS");
  const [search, setSearch] = useState("");
  const [debtOnly, setDebtOnly] = useState(false);

  // Client detail modal
  const [selectedClient, setSelectedClient] = useState<ClientDetailDTO | null>(null);

  // New client modal
  const [newClientOpen, setNewClientOpen] = useState(false);
  const [ncName, setNcName] = useState("");
  const [ncPhone, setNcPhone] = useState("");
  const [ncWilaya, setNcWilaya] = useState("16 - Alger");
  const [ncAddress, setNcAddress] = useState("");
  const [ncRc, setNcRc] = useState("");
  const [ncNif, setNcNif] = useState("");
  const [ncNis, setNcNis] = useState("");

  function handleCreateClient(e: React.FormEvent) {
    e.preventDefault();
    const parts = ncWilaya.split("-");
    const wilayaCode = parts[0]?.trim() || "16";
    const wilayaName = parts.slice(1).join("-").trim() || "Alger";
    startTransition(async () => {
      const res = await createCustomer({
        name: ncName,
        phone: ncPhone,
        wilayaCode,
        wilayaName,
        address: ncAddress,
        rc: ncRc,
        nif: ncNif,
        nis: ncNis,
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Impossible de créer le client.");
        return;
      }
      setNewClientOpen(false);
      setNcName("");
      setNcPhone("");
      setNcAddress("");
      setNcRc("");
      setNcNif("");
      setNcNis("");
      showErpToast("ok", `Client « ${res.data?.name} » créé avec succès !`);
      router.refresh();
    });
  }

  // Payment modal
  const [payOrder, setPayOrder] = useState<{
    orderId: string;
    orderNumber: string;
    customerName: string;
    remaining: number;
  } | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payAccount, setPayAccount] = useState("Espèces");

  // New return modal
  const [retModalOpen, setRetModalOpen] = useState(false);
  const [retOrderId, setRetOrderId] = useState(returnableOrders[0]?.id ?? "");
  const [retQtys, setRetQtys] = useState<Record<string, string>>({});
  const [retReason, setRetReason] = useState("Produit défectueux");
  const [retAccount, setRetAccount] = useState("Espèces");

  const selectedReturnOrder = useMemo(
    () => returnableOrders.find((o) => o.id === retOrderId) ?? null,
    [returnableOrders, retOrderId]
  );

  const kpis = useMemo(() => {
    const totalSales = clients.reduce((s, c) => s + c.totalSales, 0);
    const totalDebts = clients.reduce((s, c) => s + c.totalDebt, 0);
    const totalReturns = returns.reduce((s, r) => s + r.totalAmount, 0);
    return {
      count: clients.length,
      totalSales,
      totalDebts,
      totalReturns,
    };
  }, [clients, returns]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (debtOnly && c.totalDebt <= 0) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.wilayaName.toLowerCase().includes(q)
      );
    });
  }, [clients, search, debtOnly]);

  const filteredReturns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return returns.filter((r) => {
      if (!q) return true;
      return (
        r.number.toLowerCase().includes(q) ||
        r.partyName.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q)
      );
    });
  }, [returns, search]);

  function openNewReturnModal(orderId?: string) {
    const targetId = orderId || returnableOrders[0]?.id || "";
    setRetOrderId(targetId);
    const target = returnableOrders.find((o) => o.id === targetId);
    const init: Record<string, string> = {};
    if (target) {
      for (const it of target.items) init[it.productId] = "0";
    }
    setRetQtys(init);
    setRetReason("Produit défectueux");
    setRetAccount("Espèces");
    setRetModalOpen(true);
  }

  function handleSelectReturnOrder(id: string) {
    setRetOrderId(id);
    const target = returnableOrders.find((o) => o.id === id);
    const init: Record<string, string> = {};
    if (target) {
      for (const it of target.items) init[it.productId] = "0";
    }
    setRetQtys(init);
  }

  function handlePayDebt(ev: React.FormEvent) {
    ev.preventDefault();
    if (!payOrder) return;
    startTransition(async () => {
      const res = await recordClientOrderPayment({
        orderId: payOrder.orderId,
        amount: Number(payAmount) || 0,
        account: payAccount,
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur d'encaissement.");
        return;
      }
      setPayOrder(null);
      setSelectedClient(null);
      showErpToast("ok", `Encaissement enregistré pour ${payOrder.customerName} !`);
      router.refresh();
    });
  }

  function handleCreateReturn(ev: React.FormEvent) {
    ev.preventDefault();
    if (!selectedReturnOrder) return;
    const items = selectedReturnOrder.items
      .map((it) => ({
        productId: it.productId,
        quantity: Number(retQtys[it.productId]) || 0,
      }))
      .filter((x) => x.quantity > 0);
    if (items.length === 0) {
      showErpToast("err", "Indiquez au moins une quantité à retourner.");
      return;
    }
    startTransition(async () => {
      const res = await createClientReturn({
        orderId: selectedReturnOrder.id,
        reason: retReason,
        items,
        refundAccount: retAccount,
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur lors du retour client.");
        return;
      }
      setRetModalOpen(false);
      showErpToast(
        "ok",
        `Avoir client ${res.data?.creditNoteNumber} créé (${formatCurrency(res.data?.totalAmount ?? 0, currency)}) !`
      );
      router.refresh();
    });
  }

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Clients &amp; Retours
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const date = new Date().toISOString().slice(0, 10);
              if (subTab === "RETURNS") {
                downloadCsv(
                  `retours-clients-${date}.csv`,
                  ["Numéro", "Client", "Téléphone", "Motif", "Montant", "Date"],
                  filteredReturns.map((r) => [
                    r.number,
                    r.partyName,
                    r.partyPhone,
                    r.reason,
                    r.totalAmount,
                    r.createdAt.slice(0, 10),
                  ])
                );
              } else {
                downloadCsv(
                  `clients-${date}.csv`,
                  ["Nom", "Téléphone", "Wilaya", "Adresse", "CA Total", "Dette", "RC", "NIF", "NIS"],
                  filteredClients.map((c) => [
                    c.name,
                    c.phone,
                    c.wilayaName,
                    c.address,
                    c.totalSales,
                    c.totalDebt,
                    c.rc,
                    c.nif,
                    c.nis,
                  ])
                );
              }
              showErpToast("ok", "Export Excel téléchargé.");
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3.5 py-2 text-sm font-semibold text-foreground hover:bg-muted"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => setNewClientOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            <UserPlus className="h-4 w-4" />
            Nouveau client
          </button>
          <button
            type="button"
            disabled={returnableOrders.length === 0}
            onClick={() => openNewReturnModal()}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" />
            Nouveau retour client (Avoir)
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Clients enregistrés</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {kpis.count}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Total ventes clients</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {formatCurrency(kpis.totalSales, currency)}
          </p>
        </div>
        <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4">
          <p className="text-xs font-semibold text-blue-900">Dettes clients (Créances)</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-blue-700">
            {formatCurrency(kpis.totalDebts, currency)}
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4">
          <p className="text-xs font-semibold text-amber-900">Total retours / Avoirs</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-amber-700">
            {formatCurrency(kpis.totalReturns, currency)}
          </p>
        </div>
      </div>

      {/* Onglets & Recherche */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex w-fit rounded-lg border border-border bg-muted/30 p-1 text-xs">
            <button
              type="button"
              onClick={() => setSubTab("CLIENTS")}
              className={`rounded-md px-3 py-1.5 font-medium ${
                subTab === "CLIENTS"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Clients &amp; Dettes ({clients.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab("RETURNS")}
              className={`rounded-md px-3 py-1.5 font-medium ${
                subTab === "RETURNS"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Gestion des retours clients ({returns.length})
            </button>
          </div>

          {subTab === "CLIENTS" && (
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
              <input
                type="checkbox"
                checked={debtOnly}
                onChange={(e) => setDebtOnly(e.target.checked)}
                className="rounded border-border"
              />
              Uniquement clients avec dette
            </label>
          )}
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              subTab === "CLIENTS"
                ? "Rechercher client, téléphone, wilaya..."
                : "Rechercher N° avoir, client, motif..."
            }
            className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm text-foreground"
          />
        </div>
      </div>

      {subTab === "CLIENTS" ? (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Client</th>
                  <th className="px-4 py-3 font-semibold">Wilaya / Adresse</th>
                  <th className="px-4 py-3 text-right font-semibold">Ventes</th>
                  <th className="px-4 py-3 text-right font-semibold">Total Achat</th>
                  <th className="px-4 py-3 text-right font-semibold">Avoirs</th>
                  <th className="px-4 py-3 text-right font-semibold">Dette en cours</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredClients.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-muted-foreground">
                      <Users className="mx-auto mb-2 h-8 w-8 opacity-40" />
                      Aucun client trouvé.
                    </td>
                  </tr>
                ) : (
                  filteredClients.map((c) => (
                    <tr key={c.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-foreground">{c.name}</div>
                        <div className="font-mono text-xs text-muted-foreground">{c.phone}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        <div>{c.wilayaCode} - {c.wilayaName}</div>
                        {c.address && <div className="truncate max-w-[200px]">{c.address}</div>}
                      </td>
                      <td className="px-4 py-3 text-right font-mono">{c.ordersCount}</td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-foreground">
                        {formatCurrency(c.totalSales, currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-amber-600">
                        {c.totalReturned > 0 ? `-${formatCurrency(c.totalReturned, currency)}` : "—"}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold">
                        {c.totalDebt > 0 ? (
                          <span className="text-rose-600">
                            {formatCurrency(c.totalDebt, currency)}
                          </span>
                        ) : (
                          <span className="text-emerald-600">0 DA</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedClient(c)}
                          className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Historique
                        </button>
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
              <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">N° Avoir</th>
                  <th className="px-4 py-3 font-semibold">Client</th>
                  <th className="px-4 py-3 font-semibold">Produits retournés</th>
                  <th className="px-4 py-3 font-semibold">Motif</th>
                  <th className="px-4 py-3 text-right font-semibold">Montant Avoir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredReturns.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-muted-foreground">
                      Aucun retour client / avoir enregistré.
                    </td>
                  </tr>
                ) : (
                  filteredReturns.map((r) => (
                    <tr key={r.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                        {formatDateTime(r.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-amber-700">
                        {r.number}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">{r.partyName}</div>
                        <div className="font-mono text-xs text-muted-foreground">{r.partyPhone}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {r.items.map((it) => `${it.quantity}× ${it.title}`).join(", ") || "—"}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className="rounded border border-border bg-muted/50 px-2 py-0.5 font-medium">
                          {r.reason}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-amber-700">
                        {formatCurrency(r.totalAmount, currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Fiche Historique Client */}
      {selectedClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto space-y-4 rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h2 className="text-lg font-bold text-foreground">
                  Fiche Client — {selectedClient.name}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {selectedClient.phone} · {selectedClient.wilayaCode} - {selectedClient.wilayaName}
                  {(selectedClient.rc || selectedClient.nif) &&
                    ` · RC: ${selectedClient.rc || "—"} · NIF: ${selectedClient.nif || "—"}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClient(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="text-xs text-muted-foreground">Total ventes</div>
                <div className="mt-1 font-mono text-base font-bold">
                  {formatCurrency(selectedClient.totalSales, currency)}
                </div>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3">
                <div className="text-xs text-emerald-800">Total payé</div>
                <div className="mt-1 font-mono text-base font-bold text-emerald-700">
                  {formatCurrency(selectedClient.totalPaid, currency)}
                </div>
              </div>
              <div className="rounded-lg border border-rose-200 bg-rose-50/40 p-3">
                <div className="text-xs text-rose-800">Dette en cours</div>
                <div className="mt-1 font-mono text-base font-bold text-rose-700">
                  {formatCurrency(selectedClient.totalDebt, currency)}
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-border">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 uppercase text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Vente N°</th>
                    <th className="px-3 py-2">Articles</th>
                    <th className="px-3 py-2 text-right">Total</th>
                    <th className="px-3 py-2 text-right">Reste (Dette)</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {selectedClient.orders.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                        Aucune vente pour ce client.
                      </td>
                    </tr>
                  ) : (
                    selectedClient.orders.map((o) => (
                      <tr key={o.id}>
                        <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                          {formatDateTime(o.createdAt)}
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold text-primary">
                          {o.orderNumber}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">
                          {o.items.map((it) => `${it.quantity}× ${it.title}`).join(", ")}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold">
                          {formatCurrency(o.totalCOD, currency)}
                          {o.returnedAmount > 0 && (
                            <div className="text-[10px] text-amber-600">
                              Avoir: -{formatCurrency(o.returnedAmount, currency)}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-rose-600">
                          {o.remaining > 0 ? formatCurrency(o.remaining, currency) : "—"}
                        </td>
                        <td className="px-3 py-2 text-right space-x-1 whitespace-nowrap">
                          {o.remaining > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayOrder({
                                  orderId: o.id,
                                  orderNumber: o.orderNumber,
                                  customerName: selectedClient.name,
                                  remaining: o.remaining,
                                });
                                setPayAmount(String(o.remaining));
                                setPayAccount("Espèces");
                              }}
                              className="inline-flex items-center gap-1 rounded bg-blue-600 px-2 py-1 text-[11px] font-semibold text-white"
                            >
                              <Wallet className="h-3 w-3" />
                              Encaisser
                            </button>
                          )}
                          {["CONFIRMED", "PREPARED", "SHIPPED", "DELIVERED"].includes(o.status) && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedClient(null);
                                openNewReturnModal(o.id);
                              }}
                              className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Retour
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Encaisser Dette */}
      {payOrder && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground">
                Encaisser dette — {payOrder.orderNumber}
              </h2>
              <button type="button" onClick={() => setPayOrder(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handlePayDebt} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Montant encaissé ({currency}) *
                </label>
                <input
                  required
                  type="number"
                  min="1"
                  max={payOrder.remaining}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Compte
                </label>
                <select
                  value={payAccount}
                  onChange={(e) => setPayAccount(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                >
                  <option value="Espèces">Espèces</option>
                  <option value="CCP / BaridiMob">CCP / BaridiMob</option>
                  <option value="Banque">Banque</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayOrder(null)}
                  className="rounded-lg border border-border px-4 py-2 text-xs font-medium"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  {isPending ? "Enregistrement..." : "Confirmer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Nouveau Retour Client */}
      {retModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground">
                Nouveau retour client (Avoir)
              </h2>
              <button type="button" onClick={() => setRetModalOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateReturn} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Sélectionner la vente *
                </label>
                <select
                  value={retOrderId}
                  onChange={(e) => handleSelectReturnOrder(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                >
                  {returnableOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderNumber} — {formatCurrency(o.totalCOD, currency)}
                    </option>
                  ))}
                </select>
              </div>
              {selectedReturnOrder && (
                <div className="max-h-48 space-y-2 overflow-y-auto rounded-lg border border-border p-3">
                  {selectedReturnOrder.items.map((it) => (
                    <div key={it.productId} className="flex items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="font-semibold text-foreground">{it.title}</div>
                        <div className="text-muted-foreground">
                          Vendu : {it.quantity} × {formatCurrency(it.unitPrice, currency)}
                        </div>
                      </div>
                      <input
                        type="number"
                        min="0"
                        max={it.quantity}
                        value={retQtys[it.productId] ?? "0"}
                        onChange={(e) =>
                          setRetQtys((prev) => ({ ...prev, [it.productId]: e.target.value }))
                        }
                        className="w-20 rounded-md border border-border bg-background px-2 py-1 text-right font-mono text-sm"
                      />
                    </div>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Motif du retour *
                  </label>
                  <select
                    value={retReason}
                    onChange={(e) => setRetReason(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  >
                    <option value="Produit défectueux">Produit défectueux</option>
                    <option value="Erreur de commande">Erreur de commande</option>
                    <option value="Client absent / Refus">Client absent / Refus</option>
                    <option value="Endommagé">Endommagé</option>
                    <option value="Autre">Autre</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Compte (si remboursement)
                  </label>
                  <select
                    value={retAccount}
                    onChange={(e) => setRetAccount(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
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
                  onClick={() => setRetModalOpen(false)}
                  className="rounded-lg border border-border px-4 py-2 text-xs font-medium"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  {isPending ? "Enregistrement..." : "Valider l'avoir client"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Nouveau Client */}
      {newClientOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground">Nouveau client</h2>
              <button type="button" onClick={() => setNewClientOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateClient} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Nom / Raison sociale *
                </label>
                <input
                  type="text"
                  required
                  value={ncName}
                  onChange={(e) => setNcName(e.target.value)}
                  placeholder="Ex: Karim Benali"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Téléphone *
                  </label>
                  <input
                    type="text"
                    required
                    value={ncPhone}
                    onChange={(e) => setNcPhone(e.target.value)}
                    placeholder="0550 12 34 56"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Wilaya *
                  </label>
                  <select
                    value={ncWilaya}
                    onChange={(e) => setNcWilaya(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  >
                    {ALGERIA_WILAYAS.map((w) => {
                      const val = `${w.code} - ${w.name}`;
                      return (
                        <option key={w.code} value={val}>
                          {val}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Adresse (optionnel)
                </label>
                <input
                  type="text"
                  value={ncAddress}
                  onChange={(e) => setNcAddress(e.target.value)}
                  placeholder="Adresse de livraison / facturation"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    RC (optionnel)
                  </label>
                  <input
                    type="text"
                    value={ncRc}
                    onChange={(e) => setNcRc(e.target.value)}
                    placeholder="Facultatif"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    NIF (optionnel)
                  </label>
                  <input
                    type="text"
                    value={ncNif}
                    onChange={(e) => setNcNif(e.target.value)}
                    placeholder="Facultatif"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    NIS (optionnel)
                  </label>
                  <input
                    type="text"
                    value={ncNis}
                    onChange={(e) => setNcNis(e.target.value)}
                    placeholder="Facultatif"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNewClientOpen(false)}
                  className="rounded-lg border border-border px-4 py-2 text-xs font-medium"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
                >
                  {isPending ? "Création..." : "Créer le client"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
