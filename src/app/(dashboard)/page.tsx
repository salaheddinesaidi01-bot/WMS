import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  FileText,
  Package,
  TrendingUp,
  Wallet,
  Wifi,
} from "lucide-react";
import { getLocalNetworkInfo } from "@/lib/network";
import { getShellData } from "@/lib/queries/shell";
import {
  getDashboardStockData,
  getProducts,
  getSupplierOptions,
} from "@/lib/queries/stock";
import { getReceivablesSummary } from "@/lib/queries/documents";
import { PageHeader } from "@/components/layout/page-header";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  formatMovementSignedQuantity,
  MovementTypeBadge,
  StockStatusBadge,
} from "@/components/stock/stock-badges";
import {
  DocumentTypeBadge,
  PaymentStatusBadge,
} from "@/components/documents/document-badges";
import { AlertRestockButton } from "@/components/dashboard/alert-restock-button";
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatQuantity,
} from "@/lib/utils";

export const metadata: Metadata = {
  title: "Tableau de bord",
};

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const [shell, stockData, allProducts, suppliers, receivables] =
    await Promise.all([
      getShellData(),
      getDashboardStockData(),
      getProducts(),
      getSupplierOptions(),
      getReceivablesSummary(),
    ]);

  const networkInfo = getLocalNetworkInfo();

  const kpis = [
    {
      label: "Valeur du stock (achat)",
      value: formatCurrency(stockData.stockValuePurchase, shell.currency),
      hint: `Vente est. : ${formatCurrency(stockData.stockValueSale, shell.currency)}`,
      icon: TrendingUp,
      accent: "text-primary bg-primary/10",
      href: "/produits",
    },
    {
      label: "Créances clients (dettes)",
      value: formatCurrency(receivables.totalDebt, shell.currency),
      hint:
        receivables.unpaidCount > 0
          ? `${receivables.unpaidCount} document(s) à encaisser`
          : "Aucun impayé en cours",
      icon: Wallet,
      accent:
        receivables.totalDebt > 0
          ? "text-red-700 bg-red-50"
          : "text-emerald-700 bg-emerald-50",
      href: "/clients",
    },
    {
      label: "Alertes stock faible",
      value: String(stockData.lowStockCount),
      hint:
        stockData.outOfStockCount > 0
          ? `Dont ${stockData.outOfStockCount} en rupture`
          : `${stockData.totalProducts} produit(s) référencé(s)`,
      icon: AlertTriangle,
      accent:
        stockData.lowStockCount > 0
          ? "text-amber-700 bg-amber-50"
          : "text-emerald-700 bg-emerald-50",
      href: "/produits?status=low",
    },
    {
      label: "Mouvements (30 jours)",
      value: String(stockData.movementsLast30Days),
      hint: `CA validé : ${formatCurrency(receivables.totalRevenueValidated, shell.currency)}`,
      icon: ArrowLeftRight,
      accent: "text-blue-700 bg-blue-50",
      href: "/mouvements",
    },
  ];

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader
        title="Tableau de bord"
        description={`${shell.companyName} — Synthèse stock, facturation & créances`}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/documents/nouveau?type=BL">
                <FileText className="h-4 w-4" />
                Nouveau BL
              </Link>
            </Button>
            <Button asChild>
              <Link href="/produits">
                <Package className="h-4 w-4" />
                Produits
              </Link>
            </Button>
          </>
        }
      />

      <div className="flex-1 space-y-6 p-6">
        {/* KPIs */}
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <Link key={kpi.label} href={kpi.href} className="block group">
                <Card className="h-full transition-colors group-hover:border-primary/40">
                  <CardContent className="p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          {kpi.label}
                        </p>
                        <p className="truncate text-xl font-semibold tabular-nums text-foreground">
                          {kpi.value}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {kpi.hint}
                        </p>
                      </div>
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md ${kpi.accent}`}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </section>

        {/* Alertes stock & Derniers mouvements */}
        <section className="grid gap-6 xl:grid-cols-12">
          <Card className="xl:col-span-5">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <AlertTriangle
                    className={
                      stockData.lowStockCount > 0
                        ? "h-4 w-4 text-red-600"
                        : "h-4 w-4 text-emerald-600"
                    }
                  />
                  Alertes de stock
                </CardTitle>
                <CardDescription>
                  Produits avec quantité ≤ seuil d&apos;alerte
                </CardDescription>
              </div>
              {stockData.lowStockCount > 0 ? (
                <Button variant="ghost" size="sm" asChild>
                  <Link href="/produits?status=low">
                    Voir tout
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              ) : null}
            </CardHeader>
            <CardContent>
              {stockData.alertProducts.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-md border border-dashed py-9 text-center">
                  <CheckCircle2 className="mb-2 h-7 w-7 text-emerald-600" />
                  <p className="text-sm font-medium text-foreground">
                    Aucune alerte en cours
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {stockData.totalProducts === 0
                      ? "Ajoutez des produits pour activer la surveillance."
                      : "Tous vos articles sont au-dessus de leur seuil."}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {stockData.alertProducts.map((product) => (
                    <div
                      key={product.id}
                      className="flex items-center justify-between gap-3 rounded-md border bg-muted/20 px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-foreground">
                            {product.name}
                          </span>
                          <StockStatusBadge status={product.status} />
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                          <span className="font-mono">{product.sku}</span> ·{" "}
                          <span className="font-semibold text-foreground">
                            {formatQuantity(product.quantity)}
                          </span>{" "}
                          / {formatQuantity(product.alertLevel)} {product.unit}
                        </p>
                      </div>
                      <AlertRestockButton
                        product={product}
                        allProducts={allProducts}
                        suppliers={suppliers}
                      />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="xl:col-span-7">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
              <div>
                <CardTitle className="text-base">
                  Derniers mouvements de stock
                </CardTitle>
                <CardDescription>
                  Les 8 dernières opérations enregistrées
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/mouvements">
                  Historique
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              {stockData.recentMovements.length === 0 ? (
                <div className="mx-5 mb-5 flex flex-col items-center justify-center rounded-md border border-dashed py-9 text-center">
                  <ArrowLeftRight className="mb-2 h-7 w-7 text-muted-foreground" />
                  <p className="text-sm font-medium text-foreground">
                    Aucun mouvement récent
                  </p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Produit</TableHead>
                      <TableHead className="text-right">Variation</TableHead>
                      <TableHead className="text-right">Stock</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {stockData.recentMovements.map((m) => {
                      const qty = formatMovementSignedQuantity(
                        m.type,
                        m.quantity,
                        m.product.unit
                      );
                      return (
                        <TableRow key={m.id}>
                          <TableCell className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                            {formatDateTime(m.createdAt)}
                          </TableCell>
                          <TableCell>
                            <MovementTypeBadge type={m.type} />
                          </TableCell>
                          <TableCell className="max-w-[180px]">
                            <div className="truncate font-medium text-foreground">
                              {m.product.name}
                            </div>
                            <div className="font-mono text-[11px] text-muted-foreground">
                              {m.product.sku}
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right">
                            <span className={qty.className}>{qty.label}</span>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right font-medium tabular-nums">
                            {m.newQuantity !== null
                              ? `${formatQuantity(m.newQuantity)} ${m.product.unit}`
                              : "—"}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </section>

        {/* Créances clients en cours */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Wallet className="h-4 w-4 text-red-600" />
                Créances en attente de règlement
              </CardTitle>
              <CardDescription>
                Documents validés non soldés (hors BL déjà convertis en facture)
              </CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/documents">
                Voir tous les documents
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {receivables.unpaidDocuments.length === 0 ? (
              <div className="px-6 py-8 text-center text-sm text-muted-foreground">
                Toutes les factures et bons de livraison validés sont soldés.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Numéro</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Client</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Paiement</TableHead>
                    <TableHead className="text-right">Total TTC</TableHead>
                    <TableHead className="text-right">Reste à payer</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {receivables.unpaidDocuments.map((doc) => (
                    <TableRow key={doc.id}>
                      <TableCell>
                        <Link
                          href={`/documents/${doc.id}`}
                          className="font-mono text-xs font-semibold text-primary hover:underline"
                        >
                          {doc.number}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <DocumentTypeBadge type={doc.type} />
                      </TableCell>
                      <TableCell>
                        <Link
                          href={`/clients/${doc.clientId}`}
                          className="font-medium hover:text-primary hover:underline"
                        >
                          {doc.clientName}
                        </Link>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                        {formatDate(doc.date)}
                      </TableCell>
                      <TableCell>
                        <PaymentStatusBadge status={doc.paymentStatus} />
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums text-muted-foreground">
                        {formatCurrency(doc.totalTTC, shell.currency)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums text-red-700">
                        {formatCurrency(doc.remainingAmount, shell.currency)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Bandeau réseau local */}
        <Card className="bg-muted/30">
          <CardContent className="flex flex-col gap-2 px-5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Wifi className="h-4 w-4 text-emerald-600" />
              <span>
                Serveur réseau local (LAN) :{" "}
                <strong className="font-mono text-foreground">
                  {networkInfo.url}
                </strong>
              </span>
            </div>
            <span className="text-muted-foreground">
              Phase 3 active · Paramètres, sauvegarde &amp; .exe Electron en
              Phase 4
            </span>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
