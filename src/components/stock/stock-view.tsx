"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { StockMovementType } from "@prisma/client";
import { showErpToast } from "@/components/ui/erp-toast";
import {
  AlertCircle,
  ArrowLeftRight,
  Building,
  Calendar,
  Download,
  Loader2,
  Package,
  Pencil,
  Search,
  Trash2,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import {
  createCodProduct,
  createManualStockMovement,
  createWarehouse,
  deleteCodProduct,
  updateCodProduct,
} from "@/lib/actions/stock";
import { downloadCsv } from "@/lib/csv";
import {
  MOVEMENT_TYPE_LABELS,
  type ProductDTO,
  type StockMovementDTO,
  type WarehouseDTO,
} from "@/lib/types/cod";
import { ALGERIA_WILAYAS } from "@/lib/wilayas";
import { cn, formatCurrency, formatDateTime } from "@/lib/utils";

interface StockViewProps {
  products: ProductDTO[];
  warehouses: WarehouseDTO[];
  movements: StockMovementDTO[];
  currency: string;
}

export function StockView({
  products,
  warehouses,
  movements,
  currency,
}: StockViewProps) {
  const router = useRouter();
  const [tab, setTab] = React.useState<"products" | "movements" | "fiche">("products");
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<"all" | "ok" | "low" | "out">("all");
  const [movFilter, setMovFilter] = React.useState<"all" | StockMovementType>("all");
  const [ficheDateFrom, setFicheDateFrom] = React.useState("");
  const [ficheDateTo, setFicheDateTo] = React.useState("");
  const [ficheProductId, setFicheProductId] = React.useState("ALL");

  // Modales
  const [prodOpen, setProdOpen] = React.useState(false);
  const [editingProd, setEditingProd] = React.useState<ProductDTO | null>(null);
  const [movOpen, setMovOpen] = React.useState(false);
  const [whOpen, setWhOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Formulaire produit
  const [sku, setSku] = React.useState("");
  const [name, setName] = React.useState("");
  const [category, setCategory] = React.useState("Général");
  const [costPrice, setCostPrice] = React.useState("0");
  const [salePrice, setSalePrice] = React.useState("0");
  const [alertLevel, setAlertLevel] = React.useState("10");
  const [initialStock] = React.useState("0");

  // Formulaire mouvement
  const [mvWhId, setMvWhId] = React.useState(warehouses[0]?.id ?? "");
  const [mvProdId, setMvProdId] = React.useState(products[0]?.id ?? "");
  const [mvType, setMvType] = React.useState<"IN" | "OUT" | "ADJUSTMENT">("OUT");
  const [mvQty, setMvQty] = React.useState("1");
  const [mvReason, setMvReason] = React.useState("Casse");
  const [mvNote, setMvNote] = React.useState("");

  // Formulaire entrepôt
  const [whName, setWhName] = React.useState("");
  const [whWilaya, setWhWilaya] = React.useState("Alger");

  function openEditProduct(p: ProductDTO) {
    setEditingProd(p);
    setSku(p.sku);
    setName(p.name);
    setCategory(p.category);
    setCostPrice(String(p.costPrice));
    setSalePrice(String(p.salePrice));
    setAlertLevel(String(p.alertLevel));
    setError(null);
    setProdOpen(true);
  }

  function openMovementFor(productId?: string) {
    setMvWhId(warehouses[0]?.id ?? "");
    setMvProdId(productId ?? products[0]?.id ?? "");
    setMvType("OUT");
    setMvQty("1");
    setMvReason("Casse");
    setMvNote("");
    setError(null);
    setMovOpen(true);
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const payload = {
        sku,
        name,
        category,
        costPrice: Number(costPrice),
        salePrice: Number(salePrice),
        alertLevel: Number(alertLevel),
        ...(editingProd
          ? {}
          : {
              initialStock: Number(initialStock),
              warehouseId: warehouses[0]?.id,
            }),
      };
      const res = editingProd
        ? await updateCodProduct(editingProd.id, payload)
        : await createCodProduct(payload);
      if (!res.ok) {
        setError(res.error);
        showErpToast("err", res.error ?? "Erreur produit.");
        return;
      }
      setProdOpen(false);
      showErpToast("ok", editingProd ? "Produit mis à jour." : "Produit créé.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveMovement(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await createManualStockMovement({
        warehouseId: mvWhId,
        productId: mvProdId,
        type: mvType,
        quantity: Number(mvQty),
        reason: mvReason,
        note: mvNote,
      });
      if (!res.ok) {
        setError(res.error);
        showErpToast("err", res.error ?? "Erreur ajustement.");
        return;
      }
      setMovOpen(false);
      showErpToast("ok", "Ajustement d'inventaire enregistré.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveWarehouse(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await createWarehouse({ name: whName, wilaya: whWilaya });
      if (!res.ok) {
        setError(res.error);
        showErpToast("err", res.error ?? "Erreur entrepôt.");
        return;
      }
      setWhOpen(false);
      setWhName("");
      showErpToast("ok", "Entrepôt ajouté.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteProduct(p: ProductDTO) {
    const res = await deleteCodProduct(p.id);
    if (!res.ok) {
      showErpToast("err", res.error ?? "Suppression impossible.");
      return;
    }
    showErpToast("ok", `Produit ${p.sku} supprimé.`);
    router.refresh();
  }

  const filteredProducts = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (q && !(p.sku + " " + p.name + " " + p.category).toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [products, search, statusFilter]);

  const filteredMovements = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return movements.filter((m) => {
      if (movFilter !== "all" && m.type !== movFilter) return false;
      if (q) {
        const hay = [
          m.product.sku,
          m.product.name,
          m.warehouse.name,
          m.order?.orderNumber ?? "",
          m.note ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [movements, search, movFilter]);

  const ficheRows = React.useMemo(() => {
    const chrono = [...movements].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const balances = new Map<string, number>();
    const withBalance = chrono.map((m) => {
      const prev = balances.get(m.product.id) ?? 0;
      let delta = 0;
      let inQty = 0;
      let outQty = 0;
      if (m.type === "IN" || m.type === "RETURN") {
        delta = m.quantity;
        inQty = m.quantity;
      } else if (m.type === "OUT") {
        delta = -m.quantity;
        outQty = m.quantity;
      } else if (m.type === "ADJUSTMENT") {
        delta = m.quantity;
        if (m.quantity >= 0) inQty = m.quantity;
        else outQty = Math.abs(m.quantity);
      }
      const balanceAfter = prev + delta;
      balances.set(m.product.id, balanceAfter);
      return { ...m, inQty, outQty, balanceAfter };
    });

    const q = search.trim().toLowerCase();
    return withBalance
      .filter((m) => {
        if (ficheProductId !== "ALL" && m.product.id !== ficheProductId) return false;
        const day = m.createdAt.slice(0, 10);
        if (ficheDateFrom && day < ficheDateFrom) return false;
        if (ficheDateTo && day > ficheDateTo) return false;
        if (q) {
          const hay = [m.product.sku, m.product.name, m.reason, m.note ?? "", m.order?.orderNumber ?? ""]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .reverse();
  }, [movements, ficheProductId, ficheDateFrom, ficheDateTo, search]);

  const totals = React.useMemo(() => {
    let available = 0;
    let reserved = 0;
    let valueCost = 0;
    for (const p of products) {
      available += p.totalAvailable;
      reserved += p.totalReserved;
      valueCost += (p.totalAvailable + p.totalReserved) * p.costPrice;
    }
    return { available, reserved, valueCost };
  }, [products]);

  function movementBadgeVariant(type: StockMovementType) {
    if (type === "IN" || type === "RETURN") return "success";
    if (type === "RESERVE") return "warning";
    if (type === "OUT") return "destructive";
    return "secondary";
  }

  function exportCsv() {
    if (tab === "products") {
      downloadCsv(
        `stock-produits-${new Date().toISOString().slice(0, 10)}.csv`,
        ["SKU", "Produit", "Catégorie", "Coût achat", "Prix vente", "Disponible", "Réservé", "Seuil"],
        filteredProducts.map((p) => [
          p.sku,
          p.name,
          p.category,
          p.costPrice.toFixed(2),
          p.salePrice.toFixed(2),
          p.totalAvailable,
          p.totalReserved,
          p.alertLevel,
        ])
      );
    } else {
      downloadCsv(
        `mouvements-stock-${new Date().toISOString().slice(0, 10)}.csv`,
        ["Date", "Type", "SKU", "Produit", "Quantité", "Entrepôt", "Commande", "Note"],
        filteredMovements.map((m) => [
          formatDateTime(m.createdAt),
          MOVEMENT_TYPE_LABELS[m.type],
          m.product.sku,
          m.product.name,
          m.quantity,
          m.warehouse.name,
          m.order?.orderNumber ?? "",
          m.note ?? "",
        ])
      );
    }
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader
        title="Gestion de stock"
        description={`Stock synchronisé aux commandes · ${totals.available} dispo · ${totals.reserved} réservé(s) · Valeur : ${formatCurrency(totals.valueCost, currency)}`}
        actions={
          <>
            <Button variant="outline" onClick={exportCsv}>
              <Download className="h-4 w-4" />
              CSV
            </Button>
            <Button variant="outline" onClick={() => { setError(null); setWhOpen(true); }}>
              <Building className="h-4 w-4" />
              Entrepôts ({warehouses.length})
            </Button>
            <Button variant="outline" onClick={() => openMovementFor()} disabled={products.length === 0}>
              <ArrowLeftRight className="h-4 w-4" />
              Ajustement d&apos;inventaire
            </Button>
          </>
        }
      />

      <div className="flex-1 space-y-4 p-6">
        {/* Onglets Catalogue / Mouvements synchronisés */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border bg-card p-1">
            <button
              type="button"
              onClick={() => setTab("products")}
              className={cn(
                "inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors",
                tab === "products"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Package className="h-3.5 w-3.5" />
              Catalogue &amp; Niveaux ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("movements")}
              className={cn(
                "inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors",
                tab === "movements"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              Mouvements synchronisés ({movements.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("fiche")}
              className={cn(
                "inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors",
                tab === "fiche"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Fiche de stock ({ficheRows.length})
            </button>
          </div>

          <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Rechercher SKU, produit, motif…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>

            {tab === "products" ? (
              <Select
                value={statusFilter}
                onValueChange={(v) =>
                  setStatusFilter(v as "all" | "ok" | "low" | "out")
                }
              >
                <SelectTrigger className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous statuts</SelectItem>
                  <SelectItem value="ok">Normal</SelectItem>
                  <SelectItem value="low">Stock faible</SelectItem>
                  <SelectItem value="out">Rupture</SelectItem>
                </SelectContent>
              </Select>
            ) : tab === "movements" ? (
              <Select
                value={movFilter}
                onValueChange={(v) =>
                  setMovFilter(v as "all" | StockMovementType)
                }
              >
                <SelectTrigger className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous types</SelectItem>
                  {(Object.keys(MOVEMENT_TYPE_LABELS) as StockMovementType[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {MOVEMENT_TYPE_LABELS[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Select value={ficheProductId} onValueChange={setFicheProductId}>
                  <SelectTrigger className="w-44">
                    <SelectValue placeholder="Tous produits" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Tous les produits</SelectItem>
                    {products.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.sku} — {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="relative flex items-center">
                  <Calendar className="pointer-events-none absolute left-2.5 z-10 h-4 w-4 text-primary" />
                  <Input
                    type="date"
                    value={ficheDateFrom}
                    onClick={(e) => {
                      try {
                        e.currentTarget.showPicker();
                      } catch {}
                    }}
                    onChange={(e) => setFicheDateFrom(e.target.value)}
                    className="w-40 cursor-pointer pl-8 text-xs"
                    title="Date début"
                  />
                </div>
                <div className="relative flex items-center">
                  <Calendar className="pointer-events-none absolute left-2.5 z-10 h-4 w-4 text-primary" />
                  <Input
                    type="date"
                    value={ficheDateTo}
                    onClick={(e) => {
                      try {
                        e.currentTarget.showPicker();
                      } catch {}
                    }}
                    onChange={(e) => setFicheDateTo(e.target.value)}
                    className="w-40 cursor-pointer pl-8 text-xs"
                    title="Date fin"
                  />
                </div>
                {(ficheDateFrom || ficheDateTo || ficheProductId !== "ALL") && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setFicheDateFrom("");
                      setFicheDateTo("");
                      setFicheProductId("ALL");
                    }}
                  >
                    Réinitialiser
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Contenu */}
        <Card>
          {tab === "products" ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>SKU</TableHead>
                  <TableHead>Produit</TableHead>
                  <TableHead className="text-right">Prix d&apos;achat</TableHead>
                  <TableHead className="text-right">Prix de vente</TableHead>
                  <TableHead className="text-right">Marge unitaire</TableHead>
                  <TableHead className="text-right">Disponible</TableHead>
                  <TableHead className="text-right">Réservé</TableHead>
                  <TableHead>État</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredProducts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="py-10 text-center text-muted-foreground">
                      Aucun produit en stock. Enregistrez un achat dans l&apos;onglet <strong>Achats</strong> pour ajouter vos produits.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredProducts.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {p.sku}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{p.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {p.category} · Seuil {p.alertLevel}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right text-xs tabular-nums text-muted-foreground">
                        {formatCurrency(p.costPrice, currency)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right font-medium tabular-nums">
                        {formatCurrency(p.salePrice, currency)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right text-xs font-semibold tabular-nums text-emerald-600">
                        +{formatCurrency(p.salePrice - p.costPrice, currency)}
                      </TableCell>
                      <TableCell className="text-right font-bold tabular-nums">
                        {p.totalAvailable}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-amber-600">
                        {p.totalReserved}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            p.status === "out"
                              ? "destructive"
                              : p.status === "low"
                                ? "warning"
                                : "success"
                          }
                        >
                          {p.status === "out"
                            ? "Rupture"
                            : p.status === "low"
                              ? "Stock faible"
                              : "Normal"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-primary"
                            title="Entrée / Sortie / Ajustement"
                            onClick={() => openMovementFor(p.id)}
                          >
                            <ArrowLeftRight className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            title="Modifier"
                            onClick={() => openEditProduct(p)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive"
                            title="Supprimer"
                            onClick={() => handleDeleteProduct(p)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          ) : tab === "movements" ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Produit</TableHead>
                  <TableHead className="text-right">Qté</TableHead>
                  <TableHead>Entrepôt</TableHead>
                  <TableHead>Commande liée</TableHead>
                  <TableHead>Note</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredMovements.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                      Aucun mouvement enregistré.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredMovements.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                        {formatDateTime(m.createdAt)}
                      </TableCell>
                      <TableCell>
                        <Badge variant={movementBadgeVariant(m.type)}>
                          {MOVEMENT_TYPE_LABELS[m.type]}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{m.product.name}</div>
                        <div className="font-mono text-xs text-muted-foreground">
                          {m.product.sku}
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {m.type === "OUT" ? `-${m.quantity}` : m.type === "IN" || m.type === "RETURN" ? `+${m.quantity}` : m.quantity}
                      </TableCell>
                      <TableCell className="text-xs">{m.warehouse.name}</TableCell>
                      <TableCell className="font-mono text-xs text-primary">
                        {m.order?.orderNumber ?? "—"}
                      </TableCell>
                      <TableCell className="max-w-xs text-xs text-muted-foreground">
                        {m.reason ? (
                          <span className="mr-1.5 inline-block rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
                            {m.reason}
                          </span>
                        ) : null}
                        <span className="truncate">{m.note ?? "—"}</span>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date &amp; Heure</TableHead>
                  <TableHead>Produit</TableHead>
                  <TableHead>Opération &amp; Motif</TableHead>
                  <TableHead className="text-right">Entrée (+)</TableHead>
                  <TableHead className="text-right">Sortie (-)</TableHead>
                  <TableHead className="text-right">Solde après</TableHead>
                  <TableHead>Réf / Note</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ficheRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                      Aucune opération trouvée pour cette période / ce produit.
                    </TableCell>
                  </TableRow>
                ) : (
                  ficheRows.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                        {formatDateTime(m.createdAt)}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{m.product.name}</div>
                        <div className="font-mono text-xs text-muted-foreground">{m.product.sku}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={movementBadgeVariant(m.type)}>
                          {MOVEMENT_TYPE_LABELS[m.type]}
                        </Badge>
                        {m.reason ? (
                          <span className="ml-1.5 inline-block rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-semibold">
                            {m.reason}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold text-emerald-600">
                        {m.inQty > 0 ? `+${m.inQty}` : "—"}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold text-rose-600">
                        {m.outQty > 0 ? `-${m.outQty}` : "—"}
                      </TableCell>
                      <TableCell className="text-right font-mono font-bold text-foreground">
                        {m.balanceAfter}
                      </TableCell>
                      <TableCell className="max-w-xs truncate text-xs text-muted-foreground">
                        {m.order?.orderNumber ? `${m.order.orderNumber} · ` : ""}
                        {m.note ?? "—"}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>

      {/* Modal Produit */}
      <Dialog open={prodOpen} onOpenChange={setProdOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingProd ? "Modifier le produit" : "Nouveau produit COD"}
            </DialogTitle>
            <DialogDescription>
              Définissez le SKU, le coût d&apos;achat et le prix de vente COD.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveProduct} className="space-y-4">
            {error ? (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>SKU *</Label>
                <Input value={sku} onChange={(e) => setSku(e.target.value)} className="uppercase" required />
              </div>
              <div className="space-y-1.5">
                <Label>Catégorie</Label>
                <Input value={category} onChange={(e) => setCategory(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Nom du produit *</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Coût achat ({currency})</Label>
                <Input type="number" step="0.01" min="0" value={costPrice} onChange={(e) => setCostPrice(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label>Prix vente ({currency})</Label>
                <Input type="number" step="0.01" min="0" value={salePrice} onChange={(e) => setSalePrice(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label>Seuil d&apos;alerte</Label>
                <Input type="number" min="0" value={alertLevel} onChange={(e) => setAlertLevel(e.target.value)} required />
              </div>
            </div>
            {!editingProd ? (
              <p className="rounded-lg border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                Le stock démarre à <strong>0</strong>. Utilisez l&apos;onglet <strong>Achats</strong> pour enregistrer vos entrées de stock fournisseurs.
              </p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setProdOpen(false)}>Annuler</Button>
              <Button type="submit" disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Enregistrer
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Mouvement */}
      <Dialog open={movOpen} onOpenChange={setMovOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ajustement d&apos;inventaire</DialogTitle>
            <DialogDescription>
              Déclarer une perte, casse ou correction d&apos;inventaire. Les entrées fournisseurs se font dans Achats.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveMovement} className="space-y-4">
            {error ? (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Entrepôt</Label>
                <Select value={mvWhId} onValueChange={setMvWhId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {warehouses.map((w) => (
                      <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Type</Label>
                <Select value={mvType} onValueChange={(v) => setMvType(v as "IN" | "OUT" | "ADJUSTMENT")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="OUT">Sortie (- Perte / Casse)</SelectItem>
                    <SelectItem value="ADJUSTMENT">Ajustement (+/- Inventaire)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Produit</Label>
              <Select value={mvProdId} onValueChange={setMvProdId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.sku} — {p.name} ({p.totalAvailable} dispo)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Quantité</Label>
              <Input type="number" value={mvQty} onChange={(e) => setMvQty(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label>Motif (Justification) *</Label>
              <Select value={mvReason} onValueChange={setMvReason}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Casse">Casse / Produit endommagé</SelectItem>
                  <SelectItem value="Perte">Perte / Disparition</SelectItem>
                  <SelectItem value="Erreur de stock">Erreur de stock / Inventaire</SelectItem>
                  <SelectItem value="Vol">Vol</SelectItem>
                  <SelectItem value="Péremption">Péremption</SelectItem>
                  <SelectItem value="Échantillon / Don">Échantillon / Don</SelectItem>
                  <SelectItem value="Autre">Autre justification</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Détail / Note</Label>
              <Input value={mvNote} onChange={(e) => setMvNote(e.target.value)} placeholder="Ex : Carton écrasé lors du transport..." />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setMovOpen(false)}>Annuler</Button>
              <Button type="submit" disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Valider
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Entrepôt */}
      <Dialog open={whOpen} onOpenChange={setWhOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Ajouter un entrepôt</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveWarehouse} className="space-y-4">
            {error ? (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <div className="space-y-1.5">
              <Label>Nom de l&apos;entrepôt *</Label>
              <Input value={whName} onChange={(e) => setWhName(e.target.value)} placeholder="Ex : Dépôt Constantine" required />
            </div>
            <div className="space-y-1.5">
              <Label>Wilaya</Label>
              <Select value={whWilaya} onValueChange={setWhWilaya}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ALGERIA_WILAYAS.map((w) => (
                    <SelectItem key={w.code} value={w.name}>
                      {w.code} — {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setWhOpen(false)}>Fermer</Button>
              <Button type="submit" disabled={busy}>Ajouter</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
