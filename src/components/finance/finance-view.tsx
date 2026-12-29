"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { showErpToast } from "@/components/ui/erp-toast";
import {
  Plus,
  Download,
  Trash2,
  CheckCircle2,
  AlertCircle,
  X,
} from "lucide-react";
import {
  createFinanceEntry,
  deleteFinanceEntry,
} from "@/lib/actions/finance";
import { recordClientOrderPayment } from "@/lib/actions/orders";
import { recordPurchasePayment } from "@/lib/actions/purchases";
import { downloadCsv } from "@/lib/csv";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import type {
  ClientReceivableDTO,
  FinanceEntryDTO,
  MonthlyFinanceSummary,
  SupplierDebtDTO,
} from "@/lib/queries/finance";

interface FinanceViewProps {
  entries: FinanceEntryDTO[];
  monthlySummary: MonthlyFinanceSummary[];
  clientReceivables?: ClientReceivableDTO[];
  supplierDebts?: SupplierDebtDTO[];
  totalClientReceivables?: number;
  totalSupplierDebts?: number;
  currency: string;
}

const EXPENSE_CATEGORIES = [
  "Publicité / Ads",
  "Achat marchandise",
  "Emballage",
  "Frais livraison / retours",
  "Loyer & Salaires",
  "Autre",
];

const ACCOUNTS = ["Espèces", "CCP / BaridiMob", "Banque"];

