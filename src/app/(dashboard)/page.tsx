import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  History,
  Package,
  Plus,
  ShoppingBag,
  TrendingUp,
  Wallet,
  XCircle,
} from "lucide-react";
import { hasRole, requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getFinanceData } from "@/lib/queries/finance";
import { getPersonnelData } from "@/lib/queries/personnel";
import { PageHeader } from "@/components/layout/page-header";
import { PendingSalesCard } from "@/components/dashboard/pending-sales-card";
import { DashboardExportButton } from "@/components/dashboard/dashboard-export-button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency, formatDateTime } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Tableau de bord",
};

export const dynamic = "force-dynamic";

const ORDER_STATUS_LABELS: Record<string, string> = {
  NEW: "Nouvelle",
  CALLBACK: "À rappeler",
  CONFIRMED: "Confirmée",
  CANCELLED: "Annulée",
  PREPARED: "Préparée",
  SHIPPED: "Expédiée",
  DELIVERED: "Livrée",
  RETURNED: "Retournée",
};

const AUDIT_ACTION_LABELS: Record<string, string> = {
  ORDER_CREATED: "Nouvelle vente créée",
  ORDER_IMPORTED_CSV: "Vente importée (CSV)",
  ORDER_STATUS_CHANGED: "Statut vente modifié",
  ORDER_DELETED: "Vente supprimée",
  PURCHASE_CREATED: "Achat fournisseur enregistré",
  PURCHASE_PAYMENT: "Règlement fournisseur",
  PURCHASE_CANCELLED: "Achat fournisseur annulé",
  FINANCE_ENTRY_CREATED: "Dépense / Charge ajoutée",
  FINANCE_ENTRY_DELETED: "Écriture financière supprimée",
  STOCK_MOVEMENT: "Mouvement de stock",
};

