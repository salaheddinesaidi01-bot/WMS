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
  Printer,
} from "lucide-react";
import type { CourierProvider, OrderStatus } from "@prisma/client";
import {
  createCodOrder,
  deleteDraftOrder,
  importOrdersCsv,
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
  const [printDoc, setPrintDoc] = useState<{ order: OrderDTO; type: "BL" | "FACTURE" } | null>(null);

  // Create order form state
  const defaultWarehouseId = warehouses.find((w) => w.isDefault)?.id ?? warehouses[0]?.id ?? "";
  const [clientMode, setClientMode] = useState<"NEW" | "EXISTING">("NEW");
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
  const [notes, setNotes] = useState("");
  const [confirmImmediately, setConfirmImmediately] = useState(false);
  const [orderLines, setOrderLines] = useState<
    Array<{ productId: string; quantity: string; unitPrice: string }>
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

  const computedTotalCod = Math.max(
    0,
    computedSubtotal + (Number(shippingFee) || 0) - (Number(discount) || 0)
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
    const first = products[0];
    setOrderLines(
      first ? [{ productId: first.id, quantity: "1", unitPrice: String(first.salePrice) }] : []
    );
  }

  function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    startTransition(async () => {
      const res = await createCodOrder({
        customerName,
        customerPhone,
        customerRc: includeClientFiscal ? customerRc : "",
        customerNif: includeClientFiscal ? customerNif : "",
        customerNis: includeClientFiscal ? customerNis : "",
        customerAi: includeClientFiscal ? customerAi : "",
        wilaya: wilayaCode,
        commune,
        address,
        warehouseId: warehouseId || null,
        suggestedCourier,
        shippingFee: Number(shippingFee) || 0,
        discount: Number(discount) || 0,
        notes,
        confirmImmediately,
        items: orderLines.map((l) => ({
          productId: l.productId,
          quantity: Number(l.quantity) || 0,
          unitPrice: Number(l.unitPrice) || 0,
        })),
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
          <p className="text-sm text-muted-foreground">
            Gestion des ventes multi-produits, impression BL &amp; Facture, et synchronisation stock / finance.
          </p>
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
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span>{ORDER_SOURCE_LABELS[order.source]}</span>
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
                      {formatCurrency(order.totalCOD)}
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
                      <div className="flex items-center justify-end gap-1.5">
                        {(order.status === "NEW" || order.status === "CALLBACK") && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleTransition(order, "DELIVERED")}
                            title="Confirmer et marquer livrée (déduit le stock et ajoute la vente en Finance)"
                            className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Confirmer (Livrée)
                          </button>
                        )}

                        {(order.status === "CONFIRMED" || order.status === "PREPARED" || order.status === "SHIPPED") && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleTransition(order, "DELIVERED")}
                            title="Marquer livrée (déduit le stock et ajoute la vente en Finance)"
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                          >
                            <PackageCheck className="h-3.5 w-3.5" />
                            Livrée
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setPrintDoc({ order, type: "BL" })}
                          title="Imprimer Bon de Livraison"
                          className="rounded-md border border-border px-2 py-1 text-xs font-medium text-foreground hover:bg-muted"
                        >
                          BL
                        </button>
                        <button
                          type="button"
                          onClick={() => setPrintDoc({ order, type: "FACTURE" })}
                          title="Imprimer Facture"
                          className="rounded-md border border-border px-2 py-1 text-xs font-medium text-foreground hover:bg-muted"
                        >
                          Facture
                        </button>

                        {(order.status === "SHIPPED" || order.status === "DELIVERED") && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleTransition(order, "RETURNED")}
                            title="Retour colis (réintègre le stock)"
                            className="inline-flex items-center gap-1 rounded-md border border-orange-500/40 bg-orange-500/10 px-2 py-1 text-xs font-medium text-orange-400 hover:bg-orange-500/20 disabled:opacity-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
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
                            className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-xs font-medium text-rose-400 hover:bg-rose-500/20 disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setDetailOrder(order)}
                          title="Détails de la commande"
                          className="rounded-md border border-border p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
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
                              className="rounded-md border border-border p-1.5 text-muted-foreground hover:border-rose-500/40 hover:text-rose-400"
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
                <div className="inline-flex gap-1 rounded-lg border border-border bg-card p-1 text-xs">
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
                </div>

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
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Produits commandés
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const first = products[0];
                      if (!first) return;
                      setOrderLines((prev) => [
                        ...prev,
                        {
                          productId: first.id,
                          quantity: "1",
                          unitPrice: String(first.salePrice),
                        },
                      ]);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs font-medium text-foreground hover:bg-muted"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Ajouter ligne
                  </button>
                </div>

                {orderLines.length === 0 ? (
                  <p className="text-xs text-rose-400">
                    Aucun produit disponible. Créez d&apos;abord un produit dans Gestion de stock.
                  </p>
                ) : (
                  orderLines.map((line, index) => (
                    <div key={index} className="grid grid-cols-12 gap-2 items-center">
                      <select
                        value={line.productId}
                        onChange={(e) => {
                          const prod = products.find((p) => p.id === e.target.value);
                          setOrderLines((prev) =>
                            prev.map((item, idx) =>
                              idx === index
                                ? {
                                    ...item,
                                    productId: e.target.value,
                                    unitPrice: prod ? String(prod.salePrice) : item.unitPrice,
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
                    Remise (DZD)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm font-mono text-foreground"
                  />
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

      {/* Printable BL / Facture Modal */}
      {printDoc && (() => {
        const isInvoice = printDoc.type === "FACTURE";
        const ord = printDoc.order;
        const docNum = ord.orderNumber.replace("CMD-", isInvoice ? "FAC-" : "BL-");
        const tvaAmount = isInvoice ? Math.round((ord.subtotal * companyInfo.vatRate) / 100) : 0;
        const totalTTC = ord.subtotal + ord.shippingFee - ord.discount + tvaAmount;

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
                    {isInvoice ? "FACTURE" : "BON DE LIVRAISON"}
                  </span>
                  <div className="mt-1 font-mono text-sm font-bold text-slate-900">{docNum}</div>
                  <div className="text-xs text-slate-500">Date : {formatDateTime(ord.createdAt)}</div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                <div className="font-semibold uppercase text-slate-500">Client / Destinataire</div>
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
                    {isInvoice && (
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
                      {isInvoice && (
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
                  <div className="flex w-64 justify-between text-slate-600">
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
                  <span>{isInvoice ? "Total TTC" : "Total à encaisser"}</span>
                  <span className="font-mono">{formatCurrency(isInvoice ? totalTTC : ord.totalCOD)}</span>
                </div>
              </div>

              {!isInvoice && (
                <div className="grid grid-cols-2 gap-4 pt-4 text-xs text-slate-500">
                  <div className="h-16 rounded border border-dashed border-slate-300 p-3">Visa Magasinier / Expéditeur :</div>
                  <div className="h-16 rounded border border-dashed border-slate-300 p-3">Signature Client à la réception :</div>
                </div>
              )}

              <div className="flex items-center justify-between border-t border-slate-200 pt-4 print:hidden">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPrintDoc({ order: ord, type: "BL" })}
                    className={`rounded border px-3 py-1.5 text-xs font-medium ${!isInvoice ? "bg-slate-900 text-white" : "border-slate-300 text-slate-700"}`}
                  >
                    Aperçu BL
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintDoc({ order: ord, type: "FACTURE" })}
                    className={`rounded border px-3 py-1.5 text-xs font-medium ${isInvoice ? "bg-slate-900 text-white" : "border-slate-300 text-slate-700"}`}
                  >
                    Aperçu Facture
                  </button>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPrintDoc(null)}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-xs text-slate-700 hover:bg-slate-100"
                  >
                    Fermer
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Imprimer / PDF
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
