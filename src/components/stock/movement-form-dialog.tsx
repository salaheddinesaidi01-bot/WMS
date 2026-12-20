"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { StockMovementType } from "@prisma/client";
import { AlertCircle, ArrowRight, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createStockMovement } from "@/lib/actions/movements";
import type { ProductDTO, SupplierOptionDTO } from "@/lib/types/stock";
import { cn, formatQuantity } from "@/lib/utils";

interface MovementFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: ProductDTO[];
  suppliers: SupplierOptionDTO[];
  defaultProductId?: string;
  defaultType?: StockMovementType;
}

export function MovementFormDialog({
  open,
  onOpenChange,
  products,
  suppliers,
  defaultProductId,
  defaultType = "IN",
}: MovementFormDialogProps) {
  const router = useRouter();
  const [productId, setProductId] = React.useState(defaultProductId ?? "");
  const [type, setType] = React.useState<StockMovementType>(defaultType);
  const [adjustmentMode, setAdjustmentMode] = React.useState<"delta" | "counted">(
    "counted"
  );
  const [quantity, setQuantity] = React.useState("");
  const [supplierId, setSupplierId] = React.useState("none");
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setProductId(defaultProductId ?? products[0]?.id ?? "");
      setType(defaultType);
      setAdjustmentMode("counted");
      setQuantity("");
      setSupplierId("none");
      setNote("");
      setError(null);
    }
  }, [open, defaultProductId, defaultType, products]);

  const selectedProduct = React.useMemo(
    () => products.find((p) => p.id === productId) ?? null,
    [products, productId]
  );

  const parsedQty = Number(quantity.replace(",", "."));
  const hasValidNumber = quantity.trim() !== "" && Number.isFinite(parsedQty);

  const previewStock = React.useMemo(() => {
    if (!selectedProduct || !hasValidNumber) return null;
    if (type === "IN") return selectedProduct.quantity + parsedQty;
    if (type === "OUT") return selectedProduct.quantity - parsedQty;
    if (adjustmentMode === "counted") return parsedQty;
    return selectedProduct.quantity + parsedQty;
  }, [selectedProduct, hasValidNumber, type, adjustmentMode, parsedQty]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!productId) {
      setError("Veuillez sélectionner un produit.");
      return;
    }
    if (!hasValidNumber) {
      setError("Veuillez saisir une quantité valide.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await createStockMovement({
        productId,
        type,
        adjustmentMode,
        quantity: parsedQty,
        supplierId: type === "IN" && supplierId !== "none" ? supplierId : "",
        note,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      onOpenChange(false);
      router.refresh();
    } catch {
      setError("Erreur lors de l'enregistrement du mouvement.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Nouveau mouvement de stock</DialogTitle>
          <DialogDescription>
            Toute variation est enregistrée dans l&apos;historique via une
            transaction atomique PostgreSQL.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error ? (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          {/* Type de mouvement */}
          <div className="space-y-1.5">
            <Label>Type d&apos;opération</Label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { value: "IN", label: "Entrée (+)", active: "border-emerald-600 bg-emerald-50 text-emerald-800" },
                  { value: "OUT", label: "Sortie (−)", active: "border-amber-600 bg-amber-50 text-amber-800" },
                  { value: "ADJUSTMENT", label: "Ajustement", active: "border-blue-600 bg-blue-50 text-blue-800" },
                ] as const
              ).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setType(option.value)}
                  className={cn(
                    "rounded-md border px-3 py-2 text-xs font-semibold transition-colors",
                    type === option.value
                      ? option.active
                      : "border-input bg-background text-muted-foreground hover:bg-accent"
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          {/* Produit */}
          <div className="space-y-1.5">
            <Label htmlFor="movement-product">Produit</Label>
            <Select
              value={productId}
              onValueChange={setProductId}
              disabled={products.length === 0}
            >
              <SelectTrigger id="movement-product">
                <SelectValue placeholder="Sélectionner un produit" />
              </SelectTrigger>
              <SelectContent>
                {products.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.sku} — {p.name} ({formatQuantity(p.quantity)} {p.unit})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Mode d'ajustement */}
          {type === "ADJUSTMENT" ? (
            <div className="space-y-1.5">
              <Label>Mode d&apos;ajustement</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustmentMode("counted")}
                  className={cn(
                    "rounded-md border px-3 py-1.5 text-xs font-medium",
                    adjustmentMode === "counted"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-input text-muted-foreground hover:bg-accent"
                  )}
                >
                  Nouveau stock réel (inventaire)
                </button>
                <button
                  type="button"
                  onClick={() => setAdjustmentMode("delta")}
                  className={cn(
                    "rounded-md border px-3 py-1.5 text-xs font-medium",
                    adjustmentMode === "delta"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-input text-muted-foreground hover:bg-accent"
                  )}
                >
                  Écart signé (+/-)
                </button>
              </div>
            </div>
          ) : null}

          {/* Quantité */}
          <div className="space-y-1.5">
            <Label htmlFor="movement-qty">
              {type === "ADJUSTMENT" && adjustmentMode === "counted"
                ? "Quantité réelle comptée"
                : type === "ADJUSTMENT"
                  ? "Écart (ex : -2 ou 5)"
                  : "Quantité"}
              {selectedProduct ? ` (${selectedProduct.unit})` : ""}
            </Label>
            <Input
              id="movement-qty"
              type="number"
              step="0.001"
              min={
                type === "ADJUSTMENT" && adjustmentMode === "delta"
                  ? undefined
                  : type === "ADJUSTMENT"
                    ? "0"
                    : "0.001"
              }
              placeholder={
                type === "ADJUSTMENT" && adjustmentMode === "delta"
                  ? "-2 ou 5"
                  : "0"
              }
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              required
            />
          </div>

          {/* Aperçu avant / après */}
          {selectedProduct ? (
            <div className="flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2 text-xs">
              <span className="text-muted-foreground">Impact sur le stock</span>
              <span className="flex items-center gap-2 font-medium tabular-nums">
                <span>
                  {formatQuantity(selectedProduct.quantity)}{" "}
                  {selectedProduct.unit}
                </span>
                {previewStock !== null ? (
                  <>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                    <span
                      className={cn(
                        "font-semibold",
                        previewStock < 0
                          ? "text-destructive"
                          : previewStock <= selectedProduct.alertLevel
                            ? "text-amber-700"
                            : "text-emerald-700"
                      )}
                    >
                      {formatQuantity(previewStock)} {selectedProduct.unit}
                    </span>
                  </>
                ) : null}
              </span>
            </div>
          ) : null}

          {/* Fournisseur pour entrée */}
          {type === "IN" ? (
            <div className="space-y-1.5">
              <Label htmlFor="movement-supplier">Fournisseur (optionnel)</Label>
              <Select value={supplierId} onValueChange={setSupplierId}>
                <SelectTrigger id="movement-supplier">
                  <SelectValue placeholder="Aucun fournisseur" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Aucun fournisseur</SelectItem>
                  {suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {suppliers.length === 0 ? (
                <p className="text-[11px] text-muted-foreground">
                  La gestion des fournisseurs sera disponible à la Phase 3.
                </p>
              ) : null}
            </div>
          ) : null}

          {/* Note */}
          <div className="space-y-1.5">
            <Label htmlFor="movement-note">Motif / Note (optionnel)</Label>
            <Textarea
              id="movement-note"
              rows={2}
              placeholder={
                type === "IN"
                  ? "Ex : Réception bon fournisseur #104"
                  : type === "OUT"
                    ? "Ex : Casse / échantillon client"
                    : "Ex : Inventaire annuel"
              }
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Annuler
            </Button>
            <Button
              type="submit"
              disabled={submitting || products.length === 0}
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : null}
              Enregistrer le mouvement
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
