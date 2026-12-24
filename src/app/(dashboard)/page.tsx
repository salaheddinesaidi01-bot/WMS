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
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getFinanceData } from "@/lib/queries/finance";
import { getPersonnelData } from "@/lib/queries/personnel";
import { PageHeader } from "@/components/layout/page-header";
import { PendingSalesCard } from "@/components/dashboard/pending-sales-card";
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

  const [workspace, orders, warehouseStocks, finance, auditLogs, personnel] =
    await Promise.all([
      prisma.workspace.findUnique({
        where: { id: wsId },
        select: { name: true, storeName: true, currency: true },
      }),
      prisma.order.findMany({
        where: { workspaceId: wsId },
        orderBy: { createdAt: "desc" },
        include: { items: { select: { id: true } } },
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
    ]);

  const currency = workspace?.currency ?? "DZD";
  const now = new Date();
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
  for (const ws of warehouseStocks) {
    const avail = Math.max(0, ws.quantityAvailable);
    const units = ws.quantityAvailable + ws.quantityReserved;
    const val = units * Number(ws.product.costPrice);
    totalStockValue += val;
    totalStockUnits += units;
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
          <div className="flex flex-wrap gap-2">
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

      {/* 6 KPIs : Finance Mensuelle + Ventes Validées/Annulées + Valeur stockée */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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

      {/* Dernières ventes + Alertes seuils de stock */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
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

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Alertes seuils de stock</CardTitle>
              <CardDescription>
                Produits sous ou au niveau du seuil
              </CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/stock">Gérer</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {lowStockProducts.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Tous les produits sont au-dessus de leur seuil d&apos;alerte.
              </p>
            ) : (
              lowStockProducts.map((p) => (
                <div
                  key={p.sku}
                  className="flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50/70 p-3 text-xs"
                >
                  <div className="min-w-0 pr-2">
                    <div className="truncate font-semibold text-rose-900">
                      {p.name}
                    </div>
                    <div className="text-rose-700">
                      {p.sku} · Seuil {p.alertLevel}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 font-bold tabular-nums text-rose-700">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {p.available} dispo
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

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
