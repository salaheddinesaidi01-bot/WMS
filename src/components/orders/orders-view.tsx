"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { showErpToast } from "@/components/ui/erp-toast";
import {
  Plus,
  Upload,
  Download,
  Search,
  CheckCircle2,
  PackageCheck,
  XCircle,
  RotateCcw,
  Eye,
  Trash2,
  ShoppingCart,
  AlertCircle,
  X,
  Wallet,
} from "lucide-react";
import type { CourierProvider, OrderStatus } from "@prisma/client";
import {
  createCodOrder,
  createClientReturn,
  deleteDraftOrder,
  importOrdersCsv,
  recordClientOrderPayment,
  transitionOrderStatus,
  type CsvImportSummary,
  type CsvOrderRowInput,
} from "@/lib/actions/orders";
import { downloadCsv } from "@/lib/csv";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { ALGERIA_WILAYAS } from "@/lib/wilayas";
import {
  COURIER_LABELS,
  ORDER_SOURCE_LABELS,
  ORDER_STATUS_LABELS,
  type CustomerDTO,
  type OrderDTO,
  type ProductDTO,
  type WarehouseDTO,
} from "@/lib/types/cod";

export interface CompanyPrintInfo {
  storeName: string;
  phone: string;
  address: string;
  rc: string;
  nif: string;
  nis: string;
  ai: string;
  logoDataUrl: string;
  vatRate: number;
}

interface OrdersViewProps {
  initialOrders: OrderDTO[];
  products: ProductDTO[];
  warehouses: WarehouseDTO[];
  customers: CustomerDTO[];
  isProductionMode?: boolean;
  companyInfo: CompanyPrintInfo;
}

const STATUS_BADGE_STYLES: Record<OrderStatus, string> = {
  NEW: "bg-sky-500/15 text-sky-400 border-sky-500/30",
  CALLBACK: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  CONFIRMED: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  PREPARED: "bg-indigo-500/15 text-indigo-400 border-indigo-500/30",
  SHIPPED: "bg-violet-500/15 text-violet-400 border-violet-500/30",
  DELIVERED: "bg-green-500/15 text-green-400 border-green-500/30",
  CANCELLED: "bg-rose-500/15 text-rose-400 border-rose-500/30",
  RETURNED: "bg-orange-500/15 text-orange-400 border-orange-500/30",
};

function parseCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i] ?? "";
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseCsvOrdersText(rawText: string): CsvOrderRowInput[] {
  const clean = rawText.replace(/^\uFEFF/, "").trim();
  if (!clean) return [];
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const headerLine = lines[0] ?? "";
  const delimiter = headerLine.includes(";") ? ";" : ",";
  const headers = parseCsvLine(headerLine, delimiter).map((h) =>
    h.toLowerCase().replace(/[^a-z0-9_]/g, "")
  );

  const idx = (candidates: string[]) =>
    headers.findIndex((h) => candidates.includes(h));

  const iName = idx(["customername", "client", "nom", "name"]);
  const iPhone = idx(["customerphone", "telephone", "tel", "phone"]);
  const iWilaya = idx(["wilaya", "wilayacode", "wilayaname"]);
  const iCommune = idx(["commune", "ville", "city"]);
  const iAddress = idx(["address", "adresse"]);
  const iSku = idx(["sku", "reference", "ref", "produit"]);
  const iQty = idx(["quantity", "qty", "qte", "quantite"]);
  const iFee = idx(["shippingfee", "livraison", "frais", "shipping"]);
  const iExtRef = idx(["externalref", "refexterne", "orderref", "id"]);
  const iNotes = idx(["notes", "note", "remarque"]);

  const parsed: CsvOrderRowInput[] = [];
  for (let r = 1; r < lines.length; r += 1) {
    const cols = parseCsvLine(lines[r] ?? "", delimiter);
    if (cols.every((c) => !c)) continue;
    parsed.push({
      rowNumber: r + 1,
      customerName: (iName >= 0 ? cols[iName] : cols[0]) ?? "",
      customerPhone: (iPhone >= 0 ? cols[iPhone] : cols[1]) ?? "",
      wilaya: (iWilaya >= 0 ? cols[iWilaya] : cols[2]) ?? "16",
      commune: (iCommune >= 0 ? cols[iCommune] : cols[3]) ?? "",
      address: (iAddress >= 0 ? cols[iAddress] : cols[4]) ?? "",
      sku: (iSku >= 0 ? cols[iSku] : cols[5]) ?? "",
      quantity: Number((iQty >= 0 ? cols[iQty] : cols[6]) ?? 1) || 1,
      shippingFee: Number((iFee >= 0 ? cols[iFee] : cols[7]) ?? 0) || 0,
      externalRef: (iExtRef >= 0 ? cols[iExtRef] : cols[8]) || null,
      notes: (iNotes >= 0 ? cols[iNotes] : cols[9]) || null,
    });
  }
  return parsed;
}

