"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  X,
  Trash2,
  XCircle,
  PackagePlus,
  RotateCcw,
  FileSpreadsheet,
} from "lucide-react";
import { downloadCsv } from "@/lib/csv";
import {
  createPurchase,
  createSupplierReturn,
  recordPurchasePayment,
  cancelPurchase,
  saveSupplier,
} from "@/lib/actions/purchases";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { showErpToast } from "@/components/ui/erp-toast";
import type { PurchaseDTO, SupplierDTO } from "@/lib/queries/purchases";
import type { ProductDTO, WarehouseDTO } from "@/lib/types/cod";

interface PurchasesViewProps {
  initialPurchases: PurchaseDTO[];
  suppliers: SupplierDTO[];
  products: ProductDTO[];
  warehouses: WarehouseDTO[];
  currency: string;
}

const PAYMENT_BADGE: Record<string, { label: string; cls: string }> = {
  PAID: { label: "Payé", cls: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  PARTIAL: { label: "Partiel", cls: "border-amber-200 bg-amber-50 text-amber-700" },
  UNPAID: { label: "À crédit", cls: "border-rose-200 bg-rose-50 text-rose-700" },
};

export function PurchasesView({
  initialPurchases,
  suppliers,
  products,
  warehouses,
  currency,
}: PurchasesViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [activeTab, setActiveTab] = useState<"ORDERS" | "BY_PRODUCT">("ORDERS");
  const [search, setSearch] = useState("");
  const [paymentFilter, setPaymentFilter] = useState<string>("ALL");
  const [supplierFilter, setSupplierFilter] = useState<string>("ALL");
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    msg: string;
  } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [modalBanner, setModalBanner] = useState<string | null>(null);

  // Supplier Add/Edit modal state
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [editingSupId, setEditingSupId] = useState<string | undefined>(undefined);
  const [supFormName, setSupFormName] = useState("");
  const [supFormPhone, setSupFormPhone] = useState("");
  const [supFormAddress, setSupFormAddress] = useState("");
  const [supFormRc, setSupFormRc] = useState("");
  const [supFormNif, setSupFormNif] = useState("");

  useEffect(() => {
    if (feedback) showErpToast(feedback.type, feedback.msg);
  }, [feedback]);

  useEffect(() => {
    if (modalBanner) showErpToast("ok", modalBanner);
  }, [modalBanner]);
  const [payPurchase, setPayPurchase] = useState<PurchaseDTO | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payAccount, setPayAccount] = useState("Espèces");

  // Create form state
  const defaultWarehouseId =
    warehouses.find((w) => w.isDefault)?.id ?? warehouses[0]?.id ?? "";
  const [supplierMode, setSupplierMode] = useState<"NONE" | "NEW" | "EXISTING">("NONE");
  const [selectedSupplierId, setSelectedSupplierId] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [supplierPhone, setSupplierPhone] = useState("");
  const [supplierAddress, setSupplierAddress] = useState("");
  const [warehouseId, setWarehouseId] = useState(defaultWarehouseId);
  const [payMode, setPayMode] = useState<"FULL" | "PARTIAL" | "CREDIT">("FULL");
  const [partialPaid, setPartialPaid] = useState("0");
  const [account, setAccount] = useState("Espèces");
  const [purchaseType, setPurchaseType] = useState<"STOCK" | "EXPENSE">("STOCK");
  const [expenseLabel, setExpenseLabel] = useState("");
  const [expenseCategory, setExpenseCategory] = useState("Emballages & Fournitures");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseQty, setExpenseQty] = useState("1");
  const [expenseUnit, setExpenseUnit] = useState("pièce");
  const [notes, setNotes] = useState("");
  type PurchaseLineForm = {
    mode: "EXISTING" | "NEW";
    productId: string;
    newName: string;
    newCategory: string;
    newUnit: string;
    newSalePrice: string;
    newAlertLevel: string;
    quantity: string;
    unitCost: string;
  };

  function makeDefaultLine(forceMode?: "EXISTING" | "NEW"): PurchaseLineForm {
    const first = products[0];
    const mode: "EXISTING" | "NEW" = forceMode ?? (first ? "EXISTING" : "NEW");
    if (mode === "EXISTING" && first) {
      return {
        mode: "EXISTING",
        productId: first.id,
        newName: first.name,
        newCategory: first.category,
        newUnit: "pièce",
        newSalePrice: String(first.salePrice),
        newAlertLevel: String(first.alertLevel),
        quantity: "10",
        unitCost: String(first.costPrice),
      };
    }
    return {
      mode: "NEW",
      productId: "",
      newName: "",
      newCategory: "",
      newUnit: "pièce",
      newSalePrice: "",
      newAlertLevel: "5",
      quantity: "10",
      unitCost: "0",
    };
  }

  const [lines, setLines] = useState<PurchaseLineForm[]>(() => [makeDefaultLine()]);
  const [retPurchase, setRetPurchase] = useState<PurchaseDTO | null>(null);
  const [retQtys, setRetQtys] = useState<Record<string, string>>({});
  const [retReason, setRetReason] = useState("Produit défectueux");
  const [retAccount, setRetAccount] = useState("Espèces");

  function openSupplierReturnModal(p: PurchaseDTO) {
    setRetPurchase(p);
    const initial: Record<string, string> = {};
    for (const it of p.items) {
      initial[it.productId] = "0";
    }
    setRetQtys(initial);
    setRetReason("Produit défectueux");
    setRetAccount("Espèces");
  }

  function handleSupplierReturn(ev: React.FormEvent) {
    ev.preventDefault();
    if (!retPurchase) return;
    const items = retPurchase.items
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
      const res = await createSupplierReturn({
        purchaseId: retPurchase.id,
        reason: retReason,
        items,
        refundAccount: retAccount,
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur lors du retour.");
        return;
      }
      setRetPurchase(null);
      showErpToast(
        "ok",
        `Avoir fournisseur ${res.data?.creditNoteNumber} créé (${formatCurrency(res.data?.totalAmount ?? 0, currency)}) !`
      );
      router.refresh();
    });
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialPurchases.filter((p) => {
      if (paymentFilter !== "ALL" && p.paymentStatus !== paymentFilter) return false;
      if (supplierFilter !== "ALL" && p.supplierPhone !== supplierFilter) return false;
      if (!q) return true;
      return (
        p.purchaseNumber.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q) ||
        p.supplierPhone.toLowerCase().includes(q)
      );
    });
  }, [initialPurchases, search, paymentFilter, supplierFilter]);

  const supplierProductHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<
      string,
      {
        productId: string;
        sku: string;
        title: string;
        totalQty: number;
        totalCost: number;
        suppliers: Map<
          string,
          {
            supplierName: string;
            supplierPhone: string;
            totalQty: number;
            lastUnitCost: number;
            lastDate: string;
            lastPurchaseNumber: string;
            ordersCount: number;
          }
        >;
      }
    >();

    for (const p of initialPurchases) {
      if (p.status === "CANCELLED") continue;
      if (supplierFilter !== "ALL" && p.supplierPhone !== supplierFilter) continue;
      for (const item of p.items) {
        if (
          q &&
          !item.productSku.toLowerCase().includes(q) &&
          !item.title.toLowerCase().includes(q) &&
          !p.supplierName.toLowerCase().includes(q)
        ) {
          continue;
        }
        let prodEntry = map.get(item.productId);
        if (!prodEntry) {
          prodEntry = {
            productId: item.productId,
            sku: item.productSku,
            title: item.title,
            totalQty: 0,
            totalCost: 0,
            suppliers: new Map(),
          };
          map.set(item.productId, prodEntry);
        }
        prodEntry.totalQty += item.quantity;
        prodEntry.totalCost += item.totalLine;

        const supKey = p.supplierPhone || p.supplierName;
        const existingSup = prodEntry.suppliers.get(supKey);
        if (!existingSup) {
          prodEntry.suppliers.set(supKey, {
            supplierName: p.supplierName,
            supplierPhone: p.supplierPhone,
            totalQty: item.quantity,
            lastUnitCost: item.unitCost,
            lastDate: p.createdAt,
            lastPurchaseNumber: p.purchaseNumber,
            ordersCount: 1,
          });
        } else {
          existingSup.totalQty += item.quantity;
          existingSup.ordersCount += 1;
          if (new Date(p.createdAt) >= new Date(existingSup.lastDate)) {
            existingSup.lastUnitCost = item.unitCost;
            existingSup.lastDate = p.createdAt;
            existingSup.lastPurchaseNumber = p.purchaseNumber;
            existingSup.supplierName = p.supplierName;
          }
        }
      }
    }

    return Array.from(map.values()).map((entry) => ({
      ...entry,
      avgCost: entry.totalQty > 0 ? entry.totalCost / entry.totalQty : 0,
      supplierList: Array.from(entry.suppliers.values()),
    }));
  }, [initialPurchases, search, supplierFilter]);

  const kpis = useMemo(() => {
    const active = initialPurchases.filter((p) => p.status !== "CANCELLED");
    const total = active.reduce((s, p) => s + p.totalAmount, 0);
    const paid = active.reduce((s, p) => s + p.amountPaid, 0);
    const debt = Math.max(0, total - paid);
    return { total, paid, debt, supplierCount: suppliers.length };
  }, [initialPurchases, suppliers.length]);

  const computedTotal = useMemo(() => {
    if (purchaseType === "EXPENSE") {
      return Math.max(0, Number(expenseAmount) || 0);
    }
    return lines.reduce((sum, l) => {
      const q = Number(l.quantity) || 0;
      const c = Number(l.unitCost) || 0;
      return sum + q * c;
    }, 0);
  }, [purchaseType, expenseAmount, lines]);

  function handleSelectSupplier(id: string) {
    setSelectedSupplierId(id);
    const s = suppliers.find((x) => x.id === id);
    if (!s) return;
    setSupplierName(s.name);
    setSupplierPhone(s.phone);
    setSupplierAddress(s.address);
  }


  function handleSaveSupplier(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveSupplier({
        id: editingSupId,
        name: supFormName,
        phone: supFormPhone,
        address: supFormAddress,
        rc: supFormRc,
        nif: supFormNif,
      });
      if (!res.ok) {
        showErpToast("err", res.error ?? "Erreur fournisseur.");
        return;
      }
      setSupModalOpen(false);
      showErpToast("ok", editingSupId ? "Fournisseur mis à jour !" : "Fournisseur ajouté !");
      router.refresh();
    });
  }

  function resetForm() {
    setPurchaseType("STOCK");
    setExpenseLabel("");
    setExpenseCategory("Emballages & Fournitures");
    setExpenseAmount("");
    setSupplierMode("NONE");
    setSelectedSupplierId("");
    setSupplierName("");
    setSupplierPhone("");
    setSupplierAddress("");
    setWarehouseId(defaultWarehouseId);
    setPayMode("FULL");
    setPartialPaid("0");
    setAccount("Espèces");
    setNotes("");
    setLines([makeDefaultLine()]);
  }

  function submitPurchase(keepOpen: boolean) {
    setFeedback(null);
    setModalBanner(null);

    if (supplierMode === "NEW" && (!supplierName.trim() || !supplierPhone.trim())) {
      const msg = "Renseignez le nom et le téléphone du fournisseur (ou choisissez « Sans fournisseur »).";
      setFeedback({ type: "err", msg });
      showErpToast("err", msg);
      return;
    }
    if (supplierMode === "EXISTING" && !selectedSupplierId) {
      const msg = "Sélectionnez un fournisseur existant (ou choisissez « Sans fournisseur »).";
      setFeedback({ type: "err", msg });
      showErpToast("err", msg);
      return;
    }
    if (purchaseType === "EXPENSE") {
      if (!expenseLabel.trim()) {
        const msg = "Indiquez la désignation de l'achat non vendu.";
        setFeedback({ type: "err", msg });
        showErpToast("err", msg);
        return;
      }
      if ((Number(expenseAmount) || 0) <= 0) {
        const msg = "Le montant doit être supérieur à 0.";
        setFeedback({ type: "err", msg });
        showErpToast("err", msg);
        return;
      }
    } else {
      for (const l of lines) {
        if (l.mode === "NEW" && !l.newName.trim()) {
          const msg = "Veuillez renseigner le nom du nouveau produit.";
          setFeedback({ type: "err", msg });
          showErpToast("err", msg);
          return;
        }
      }
    }

    const amountPaid =
      payMode === "FULL"
        ? computedTotal
        : payMode === "CREDIT"
        ? 0
        : Math.max(0, Number(partialPaid) || 0);

    const effName = supplierMode === "NONE" ? "" : supplierName;
    const effPhone = supplierMode === "NONE" ? "" : supplierPhone;
    const effAddr = supplierMode === "NONE" ? "" : supplierAddress;

    startTransition(async () => {
      const res = await createPurchase({
        purchaseType,
        expenseLabel: purchaseType === "EXPENSE" ? expenseLabel.trim() : undefined,
        expenseCategory: purchaseType === "EXPENSE" ? expenseCategory : undefined,
        expenseAmount: purchaseType === "EXPENSE" ? Number(expenseAmount) || 0 : undefined,
        expenseQuantity: purchaseType === "EXPENSE" ? Math.max(0.001, Number(expenseQty) || 1) : undefined,
        expenseUnit: purchaseType === "EXPENSE" ? expenseUnit : undefined,
        supplierName: effName,
        supplierPhone: effPhone,
        supplierAddress: effAddr,
        warehouseId: warehouseId || null,
        amountPaid,
        account,
        notes,
        items:
          purchaseType === "EXPENSE"
            ? []
            : lines.map((l) =>
                l.mode === "NEW"
                  ? {
                      newProduct: {
                        name: l.newName.trim(),
                        category: l.newCategory.trim() || undefined,
                        unit: l.newUnit || "pièce",
                        salePrice: Number(l.newSalePrice) || 0,
                        alertLevel: Number(l.newAlertLevel) || 5,
                      },
                      quantity: Number(l.quantity) || 0,
                      unitCost: Number(l.unitCost) || 0,
                    }
                  : {
                      productId: l.productId,
                      quantity: Number(l.quantity) || 0,
                      unitCost: Number(l.unitCost) || 0,
                      salePrice: Number(l.newSalePrice) || 0,
                      alertLevel: Number(l.newAlertLevel) || 0,
                    }
              ),
      });
      if (!res.ok) {
        setFeedback({ type: "err", msg: res.error ?? "Erreur." });
        return;
      }
      resetForm();
      if (keepOpen) {
        setModalBanner(
          `Achat validé ! (${res.data?.purchaseNumber ?? ""}). Prêt pour le suivant.`
        );
      } else {
        setCreateOpen(false);
        setFeedback({
          type: "ok",
          msg: `Achat validé ! (${res.data?.purchaseNumber ?? ""})`,
        });
      }
      router.refresh();
    });
  }

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    submitPurchase(false);
  }

  function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payPurchase) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await recordPurchasePayment(
        payPurchase.id,
        Number(payAmount),
        payAccount
      );
      if (!res.ok) {
        setFeedback({ type: "err", msg: res.error ?? "Erreur." });
        return;
      }
      setPayPurchase(null);
      setFeedback({ type: "ok", msg: "Règlement fournisseur enregistré en Finance." });
      router.refresh();
    });
  }

  function handleCancel(purchase: PurchaseDTO) {
    if (
      !window.confirm(
        `Annuler l'achat ${purchase.purchaseNumber} ? Le stock ajouté et les écritures financières liées seront retirés.`
      )
    ) {
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await cancelPurchase(purchase.id);
      if (!res.ok) {
        setFeedback({ type: "err", msg: res.error ?? "Erreur." });
        return;
      }
      setFeedback({
        type: "ok",
        msg: `Achat ${purchase.purchaseNumber} annulé.`,
      });
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Achats
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const date = new Date().toISOString().slice(0, 10);
              downloadCsv(
                `achats-${date}.csv`,
                ["Numéro", "Fournisseur", "Téléphone", "Statut", "Paiement", "Total", "Payé", "Reste", "Date"],
                initialPurchases.map((p) => [
                  p.purchaseNumber,
                  p.supplierName,
                  p.supplierPhone,
                  p.status,
                  p.paymentStatus,
                  p.totalAmount,
                  p.amountPaid,
                  Math.max(0, p.totalAmount - p.amountPaid),
                  p.createdAt.slice(0, 10),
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
            onClick={() => {
              resetForm();
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            Nouvel achat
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
          <p className="text-xs font-medium text-muted-foreground">Total Achats</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {formatCurrency(kpis.total, currency)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Montant Payé</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-600">
            {formatCurrency(kpis.paid, currency)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">
            Bons d&apos;achat
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {filtered.length}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Fournisseurs</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-foreground">
            {kpis.supplierCount}
          </p>
        </div>
      </div>

      {/* Sous-onglets & Filtres */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex flex-wrap rounded-lg border border-border bg-muted/30 p-1 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab("ORDERS")}
              className={`rounded-md px-3 py-1.5 font-medium ${
                activeTab === "ORDERS"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Bons d&apos;achat ({filtered.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("BY_PRODUCT")}
              className={`rounded-md px-3 py-1.5 font-medium ${
                activeTab === "BY_PRODUCT"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Historique Produits &amp; Fournisseurs ({supplierProductHistory.length})
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                activeTab === "ORDERS"
                  ? "Rechercher N° achat, fournisseur, téléphone..."
                  : "Rechercher référence, produit, fournisseur..."
              }
              className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm text-foreground"
            />
          </div>
          {suppliers.length > 0 && (
            <select
              value={supplierFilter}
              onChange={(e) => setSupplierFilter(e.target.value)}
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
            >
              <option value="ALL">Tous les fournisseurs ({suppliers.length})</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.phone}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          {activeTab === "ORDERS" && (
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
            >
              <option value="ALL">Tous les paiements</option>
              <option value="PAID">Payé</option>
              <option value="PARTIAL">Partiel</option>
              <option value="UNPAID">À crédit</option>
            </select>
          )}
        </div>
      </div>

      {/* Tableau Achats ou Historique Produits & Fournisseurs */}
      {activeTab === "ORDERS" ? (
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">N° Achat</th>
                <th className="px-4 py-3 font-semibold">Fournisseur</th>
                <th className="px-4 py-3 font-semibold">Articles</th>
                <th className="px-4 py-3 text-right font-semibold">Total</th>
                <th className="px-4 py-3 text-right font-semibold">Montant Payé</th>
                <th className="px-4 py-3 font-semibold">Paiement</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-muted-foreground">
                    <PackagePlus className="mx-auto mb-2 h-8 w-8 opacity-40" />
                    Aucun achat enregistré.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => {
                  const badge = PAYMENT_BADGE[p.paymentStatus] ?? PAYMENT_BADGE.UNPAID;
                  const isCancelled = p.status === "CANCELLED";

                  return (
                    <tr key={p.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                        {formatDateTime(p.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-foreground">
                        <div>{p.purchaseNumber}</div>
                        {p.purchaseType === "EXPENSE" && (
                          <span className="mt-0.5 inline-flex rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 font-sans text-[10px] font-semibold text-purple-700">
                            Non vendu (Dépense)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-foreground">{p.supplierName}</div>
                        <div className="font-mono text-xs text-muted-foreground">
                          {p.supplierPhone}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {p.purchaseType === "EXPENSE"
                          ? p.notes || "Achat non vendu"
                          : p.items.map((i) => `${i.quantity}× ${i.productSku}`).join(", ")}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-foreground">
                        <div>{formatCurrency(p.totalAmount, currency)}</div>
                        {p.returnedAmount > 0 && (
                          <div className="text-[11px] font-medium text-amber-600">
                            Avoir : -{formatCurrency(p.returnedAmount, currency)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs">
                        <div className="text-emerald-600">
                          {formatCurrency(p.amountPaid, currency)}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {isCancelled ? (
                          <span className="inline-flex rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                            Annulé
                          </span>
                        ) : (
                          <span
                            className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-medium ${badge?.cls ?? ""}`}
                          >
                            {badge?.label ?? p.paymentStatus}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                        {!isCancelled && (
                          <button
                            type="button"
                            onClick={() => openSupplierReturnModal(p)}
                            title="Retour fournisseur (Avoir)"
                            className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Retour
                          </button>
                        )}
                        {!isCancelled && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleCancel(p)}
                            title="Annuler l'achat"
                            className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1 text-xs text-rose-600 hover:bg-rose-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </button>
                        )}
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
        <div className="space-y-3">
          {supplierProductHistory.length === 0 ? (
            <div className="rounded-xl border border-border bg-card px-4 py-12 text-center text-muted-foreground">
              <PackagePlus className="mx-auto mb-2 h-8 w-8 opacity-40" />
              Aucun historique produit / fournisseur pour le moment.
            </div>
          ) : (
            supplierProductHistory.map((prod) => (
              <div
                key={prod.productId}
                className="overflow-hidden rounded-xl border border-border bg-card"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-4 py-3">
                  <div>
                    <span className="font-mono text-xs font-semibold text-primary">
                      {prod.sku}
                    </span>{" "}
                    <span className="font-semibold text-foreground">{prod.title}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                    <span>
                      Total acheté :{" "}
                      <strong className="font-mono text-foreground">{prod.totalQty}</strong>
                    </span>
                    <span>
                      Coût moyen (PMP) :{" "}
                      <strong className="font-mono text-foreground">
                        {formatCurrency(prod.avgCost, currency)}
                      </strong>
                    </span>
                    <span>
                      Fournisseurs :{" "}
                      <strong className="font-mono text-foreground">
                        {prod.supplierList.length}
                      </strong>
                    </span>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border bg-muted/10 uppercase text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2 font-semibold">Fournisseur</th>
                        <th className="px-4 py-2 text-right font-semibold">Achats</th>
                        <th className="px-4 py-2 text-right font-semibold">Qté totale</th>
                        <th className="px-4 py-2 text-right font-semibold">Dernier prix</th>
                        <th className="px-4 py-2 text-right font-semibold">Dernier bon</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {prod.supplierList.map((s) => (
                        <tr key={s.supplierPhone || s.supplierName}>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-foreground">
                              {s.supplierName}
                            </div>
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {s.supplierPhone}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono">
                            {s.ordersCount}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold">
                            {s.totalQty}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold text-foreground">
                            {formatCurrency(s.lastUnitCost, currency)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-muted-foreground">
                            {s.lastPurchaseNumber} · {formatDateTime(s.lastDate)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Modal Nouvel Achat */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-foreground">Nouvel achat fournisseur</h2>
              <button
                type="button"
                onClick={() => {
                  setModalBanner(null);
                  setCreateOpen(false);
                }}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalBanner && (
              <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                ✓ {modalBanner}
              </div>
            )}

            <form onSubmit={handleCreate} className="space-y-5">
              {/* 0. Type d'achat */}
              <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3.5">
                <span className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Type d&apos;achat
                </span>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setPurchaseType("STOCK")}
                    className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                      purchaseType === "STOCK"
                        ? "border-primary bg-primary/10 font-semibold text-primary"
                        : "border-border bg-card text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <div>Marchandises (Stock / Revente)</div>
                    <div className="mt-0.5 text-[11px] font-normal opacity-80">
                      Ajoute les produits au stock et à la valeur stockée
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPurchaseType("EXPENSE")}
                    className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                      purchaseType === "EXPENSE"
                        ? "border-purple-500 bg-purple-50 font-semibold text-purple-800"
                        : "border-border bg-card text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <div>Achat non vendu (Dépense interne)</div>
                    <div className="mt-0.5 text-[11px] font-normal opacity-80">
                      Cartons, fournitures, matériel — comptabilisé en dépense
                    </div>
                  </button>
                </div>
              </div>

              {/* 1. Fournisseur (optionnel) */}
              <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    1. Fournisseur (optionnel)
                  </span>
                  <div className="inline-flex flex-wrap gap-1 rounded-lg border border-border bg-card p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setSupplierMode("NONE");
                        setSelectedSupplierId("");
                        setSupplierName("");
                        setSupplierPhone("");
                        setSupplierAddress("");
                      }}
                      className={`rounded-md px-3 py-1 font-medium ${
                        supplierMode === "NONE"
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Sans fournisseur
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSupplierMode("EXISTING");
                        if (suppliers[0] && !selectedSupplierId) {
                          handleSelectSupplier(suppliers[0].id);
                        }
                      }}
                      className={`rounded-md px-3 py-1 font-medium ${
                        supplierMode === "EXISTING"
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Fournisseur existant ({suppliers.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSupplierMode("NEW");
                        setSelectedSupplierId("");
                        setSupplierName("");
                        setSupplierPhone("");
                        setSupplierAddress("");
                      }}
                      className={`rounded-md px-3 py-1 font-medium ${
                        supplierMode === "NEW"
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      + Nouveau fournisseur
                    </button>
                  </div>
                </div>

                {supplierMode === "NONE" && (
                  <p className="rounded-lg border border-dashed border-border bg-background/60 px-3 py-2 text-xs text-muted-foreground">
                    Aucun fournisseur renseigné — cet achat sera enregistré sous <strong>Fournisseur divers</strong>.
                  </p>
                )}

                {supplierMode === "EXISTING" && (
                  <div>
                    {suppliers.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Aucun fournisseur enregistré pour le moment.
                      </p>
                    ) : (
                      <select
                        value={selectedSupplierId}
                        onChange={(e) => handleSelectSupplier(e.target.value)}
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                      >
                        <option value="">-- Choisir un fournisseur --</option>
                        {suppliers.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} — {s.phone}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                {supplierMode !== "NONE" && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-muted-foreground">
                        Nom fournisseur *
                      </label>
                      <input
                        type="text"
                        value={supplierName}
                        onChange={(e) => setSupplierName(e.target.value)}
                        placeholder="Ex: Grossiste El Eulma"
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-muted-foreground">
                        Téléphone *
                      </label>
                      <input
                        type="text"
                        value={supplierPhone}
                        onChange={(e) => setSupplierPhone(e.target.value)}
                        placeholder="0550 00 00 00"
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-muted-foreground">
                        Adresse
                      </label>
                      <input
                        type="text"
                        value={supplierAddress}
                        onChange={(e) => setSupplierAddress(e.target.value)}
                        placeholder="Ex: El Eulma, Sétif"
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Entrepôt réception
                  </label>
                  <select
                    value={warehouseId}
                    onChange={(e) => setWarehouseId(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground sm:max-w-xs"
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 2. Détail selon le type d'achat */}
              {purchaseType === "EXPENSE" ? (
                <div className="space-y-3 rounded-xl border border-purple-200 bg-purple-50/40 p-4">
                  <span className="block text-xs font-semibold uppercase tracking-wide text-purple-800">
                    2. Achat non vendu (Dépense + Stock Achats / Consommables)
                  </span>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-muted-foreground">
                        Désignation *
                      </label>
                      <input
                        type="text"
                        required
                        value={expenseLabel}
                        onChange={(e) => setExpenseLabel(e.target.value)}
                        placeholder="Ex: Cartons d'emballage, papier thermique, produit nettoyage..."
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-muted-foreground">
                        Montant total ({currency}) *
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        value={expenseAmount}
                        onChange={(e) => setExpenseAmount(e.target.value)}
                        placeholder="0"
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono font-bold text-foreground"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-muted-foreground">
                        Quantité
                      </label>
                      <input
                        type="number"
                        min="0.001"
                        step="0.001"
                        value={expenseQty}
                        onChange={(e) => setExpenseQty(e.target.value)}
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-muted-foreground">
                        Unité
                      </label>
                      <select
                        value={expenseUnit}
                        onChange={(e) => setExpenseUnit(e.target.value)}
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                      >
                        <option value="pièce">pièce</option>
                        <option value="kg">kg</option>
                        <option value="g">g</option>
                        <option value="L">L</option>
                        <option value="mL">mL</option>
                        <option value="m">m</option>
                        <option value="cm">cm</option>
                        <option value="mm">mm</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-muted-foreground">
                        Catégorie de dépense
                      </label>
                      <select
                        value={expenseCategory}
                        onChange={(e) => setExpenseCategory(e.target.value)}
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                      >
                        <option value="Emballages & Fournitures">Emballages &amp; Fournitures</option>
                        <option value="Matériel & Équipement">Matériel &amp; Équipement</option>
                        <option value="Entretien & Consommables">Entretien &amp; Consommables</option>
                        <option value="Transport & Livraison">Transport &amp; Livraison</option>
                        <option value="Publicité & Marketing">Publicité &amp; Marketing</option>
                        <option value="Achat non vendu">Autre achat non vendu</option>
                      </select>
                    </div>
                  </div>
                  <p className="text-[11px] text-purple-800/90">
                    Cet article sera automatiquement ajouté / mis à jour dans{" "}
                    <strong>Gestion de stock → Stock Achats / Consommables</strong> (avec calcul du coût unitaire moyen).
                  </p>
                </div>
              ) : (
              <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    2. Produits achetés
                  </span>
                  <div className="flex items-center gap-1.5">
                    {products.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setLines((prev) => [...prev, makeDefaultLine("EXISTING")])
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs font-medium hover:bg-muted"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Produit existant
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setLines((prev) => [...prev, makeDefaultLine("NEW")])
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 py-1 text-xs font-medium text-primary hover:bg-primary/20"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Nouveau produit
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {lines.map((line, index) => (
                    <div
                      key={index}
                      className="space-y-3 rounded-xl border border-border/70 bg-background p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-2">
                        <div className="inline-flex rounded-md border border-border bg-muted/30 p-0.5 text-[11px]">
                          <button
                            type="button"
                            disabled={products.length === 0}
                            onClick={() => {
                              const first = products[0];
                              setLines((prev) =>
                                prev.map((item, idx) =>
                                  idx === index
                                    ? {
                                        ...item,
                                        mode: "EXISTING",
                                        productId: first?.id ?? "",
                                        newName: first?.name ?? "",
                                        newCategory: first?.category ?? "",
                                        newSalePrice: first ? String(first.salePrice) : "",
                                        newAlertLevel: first ? String(first.alertLevel) : "5",
                                        unitCost: first
                                          ? String(first.costPrice)
                                          : item.unitCost,
                                      }
                                    : item
                                )
                              );
                            }}
                            className={`rounded px-2 py-0.5 font-medium disabled:opacity-40 ${
                              line.mode === "EXISTING"
                                ? "bg-primary text-primary-foreground"
                                : "text-muted-foreground"
                            }`}
                          >
                            Produit existant
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setLines((prev) =>
                                prev.map((item, idx) =>
                                  idx === index
                                    ? {
                                        ...item,
                                        mode: "NEW",
                                        productId: "",
                                        newName: "",
                                        newCategory: "",
                                        newSalePrice: "",
                                        newAlertLevel: "5",
                                      }
                                    : item
                                )
                              )
                            }
                            className={`rounded px-2 py-0.5 font-medium ${
                              line.mode === "NEW"
                                ? "bg-primary text-primary-foreground"
                                : "text-muted-foreground"
                            }`}
                          >
                            + Nouveau produit (Réf. auto)
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={lines.length <= 1}
                          onClick={() =>
                            setLines((prev) => prev.filter((_, idx) => idx !== index))
                          }
                          className="text-muted-foreground hover:text-rose-600 disabled:opacity-30"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      {line.mode === "EXISTING" ? (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                                Nom du produit *
                              </label>
                              <select
                                value={line.productId}
                                onChange={(e) => {
                                  const prod = products.find((p) => p.id === e.target.value);
                                  setLines((prev) =>
                                    prev.map((item, idx) =>
                                      idx === index
                                        ? {
                                            ...item,
                                            productId: e.target.value,
                                            newName: prod ? prod.name : item.newName,
                                            newCategory: prod ? prod.category : item.newCategory,
                                            newSalePrice: prod ? String(prod.salePrice) : item.newSalePrice,
                                            newAlertLevel: prod ? String(prod.alertLevel) : item.newAlertLevel,
                                            unitCost: prod
                                              ? String(prod.costPrice)
                                              : item.unitCost,
                                          }
                                        : item
                                    )
                                  );
                                }}
                                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                              >
                                {products.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.sku} — {p.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                                Catégorie
                              </label>
                              <input
                                type="text"
                                readOnly
                                value={line.newCategory || "Général"}
                                className="w-full rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
                              />
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            <div>
                              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                                Quantité *
                              </label>
                              <input
                                type="number"
                                min="1"
                                value={line.quantity}
                                onChange={(e) =>
                                  setLines((prev) =>
                                    prev.map((item, idx) =>
                                      idx === index
                                        ? { ...item, quantity: e.target.value }
                                        : item
                                    )
                                  )
                                }
                                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                                Prix achat (DZD) *
                              </label>
                              <input
                                type="number"
                                min="0"
                                value={line.unitCost}
                                onChange={(e) =>
                                  setLines((prev) =>
                                    prev.map((item, idx) =>
                                      idx === index
                                        ? { ...item, unitCost: e.target.value }
                                        : item
                                    )
                                  )
                                }
                                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                                Prix vente (DZD)
                              </label>
                              <input
                                type="number"
                                min="0"
                                value={line.newSalePrice}
                                onChange={(e) =>
                                  setLines((prev) =>
                                    prev.map((item, idx) =>
                                      idx === index
                                        ? { ...item, newSalePrice: e.target.value }
                                        : item
                                    )
                                  )
                                }
                                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                                Seuil d&apos;alerte
                              </label>
                              <input
                                type="number"
                                min="0"
                                value={line.newAlertLevel}
                                onChange={(e) =>
                                  setLines((prev) =>
                                    prev.map((item, idx) =>
                                      idx === index
                                        ? { ...item, newAlertLevel: e.target.value }
                                        : item
                                    )
                                  )
                                }
                                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                              />
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                                Nom du nouveau produit *
                              </label>
                              <input
                                required
                                type="text"
                                value={line.newName}
                                onChange={(e) =>
                                  setLines((prev) =>
                                    prev.map((item, idx) =>
                                      idx === index
                                        ? { ...item, newName: e.target.value }
                                        : item
                                    )
                                  )
                                }
                                placeholder="Ex: Écouteurs Bluetooth"
                                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                                Catégorie
                              </label>
                              <input
                                type="text"
                                value={line.newCategory}
                                onChange={(e) =>
                                  setLines((prev) =>
                                    prev.map((item, idx) =>
                                      idx === index
                                        ? { ...item, newCategory: e.target.value }
                                        : item
                                    )
                                  )
                                }
                                placeholder="Ex: Audio / Général"
                                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                                Unité
                              </label>
                              <select
                                value={line.newUnit}
                                onChange={(e) =>
                                  setLines((prev) =>
                                    prev.map((item, idx) =>
                                      idx === index
                                        ? { ...item, newUnit: e.target.value }
                                        : item
                                    )
                                  )
                                }
                                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                              >
                                <option value="pièce">pièce</option>
                                <option value="kg">kg</option>
                                <option value="g">g</option>
                                <option value="L">L</option>
                                <option value="mL">mL</option>
                                <option value="m">m</option>
                                <option value="cm">cm</option>
                                <option value="mm">mm</option>
                              </select>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            <div>
                              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                                Quantité *
                              </label>
                              <input
                                required
                                type="number"
                                min="1"
                                value={line.quantity}
                                onChange={(e) =>
                                  setLines((prev) =>
                                    prev.map((item, idx) =>
                                      idx === index
                                        ? { ...item, quantity: e.target.value }
                                        : item
                                    )
                                  )
                                }
                                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                                Prix achat (DZD) *
                              </label>
                              <input
                                required
                                type="number"
                                min="0"
                                value={line.unitCost}
                                onChange={(e) =>
                                  setLines((prev) =>
                                    prev.map((item, idx) =>
                                      idx === index
                                        ? { ...item, unitCost: e.target.value }
                                        : item
                                    )
                                  )
                                }
                                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                                Prix vente (DZD) *
                              </label>
                              <input
                                required
                                type="number"
                                min="0"
                                value={line.newSalePrice}
                                onChange={(e) =>
                                  setLines((prev) =>
                                    prev.map((item, idx) =>
                                      idx === index
                                        ? { ...item, newSalePrice: e.target.value }
                                        : item
                                    )
                                  )
                                }
                                placeholder="Ex: 3500"
                                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                                Seuil d&apos;alerte
                              </label>
                              <input
                                type="number"
                                min="0"
                                value={line.newAlertLevel}
                                onChange={(e) =>
                                  setLines((prev) =>
                                    prev.map((item, idx) =>
                                      idx === index
                                        ? { ...item, newAlertLevel: e.target.value }
                                        : item
                                    )
                                  )
                                }
                                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
              )}

              {/* Paiement */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Règlement
                  </label>
                  <select
                    value={payMode}
                    onChange={(e) =>
                      setPayMode(e.target.value as "FULL" | "PARTIAL" | "CREDIT")
                    }
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  >
                    <option value="FULL">Payé comptant (100%)</option>
                    <option value="PARTIAL">Paiement partiel</option>
                    <option value="CREDIT">À crédit (0 {currency})</option>
                  </select>
                </div>

                {payMode === "PARTIAL" ? (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-foreground">
                      Montant versé ({currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      max={computedTotal}
                      value={partialPaid}
                      onChange={(e) => setPartialPaid(e.target.value)}
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-foreground">
                      Compte
                    </label>
                    <select
                      value={account}
                      onChange={(e) => setAccount(e.target.value)}
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                    >
                      <option value="Espèces">Espèces</option>
                      <option value="CCP / BaridiMob">CCP / BaridiMob</option>
                      <option value="Banque">Banque</option>
                    </select>
                  </div>
                )}

                <div className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2">
                  <div className="text-[11px] font-medium text-muted-foreground">
                    Total Achat
                  </div>
                  <div className="font-mono text-lg font-bold text-primary">
                    {formatCurrency(computedTotal, currency)}
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Notes
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Facture fournisseur, remarque..."
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setModalBanner(null);
                    setCreateOpen(false);
                  }}
                  className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-muted"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={isPending || lines.length === 0}
                  onClick={(e) => {
                    const form = e.currentTarget.form;
                    if (form && !form.reportValidity()) return;
                    submitPurchase(true);
                  }}
                  className="rounded-lg border border-primary/40 bg-primary/10 px-4 py-2 text-sm font-semibold text-primary hover:bg-primary/20 disabled:opacity-50"
                >
                  Valider &amp; nouvel achat
                </button>
                <button
                  type="submit"
                  disabled={isPending || lines.length === 0}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {isPending ? "Enregistrement..." : "Valider l'achat"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Régler Solde Fournisseur */}
      {payPurchase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground">
                Régler {payPurchase.purchaseNumber}
              </h2>
              <button
                type="button"
                onClick={() => setPayPurchase(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleRecordPayment} className="space-y-3 text-sm">
              <div className="text-xs text-muted-foreground">
                Fournisseur :{" "}
                <span className="font-semibold text-foreground">
                  {payPurchase.supplierName}
                </span>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Montant à payer ({currency})
                </label>
                <input
                  required
                  type="number"
                  min="1"
                  max={payPurchase.totalAmount - payPurchase.amountPaid}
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
                  onClick={() => setPayPurchase(null)}
                  className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-muted"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
                >
                  Confirmer le paiement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Ajouter / Modifier Fournisseur */}
      {supModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground">
                {editingSupId ? "Modifier le fournisseur" : "Nouveau fournisseur"}
              </h2>
              <button
                type="button"
                onClick={() => setSupModalOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSupplier} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Nom fournisseur *
                  </label>
                  <input
                    required
                    type="text"
                    value={supFormName}
                    onChange={(e) => setSupFormName(e.target.value)}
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
                    value={supFormPhone}
                    onChange={(e) => setSupFormPhone(e.target.value)}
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
                  value={supFormAddress}
                  onChange={(e) => setSupFormAddress(e.target.value)}
                  placeholder="Ex: Zone industrielle, Sétif"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    RC (Registre Commerce)
                  </label>
                  <input
                    type="text"
                    value={supFormRc}
                    onChange={(e) => setSupFormRc(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    NIF
                  </label>
                  <input
                    type="text"
                    value={supFormNif}
                    onChange={(e) => setSupFormNif(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSupModalOpen(false)}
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

      {/* Modal Retour Fournisseur (Avoir) */}
      {retPurchase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground">
                Retour fournisseur — {retPurchase.purchaseNumber}
              </h2>
              <button
                type="button"
                onClick={() => setRetPurchase(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Génère un <strong>Avoir fournisseur</strong>, sort les quantités du stock et réduit la dette (ou enregistre un remboursement si déjà payé).
            </p>
            <form onSubmit={handleSupplierReturn} className="space-y-3">
              <div className="max-h-56 space-y-2 overflow-y-auto rounded-lg border border-border p-3">
                {retPurchase.items.map((it) => (
                  <div key={it.productId} className="flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-semibold text-foreground">{it.title}</div>
                      <div className="text-muted-foreground">
                        Acheté : {it.quantity} × {formatCurrency(it.unitCost, currency)}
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
                    <option value="Erreur de livraison">Erreur de livraison</option>
                    <option value="Endommagé au transport">Endommagé au transport</option>
                    <option value="Périmé">Périmé</option>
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
                  onClick={() => setRetPurchase(null)}
                  className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-muted"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  {isPending ? "Enregistrement..." : "Valider le retour (Avoir)"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
