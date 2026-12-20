"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  Download,
  FolderTree,
  PackageOpen,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { deleteProduct } from "@/lib/actions/catalog";
import { downloadCsv } from "@/lib/csv";
import type {
  CategoryDTO,
  ProductDTO,
  StockStatus,
  SupplierOptionDTO,
} from "@/lib/types/stock";
import { cn, formatCurrency, formatQuantity } from "@/lib/utils";
import { StockStatusBadge } from "./stock-badges";
import { CategoryManagerDialog } from "./category-manager-dialog";
import { ProductFormDialog } from "./product-form-dialog";
import { MovementFormDialog } from "./movement-form-dialog";

interface ProductsViewProps {
  products: ProductDTO[];
  categories: CategoryDTO[];
  suppliers: SupplierOptionDTO[];
  currency: string;
  initialStatusFilter?: StockStatus | "all";
}

export function ProductsView({
  products,
  categories,
  suppliers,
  currency,
  initialStatusFilter = "all",
}: ProductsViewProps) {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [categoryFilter, setCategoryFilter] = React.useState("all");
  const [statusFilter, setStatusFilter] = React.useState<StockStatus | "all">(
    initialStatusFilter
  );

  const [categoryDialogOpen, setCategoryDialogOpen] = React.useState(false);
  const [productDialogOpen, setProductDialogOpen] = React.useState(false);
  const [editingProduct, setEditingProduct] = React.useState<ProductDTO | null>(
    null
  );
  const [movementProduct, setMovementProduct] =
    React.useState<ProductDTO | null>(null);
  const [deletingProduct, setDeletingProduct] =
    React.useState<ProductDTO | null>(null);

  const filteredProducts = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter === "none" && p.categoryId !== null) return false;
      if (
        categoryFilter !== "all" &&
        categoryFilter !== "none" &&
        p.categoryId !== categoryFilter
      ) {
        return false;
      }
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (query) {
        const matchSku = p.sku.toLowerCase().includes(query);
        const matchName = p.name.toLowerCase().includes(query);
        const matchDesc = (p.description ?? "").toLowerCase().includes(query);
        const matchCat = (p.categoryName ?? "").toLowerCase().includes(query);
        if (!matchSku && !matchName && !matchDesc && !matchCat) return false;
      }
      return true;
    });
  }, [products, search, categoryFilter, statusFilter]);

  const counts = React.useMemo(() => {
    let low = 0;
    let out = 0;
    let value = 0;
    for (const p of products) {
      if (p.status === "out") out += 1;
      else if (p.status === "low") low += 1;
      if (p.quantity > 0) value += p.quantity * p.purchasePrice;
    }
    return { total: products.length, low, out, value };
  }, [products]);

  const hasActiveFilters =
    search.trim() !== "" || categoryFilter !== "all" || statusFilter !== "all";

  function handleExportCsv() {
    downloadCsv(
      `produits-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "SKU",
        "Nom",
        "Catégorie",
        "Unité",
        `Prix achat (${currency})`,
        `Prix vente (${currency})`,
        "Quantité",
        "Seuil alerte",
        "État",
      ],
      filteredProducts.map((p) => [
        p.sku,
        p.name,
        p.categoryName ?? "",
        p.unit,
        p.purchasePrice.toFixed(2),
        p.salePrice.toFixed(2),
        p.quantity,
        p.alertLevel,
        p.status === "out" ? "Rupture" : p.status === "low" ? "Faible" : "Normal",
      ])
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader
        title="Produits & Catégories"
        description={`${counts.total} article(s) référencé(s) · Valeur d'achat estimée : ${formatCurrency(counts.value, currency)}`}
        actions={
          <>
            <Button
              variant="outline"
              onClick={handleExportCsv}
              disabled={filteredProducts.length === 0}
            >
              <Download className="h-4 w-4" />
              CSV
            </Button>
            <Button
              variant="outline"
              onClick={() => setCategoryDialogOpen(true)}
            >
              <FolderTree className="h-4 w-4" />
              Catégories ({categories.length})
            </Button>
            <Button
              onClick={() => {
                setEditingProduct(null);
                setProductDialogOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Nouveau produit
            </Button>
          </>
        }
      />

      <div className="flex-1 space-y-4 p-6">
        {/* Barre de recherche & filtres */}
        <Card>
          <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 lg:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Rechercher par SKU, nom ou catégorie…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger className="w-full sm:w-48">
                  <SelectValue placeholder="Toutes les catégories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Toutes les catégories</SelectItem>
                  <SelectItem value="none">Sans catégorie</SelectItem>
                  {categories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v as StockStatus | "all")}
              >
                <SelectTrigger className="w-full sm:w-48">
                  <SelectValue placeholder="Tous les statuts" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    Tous les statuts ({counts.total})
                  </SelectItem>
                  <SelectItem value="ok">Stock normal</SelectItem>
                  <SelectItem value="low">
                    Stock faible ({counts.low})
                  </SelectItem>
                  <SelectItem value="out">Rupture ({counts.out})</SelectItem>
                </SelectContent>
              </Select>

              {hasActiveFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setCategoryFilter("all");
                    setStatusFilter("all");
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Réinitialiser
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {/* Table produits */}
        <Card>
          {filteredProducts.length === 0 ? (
            <CardContent className="flex flex-col items-center justify-center py-14 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <PackageOpen className="h-6 w-6" />
              </div>
              <p className="text-sm font-medium text-foreground">
                {products.length === 0
                  ? "Aucun produit dans votre catalogue"
                  : "Aucun produit ne correspond aux filtres sélectionnés"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {products.length === 0
                  ? "Ajoutez votre premier article pour commencer le suivi du stock."
                  : "Modifiez la recherche ou réinitialisez les filtres."}
              </p>
              {products.length === 0 ? (
                <Button
                  className="mt-4"
                  onClick={() => {
                    setEditingProduct(null);
                    setProductDialogOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  Créer un produit
                </Button>
              ) : null}
            </CardContent>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>SKU</TableHead>
                  <TableHead>Produit</TableHead>
                  <TableHead>Catégorie</TableHead>
                  <TableHead className="text-right">Prix achat</TableHead>
                  <TableHead className="text-right">Prix vente</TableHead>
                  <TableHead className="text-right">Marge</TableHead>
                  <TableHead className="text-right">Stock</TableHead>
                  <TableHead>État</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredProducts.map((product) => (
                  <TableRow key={product.id}>
                    <TableCell className="font-mono text-xs font-medium text-muted-foreground">
                      {product.sku}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-foreground">
                        {product.name}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Seuil d&apos;alerte : {formatQuantity(product.alertLevel)}{" "}
                        {product.unit}
                      </div>
                    </TableCell>
                    <TableCell>
                      {product.categoryName ? (
                        <Badge variant="secondary">{product.categoryName}</Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums text-muted-foreground">
                      {formatCurrency(product.purchasePrice, currency)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right font-medium tabular-nums">
                      {formatCurrency(product.salePrice, currency)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right text-xs tabular-nums">
                      {product.marginPercent !== null ? (
                        <span
                          className={cn(
                            product.marginPercent >= 0
                              ? "text-emerald-700"
                              : "text-destructive"
                          )}
                        >
                          {product.marginPercent} %
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">
                      <span className="font-semibold">
                        {formatQuantity(product.quantity)}
                      </span>{" "}
                      <span className="text-xs text-muted-foreground">
                        {product.unit}
                      </span>
                    </TableCell>
                    <TableCell>
                      <StockStatusBadge status={product.status} />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-primary hover:bg-primary/10"
                          title="Enregistrer un mouvement de stock"
                          onClick={() => setMovementProduct(product)}
                        >
                          <ArrowLeftRight className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          title="Modifier le produit"
                          onClick={() => {
                            setEditingProduct(product);
                            setProductDialogOpen(true);
                          }}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive hover:bg-red-50 hover:text-destructive"
                          title="Supprimer le produit"
                          onClick={() => setDeletingProduct(product)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>

      <CategoryManagerDialog
        open={categoryDialogOpen}
        onOpenChange={setCategoryDialogOpen}
        categories={categories}
      />

      <ProductFormDialog
        open={productDialogOpen}
        onOpenChange={setProductDialogOpen}
        categories={categories}
        product={editingProduct}
        currency={currency}
      />

      <MovementFormDialog
        open={Boolean(movementProduct)}
        onOpenChange={(open) => {
          if (!open) setMovementProduct(null);
        }}
        products={products}
        suppliers={suppliers}
        defaultProductId={movementProduct?.id}
        defaultType={
          movementProduct && movementProduct.status !== "ok" ? "IN" : "IN"
        }
      />

      <ConfirmDialog
        open={Boolean(deletingProduct)}
        onOpenChange={(open) => {
          if (!open) setDeletingProduct(null);
        }}
        title="Supprimer ce produit ?"
        description={
          deletingProduct
            ? `Voulez-vous vraiment supprimer « ${deletingProduct.name} » (${deletingProduct.sku}) ? Cette action échoue si le produit possède déjà des mouvements ou des lignes de document.`
            : ""
        }
        onConfirm={async () => {
          if (!deletingProduct) return { ok: false, error: "Aucun produit." };
          const res = await deleteProduct(deletingProduct.id);
          if (res.ok) router.refresh();
          return res;
        }}
      />
    </div>
  );
}
