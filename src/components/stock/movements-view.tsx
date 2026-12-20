"use client";

import * as React from "react";
import type { StockMovementType } from "@prisma/client";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Download,
  History,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { downloadCsv } from "@/lib/csv";
import type {
  MovementDTO,
  ProductDTO,
  SupplierOptionDTO,
} from "@/lib/types/stock";
import { formatDateTime, formatQuantity } from "@/lib/utils";
import {
  formatMovementSignedQuantity,
  MovementTypeBadge,
} from "./stock-badges";
import { MovementFormDialog } from "./movement-form-dialog";

interface MovementsViewProps {
  movements: MovementDTO[];
  products: ProductDTO[];
  suppliers: SupplierOptionDTO[];
}

export function MovementsView({
  movements,
  products,
  suppliers,
}: MovementsViewProps) {
  const [search, setSearch] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState<StockMovementType | "all">(
    "all"
  );
  const [productFilter, setProductFilter] = React.useState("all");
  const [dialogOpen, setDialogOpen] = React.useState(false);

  const filteredMovements = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    return movements.filter((m) => {
      if (typeFilter !== "all" && m.type !== typeFilter) return false;
      if (productFilter !== "all" && m.product.id !== productFilter) {
        return false;
      }
      if (query) {
        const hay = [
          m.product.sku,
          m.product.name,
          m.note ?? "",
          m.supplier?.name ?? "",
          m.document?.number ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [movements, search, typeFilter, productFilter]);

  const summary = React.useMemo(() => {
    let entries = 0;
    let exits = 0;
    let adjustments = 0;
    for (const m of filteredMovements) {
      if (m.type === "IN") entries += 1;
      else if (m.type === "OUT") exits += 1;
      else adjustments += 1;
    }
    return { entries, exits, adjustments };
  }, [filteredMovements]);

  const hasActiveFilters =
    search.trim() !== "" || typeFilter !== "all" || productFilter !== "all";

  function handleExportCsv() {
    downloadCsv(
      `mouvements-stock-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Date",
        "Type",
        "SKU",
        "Produit",
        "Quantité",
        "Unité",
        "Stock avant",
        "Stock après",
        "Origine",
        "Note",
      ],
      filteredMovements.map((m) => [
        formatDateTime(m.createdAt),
        m.type,
        m.product.sku,
        m.product.name,
        m.quantity,
        m.product.unit,
        m.previousQuantity ?? "",
        m.newQuantity ?? "",
        m.supplier?.name ?? m.document?.number ?? "Manuel",
        m.note ?? "",
      ])
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader
        title="Mouvements de stock"
        description="Journal immuable des entrées fournisseur, sorties et ajustements d'inventaire."
        actions={
          <>
            <Button
              variant="outline"
              onClick={handleExportCsv}
              disabled={filteredMovements.length === 0}
            >
              <Download className="h-4 w-4" />
              CSV
            </Button>
            <Button
              onClick={() => setDialogOpen(true)}
              disabled={products.length === 0}
            >
              <Plus className="h-4 w-4" />
              Nouveau mouvement
            </Button>
          </>
        }
      />

      <div className="flex-1 space-y-4 p-6">
        {/* Mini résumé */}
        <section className="grid gap-3 sm:grid-cols-3">
          <Card>
            <CardContent className="flex items-center justify-between p-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Entrées (IN)
                </p>
                <p className="mt-0.5 text-xl font-semibold tabular-nums text-emerald-700">
                  {summary.entries}
                </p>
              </div>
              <ArrowDownLeft className="h-5 w-5 text-emerald-600" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="flex items-center justify-between p-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Sorties (OUT)
                </p>
                <p className="mt-0.5 text-xl font-semibold tabular-nums text-amber-700">
                  {summary.exits}
                </p>
              </div>
              <ArrowUpRight className="h-5 w-5 text-amber-600" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="flex items-center justify-between p-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Ajustements
                </p>
                <p className="mt-0.5 text-xl font-semibold tabular-nums text-blue-700">
                  {summary.adjustments}
                </p>
              </div>
              <SlidersHorizontal className="h-5 w-5 text-blue-600" />
            </CardContent>
          </Card>
        </section>

        {/* Filtres */}
        <Card>
          <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 lg:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Rechercher produit, SKU, note, fournisseur…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Select
                value={typeFilter}
                onValueChange={(v) =>
                  setTypeFilter(v as StockMovementType | "all")
                }
              >
                <SelectTrigger className="w-full sm:w-44">
                  <SelectValue placeholder="Tous les types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les types</SelectItem>
                  <SelectItem value="IN">Entrées (IN)</SelectItem>
                  <SelectItem value="OUT">Sorties (OUT)</SelectItem>
                  <SelectItem value="ADJUSTMENT">Ajustements</SelectItem>
                </SelectContent>
              </Select>

              <Select value={productFilter} onValueChange={setProductFilter}>
                <SelectTrigger className="w-full sm:w-56">
                  <SelectValue placeholder="Tous les produits" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les produits</SelectItem>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.sku} — {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setTypeFilter("all");
                    setProductFilter("all");
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Réinitialiser
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {/* Historique */}
        <Card>
          {filteredMovements.length === 0 ? (
            <CardContent className="flex flex-col items-center justify-center py-14 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <History className="h-6 w-6" />
              </div>
              <p className="text-sm font-medium text-foreground">
                {movements.length === 0
                  ? "Aucun mouvement enregistré"
                  : "Aucun mouvement ne correspond aux filtres"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {products.length === 0
                  ? "Créez d'abord un produit dans la section Produits."
                  : "Enregistrez une entrée fournisseur, sortie ou ajustement d'inventaire."}
              </p>
            </CardContent>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Produit</TableHead>
                  <TableHead className="text-right">Quantité</TableHead>
                  <TableHead className="text-right">Stock avant → après</TableHead>
                  <TableHead>Origine</TableHead>
                  <TableHead>Motif / Note</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredMovements.map((m) => {
                  const qtyDisplay = formatMovementSignedQuantity(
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
                      <TableCell>
                        <div className="font-medium text-foreground">
                          {m.product.name}
                        </div>
                        <div className="font-mono text-xs text-muted-foreground">
                          {m.product.sku}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right">
                        <span className={qtyDisplay.className}>
                          {qtyDisplay.label}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right text-xs tabular-nums text-muted-foreground">
                        {m.previousQuantity !== null && m.newQuantity !== null ? (
                          <span className="inline-flex items-center justify-end gap-1.5">
                            <span>{formatQuantity(m.previousQuantity)}</span>
                            <ArrowRight className="h-3 w-3" />
                            <span className="font-semibold text-foreground">
                              {formatQuantity(m.newQuantity)}
                            </span>
                          </span>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        {m.supplier ? (
                          <span className="font-medium text-foreground">
                            {m.supplier.name}
                          </span>
                        ) : m.document ? (
                          <span className="font-mono font-medium text-primary">
                            {m.document.number}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">Manuel</span>
                        )}
                      </TableCell>
                      <TableCell className="max-w-xs truncate text-xs text-muted-foreground">
                        {m.note ?? "—"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>

      <MovementFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        products={products}
        suppliers={suppliers}
      />
    </div>
  );
}