export function OrdersView({
  initialOrders,
  products,
  warehouses,
  customers,
  isProductionMode = false,
  companyInfo,
}: OrdersViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [sourceFilter, setSourceFilter] = useState<string>("ALL");
  const [wilayaFilter, setWilayaFilter] = useState<string>("ALL");

  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    msg: string;
  } | null>(null);

  useEffect(() => {
    if (feedback) showErpToast(feedback.type, feedback.msg);
  }, [feedback]);

  const [createOpen, setCreateOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [detailOrder, setDetailOrder] = useState<OrderDTO | null>(null);
  const [printDoc, setPrintDoc] = useState<{ order: OrderDTO; type: "BV" | "BL" | "FACTURE" } | null>(null);

  // Create order form state
  const defaultWarehouseId = warehouses.find((w) => w.isDefault)?.id ?? warehouses[0]?.id ?? "";
  const [clientMode, setClientMode] = useState<"NEW" | "EXISTING" | "DIVERS">("NEW");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [includeClientFiscal, setIncludeClientFiscal] = useState(false);
  const [customerRc, setCustomerRc] = useState("");
  const [customerNif, setCustomerNif] = useState("");
  const [customerNis, setCustomerNis] = useState("");
  const [customerAi, setCustomerAi] = useState("");
  const [wilayaCode, setWilayaCode] = useState("16");
  const [commune, setCommune] = useState("");
  const [address, setAddress] = useState("");
  const [warehouseId, setWarehouseId] = useState(defaultWarehouseId);
  const [suggestedCourier, setSuggestedCourier] = useState<CourierProvider>("YALIDINE");
  const [shippingFee, setShippingFee] = useState("0");
  const [discount, setDiscount] = useState("0");
  const [discountType, setDiscountType] = useState<"DA" | "PERCENT">("DA");
  const [notes, setNotes] = useState("");
  const [confirmImmediately, setConfirmImmediately] = useState(false);
  const [paymentMode, setPaymentMode] = useState<"FULL" | "PARTIAL" | "UNPAID">("FULL");
  const [amountPaidInput, setAmountPaidInput] = useState("0");
  const [priceTier, setPriceTier] = useState<"RETAIL" | "SEMI_WHOLESALE" | "WHOLESALE">("RETAIL");
  const [isCustomOrder, setIsCustomOrder] = useState(false);
  const [depositAmountInput, setDepositAmountInput] = useState("0");
  const [payOrder, setPayOrder] = useState<OrderDTO | null>(null);
  const [payOrderAmt, setPayOrderAmt] = useState("");
  const [payOrderAccount, setPayOrderAccount] = useState("Espèces");
  const [retOrder, setRetOrder] = useState<OrderDTO | null>(null);
  const [retOrderQtys, setRetOrderQtys] = useState<Record<string, string>>({});
  const [retOrderReason, setRetOrderReason] = useState("Produit défectueux");
  const [retOrderAccount, setRetOrderAccount] = useState("Espèces");
  const [orderLines, setOrderLines] = useState<
    Array<{
      productId: string;
      quantity: string;
      unitPrice: string;
      isCustom?: boolean;
      customName?: string;
      customUnit?: string;
    }>
  >(() => {
    const first = products[0];
    return first
      ? [{ productId: first.id, quantity: "1", unitPrice: String(first.salePrice) }]
      : [];
  });

  // CSV modal state
  const [csvRows, setCsvRows] = useState<CsvOrderRowInput[]>([]);
  const [csvFilename, setCsvFilename] = useState("");
  const [csvWarehouseId, setCsvWarehouseId] = useState(defaultWarehouseId);
  const [csvSummary, setCsvSummary] = useState<CsvImportSummary | null>(null);

  function handleClientPaymentSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    if (!payOrder) return;
    startTransition(async () => {
      const res = await recordClientOrderPayment({
        orderId: payOrder.id,
        amount: Number(payOrderAmt) || 0,
        account: payOrderAccount,
      });
      if (!res.ok) {
        setFeedback({ type: "err", msg: res.error ?? "Erreur d'encaissement." });
        return;
      }
      setPayOrder(null);
      setFeedback({ type: "ok", msg: `Versement client enregistré sur ${payOrder.orderNumber}.` });
      router.refresh();
    });
  }

  function openClientReturnModal(o: OrderDTO) {
    setRetOrder(o);
    const init: Record<string, string> = {};
    for (const it of o.items) init[it.productId] = "0";
    setRetOrderQtys(init);
    setRetOrderReason("Produit défectueux");
    setRetOrderAccount("Espèces");
  }

  function handleClientReturnSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    if (!retOrder) return;
    const items = retOrder.items
      .map((it) => ({
        productId: it.productId,
        quantity: Number(retOrderQtys[it.productId]) || 0,
      }))
      .filter((x) => x.quantity > 0);
    if (items.length === 0) {
      setFeedback({ type: "err", msg: "Indiquez au moins une quantité à retourner." });
      return;
    }
    startTransition(async () => {
      const res = await createClientReturn({
        orderId: retOrder.id,
        reason: retOrderReason,
        items,
        refundAccount: retOrderAccount,
      });
      if (!res.ok) {
        setFeedback({ type: "err", msg: res.error ?? "Erreur lors du retour client." });
        return;
      }
      setRetOrder(null);
      setFeedback({
        type: "ok",
        msg: `Avoir client ${res.data?.creditNoteNumber} créé (${formatCurrency(res.data?.totalAmount ?? 0)}) !`,
      });
      router.refresh();
    });
  }

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return initialOrders.filter((o) => {
      if (statusFilter !== "ALL" && o.status !== statusFilter) return false;
      if (sourceFilter !== "ALL" && o.source !== sourceFilter) return false;
      if (wilayaFilter !== "ALL" && o.wilayaCode !== wilayaFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        (o.externalRef ?? "").toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q) ||
        o.commune.toLowerCase().includes(q) ||
        o.wilayaName.toLowerCase().includes(q)
      );
    });
  }, [initialOrders, search, statusFilter, sourceFilter, wilayaFilter]);

  const kpis = useMemo(() => {
    const total = initialOrders.length;
    const pendingCall = initialOrders.filter(
      (o) => o.status === "NEW" || o.status === "CALLBACK"
    ).length;
    const confirmed = initialOrders.filter(
      (o) => o.status === "CONFIRMED" || o.status === "PREPARED"
    ).length;
    const shippedOrDelivered = initialOrders.filter(
      (o) => o.status === "SHIPPED" || o.status === "DELIVERED"
    ).length;
    const activeCod = initialOrders
      .filter((o) => o.status !== "CANCELLED" && o.status !== "RETURNED")
      .reduce((sum, o) => sum + o.totalCOD, 0);

    return { total, pendingCall, confirmed, shippedOrDelivered, activeCod };
  }, [initialOrders]);

  const computedSubtotal = useMemo(() => {
    return orderLines.reduce((sum, line) => {
      const q = Number(line.quantity) || 0;
      const p = Number(line.unitPrice) || 0;
      return sum + q * p;
    }, 0);
  }, [orderLines]);

  const computedDiscountAmount = useMemo(() => {
    const raw = Math.max(0, Number(discount) || 0);
    if (discountType === "PERCENT") {
      return Math.min(computedSubtotal, Math.round(computedSubtotal * (Math.min(100, raw) / 100)));
    }
    return Math.min(computedSubtotal, raw);
  }, [discount, discountType, computedSubtotal]);

  const computedTotalCod = Math.max(
    0,
    computedSubtotal + (Number(shippingFee) || 0) - computedDiscountAmount
  );

  function handleSelectExistingCustomer(custId: string) {
    setSelectedCustomerId(custId);
    const c = customers.find((x) => x.id === custId);
    if (!c) return;
    setCustomerName(c.name);
    setCustomerPhone(c.phone);
    setWilayaCode(c.wilayaCode || "16");
    setCommune(c.commune);
    setAddress(c.address);
    setCustomerRc(c.rc);
    setCustomerNif(c.nif);
    setCustomerNis(c.nis);
    setCustomerAi(c.ai);
    setIncludeClientFiscal(Boolean(c.rc || c.nif || c.nis || c.ai));
  }

  function resetCreateForm() {
    setClientMode("NEW");
    setSelectedCustomerId("");
    setCustomerName("");
    setCustomerPhone("");
    setIncludeClientFiscal(false);
    setCustomerRc("");
    setCustomerNif("");
    setCustomerNis("");
    setCustomerAi("");
    setWilayaCode("16");
    setCommune("");
    setAddress("");
    setWarehouseId(defaultWarehouseId);
    setSuggestedCourier("YALIDINE");
    setShippingFee("0");
    setDiscount("0");
    setNotes("");
    setConfirmImmediately(false);
    setPriceTier("RETAIL");
    setIsCustomOrder(false);
    setDepositAmountInput("0");
    const first = products[0];
    setOrderLines(
      first ? [{ productId: first.id, quantity: "1", unitPrice: String(first.salePrice) }] : []
    );
  }

  function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    const linesSubtotal = orderLines.reduce(
      (s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0),
      0
    );
    const rawDisc = Math.max(0, Number(discount) || 0);
    const discountAmt =
      discountType === "PERCENT"
        ? Math.min(linesSubtotal, Math.round(linesSubtotal * (Math.min(100, rawDisc) / 100)))
        : Math.min(linesSubtotal, rawDisc);
    const totalDue = Math.max(
      0,
      linesSubtotal + (Number(shippingFee) || 0) - discountAmt
    );
    const computedAmountPaid =
      paymentMode === "FULL"
        ? totalDue
        : paymentMode === "UNPAID"
        ? 0
        : Math.max(0, Math.min(totalDue, Number(amountPaidInput) || 0));

    startTransition(async () => {
      const res = await createCodOrder({
        customerName: clientMode === "DIVERS" ? "Client divers" : customerName,
        customerPhone: clientMode === "DIVERS" ? "-" : customerPhone,
        customerRc: clientMode !== "DIVERS" && includeClientFiscal ? customerRc : "",
        customerNif: clientMode !== "DIVERS" && includeClientFiscal ? customerNif : "",
        customerNis: clientMode !== "DIVERS" && includeClientFiscal ? customerNis : "",
        customerAi: clientMode !== "DIVERS" && includeClientFiscal ? customerAi : "",
        wilaya: wilayaCode,
        commune,
        address,
        warehouseId: warehouseId || null,
        suggestedCourier,
        shippingFee: Number(shippingFee) || 0,
        discount: discountAmt,
        notes,
        confirmImmediately,
        amountPaid: computedAmountPaid,
        priceTier,
        isCustomOrder: isCustomOrder || orderLines.some((l) => l.isCustom),
        depositAmount:
          isCustomOrder || orderLines.some((l) => l.isCustom)
            ? Math.max(0, Number(depositAmountInput) || 0)
            : 0,
        items: orderLines.map((l) =>
          l.isCustom
            ? {
                quantity: Number(l.quantity) || 0,
                unitPrice: Number(l.unitPrice) || 0,
                customProduct: {
                  name: (l.customName ?? "").trim(),
                  unit: l.customUnit || "pièce",
                },
              }
            : {
                productId: l.productId,
                quantity: Number(l.quantity) || 0,
                unitPrice: Number(l.unitPrice) || 0,
              }
        ),
      });

      if (!res.ok) {
        setFeedback({ type: "err", msg: res.error ?? "Erreur de création." });
        return;
      }

      setCreateOpen(false);
      resetCreateForm();
      setFeedback({
        type: "ok",
        msg: `Commande ${res.data?.orderNumber ?? ""} créée avec succès.`,
      });
      router.refresh();
    });
  }

  function handleTransition(order: OrderDTO, nextStatus: OrderStatus) {
    setFeedback(null);
    startTransition(async () => {
      const res = await transitionOrderStatus(order.id, nextStatus);
      if (!res.ok) {
        setFeedback({ type: "err", msg: res.error ?? "Transition impossible." });
        return;
      }
      setFeedback({
        type: "ok",
        msg: `${order.orderNumber} passée au statut « ${ORDER_STATUS_LABELS[nextStatus]} ».`,
      });
      if (detailOrder?.id === order.id) {
        setDetailOrder(null);
      }
      router.refresh();
    });
  }

  function handleDelete(order: OrderDTO) {
    if (!window.confirm(`Supprimer définitivement la commande ${order.orderNumber} ?`)) {
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteDraftOrder(order.id);
      if (!res.ok) {
        setFeedback({ type: "err", msg: res.error ?? "Suppression impossible." });
        return;
      }
      setFeedback({ type: "ok", msg: `Commande ${order.orderNumber} supprimée.` });
      router.refresh();
    });
  }

  function handleCsvFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFilename(file.name);
    setCsvSummary(null);
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      setCsvRows(parseCsvOrdersText(text));
    };
    reader.readAsText(file, "UTF-8");
  }

  function handleDownloadTemplate() {
    const sampleSku = products[0]?.sku ?? "SKU-001";
    downloadCsv(
      "modele_import_commandes_cod.csv",
      [
        "customerName",
        "customerPhone",
        "wilaya",
        "commune",
        "address",
        "sku",
        "quantity",
        "shippingFee",
        "externalRef",
      ],
      [
        [
          "Amine Benali",
          "0550123456",
          "16 - Alger",
          "Hydra",
          "Rue Didouche Mourad",
          sampleSku,
          1,
          500,
          "SHOP-1001",
        ],
        [
          "Meriem Kaci",
          "0661987654",
          "31 - Oran",
          "Bir El Djir",
          "Cité USTO",
          sampleSku,
          2,
          600,
          "SHOP-1002",
        ],
      ]
    );
  }

  function handleImportCsvSubmit() {
    if (csvRows.length === 0) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await importOrdersCsv(csvRows, csvWarehouseId || null);
      if (!res.ok) {
        setFeedback({ type: "err", msg: res.error ?? "Erreur d'import." });
        return;
      }
      if (res.data) {
        setCsvSummary(res.data);
        setFeedback({
          type: "ok",
          msg: `Import terminé : ${res.data.created} créée(s), ${res.data.skippedDuplicates} doublon(s) ignoré(s).`,
        });
        router.refresh();
      }
    });
  }

  function handleExportOrders() {
    downloadCsv(
      `commandes_cod_${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Numero",
        "RefExterne",
        "Source",
        "Statut",
        "Client",
        "Telephone",
        "Wilaya",
        "Commune",
        "TotalCOD",
        "StockReserve",
        "StockDeduit",
        "Date",
      ],
      filteredOrders.map((o) => [
        o.orderNumber,
        o.externalRef ?? "",
        ORDER_SOURCE_LABELS[o.source],
        ORDER_STATUS_LABELS[o.status],
        o.customerName,
        o.customerPhone,
        `${o.wilayaCode} - ${o.wilayaName}`,
        o.commune,
        o.totalCOD,
        o.stockReserved ? "Oui" : "Non",
        o.stockDeducted ? "Oui" : "Non",
        formatDateTime(o.createdAt),
      ])
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Ventes
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportOrders}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors"
          >
            <Download className="h-4 w-4" />
            Exporter CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setCsvRows([]);
              setCsvFilename("");
              setCsvSummary(null);
              setCsvOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors"
          >
            <Upload className="h-4 w-4" />
            Importer CSV
          </button>
          <button
            type="button"
            onClick={() => {
              resetCreateForm();
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm hover:opacity-90 transition-opacity"
          >
            <Plus className="h-4 w-4" />
            Nouvelle vente
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-3 text-sm ${
            feedback.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
              : "border-rose-500/30 bg-rose-500/10 text-rose-400"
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
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Total commandes</p>
          <p className="mt-1 text-2xl font-bold font-mono text-foreground">{kpis.total}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Nouvelles / Rappel</p>
          <p className="mt-1 text-2xl font-bold font-mono text-sky-400">
            {kpis.pendingCall}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">
            Confirmées (stock réservé)
          </p>
          <p className="mt-1 text-2xl font-bold font-mono text-emerald-400">
            {kpis.confirmed}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">
            Expédiées / Livrées
          </p>
          <p className="mt-1 text-2xl font-bold font-mono text-violet-400">
            {kpis.shippedOrDelivered}
          </p>
        </div>
        <div className="col-span-2 lg:col-span-1 rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">Volume COD actif</p>
          <p className="mt-1 text-xl font-bold font-mono text-foreground">
            {formatCurrency(kpis.activeCod)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher N° commande, réf externe, client, téléphone, commune..."
            className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
          >
            <option value="ALL">Tous les statuts</option>
            {(Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).map((st) => (
              <option key={st} value={st}>
                {ORDER_STATUS_LABELS[st]}
              </option>
            ))}
          </select>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
          >
            <option value="ALL">Toutes les sources</option>
            {Object.entries(ORDER_SOURCE_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>

          <select
            value={wilayaFilter}
            onChange={(e) => setWilayaFilter(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
          >
            <option value="ALL">Toutes les wilayas</option>
            {ALGERIA_WILAYAS.map((w) => (
              <option key={w.code} value={w.code}>
                {w.code} - {w.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Commande</th>
                <th className="px-4 py-3 font-semibold">Client</th>
                <th className="px-4 py-3 font-semibold">Wilaya</th>
                <th className="px-4 py-3 font-semibold">Articles</th>
                <th className="px-4 py-3 font-semibold">Total</th>
                <th className="px-4 py-3 font-semibold">Statut</th>
                <th className="px-4 py-3 text-right font-semibold">Actions &amp; Documents</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-muted-foreground">
                    <ShoppingCart className="mx-auto mb-2 h-8 w-8 opacity-40" />
                    Aucune commande trouvée avec ces filtres.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                      {formatDateTime(order.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-foreground">
                        {order.orderNumber}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <span>{ORDER_SOURCE_LABELS[order.source]}</span>
                        {order.priceTier === "WHOLESALE" && (
                          <span className="rounded bg-blue-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                            Gros
                          </span>
                        )}
                        {order.priceTier === "SEMI_WHOLESALE" && (
                          <span className="rounded bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                            Demi-gros
                          </span>
                        )}
                        {order.isCustomOrder && (
                          <span className="rounded bg-violet-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-violet-600 dark:text-violet-400">
                            Sur mesure{order.depositAmount && order.depositAmount > 0 ? ` · Ac. ${formatCurrency(order.depositAmount)}` : ""}
                          </span>
                        )}
                        {order.externalRef && (
                          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">
                            {order.externalRef}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground">{order.customerName}</div>
                      <div className="font-mono text-xs text-muted-foreground">
                        {order.customerPhone}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground">
                        {order.wilayaCode} - {order.wilayaName}
                      </div>
                      <div className="text-xs text-muted-foreground">{order.commune}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-foreground">
                        {order.items.length} article{order.items.length > 1 ? "s" : ""}
                      </div>
                      <div className="max-w-[200px] truncate text-xs text-muted-foreground">
                        {order.items
                          .map((i) => `${i.quantity}× ${i.productSku}`)
                          .join(", ")}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-foreground">
                      <div>{formatCurrency(order.totalCOD)}</div>
                      {order.returnedAmount > 0 && (
                        <div className="text-[11px] font-medium text-amber-600">
                          Avoir : -{formatCurrency(order.returnedAmount)}
                        </div>
                      )}
                      {(() => {
                        const net = Math.max(0, order.totalCOD - order.returnedAmount);
                        const rem = Math.max(0, net - order.amountPaid);
                        if (rem > 0 && !["CANCELLED", "RETURNED"].includes(order.status)) {
                          return (
                            <div className="text-[11px] font-semibold text-rose-600">
                              Dette : {formatCurrency(rem)}
                            </div>
                          );
                        }
                        return null;
                      })()}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-medium ${
                          STATUS_BADGE_STYLES[order.status]
                        }`}
                      >
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                        {(() => {
                          const net = Math.max(0, order.totalCOD - order.returnedAmount);
                          const rem = Math.max(0, net - order.amountPaid);
                          if (rem > 0 && !["CANCELLED", "RETURNED"].includes(order.status)) {
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayOrder(order);
                                  setPayOrderAmt(String(rem));
                                  setPayOrderAccount("Espèces");
                                }}
                                title="Encaisser la dette client"
                                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-blue-600 px-2.5 text-xs font-semibold text-white hover:bg-blue-700"
                              >
                                <Wallet className="h-3.5 w-3.5" />
                                Encaisser
                              </button>
                            );
                          }
                          return null;
                        })()}
                        {(order.status === "NEW" || order.status === "CALLBACK") && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleTransition(order, "DELIVERED")}
                            title="Confirmer et marquer livrée (déduit le stock et ajoute la vente en Finance)"
                            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-primary px-2.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Confirmer
                          </button>
                        )}

                        {(order.status === "CONFIRMED" || order.status === "PREPARED" || order.status === "SHIPPED") && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleTransition(order, "DELIVERED")}
                            title="Marquer livrée (déduit le stock et ajoute la vente en Finance)"
                            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                          >
                            <PackageCheck className="h-3.5 w-3.5" />
                            Livrée
                          </button>
                        )}

                        {["CONFIRMED", "PREPARED", "SHIPPED", "DELIVERED"].includes(order.status) && (
                          <button
                            type="button"
                            onClick={() => openClientReturnModal(order)}
                            title="Retour produit / Créer un Avoir client"
                            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Avoir
                          </button>
                        )}

                        {(order.status === "SHIPPED" || order.status === "DELIVERED") && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleTransition(order, "RETURNED")}
                            title="Retour colis (réintègre le stock)"
                            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-orange-500/40 bg-orange-500/10 px-2 text-xs font-medium text-orange-600 hover:bg-orange-500/20 disabled:opacity-50"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Retour
                          </button>
                        )}

                        {(order.status === "NEW" ||
                          order.status === "CALLBACK" ||
                          order.status === "CONFIRMED" ||
                          order.status === "PREPARED") && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleTransition(order, "CANCELLED")}
                            title="Annuler (libère le stock si réservé)"
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </button>
                        )}

                        <span className="mx-0.5 h-4 w-px bg-border" />

                        <div className="inline-flex shrink-0 items-center divide-x divide-border overflow-hidden rounded-md border border-border bg-card">
                          <button
                            type="button"
                            onClick={() => setPrintDoc({ order, type: "BV" })}
                            title="Imprimer Bon de Vente (ticket 80mm)"
                            className="h-7 px-2 text-[11px] font-semibold text-foreground hover:bg-muted hover:text-primary"
                          >
                            BV
                          </button>
                          <button
                            type="button"
                            onClick={() => setPrintDoc({ order, type: "BL" })}
                            title="Imprimer Bon de Livraison"
                            className="h-7 px-2 text-[11px] font-semibold text-foreground hover:bg-muted hover:text-primary"
                          >
                            BL
                          </button>
                          <button
                            type="button"
                            onClick={() => setPrintDoc({ order, type: "FACTURE" })}
                            title="Imprimer Facture"
                            className="h-7 px-2 text-[11px] font-semibold text-foreground hover:bg-muted hover:text-primary"
                          >
                            Facture
                          </button>
                        </div>

                        <span className="mx-0.5 h-4 w-px bg-border" />

                        <button
                          type="button"
                          onClick={() => setDetailOrder(order)}
                          title="Détails de la vente"
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>

                        {["NEW", "CALLBACK", "CANCELLED"].includes(order.status) &&
                          !order.stockReserved &&
                          !order.stockDeducted && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleDelete(order)}
                              title="Supprimer"
                              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Order Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-foreground">
                Nouvelle vente
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              {/* Choix Nouveau client / Client existant */}
              <div className="space-y-2.5 rounded-lg border border-border bg-muted/20 p-3">
                <div className="inline-flex flex-wrap gap-1 rounded-lg border border-border bg-card p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setClientMode("NEW");
                      setSelectedCustomerId("");
                      setCustomerName("");
                      setCustomerPhone("");
                      setCustomerRc("");
                      setCustomerNif("");
                      setCustomerNis("");
                      setCustomerAi("");
                      setIncludeClientFiscal(false);
                    }}
                    className={`rounded-md px-3 py-1.5 font-medium ${
                      clientMode === "NEW"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Nouveau client
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setClientMode("EXISTING");
                      if (customers[0] && !selectedCustomerId) {
                        handleSelectExistingCustomer(customers[0].id);
                      }
                    }}
                    className={`rounded-md px-3 py-1.5 font-medium ${
                      clientMode === "EXISTING"
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Client existant ({customers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setClientMode("DIVERS");
                      setSelectedCustomerId("");
                      setCustomerName("Client divers");
                      setCustomerPhone("-");
                      setCustomerRc("");
                      setCustomerNif("");
                      setCustomerNis("");
                      setCustomerAi("");
                      setIncludeClientFiscal(false);
                    }}
                    className={`rounded-md px-3 py-1.5 font-medium ${
                      clientMode === "DIVERS"
                        ? "bg-emerald-600 text-white"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Client divers
                  </button>
                </div>

                {clientMode === "DIVERS" && (
                  <p className="text-xs text-muted-foreground">
                    Vente rapide au comptoir enregistrée sous <strong>Client divers</strong> (sans nom ni téléphone requis).
                  </p>
                )}

                {clientMode === "EXISTING" && (
                  <div>
                    {customers.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Aucun client enregistré pour le moment. Créez d&apos;abord une vente avec « Nouveau client ».
                      </p>
                    ) : (
                      <select
                        value={selectedCustomerId}
                        onChange={(e) => handleSelectExistingCustomer(e.target.value)}
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                      >
                        <option value="">-- Choisir un client --</option>
                        {customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} — {c.phone} ({c.wilayaCode} - {c.wilayaName})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}
              </div>

              {clientMode !== "DIVERS" && (
                <>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-muted-foreground">
                        Nom complet du client *
                      </label>
                      <input
                        required
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Ex: Yacine Brahimi"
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
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="0550 12 34 56"
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                      />
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2.5">
                    <label className="flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeClientFiscal}
                        onChange={(e) => setIncludeClientFiscal(e.target.checked)}
                        className="rounded border-border"
                      />
                      <span>Ajouter les coordonnées fiscales du client (RC, NIF, NIS, AI) pour BL / Facture</span>
                    </label>

                {includeClientFiscal && (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 pt-1">
                    <input
                      type="text"
                      value={customerRc}
                      onChange={(e) => setCustomerRc(e.target.value)}
                      placeholder="RC client"
                      className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-mono text-foreground"
                    />
                    <input
                      type="text"
                      value={customerNif}
                      onChange={(e) => setCustomerNif(e.target.value)}
                      placeholder="NIF client"
                      className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-mono text-foreground"
                    />
                    <input
                      type="text"
                      value={customerNis}
                      onChange={(e) => setCustomerNis(e.target.value)}
                      placeholder="NIS client"
                      className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-mono text-foreground"
                    />
                    <input
                      type="text"
                      value={customerAi}
                      onChange={(e) => setCustomerAi(e.target.value)}
                      placeholder="AI client"
                      className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-mono text-foreground"
                    />
                  </div>
                )}
              </div>
                </>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Wilaya *
                  </label>
                  <select
                    value={wilayaCode}
                    onChange={(e) => setWilayaCode(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  >
                    {ALGERIA_WILAYAS.map((w) => (
                      <option key={w.code} value={w.code}>
                        {w.code} - {w.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Commune
                  </label>
                  <input
                    type="text"
                    value={commune}
                    onChange={(e) => setCommune(e.target.value)}
                    placeholder="Ex: Bab El Oued"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Entrepôt source
                  </label>
                  <select
                    value={warehouseId}
                    onChange={(e) => setWarehouseId(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Adresse de livraison
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Cité, rue, repère..."
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Transporteur suggéré
                  </label>
                  <select
                    value={suggestedCourier}
                    onChange={(e) => setSuggestedCourier(e.target.value as CourierProvider)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                  >
                    {Object.entries(COURIER_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Order items */}
              <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Produits commandés
                    </span>
                    <select
                      value={priceTier}
                      onChange={(e) => {
                        const nextTier = e.target.value as "RETAIL" | "SEMI_WHOLESALE" | "WHOLESALE";
                        setPriceTier(nextTier);
                        setOrderLines((prev) =>
                          prev.map((item) => {
                            const prod = products.find((p) => p.id === item.productId);
                            if (!prod) return item;
                            const nextPrice =
                              nextTier === "WHOLESALE" && (prod.wholesalePrice ?? 0) > 0
                                ? prod.wholesalePrice!
                                : nextTier === "SEMI_WHOLESALE" && (prod.semiWholesalePrice ?? 0) > 0
                                  ? prod.semiWholesalePrice!
                                  : prod.salePrice;
                            return { ...item, unitPrice: String(nextPrice) };
                          })
                        );
                      }}
                      className="rounded-md border border-border bg-card px-2 py-1 text-xs font-medium text-foreground"
                      title="Grille tarifaire"
                    >
                      <option value="RETAIL">Tarif Détail</option>
                      <option value="SEMI_WHOLESALE">Tarif Demi-gros</option>
                      <option value="WHOLESALE">Tarif Gros</option>
                    </select>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isProductionMode && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsCustomOrder(true);
                          setOrderLines((prev) => [
                            ...prev,
                            {
                              productId: "",
                              quantity: "1",
                              unitPrice: "0",
                              isCustom: true,
                              customName: "",
                              customUnit: "pièce",
                            },
                          ]);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-purple-300 bg-purple-50 px-2 py-1 text-xs font-semibold text-purple-700 hover:bg-purple-100"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Produit sur mesure
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const first = products[0];
                        if (!first) return;
                        const unitPrice =
                          priceTier === "WHOLESALE" && (first.wholesalePrice ?? 0) > 0
                            ? first.wholesalePrice!
                            : priceTier === "SEMI_WHOLESALE" && (first.semiWholesalePrice ?? 0) > 0
                              ? first.semiWholesalePrice!
                              : first.salePrice;
                        setOrderLines((prev) => [
                          ...prev,
                          {
                            productId: first.id,
                            quantity: "1",
                            unitPrice: String(unitPrice),
                          },
                        ]);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs font-medium text-foreground hover:bg-muted"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Ajouter ligne
                    </button>
                  </div>
                </div>

                {orderLines.length === 0 ? (
                  <p className="text-xs text-rose-400">
                    Aucun produit disponible. Créez d&apos;abord un produit dans Gestion de stock
                    {isProductionMode ? " ou cliquez sur « + Produit sur mesure »." : "."}
                  </p>
                ) : (
                  orderLines.map((line, index) => (
                    <div key={index} className="grid grid-cols-12 gap-2 items-center">
                      {line.isCustom ? (
                        <div className="col-span-6 flex gap-1.5">
                          <input
                            type="text"
                            required
                            value={line.customName ?? ""}
                            onChange={(e) =>
                              setOrderLines((prev) =>
                                prev.map((item, idx) =>
                                  idx === index ? { ...item, customName: e.target.value } : item
                                )
                              )
                            }
                            placeholder="Nom du produit sur mesure..."
                            className="w-full rounded-lg border border-purple-300 bg-purple-50/40 px-2.5 py-1.5 text-sm text-foreground"
                          />
                          <select
                            value={line.customUnit ?? "pièce"}
                            onChange={(e) =>
                              setOrderLines((prev) =>
                                prev.map((item, idx) =>
                                  idx === index ? { ...item, customUnit: e.target.value } : item
                                )
                              )
                            }
                            className="rounded-lg border border-purple-300 bg-background px-2 py-1.5 text-xs text-foreground"
                            title="Unité"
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
                      ) : (
                      <select
                        value={line.productId}
                        onChange={(e) => {
                          const prod = products.find((p) => p.id === e.target.value);
                          const nextPrice = prod
                            ? priceTier === "WHOLESALE" && (prod.wholesalePrice ?? 0) > 0
                              ? prod.wholesalePrice!
                              : priceTier === "SEMI_WHOLESALE" && (prod.semiWholesalePrice ?? 0) > 0
                                ? prod.semiWholesalePrice!
                                : prod.salePrice
                            : null;
                          setOrderLines((prev) =>
                            prev.map((item, idx) =>
                              idx === index
                                ? {
                                    ...item,
                                    productId: e.target.value,
                                    unitPrice: nextPrice !== null ? String(nextPrice) : item.unitPrice,
                                  }
                                : item
                            )
                          );
                        }}
                        className="col-span-6 rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm text-foreground"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.sku} — {p.name} (Dispo: {p.totalAvailable})
                          </option>
                        ))}
                      </select>
                      )}

                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={line.quantity}
                        onChange={(e) =>
                          setOrderLines((prev) =>
                            prev.map((item, idx) =>
                              idx === index ? { ...item, quantity: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Qté"
                        className="col-span-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm font-mono text-foreground"
                      />

                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={line.unitPrice}
                        onChange={(e) =>
                          setOrderLines((prev) =>
                            prev.map((item, idx) =>
                              idx === index ? { ...item, unitPrice: e.target.value } : item
                            )
                          )
                        }
                        placeholder="PU"
                        className="col-span-3 rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm font-mono text-foreground"
                      />

                      <button
                        type="button"
                        disabled={orderLines.length <= 1}
                        onClick={() =>
                          setOrderLines((prev) => prev.filter((_, idx) => idx !== index))
                        }
                        className="col-span-1 flex justify-center text-muted-foreground hover:text-rose-400 disabled:opacity-30"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-foreground">
                    Remise ({discountType === "PERCENT" ? "%" : "DZD"})
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min="0"
                      max={discountType === "PERCENT" ? "100" : undefined}
                      value={discount}
                      onChange={(e) => setDiscount(e.target.value)}
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                    />
                    <select
                      value={discountType}
                      onChange={(e) => setDiscountType(e.target.value as "DA" | "PERCENT")}
                      className="rounded-lg border border-border bg-background px-2.5 py-2 text-xs font-medium text-foreground"
                    >
                      <option value="DA">DA</option>
                      <option value="PERCENT">%</option>
                    </select>
                  </div>
                  {computedDiscountAmount > 0 && (
                    <p className="mt-1 text-[11px] text-amber-600 font-medium">
                      −{formatCurrency(computedDiscountAmount)}
                    </p>
                  )}
                </div>
                <div className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2">
                  <div className="text-[11px] font-medium text-muted-foreground">
                    Total à encaisser
                  </div>
                  <div className="font-mono text-lg font-bold text-primary">
                    {formatCurrency(computedTotalCod)}
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Notes internes
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Instructions client ou livreur..."
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </div>

              <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">Règlement client</span>
                  <div className="inline-flex gap-1 rounded-lg border border-border bg-card p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setPaymentMode("FULL")}
                      className={`rounded-md px-2.5 py-1 font-medium ${paymentMode === "FULL" ? "bg-emerald-600 text-white" : "text-muted-foreground"}`}
                    >
                      Payé comptant
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMode("PARTIAL")}
                      className={`rounded-md px-2.5 py-1 font-medium ${paymentMode === "PARTIAL" ? "bg-amber-600 text-white" : "text-muted-foreground"}`}
                    >
                      Partiel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentMode("UNPAID");
                        setAmountPaidInput("0");
                      }}
                      className={`rounded-md px-2.5 py-1 font-medium ${paymentMode === "UNPAID" ? "bg-rose-600 text-white" : "text-muted-foreground"}`}
                    >
                      À crédit (Dette)
                    </button>
                  </div>
                </div>
                {paymentMode === "PARTIAL" && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-foreground">
                      Montant encaissé maintenant (DA)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={amountPaidInput}
                      onChange={(e) => setAmountPaidInput(e.target.value)}
                      className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-mono text-foreground"
                    />
                  </div>
                )}
                {paymentMode !== "FULL" && (
                  <p className="text-[11px] font-medium text-rose-600">
                    Le reste à payer sera enregistré en <strong>Dette client (Créance)</strong> dans Ventes et Gestion financière.
                  </p>
                )}
              </div>

              <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2">
                <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isCustomOrder}
                    onChange={(e) => setIsCustomOrder(e.target.checked)}
                    className="rounded border-border"
                  />
                  <span>
                    Commande sur mesure{" "}
                    <span className="text-xs text-muted-foreground">
                      (liable à la fabrication dans Produits finis)
                    </span>
                  </span>
                </label>
                {isCustomOrder && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-foreground">
                      Acompte convenu (DA)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={depositAmountInput}
                      onChange={(e) => setDepositAmountInput(e.target.value)}
                      placeholder="0"
                      className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-mono text-foreground"
                    />
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmImmediately}
                  onChange={(e) => setConfirmImmediately(e.target.checked)}
                  className="rounded border-border"
                />
                <span>Confirmer immédiatement (réserve le stock automatiquement)</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending || orderLines.length === 0}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                >
                  {isPending ? "Enregistrement..." : "Créer la commande"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CSV Import Modal */}
      {csvOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-foreground">
                Importer des commandes (CSV)
              </h2>
              <button
                type="button"
                onClick={() => setCsvOpen(false)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-muted-foreground">
              Colonnes attendues :{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono">
                customerName;customerPhone;wilaya;commune;address;sku;quantity;shippingFee;externalRef
              </code>
              . Les doublons sur <code className="font-mono">externalRef</code> sont
              automatiquement ignorés.
            </p>

            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 p-3">
              <span className="text-xs text-muted-foreground">
                Besoin d&apos;un fichier exemple ?
              </span>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
              >
                <Download className="h-3.5 w-3.5" />
                Télécharger le modèle CSV
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Entrepôt cible
              </label>
              <select
                value={csvWarehouseId}
                onChange={(e) => setCsvWarehouseId(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Fichier CSV (.csv)
              </label>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFileChange}
                className="block w-full text-sm text-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-primary-foreground"
              />
              {csvFilename && (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Fichier : <span className="font-medium text-foreground">{csvFilename}</span> —{" "}
                  <span className="font-mono font-semibold text-primary">
                    {csvRows.length} ligne(s) détectée(s)
                  </span>
                </p>
              )}
            </div>

            {csvSummary && (
              <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-1">
                <div className="font-semibold text-foreground">
                  Résultat : {csvSummary.created} créée(s) •{" "}
                  {csvSummary.skippedDuplicates} doublon(s) ignoré(s)
                </div>
                {csvSummary.errors.length > 0 && (
                  <ul className="list-disc pl-4 text-rose-400 space-y-0.5 max-h-28 overflow-y-auto">
                    {csvSummary.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCsvOpen(false)}
                className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"
              >
                Fermer
              </button>
              <button
                type="button"
                disabled={isPending || csvRows.length === 0}
                onClick={handleImportCsvSubmit}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {isPending ? "Importation..." : `Importer (${csvRows.length})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order Detail Modal */}
      {detailOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-mono text-lg font-bold text-foreground">
                    {detailOrder.orderNumber}
                  </h2>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-xs font-medium ${
                      STATUS_BADGE_STYLES[detailOrder.status]
                    }`}
                  >
                    {ORDER_STATUS_LABELS[detailOrder.status]}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Créée le {formatDateTime(detailOrder.createdAt)} •{" "}
                  {ORDER_SOURCE_LABELS[detailOrder.source]}
                  {detailOrder.externalRef ? ` (${detailOrder.externalRef})` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailOrder(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-muted/20 p-3 text-sm">
              <div>
                <div className="text-xs text-muted-foreground">Client</div>
                <div className="font-semibold text-foreground">{detailOrder.customerName}</div>
                <div className="font-mono text-xs text-muted-foreground">
                  {detailOrder.customerPhone}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Destination</div>
                <div className="font-semibold text-foreground">
                  {detailOrder.wilayaCode} - {detailOrder.wilayaName}
                </div>
                <div className="text-xs text-muted-foreground">
                  {detailOrder.commune} — {detailOrder.address}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Entrepôt & Transporteur</div>
                <div className="text-xs font-medium text-foreground">
                  {detailOrder.warehouseName ?? "Par défaut"} •{" "}
                  {COURIER_LABELS[detailOrder.suggestedCourier]}
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">État stock</div>
                <div className="text-xs font-medium text-foreground">
                  Réservé : {detailOrder.stockReserved ? "Oui" : "Non"} • Déduit :{" "}
                  {detailOrder.stockDeducted ? "Oui" : "Non"}
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-border">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Article</th>
                    <th className="px-3 py-2 text-right">Qté</th>
                    <th className="px-3 py-2 text-right">PU</th>
                    <th className="px-3 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {detailOrder.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2">
                        <div className="font-medium text-foreground">{item.title}</div>
                        <div className="font-mono text-[11px] text-muted-foreground">
                          {item.productSku}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-mono">{item.quantity}</td>
                      <td className="px-3 py-2 text-right font-mono">
                        {formatCurrency(item.unitPrice)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold">
                        {formatCurrency(item.totalLine)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-1 rounded-xl border border-border bg-muted/20 p-3 text-xs">
              <div className="flex justify-between text-muted-foreground">
                <span>Sous-total articles</span>
                <span className="font-mono">{formatCurrency(detailOrder.subtotal)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Frais de livraison</span>
                <span className="font-mono">{formatCurrency(detailOrder.shippingFee)}</span>
              </div>
              {detailOrder.discount > 0 && (
                <div className="flex justify-between text-muted-foreground">
                  <span>Remise</span>
                  <span className="font-mono">-{formatCurrency(detailOrder.discount)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-1.5 text-sm font-bold text-foreground">
                <span>Total COD à encaisser</span>
                <span className="font-mono text-primary">
                  {formatCurrency(detailOrder.totalCOD)}
                </span>
              </div>
            </div>

            {detailOrder.notes && (
              <div className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                Note : {detailOrder.notes}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setDetailOrder(null)}
                className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable BV / BL / Facture Modal */}
      {printDoc && (() => {
        const isInvoice = printDoc.type === "FACTURE";
        const isBV = printDoc.type === "BV";
        const showPrices = isInvoice || isBV;
        const ord = printDoc.order;
        const docNum = ord.orderNumber.replace(/^(CMD|VTE)-/, isInvoice ? "FAC-" : isBV ? "BV-" : "BL-");
        const docTitle = isInvoice ? "FACTURE" : isBV ? "BON DE VENTE" : "BON DE LIVRAISON";
        const tvaAmount = isInvoice ? Math.round(((ord.subtotal - ord.discount) * companyInfo.vatRate) / 100) : 0;
        const totalTTC = ord.subtotal + ord.shippingFee - ord.discount + tvaAmount;
        const netDue = Math.max(0, ord.totalCOD - ord.returnedAmount);
        const rem = Math.max(0, netDue - ord.amountPaid);

        const switcherButtons = (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 print:hidden">
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setPrintDoc({ order: ord, type: "BV" })}
                className={`rounded border px-2.5 py-1 text-[11px] font-medium ${isBV ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-slate-700"}`}
              >
                BV
              </button>
              <button
                type="button"
                onClick={() => setPrintDoc({ order: ord, type: "BL" })}
                className={`rounded border px-2.5 py-1 text-[11px] font-medium ${!isInvoice && !isBV ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-slate-700"}`}
              >
                BL
              </button>
              <button
                type="button"
                onClick={() => setPrintDoc({ order: ord, type: "FACTURE" })}
                className={`rounded border px-2.5 py-1 text-[11px] font-medium ${isInvoice ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-slate-700"}`}
              >
                Facture
              </button>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setPrintDoc(null)}
                className="rounded-lg border border-slate-300 px-3 py-1 text-[11px] text-slate-700"
              >
                Fermer
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-lg bg-teal-700 px-3 py-1 text-[11px] font-semibold text-white"
              >
                Imprimer
              </button>
            </div>
          </div>
        );

        if (isBV) {
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm print:static print:bg-white print:p-0">
              <div className="max-h-[92vh] w-full max-w-[300px] space-y-3 overflow-y-auto rounded-xl border border-border bg-white p-4 font-mono text-xs text-slate-900 shadow-2xl print:max-h-none print:w-[80mm] print:max-w-[80mm] print:border-0 print:p-2 print:shadow-none">
                <div className="border-b border-dashed border-slate-400 pb-2 text-center">
                  {companyInfo.logoDataUrl && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={companyInfo.logoDataUrl}
                      alt={companyInfo.storeName}
                      className="mx-auto mb-1 h-10 w-auto object-contain"
                    />
                  )}
                  <div className="text-sm font-bold uppercase tracking-wide text-slate-900">
                    {companyInfo.storeName}
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-500">
                    {docNum} • {formatDateTime(ord.createdAt)}
                  </div>
                </div>

                <div className="space-y-0.5">
                  {ord.items.map((it) => (
                    <div key={it.id} className="border-b border-dotted border-slate-300 py-1">
                      <div className="font-semibold text-slate-900">{it.title}</div>
                      <div className="mt-0.5 flex justify-between text-[11px] text-slate-600">
                        <span>{it.quantity} × {formatCurrency(it.unitPrice)}</span>
                        <span className="font-bold text-slate-900">{formatCurrency(it.totalLine)}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-1 border-t border-dashed border-slate-400 pt-2">
                  {ord.discount > 0 && (
                    <>
                      <div className="flex justify-between text-[11px] text-slate-600">
                        <span>Sous-total</span>
                        <span>{formatCurrency(ord.subtotal)}</span>
                      </div>
                      <div className="flex justify-between text-[11px] text-amber-700">
                        <span>Remise</span>
                        <span>-{formatCurrency(ord.discount)}</span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between pt-0.5 text-sm font-bold text-slate-900">
                    <span>TOTAL</span>
                    <span>{formatCurrency(ord.totalCOD)}</span>
                  </div>
                  {rem > 0 && (
                    <>
                      <div className="flex justify-between text-[11px] text-emerald-700">
                        <span>Payé</span>
                        <span>{formatCurrency(ord.amountPaid)}</span>
                      </div>
                      <div className="flex justify-between text-[11px] text-rose-700">
                        <span>Reste</span>
                        <span>{formatCurrency(rem)}</span>
                      </div>
                    </>
                  )}
                </div>

                {switcherButtons}
              </div>
            </div>
          );
        }

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm print:static print:bg-white print:p-0">
            <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-border bg-white p-6 sm:p-8 text-slate-900 shadow-2xl space-y-5 print:max-h-none print:border-0 print:shadow-none">
              <div className="flex items-start justify-between border-b border-slate-200 pb-4">
                <div className="flex items-start gap-3">
                  {companyInfo.logoDataUrl && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={companyInfo.logoDataUrl}
                      alt={companyInfo.storeName}
                      className="h-12 w-auto max-w-[120px] rounded object-contain"
                    />
                  )}
                  <div>
                    <div className="text-lg font-bold text-slate-900">{companyInfo.storeName}</div>
                    <div className="text-xs text-slate-500">
                      {companyInfo.address || "Algérie"}
                      {companyInfo.phone ? ` • Tél : ${companyInfo.phone}` : ""}
                    </div>
                    {(companyInfo.rc || companyInfo.nif || companyInfo.nis || companyInfo.ai) && (
                      <div className="mt-1 text-[11px] text-slate-500">
                        {companyInfo.rc ? `RC : ${companyInfo.rc} ` : ""}
                        {companyInfo.nif ? `• NIF : ${companyInfo.nif} ` : ""}
                        {companyInfo.nis ? `• NIS : ${companyInfo.nis} ` : ""}
                        {companyInfo.ai ? `• AI : ${companyInfo.ai}` : ""}
                      </div>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <span className="inline-block rounded bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">
                    {docTitle}
                  </span>
                  <div className="mt-1 font-mono text-sm font-bold text-slate-900">{docNum}</div>
                  <div className="text-xs text-slate-500">Date : {formatDateTime(ord.createdAt)}</div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                <div className="font-semibold uppercase text-slate-500">Client</div>
                <div className="text-sm font-bold text-slate-900">{ord.customerName}</div>
                <div className="text-slate-700">
                  Tél : <span className="font-mono">{ord.customerPhone}</span> • {ord.wilayaCode} - {ord.wilayaName}
                  {ord.commune ? ` (${ord.commune})` : ""}
                </div>
                {ord.address && <div className="text-slate-600">{ord.address}</div>}
                {(ord.customerRc || ord.customerNif || ord.customerNis || ord.customerAi) && (
                  <div className="text-[11px] font-mono text-slate-600">
                    {ord.customerRc ? `RC : ${ord.customerRc} ` : ""}
                    {ord.customerNif ? `• NIF : ${ord.customerNif} ` : ""}
                    {ord.customerNis ? `• NIS : ${ord.customerNis} ` : ""}
                    {ord.customerAi ? `• AI : ${ord.customerAi}` : ""}
                  </div>
                )}
                <div className="text-slate-500">Réf. vente : {ord.orderNumber}</div>
              </div>

              <table className="w-full text-left text-xs">
                <thead className="border-b-2 border-slate-300 uppercase text-slate-600">
                  <tr>
                    <th className="py-2">Désignation</th>
                    <th className="py-2 text-right">Qté</th>
                    {showPrices && (
                      <>
                        <th className="py-2 text-right">PU HT</th>
                        <th className="py-2 text-right">Total HT</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {ord.items.map((it) => (
                    <tr key={it.id}>
                      <td className="py-2 pr-2">
                        <div className="font-medium text-slate-900">{it.title}</div>
                        <div className="text-[11px] text-slate-500">{it.productSku}</div>
                      </td>
                      <td className="py-2 text-right font-mono">{it.quantity}</td>
                      {showPrices && (
                        <>
                          <td className="py-2 text-right font-mono">{formatCurrency(it.unitPrice)}</td>
                          <td className="py-2 text-right font-mono font-semibold">{formatCurrency(it.totalLine)}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex flex-col items-end space-y-1 pt-2 text-xs">
                <div className="flex w-64 justify-between text-slate-600">
                  <span>Sous-total articles</span>
                  <span className="font-mono">{formatCurrency(ord.subtotal)}</span>
                </div>
                {ord.shippingFee > 0 && (
                  <div className="flex w-64 justify-between text-slate-600">
                    <span>Frais de livraison</span>
                    <span className="font-mono">{formatCurrency(ord.shippingFee)}</span>
                  </div>
                )}
                {ord.discount > 0 && (
                  <div className="flex w-64 justify-between text-amber-700">
                    <span>Remise</span>
                    <span className="font-mono">-{formatCurrency(ord.discount)}</span>
                  </div>
                )}
                {isInvoice && (
                  <div className="flex w-64 justify-between text-slate-600">
                    <span>TVA ({companyInfo.vatRate}%)</span>
                    <span className="font-mono">{formatCurrency(tvaAmount)}</span>
                  </div>
                )}
                <div className="flex w-64 justify-between border-t border-slate-300 pt-2 text-sm font-bold text-slate-900">
                  <span>{isInvoice ? "Total TTC" : "Total net"}</span>
                  <span className="font-mono">{formatCurrency(isInvoice ? totalTTC : ord.totalCOD)}</span>
                </div>
              </div>

              {switcherButtons}
            </div>
          </div>
        );
      })()}

      {/* Modal Encaisser Dette Client */}
      {payOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground">
                Encaisser dette — {payOrder.orderNumber}
              </h2>
              <button
                type="button"
                onClick={() => setPayOrder(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Client : <strong>{payOrder.customerName}</strong> ({payOrder.customerPhone})
            </p>
            <form onSubmit={handleClientPaymentSubmit} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Montant encaissé (DA) *
                </label>
                <input
                  required
                  type="number"
                  min="1"
                  value={payOrderAmt}
                  onChange={(e) => setPayOrderAmt(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-foreground">
                  Compte
                </label>
                <select
                  value={payOrderAccount}
                  onChange={(e) => setPayOrderAccount(e.target.value)}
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
                  className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-muted"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  {isPending ? "Encaissement..." : "Confirmer l'encaissement"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Retour Client (Avoir) */}
      {retOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-base font-bold text-foreground">
                Retour client (Avoir) — {retOrder.orderNumber}
              </h2>
              <button
                type="button"
                onClick={() => setRetOrder(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Génère un <strong>Avoir client</strong>, réintègre les quantités en stock et réduit la dette client (ou rembourse si déjà payé).
            </p>
            <form onSubmit={handleClientReturnSubmit} className="space-y-3">
              <div className="max-h-56 space-y-2 overflow-y-auto rounded-lg border border-border p-3">
                {retOrder.items.map((it) => (
                  <div key={it.productId} className="flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-semibold text-foreground">{it.title}</div>
                      <div className="text-muted-foreground">
                        Vendu : {it.quantity} × {formatCurrency(it.unitPrice)}
                      </div>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={it.quantity}
                      value={retOrderQtys[it.productId] ?? "0"}
                      onChange={(e) =>
                        setRetOrderQtys((prev) => ({ ...prev, [it.productId]: e.target.value }))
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
                    value={retOrderReason}
                    onChange={(e) => setRetOrderReason(e.target.value)}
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
                    value={retOrderAccount}
                    onChange={(e) => setRetOrderAccount(e.target.value)}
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
                  onClick={() => setRetOrder(null)}
                  className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-muted"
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
    </div>
  );
}
