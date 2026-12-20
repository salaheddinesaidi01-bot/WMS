"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Info, Loader2 } from "lucide-react";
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
import { createProduct, updateProduct } from "@/lib/actions/catalog";
import {
  COMMON_UNITS,
  type CategoryDTO,
  type ProductDTO,
} from "@/lib/types/stock";
import { formatQuantity } from "@/lib/utils";

interface ProductFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: CategoryDTO[];
  product?: ProductDTO | null;
  currency: string;
}

export function ProductFormDialog({
  open,
  onOpenChange,
  categories,
  product,
  currency,
}: ProductFormDialogProps) {
  const router = useRouter();
  const isEditing = Boolean(product);

  const [sku, setSku] = React.useState("");
  const [name, setName] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("none");
  const [unit, setUnit] = React.useState("pièce");
  const [purchasePrice, setPurchasePrice] = React.useState("0");
  const [salePrice, setSalePrice] = React.useState("0");
  const [alertLevel, setAlertLevel] = React.useState("5");
  const [initialQuantity, setInitialQuantity] = React.useState("0");
  const [description, setDescription] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      if (product) {
        setSku(product.sku);
        setName(product.name);
        setCategoryId(product.categoryId ?? "none");
        setUnit(product.unit);
        setPurchasePrice(String(product.purchasePrice));
        setSalePrice(String(product.salePrice));
        setAlertLevel(String(product.alertLevel));
        setInitialQuantity("0");
        setDescription(product.description ?? "");
      } else {
        setSku("");
        setName("");
        setCategoryId("none");
        setUnit("pièce");
        setPurchasePrice("0");
        setSalePrice("0");
        setAlertLevel("5");
        setInitialQuantity("0");
        setDescription("");
      }
      setError(null);
    }
  }, [open, product]);

  const parsedPurchase = Number(purchasePrice);
  const parsedSale = Number(salePrice);
  const marginPct =
    Number.isFinite(parsedPurchase) &&
    Number.isFinite(parsedSale) &&
    parsedPurchase > 0
      ? (((parsedSale - parsedPurchase) / parsedPurchase) * 100).toFixed(1)
      : null;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const payload = {
        sku,
        name,
        categoryId: categoryId === "none" ? "" : categoryId,
        unit,
        purchasePrice,
        salePrice,
        alertLevel,
        description,
        ...(isEditing ? {} : { initialQuantity }),
      };

      const res = product
        ? await updateProduct(product.id, payload)
        : await createProduct(payload);

      if (!res.ok) {
        setError(res.error);
        return;
      }

      onOpenChange(false);
      router.refresh();
    } catch {
      setError("Erreur lors de l'enregistrement du produit.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? "Modifier le produit" : "Nouveau produit"}
          </DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Mettez à jour la fiche article. Le stock se modifie exclusivement via un mouvement."
              : "Renseignez les informations de l'article. Un stock initial crée automatiquement un mouvement d'entrée."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error ? (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="prod-sku">Référence (SKU) *</Label>
              <Input
                id="prod-sku"
                placeholder="Ex : ART-001"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                required
                className="uppercase"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prod-category">Catégorie</Label>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger id="prod-category">
                  <SelectValue placeholder="Sans catégorie" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sans catégorie</SelectItem>
                  {categories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-name">Désignation / Nom *</Label>
            <Input
              id="prod-name"
              placeholder="Ex : Perceuse à percussion 750W"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="prod-purchase">Prix d&apos;achat ({currency})</Label>
              <Input
                id="prod-purchase"
                type="number"
                step="0.01"
                min="0"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prod-sale">Prix de vente ({currency})</Label>
              <Input
                id="prod-sale"
                type="number"
                step="0.01"
                min="0"
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value)}
                required
              />
              {marginPct !== null ? (
                <p
                  className={
                    Number(marginPct) < 0
                      ? "text-[11px] font-medium text-destructive tabular-nums"
                      : "text-[11px] text-muted-foreground tabular-nums"
                  }
                >
                  {Number(marginPct) < 0
                    ? `Attention : marge négative (${marginPct} %)`
                    : `Marge : ${marginPct} %`}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="prod-unit">Unité *</Label>
              <Input
                id="prod-unit"
                list="common-units"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                required
              />
              <datalist id="common-units">
                {COMMON_UNITS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="prod-alert">Seuil d&apos;alerte *</Label>
              <Input
                id="prod-alert"
                type="number"
                step="0.001"
                min="0"
                value={alertLevel}
                onChange={(e) => setAlertLevel(e.target.value)}
                required
              />
            </div>

            {isEditing && product ? (
              <div className="space-y-1.5">
                <Label>Stock actuel (lecture seule)</Label>
                <div className="flex h-9 items-center gap-2 rounded-md border bg-muted/40 px-3 text-sm font-medium tabular-nums">
                  <span>
                    {formatQuantity(product.quantity)} {product.unit}
                  </span>
                </div>
                <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  <Info className="h-3 w-3 shrink-0" />
                  Utilisez le bouton « Mouvement » pour ajuster.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="prod-init-qty">Stock initial</Label>
                <Input
                  id="prod-init-qty"
                  type="number"
                  step="0.001"
                  min="0"
                  value={initialQuantity}
                  onChange={(e) => setInitialQuantity(e.target.value)}
                />
                <p className="text-[11px] text-muted-foreground">
                  Génère un mouvement d&apos;entrée (IN) si &gt; 0.
                </p>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-desc">Description (optionnel)</Label>
            <Textarea
              id="prod-desc"
              rows={2}
              placeholder="Caractéristiques, marque, emplacement dépôt…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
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
            <Button type="submit" disabled={submitting}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {isEditing ? "Enregistrer" : "Créer le produit"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