export function FinanceView({
  entries,
  monthlySummary,
  clientReceivables = [],
  supplierDebts = [],
  totalClientReceivables = 0,
  totalSupplierDebts = 0,
  currency,
}: FinanceViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonth);
  const [subTab, setSubTab] = useState<"journal" | "depenses" | "mensuel" | "creances" | "dettes">("journal");
  const [expenseFilter, setExpenseFilter] = useState<"ALL" | "OPEX" | "CHARGE" | "STOCK_MP">("ALL");
  const [modalOpen, setModalOpen] = useState(false);

  function handleSettleReceivable(orderId: string, amountDue: number, name: string) {
    startTransition(async () => {
      const res = await recordClientOrderPayment({ orderId, amount: amountDue, account: "Espèces" });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur d'encaissement.");
        return;
      }
      showErpToast("ok", `Créance de ${name} encaissée !`);
      router.refresh();
    });
  }

  function handleSettleSupplierDebt(purchaseId: string, amountDue: number, name: string) {
    startTransition(async () => {
      const res = await recordPurchasePayment(purchaseId, amountDue, "Espèces");
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur de règlement.");
        return;
      }
      showErpToast("ok", `Dette fournisseur (${name}) réglée !`);
      router.refresh();
    });
  }

  const [kind, setKind] = useState<"EXPENSE" | "CHARGE">("EXPENSE");
  const [category, setCategory] = useState("Publicité / Ads");
  const [account, setAccount] = useState("Espèces");
  const [amount, setAmount] = useState("5000");
  const [note, setNote] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    msg: string;
  } | null>(null);

  useEffect(() => {
    if (feedback) showErpToast(feedback.type, feedback.msg);
  }, [feedback]);

  const monthOptions = useMemo(() => {
    const keys = new Set(monthlySummary.map((m) => m.monthKey));
    keys.add(currentMonth);
    return Array.from(keys).sort((a, b) => b.localeCompare(a));
  }, [monthlySummary, currentMonth]);

  const filteredEntries = useMemo(() => {
    if (selectedMonth === "ALL") return entries;
    return entries.filter((e) => e.monthKey === selectedMonth);
  }, [entries, selectedMonth]);

  const isStockOrMpPurchase = (cat: string) =>
    cat === "Achat marchandise" || cat === "Achat Matière Première";

  const allExpenseEntries = useMemo(
    () =>
      filteredEntries.filter(
        (e) => e.direction === "DEBIT" && e.category !== "Avoirs & Retours clients"
      ),
    [filteredEntries]
  );

  const displayedExpenseEntries = useMemo(() => {
    if (expenseFilter === "ALL") return allExpenseEntries;
    if (expenseFilter === "CHARGE") return allExpenseEntries.filter((e) => e.type === "CHARGE");
    if (expenseFilter === "STOCK_MP")
      return allExpenseEntries.filter((e) => isStockOrMpPurchase(e.category));
    return allExpenseEntries.filter(
      (e) => e.type !== "CHARGE" && !isStockOrMpPurchase(e.category)
    );
  }, [allExpenseEntries, expenseFilter]);

  const kpis = useMemo(() => {
    const ventesBrutes = filteredEntries
      .filter((e) => e.direction === "CREDIT" && e.category !== "Avoirs & Retours fournisseurs")
      .reduce((s, e) => s + e.amount, 0);
    const cogsBrut = filteredEntries
      .filter((e) => e.direction === "CREDIT" && e.category !== "Avoirs & Retours fournisseurs")
      .reduce((s, e) => s + e.cogs, 0);
    const avoirsClients = filteredEntries
      .filter((e) => e.category === "Avoirs & Retours clients")
      .reduce((s, e) => s + e.amount, 0);
    const avoirsClientsCogs = filteredEntries
      .filter((e) => e.category === "Avoirs & Retours clients")
      .reduce((s, e) => s + e.cogs, 0);
    const avoirsFournisseurs = filteredEntries
      .filter((e) => e.category === "Avoirs & Retours fournisseurs")
      .reduce((s, e) => s + e.amount, 0);
    const achatsStockBrut = filteredEntries
      .filter((e) => e.direction === "DEBIT" && isStockOrMpPurchase(e.category))
      .reduce((s, e) => s + e.amount, 0);
    // Option A : les achats de stock et de matières premières restent visibles dans Dépenses/Journal
    // mais ne sont PAS déduits une 2e fois du bénéfice réel (déjà déduits via COGS à la vente)
    const depenses = filteredEntries
      .filter(
        (e) =>
          e.direction === "DEBIT" &&
          e.type !== "CHARGE" &&
          e.category !== "Avoirs & Retours clients" &&
          !isStockOrMpPurchase(e.category)
      )
      .reduce((s, e) => s + e.amount, 0);
    const charges = filteredEntries
      .filter((e) => e.direction === "DEBIT" && e.type === "CHARGE")
      .reduce((s, e) => s + e.amount, 0);
    const ventes = Math.max(0, ventesBrutes - avoirsClients);
    const cogs = Math.max(0, cogsBrut - avoirsClientsCogs);
    const achatsStock = Math.max(0, achatsStockBrut - avoirsFournisseurs);
    const beneficeReel = ventes - cogs - depenses - charges;
    return { ventes, cogs, achatsStock, depenses, charges, beneficeReel };
  }, [filteredEntries]);

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await createFinanceEntry({
        kind,
        category,
        account,
        amount: Number(amount),
        entryDate: new Date().toISOString(),
        note,
      });
      if (!res.ok) {
        setFeedback({ type: "err", msg: res.error ?? "Erreur." });
        return;
      }
      setModalOpen(false);
      setNote("");
      setFeedback({
        type: "ok",
        msg: `${kind === "CHARGE" ? "Charge" : "Dépense"} enregistrée.`,
      });
      router.refresh();
    });
  }

  function handleDelete(entry: FinanceEntryDTO) {
    if (!window.confirm("Supprimer cette écriture financière ?")) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteFinanceEntry(entry.id);
      if (!res.ok) {
        setFeedback({ type: "err", msg: res.error ?? "Erreur." });
        return;
      }
      setFeedback({ type: "ok", msg: "Écriture supprimée." });
      router.refresh();
    });
  }

  function handleExportCsv() {
    downloadCsv(
      `finance_${selectedMonth}.csv`,
      ["Date", "Type", "Categorie", "Compte", "Reference", "Montant", "CoutAchat", "Note"],
      filteredEntries.map((e) => [
        formatDateTime(e.entryDate),
        e.direction === "CREDIT" ? "Vente" : e.type === "CHARGE" ? "Charge" : "Dépense",
        e.category,
        e.account,
        e.reference,
        e.direction === "CREDIT" ? e.amount : -e.amount,
        e.cogs,
        e.note ?? "",
      ])
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Gestion financière
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground"
          >
            <option value="ALL">Tous les mois</option>
            {monthOptions.map((mk) => (
              <option key={mk} value={mk}>
                {mk}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-muted"
          >
            <Download className="h-3.5 w-3.5" />
            Exporter CSV
          </button>

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            Ajouter Dépense / Charge
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-3 text-sm ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.msg}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 4 KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Ventes</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {formatCurrency(kpis.ventes, currency)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSubTab("depenses");
            setExpenseFilter("ALL");
          }}
          className="cursor-pointer rounded-xl border border-border bg-card p-4 text-left transition hover:border-rose-300 hover:bg-rose-50/30"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">Dépenses</p>
            <span className="text-[11px] font-medium text-rose-600">Voir tout →</span>
          </div>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-rose-600">
            {formatCurrency(kpis.depenses, currency)}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Hors achats stock/MP ({formatCurrency(kpis.achatsStock, currency)})
          </p>
        </button>
        <button
          type="button"
          onClick={() => {
            setSubTab("depenses");
            setExpenseFilter("CHARGE");
          }}
          className="cursor-pointer rounded-xl border border-border bg-card p-4 text-left transition hover:border-amber-300 hover:bg-amber-50/30"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">Charges</p>
            <span className="text-[11px] font-medium text-amber-600">Voir →</span>
          </div>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-amber-600">
            {formatCurrency(kpis.charges, currency)}
          </p>
        </button>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">
            Bénéfice Réel Mensuel
          </p>
          <p
            className={`mt-1.5 text-2xl font-bold tabular-nums ${
              kpis.beneficeReel >= 0 ? "text-emerald-600" : "text-rose-600"
            }`}
          >
            {formatCurrency(kpis.beneficeReel, currency)}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Coût d&apos;achat déduit : {formatCurrency(kpis.cogs, currency)}
          </p>
        </div>
      </div>

      {/* Créances & Dettes KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div
          onClick={() => setSubTab("creances")}
          className="cursor-pointer rounded-xl border border-blue-200 bg-blue-50/40 p-4 transition hover:bg-blue-50/70"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-blue-900">Créances clients (À encaisser)</p>
            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
              {clientReceivables.length} vente(s)
            </span>
          </div>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-blue-700">
            {formatCurrency(totalClientReceivables, currency)}
          </p>
        </div>
        <div
          onClick={() => setSubTab("dettes")}
          className="cursor-pointer rounded-xl border border-rose-200 bg-rose-50/40 p-4 transition hover:bg-rose-50/70"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-rose-900">Dettes fournisseurs (À payer)</p>
            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
              {supplierDebts.length} achat(s)
            </span>
          </div>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-rose-700">
            {formatCurrency(totalSupplierDebts, currency)}
          </p>
        </div>
      </div>

      {/* Sous-onglets */}
      <div className="inline-flex flex-wrap gap-1 rounded-lg border border-border bg-card p-1 text-xs">
        <button
          type="button"
          onClick={() => setSubTab("journal")}
          className={`rounded-md px-3 py-1.5 font-medium ${
            subTab === "journal"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Journal (Ventes, Dépenses &amp; Charges)
        </button>
        <button
          type="button"
          onClick={() => {
            setSubTab("depenses");
            setExpenseFilter("ALL");
          }}
          className={`rounded-md px-3 py-1.5 font-medium ${
            subTab === "depenses"
              ? "bg-rose-600 text-white"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Dépenses ({allExpenseEntries.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab("mensuel")}
          className={`rounded-md px-3 py-1.5 font-medium ${
            subTab === "mensuel"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Récapitulatif Mensuel
        </button>
        <button
          type="button"
          onClick={() => setSubTab("creances")}
          className={`rounded-md px-3 py-1.5 font-medium ${
            subTab === "creances"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Créances clients ({clientReceivables.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab("dettes")}
          className={`rounded-md px-3 py-1.5 font-medium ${
            subTab === "dettes"
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Dettes fournisseurs ({supplierDebts.length})
        </button>
      </div>

      {subTab === "depenses" ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap gap-1 rounded-lg border border-border bg-muted/40 p-1 text-xs">
              {[
                { key: "ALL", label: `Toutes (${allExpenseEntries.length})` },
                {
                  key: "OPEX",
                  label: `Dépenses bénéfice (${allExpenseEntries.filter((e) => e.type !== "CHARGE" && !isStockOrMpPurchase(e.category)).length})`,
                },
                {
                  key: "CHARGE",
                  label: `Charges & Salaires (${allExpenseEntries.filter((e) => e.type === "CHARGE").length})`,
                },
                {
                  key: "STOCK_MP",
                  label: `Achats stock / MP (${allExpenseEntries.filter((e) => isStockOrMpPurchase(e.category)).length})`,
                },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setExpenseFilter(f.key as "ALL" | "OPEX" | "CHARGE" | "STOCK_MP")}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    expenseFilter === f.key
                      ? "bg-card text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="text-xs font-semibold text-muted-foreground">
              Total affiché :{" "}
              <span className="font-mono text-rose-600">
                {formatCurrency(
                  displayedExpenseEntries.reduce((s, e) => s + e.amount, 0),
                  currency
                )}
              </span>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 font-semibold">Catégorie</th>
                    <th className="px-4 py-3 font-semibold">Compte</th>
                    <th className="px-4 py-3 font-semibold">Référence</th>
                    <th className="px-4 py-3 text-right font-semibold">Montant</th>
                    <th className="px-4 py-3 font-semibold">Impact bénéfice</th>
                    <th className="px-4 py-3 font-semibold">Détail</th>
                    <th className="px-4 py-3 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {displayedExpenseEntries.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">
                        Aucune dépense enregistrée pour cette période.
                      </td>
                    </tr>
                  ) : (
                    displayedExpenseEntries.map((entry) => {
                      const isStock = isStockOrMpPurchase(entry.category);
                      const isCharge = entry.type === "CHARGE";
                      return (
                        <tr key={entry.id} className="hover:bg-muted/30">
                          <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                            {formatDateTime(entry.entryDate)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-medium ${
                                isCharge
                                  ? "border-amber-200 bg-amber-50 text-amber-700"
                                  : isStock
                                    ? "border-sky-200 bg-sky-50 text-sky-700"
                                    : "border-rose-200 bg-rose-50 text-rose-700"
                              }`}
                            >
                              {isCharge
                                ? "Charge"
                                : entry.category === "Achat Matière Première"
                                  ? "Achat MP"
                                  : entry.category === "Achat marchandise"
                                    ? "Achat stock"
                                    : "Dépense"}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-medium text-foreground">
                            {entry.category}
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {entry.account}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-foreground">
                            {entry.reference || "—"}
                          </td>
                          <td className="px-4 py-3 text-right font-bold tabular-nums text-rose-600">
                            -{formatCurrency(entry.amount, currency)}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {isStock ? (
                              <span className="text-muted-foreground">Via COGS à la vente</span>
                            ) : (
                              <span className="font-medium text-rose-600">Déduit ce mois</span>
                            )}
                          </td>
                          <td className="px-4 py-3 max-w-xs truncate text-xs text-muted-foreground">
                            {entry.note ?? "—"}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleDelete(entry)}
                              className="rounded-md p-1.5 text-muted-foreground hover:text-rose-600"
                              title="Supprimer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : subTab === "journal" ? (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Catégorie</th>
                  <th className="px-4 py-3 font-semibold">Compte</th>
                  <th className="px-4 py-3 font-semibold">Référence</th>
                  <th className="px-4 py-3 text-right font-semibold">Montant</th>
                  <th className="px-4 py-3 font-semibold">Détail</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredEntries.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-muted-foreground">
                      Aucune écriture pour cette période.
                    </td>
                  </tr>
                ) : (
                  filteredEntries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                        {formatDateTime(entry.entryDate)}
                      </td>
                      <td className="px-4 py-3">
                        {(() => {
                          let label = "Dépense";
                          let cls = "border-rose-200 bg-rose-50 text-rose-700";
                          if (entry.category === "Achat marchandise") {
                            label = "Dépense (Achat stock)";
                            cls = "border-sky-200 bg-sky-50 text-sky-700";
                          } else if (entry.category === "Achat Matière Première") {
                            label = "Dépense (Achat MP)";
                            cls = "border-sky-200 bg-sky-50 text-sky-700";
                          } else if (entry.category === "Avoirs & Retours clients") {
                            label = "Dépense (Retour client)";
                            cls = "border-amber-200 bg-amber-50 text-amber-700";
                          } else if (entry.category === "Avoirs & Retours fournisseurs") {
                            label = "Avoir fournisseur";
                            cls = "border-sky-200 bg-sky-50 text-sky-700";
                          } else if (entry.direction === "CREDIT") {
                            label = "Vente";
                            cls = "border-emerald-200 bg-emerald-50 text-emerald-700";
                          } else if (entry.type === "CHARGE") {
                            label = "Charge";
                            cls = "border-amber-200 bg-amber-50 text-amber-700";
                          }
                          return (
                            <span
                              className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-medium ${cls}`}
                            >
                              {label}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="px-4 py-3 font-medium text-foreground">
                        {entry.category}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {entry.account}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-foreground">
                        {entry.reference || "—"}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-bold tabular-nums ${
                          entry.direction === "CREDIT"
                            ? "text-emerald-600"
                            : "text-rose-600"
                        }`}
                      >
                        {entry.direction === "CREDIT" ? "+" : "-"}
                        {formatCurrency(entry.amount, currency)}
                      </td>
                      <td className="px-4 py-3 max-w-xs truncate text-xs text-muted-foreground">
                        {entry.note ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {!(entry.orderId && entry.type === "SALE") && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleDelete(entry)}
                            className="rounded-md p-1.5 text-muted-foreground hover:text-rose-600"
                            title="Supprimer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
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
      ) : subTab === "mensuel" ? (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Mois</th>
                  <th className="px-4 py-3 text-right font-semibold">Ventes</th>
                  <th className="px-4 py-3 text-right font-semibold">Coût d&apos;achat</th>
                  <th className="px-4 py-3 text-right font-semibold">Dépenses</th>
                  <th className="px-4 py-3 text-right font-semibold">Charges</th>
                  <th className="px-4 py-3 text-right font-semibold">Bénéfice Réel</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {monthlySummary.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                      Aucune donnée mensuelle enregistrée.
                    </td>
                  </tr>
                ) : (
                  monthlySummary.map((row) => (
                    <tr key={row.monthKey} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-semibold text-foreground">
                        {row.label}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatCurrency(row.ventes, currency)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                        -{formatCurrency(row.cogs, currency)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-rose-600">
                        -{formatCurrency(row.depenses, currency)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-amber-600">
                        -{formatCurrency(row.charges, currency)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-bold tabular-nums ${
                          row.beneficeReel >= 0 ? "text-emerald-600" : "text-rose-600"
                        }`}
                      >
                        {formatCurrency(row.beneficeReel, currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : subTab === "creances" ? (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Vente N°</th>
                  <th className="px-4 py-3 font-semibold">Client</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 text-right font-semibold">Total Net</th>
                  <th className="px-4 py-3 text-right font-semibold">Payé</th>
                  <th className="px-4 py-3 text-right font-semibold">Reste à encaisser</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {clientReceivables.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                      Aucune créance client en cours.
                    </td>
                  </tr>
                ) : (
                  clientReceivables.map((r) => (
                    <tr key={r.orderId} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-primary">
                        {r.orderNumber}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{r.customerName}</div>
                        <div className="text-xs text-muted-foreground font-mono">{r.customerPhone}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground tabular-nums">
                        {formatDateTime(r.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatCurrency(r.totalNet, currency)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-emerald-600">
                        {formatCurrency(r.amountPaid, currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-blue-700">
                        {formatCurrency(r.remaining, currency)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleSettleReceivable(r.orderId, r.remaining, r.customerName)}
                          className="rounded-md bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                        >
                          Encaisser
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
              <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Achat N°</th>
                  <th className="px-4 py-3 font-semibold">Fournisseur</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 text-right font-semibold">Total Net</th>
                  <th className="px-4 py-3 text-right font-semibold">Payé</th>
                  <th className="px-4 py-3 text-right font-semibold">Reste à payer</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {supplierDebts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                      Aucune dette fournisseur en cours.
                    </td>
                  </tr>
                ) : (
                  supplierDebts.map((d) => (
                    <tr key={d.purchaseId} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-primary">
                        {d.purchaseNumber}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{d.supplierName}</div>
                        <div className="text-xs text-muted-foreground font-mono">{d.supplierPhone || "—"}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground tabular-nums">
                        {formatDateTime(d.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatCurrency(d.totalNet, currency)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-emerald-600">
                        {formatCurrency(d.amountPaid, currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-rose-700">
                        {formatCurrency(d.remaining, currency)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleSettleSupplierDebt(d.purchaseId, d.remaining, d.supplierName)}
                          className="rounded-md bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                        >
                          Régler
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Ajouter Dépense / Charge */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground">
                Ajouter une dépense ou charge
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Type
                  </label>
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value as "EXPENSE" | "CHARGE")}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  >
                    <option value="EXPENSE">Dépense variable</option>
                    <option value="CHARGE">Charge fixe</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Catégorie *
                  </label>
                  <input
                    required
                    type="text"
                    list="finance-categories-list"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="Écrire une catégorie..."
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                  <datalist id="finance-categories-list">
                    {Array.from(
                      new Set([
                        ...EXPENSE_CATEGORIES,
                        ...entries
                          .filter((e) => e.direction === "DEBIT")
                          .map((e) => e.category),
                      ])
                    ).map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Montant ({currency})
                  </label>
                  <input
                    required
                    type="number"
                    min="1"
                    step="1"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Compte
                  </label>
                  <select
                    value={account}
                    onChange={(e) => setAccount(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  >
                    {ACCOUNTS.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Description / Note
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ex: Campagne Facebook Ads décembre..."
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-border px-4 py-2 text-xs font-medium text-foreground hover:bg-muted"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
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