export default async function CodDashboardPage() {
  const session = await requireSession();
  const wsId = session.workspaceId;

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [workspace, orders, warehouseStocks, finance, auditLogs, personnel, rawMaterials, lossEntries] =
    await Promise.all([
      prisma.workspace.findUnique({
        where: { id: wsId },
        select: {
          name: true,
          storeName: true,
          currency: true,
          enableProductionModule: true,
        },
      }),
      prisma.order.findMany({
        where: { workspaceId: wsId },
        orderBy: { createdAt: "desc" },
        include: {
          items: {
            select: { id: true, productId: true, quantity: true, title: true, totalLine: true },
          },
        },
      }),
      prisma.warehouseStock.findMany({
        where: { product: { workspaceId: wsId, isActive: true } },
        include: {
          product: {
            select: {
              id: true,
              sku: true,
              name: true,
              alertLevel: true,
              costPrice: true,
              isFinishedProduct: true,
            },
          },
        },
      }),
      getFinanceData(wsId),
      prisma.auditLog.findMany({
        where: { workspaceId: wsId },
        orderBy: { createdAt: "desc" },
        take: 10,
        include: { user: { select: { name: true } } },
      }),
      getPersonnelData(wsId),
      prisma.rawMaterial.findMany({
        where: { workspaceId: wsId, category: "MP" },
        select: { id: true, stock: true, costPrice: true },
      }),
      prisma.codLedgerEntry.findMany({
        where: {
          workspaceId: wsId,
          entryDate: { gte: monthStart },
          category: { startsWith: "Chutes & Pertes" },
        },
        select: { amount: true },
      }),
    ]);

  const isProductionMode = Boolean(workspace?.enableProductionModule);
  const mpStockValue = isProductionMode
    ? rawMaterials.reduce((s, m) => s + Number(m.stock) * Number(m.costPrice), 0)
    : 0;
  const lossMonthTotal = isProductionMode
    ? lossEntries.reduce((s, e) => s + Number(e.amount), 0)
    : 0;
  const currency = workspace?.currency ?? "DZD";
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const currentMonthStats = finance.monthlySummary.find(
    (m) => m.monthKey === currentMonthKey
  ) ?? {
    ventes: 0,
    cogs: 0,
    depenses: 0,
    charges: 0,
    beneficeReel: 0,
  };

  const validatedCount = orders.filter((o) =>
    ["CONFIRMED", "PREPARED", "SHIPPED", "DELIVERED"].includes(o.status)
  ).length;
  const cancelledCount = orders.filter((o) => o.status === "CANCELLED").length;
  const cancelRate =
    orders.length > 0 ? Math.round((cancelledCount / orders.length) * 100) : 0;

  // Agrégation stock par produit
  const stockByProduct = new Map<
    string,
    {
      sku: string;
      name: string;
      alertLevel: number;
      available: number;
      value: number;
    }
  >();

  let totalStockValue = 0;
  let totalStockUnits = 0;
  let achatStockValue = 0;
  let achatStockUnits = 0;
  const achatProductIds = new Set<string>();
  let pfStockValue = 0;
  let pfStockUnits = 0;
  const pfProductIds = new Set<string>();
  for (const ws of warehouseStocks) {
    const avail = Math.max(0, ws.quantityAvailable);
    const units = Math.max(0, ws.quantityAvailable + ws.quantityReserved);
    const val = units * Number(ws.product.costPrice);
    totalStockValue += val;
    totalStockUnits += units;
    if (ws.product.isFinishedProduct) {
      pfStockValue += val;
      pfStockUnits += units;
      pfProductIds.add(ws.product.id);
    } else {
      achatStockValue += val;
      achatStockUnits += units;
      achatProductIds.add(ws.product.id);
    }
    const prev = stockByProduct.get(ws.product.id);
    if (prev) {
      prev.available += avail;
      prev.value += val;
    } else {
      stockByProduct.set(ws.product.id, {
        sku: ws.product.sku,
        name: ws.product.name,
        alertLevel: ws.product.alertLevel,
        available: avail,
        value: val,
      });
    }
  }

  const lowStockProducts = Array.from(stockByProduct.values()).filter(
    (p) => p.available <= p.alertLevel
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tableau de bord"
        description={`${workspace?.storeName ?? "Mon entreprise"} — Ventes, valeur stockée et bénéfice réel mensuel.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <DashboardExportButton
              isOwner={hasRole(session, ["OWNER"])}
              isProductionMode={isProductionMode}
            />
            <Button asChild variant="outline" size="sm">
              <Link href="/finance">
                <Wallet className="mr-1.5 h-3.5 w-3.5" />
                Dépenses &amp; Finance
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/commandes">
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                Nouvelle vente
              </Link>
            </Button>
          </div>
        }
      />

      {/* KPIs : Finance Mensuelle + Ventes Validées/Annulées + Valeurs stockées */}
      <div
        className={`grid gap-4 sm:grid-cols-2 ${
          isProductionMode ? "lg:grid-cols-4" : "lg:grid-cols-3"
        }`}
      >
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Ventes du mois
            </CardTitle>
            <ShoppingBag className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {formatCurrency(currentMonthStats.ventes, currency)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Coût d&apos;achat déduit :{" "}
              {formatCurrency(currentMonthStats.cogs, currency)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Dépenses &amp; Charges du mois
            </CardTitle>
            <Wallet className="h-4 w-4 text-rose-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-rose-600">
              {formatCurrency(
                currentMonthStats.depenses + currentMonthStats.charges,
                currency
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Dépenses + charges fixes ({currentMonthKey})
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Bénéfice Réel Mensuel
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div
              className={`text-2xl font-bold tabular-nums ${
                currentMonthStats.beneficeReel >= 0
                  ? "text-emerald-600"
                  : "text-rose-600"
              }`}
            >
              {formatCurrency(currentMonthStats.beneficeReel, currency)}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Ventes − Coût d&apos;achat − Dépenses − Charges
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Ventes validées
            </CardTitle>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-emerald-600">
              {validatedCount}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Confirmées &amp; livrées sur {orders.length}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Ventes annulées
            </CardTitle>
            <XCircle className="h-4 w-4 text-rose-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums text-rose-600">
              {cancelledCount}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Taux d&apos;annulation : {cancelRate}%
            </p>
          </CardContent>
        </Card>

        {isProductionMode ? (
          <>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Valeur stock Achats
                </CardTitle>
                <Package className="h-4 w-4 text-blue-600" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold tabular-nums text-blue-700 dark:text-blue-400">
                  {formatCurrency(achatStockValue, currency)}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {achatStockUnits} unité(s) · {achatProductIds.size} produit(s) acheté(s)
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Valeur stock MP
                </CardTitle>
                <Package className="h-4 w-4 text-teal-600" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold tabular-nums text-teal-700 dark:text-teal-400">
                  {formatCurrency(mpStockValue, currency)}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {rawMaterials.length} matière(s) première(s)
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Valeur stock PF
                </CardTitle>
                <Package className="h-4 w-4 text-primary" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold tabular-nums">
                  {formatCurrency(pfStockValue, currency)}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {pfStockUnits} unité(s) · {pfProductIds.size} produit(s) fini(s)
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  Chutes &amp; Pertes du mois
                </CardTitle>
                <AlertTriangle className="h-4 w-4 text-rose-600" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold tabular-nums text-rose-600">
                  {formatCurrency(lossMonthTotal, currency)}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {lossEntries.length} écriture(s) · {currentMonthKey}
                </p>
              </CardContent>
            </Card>
          </>
        ) : (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Valeur stockée
              </CardTitle>
              <Package className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold tabular-nums">
                {formatCurrency(totalStockValue, currency)}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {totalStockUnits} unité(s) en stock · {stockByProduct.size} produit(s)
              </p>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Ventes en attente de confirmation */}
      <PendingSalesCard
        orders={orders
          .filter((o) => o.status === "NEW" || o.status === "CALLBACK")
          .map((o) => ({
            id: o.id,
            orderNumber: o.orderNumber,
            customerName: o.customerName,
            customerPhone: o.customerPhone,
            wilayaLabel: `${o.wilayaCode} - ${o.wilayaName}`,
            totalCOD: Number(o.totalCOD),
            itemsCount: o.items.length,
            createdAt: o.createdAt.toISOString(),
          }))}
        currency={currency}
      />

      {/* Graphiques : Évolution des ventes (6 mois) & Top 5 produits */}
      {(() => {
        const months: Array<{ mk: string; label: string; ventes: number; isCurrent: boolean }> = [];
        for (let i = 5; i >= 0; i--) {
          const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
          const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
          const raw = new Intl.DateTimeFormat("fr-FR", { month: "short" })
            .format(d)
            .replace(".", "");
          const label = raw.charAt(0).toUpperCase() + raw.slice(1);
          const m = finance.monthlySummary.find((x) => x.monthKey === mk);
          months.push({
            mk,
            label,
            ventes: m?.ventes ?? 0,
            isCurrent: i === 0,
          });
        }
        const total6m = months.reduce((s, m) => s + m.ventes, 0);
        const maxBar = Math.max(1, ...months.map((m) => m.ventes));
        const fmtShort = (v: number) =>
          v >= 1_000_000
            ? `${(v / 1_000_000).toFixed(1)}M`
            : v >= 1_000
            ? `${(v / 1_000).toFixed(v >= 10_000 ? 0 : 1)}k`
            : String(Math.round(v));

        const prodSales = new Map<string, { title: string; qty: number; rev: number }>();
        for (const o of orders) {
          if (o.status === "CANCELLED" || o.status === "RETURNED") continue;
          for (const it of o.items) {
            const prev = prodSales.get(it.productId) ?? { title: it.title, qty: 0, rev: 0 };
            prev.qty += it.quantity;
            prev.rev += Number(it.totalLine);
            prodSales.set(it.productId, prev);
          }
        }
        const topProds = Array.from(prodSales.values())
          .sort((a, b) => b.qty - a.qty)
          .slice(0, 5);
        const maxQty = Math.max(1, ...topProds.map((p) => p.qty));

        return (
          <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
            <Card className="flex flex-col lg:col-span-7">
              <CardHeader className="flex flex-row items-center justify-between gap-3 px-6 pb-4 pt-6">
                <CardTitle className="text-base font-semibold">
                  Évolution des ventes (6 mois)
                </CardTitle>
                <span className="rounded-lg border border-border bg-muted px-3 py-1.5 font-mono text-xs font-semibold text-primary">
                  {formatCurrency(total6m, currency)}
                </span>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col justify-end gap-3 px-6 pb-6">
                <div className="relative grid h-60 grid-cols-6 items-end gap-3 border-b border-border pt-6 sm:gap-5">
                  <div className="pointer-events-none absolute inset-x-0 top-6 border-t border-dashed border-border/70" />
                  <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-border/70" />
                  {months.map((m) => {
                    const pct = m.ventes > 0 ? Math.max(8, Math.round((m.ventes / maxBar) * 100)) : 2;
                    return (
                      <div
                        key={m.mk}
                        className="relative z-10 flex h-full flex-col items-center justify-end gap-2"
                      >
                        <span
                          className={`font-mono text-xs font-semibold ${
                            m.ventes > 0 ? "text-foreground" : "text-muted-foreground"
                          }`}
                        >
                          {m.ventes > 0 ? fmtShort(m.ventes) : "0"}
                        </span>
                        <div className="flex h-44 w-full items-end justify-center">
                          <div
                            title={`${m.label} : ${formatCurrency(m.ventes, currency)}`}
                            style={{ height: `${pct}%` }}
                            className={`w-9 rounded-t-lg transition-all sm:w-12 ${
                              m.ventes > 0
                                ? m.isCurrent
                                  ? "bg-primary"
                                  : "bg-primary/70 hover:bg-primary"
                                : "bg-border/60"
                            }`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="grid grid-cols-6 gap-3 text-center sm:gap-5">
                  {months.map((m) => (
                    <span
                      key={m.mk}
                      className={`text-xs ${
                        m.isCurrent ? "font-bold text-foreground" : "font-medium text-muted-foreground"
                      }`}
                    >
                      {m.label}
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="flex flex-col lg:col-span-5">
              <CardHeader className="flex flex-row items-center justify-between px-6 pb-4 pt-6">
                <CardTitle className="text-base font-semibold">
                  Top 5 produits
                </CardTitle>
                <Link
                  href="/stock"
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Voir le stock
                </Link>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col justify-center px-6 pb-6">
                {topProds.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted-foreground">
                    Aucune vente pour le moment.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {topProds.map((tp, idx) => (
                      <div key={tp.title} className="space-y-2">
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">
                            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-bold text-muted-foreground">
                              {idx + 1}
                            </span>
                            <span className="truncate">{tp.title}</span>
                          </span>
                          <span className="shrink-0 font-mono text-xs font-semibold text-foreground">
                            {tp.qty} u
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            style={{ width: `${Math.round((tp.qty / maxQty) * 100)}%` }}
                            className="h-full rounded-full bg-primary transition-all"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        );
      })()}

      {personnel.dueSummary.dueCount > 0 && (
        <Card className="border-amber-300 bg-amber-50/60">
          <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <Wallet className="h-5 w-5 text-amber-700" />
              <div>
                <p className="text-sm font-semibold text-amber-950">
                  Paies à régler aujourd&apos;hui ({personnel.dueSummary.dueCount} employé
                  {personnel.dueSummary.dueCount > 1 ? "s" : ""}) :{" "}
                  <span className="font-mono">
                    {formatCurrency(personnel.dueSummary.totalDueNow, currency)}
                  </span>
                </p>
                <p className="text-xs text-amber-800">
                  Salaires arrivés à échéance (avances déduites) en attente de validation.
                </p>
              </div>
            </div>
            <Button asChild size="sm" className="bg-amber-600 text-white hover:bg-amber-700">
              <Link href="/personnel">
                Valider les paies
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Dernières ventes */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-base">Dernières ventes</CardTitle>
            <CardDescription>
              Activité récente des ventes clients
            </CardDescription>
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link href="/commandes">
              Tout voir
              <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Link>
          </Button>
        </CardHeader>
        <CardContent>
          {orders.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Aucune vente enregistrée pour le moment.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>N°</TableHead>
                  <TableHead>Client</TableHead>
                  <TableHead>Wilaya</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Statut</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.slice(0, 6).map((o) => (
                  <TableRow key={o.id}>
                    <TableCell className="font-mono text-xs font-medium">
                      <div>{o.orderNumber}</div>
                      <div className="font-sans text-[11px] font-normal text-muted-foreground tabular-nums">
                        {formatDateTime(o.createdAt)}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{o.customerName}</div>
                      <div className="text-xs text-muted-foreground">
                        {o.items.length} article(s)
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">
                      {o.wilayaCode} - {o.wilayaName}
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {formatCurrency(Number(o.totalCOD), currency)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          o.status === "DELIVERED" || o.status === "CONFIRMED"
                            ? "success"
                            : o.status === "CANCELLED"
                            ? "destructive"
                            : "secondary"
                        }
                      >
                        {ORDER_STATUS_LABELS[o.status] ?? o.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Alertes seuils de stock (pleine largeur + grille scrollable) */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                Alertes seuils de stock
                {lowStockProducts.length > 0 && (
                  <span className="inline-flex items-center rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700 tabular-nums">
                    {lowStockProducts.length}
                  </span>
                )}
              </CardTitle>
              <CardDescription>
                Produits sous ou au niveau du seuil
              </CardDescription>
            </div>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/stock">Gérer le stock</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {lowStockProducts.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Tous les produits sont au-dessus de leur seuil d&apos;alerte.
            </p>
          ) : (
            <div className="max-h-80 overflow-y-auto pr-1">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {lowStockProducts.map((p) => (
                  <div
                    key={p.sku}
                    className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50/70 p-3.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-rose-900">
                        {p.name}
                      </div>
                      <div className="mt-0.5 text-rose-700">
                        <span className="font-mono">{p.sku}</span> · Seuil {p.alertLevel}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5 font-bold tabular-nums text-rose-700">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {p.available} dispo
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Journal des opérations */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-muted-foreground" />
              Journal des opérations
            </CardTitle>
            <CardDescription>
              Traçabilité horodatée des dernières actions sur les ventes, le stock et la finance
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {auditLogs.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Aucune opération enregistrée pour le moment.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date &amp; Heure</TableHead>
                  <TableHead>Opération</TableHead>
                  <TableHead>Module</TableHead>
                  <TableHead>Utilisateur</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {auditLogs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                      {formatDateTime(log.createdAt)}
                    </TableCell>
                    <TableCell className="text-sm font-medium">
                      {AUDIT_ACTION_LABELS[log.action] ?? log.action}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {log.entityType === "Order"
                        ? "Ventes"
                        : log.entityType === "Purchase"
                        ? "Achats"
                        : log.entityType === "CodLedgerEntry"
                        ? "Finance"
                        : log.entityType}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {log.user?.name ?? "Système"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
