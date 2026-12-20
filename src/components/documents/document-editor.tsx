"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { DocumentType } from "@prisma/client";
import { AlertCircle, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  createDocumentDraft,
  updateDocumentDraft,
} from "@/lib/actions/documents";
import type { ProductDTO } from "@/lib/types/stock";
import type { ClientListItemDTO, DocumentDetailDTO } from "@/lib/types/erp";
import { cn, formatCurrency, formatQuantity } from "@/lib/utils";

interface EditorLine {
  key: string;
  productId: string;
  designation: string;
  quantity: string;
  unitPrice: string;
}

interface DocumentEditorProps {
  clients: ClientListItemDTO[];
  products: ProductDTO[];
  currency: string;
  defaultVatRate: number;
  initialType?: DocumentType;
  initialClientId?: string;
  existingDocument?: DocumentDetailDTO;
  onCancel?: () => void;
  onSaved?: (documentId: string) => void;
}

function makeEmptyLine(): EditorLine {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    productId: "",
    designation: "",
    quantity: "1",
    unitPrice: "0",
  };
}

export function DocumentEditor({
  clients,
  products,
  currency,
  defaultVatRate,
  initialType = "BL",
  initialClientId,
  existingDocument,
  onCancel,
  onSaved,
}: DocumentEditorProps) {
  const router = useRouter();
  const isEditing = Boolean(existingDocument);

  const [type, setType] = React.useState<DocumentType>(
    existingDocument?.type ?? initialType
  );
  const [clientId, setClientId] = React.useState(
    existingDocument?.clientId ?? initialClientId ?? clients[0]?.id ?? ""
  );
  const [date, setDate] = React.useState(
    existingDocument
      ? existingDocument.date.slice(0, 10)
      : new Date().toISOString().slice(0, 10)
  );
  const [vatRate, setVatRate] = React.useState(
    String(existingDocument?.vatRate ?? defaultVatRate)
  );
  const [notes, setNotes] = React.useState(existingDocument?.notes ?? "");
  const [lines, setLines] = React.useState<EditorLine[]>(() => {
    if (existingDocument && existingDocument.items.length > 0) {
      return existingDocument.items.map((item) => ({
        key: item.id,
        productId: item.productId,
        designation: item.designation,
        quantity: String(item.quantity),
        unitPrice: String(item.unitPrice),
      }));
    }
    return [makeEmptyLine()];
  });
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const productMap = React.useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  function handleSelectProduct(lineKey: string, newProductId: string) {
    const product = productMap.get(newProductId);
    setLines((prev) =>
      prev.map((line) =>
        line.key === lineKey
          ? {
              ...line,
              productId: newProductId,
              designation: product ? product.name : line.designation,
              unitPrice: product ? String(product.salePrice) : line.unitPrice,
            }
          : line
      )
    );
  }

  function updateLine(lineKey: string, field: keyof EditorLine, value: string) {
    setLines((prev) =>
      prev.map((line) =>
        line.key === lineKey ? { ...line, [field]: value } : line
      )
    );
  }

  const totals = React.useMemo(() => {
    let ht = 0;
    for (const line of lines) {
      const q = Number(line.quantity);
      const p = Number(line.unitPrice);
      if (Number.isFinite(q) && Number.isFinite(p) && q > 0 && p >= 0) {
        ht += q * p;
      }
    }
    const rate = Number(vatRate);
    const validRate = Number.isFinite(rate) && rate >= 0 ? rate : 0;
    const vat = (ht * validRate) / 100;
    return {
      ht,
      vat,
      ttc: ht + vat,
      rate: validRate,
    };
  }, [lines, vatRate]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (!clientId) {
      setError("Veuillez sélectionner un client.");
      return;
    }

    const payload = {
      type,
      clientId,
      date,
      vatRate: Number(vatRate),
      notes,
      items: lines.map((line) => ({
        productId: line.productId,
        designation: line.designation,
        quantity: Number(line.quantity),
        unitPrice: Number(line.unitPrice),
      })),
    };

    setSubmitting(true);
    try {
      if (existingDocument) {
        const res = await updateDocumentDraft(existingDocument.id, payload);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        router.refresh();
        onSaved?.(existingDocument.id);
      } else {
        const res = await createDocumentDraft(payload);
        if (!res.ok) {
          setError(res.error);
          return;
        }
        if (onSaved && res.data) {
          onSaved(res.data.id);
        } else if (res.data) {
          router.push(`/documents/${res.data.id}`);
        }
        router.refresh();
      }
    } catch {
      setError("Erreur lors de l'enregistrement du document.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {error ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Informations générales</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label>Type de document</Label>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { value: "BL", label: "Bon de livraison" },
                  { value: "INVOICE", label: "Facture" },
                ] as const
              ).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  disabled={isEditing}
                  onClick={() => setType(option.value)}
                  className={cn(
                    "rounded-md border px-2 py-2 text-xs font-semibold transition-colors disabled:opacity-60",
                    type === option.value
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-input text-muted-foreground hover:bg-accent"
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="doc-client">Client *</Label>
            <Select
              value={clientId}
              onValueChange={setClientId}
              disabled={clients.length === 0}
            >
              <SelectTrigger id="doc-client">
                <SelectValue placeholder="Sélectionner un client" />
              </SelectTrigger>
              <SelectContent>
                {clients.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="doc-date">Date *</Label>
            <Input
              id="doc-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="doc-vat">TVA (%)</Label>
            <Input
              id="doc-vat"
              type="number"
              step="0.01"
              min="0"
              max="100"
              value={vatRate}
              onChange={(e) => setVatRate(e.target.value)}
              required
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
          <CardTitle className="text-base">Lignes articles</CardTitle>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setLines((prev) => [...prev, makeEmptyLine()])}
            disabled={products.length === 0}
          >
            <Plus className="h-4 w-4" />
            Ajouter une ligne
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[260px]">Produit</TableHead>
                <TableHead>Désignation</TableHead>
                <TableHead className="w-[120px] text-right">Qté</TableHead>
                <TableHead className="w-[140px] text-right">P.U. HT</TableHead>
                <TableHead className="w-[140px] text-right">Total HT</TableHead>
                <TableHead className="w-[50px]" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((line) => {
                const product = productMap.get(line.productId);
                const qty = Number(line.quantity);
                const price = Number(line.unitPrice);
                const lineTotal =
                  Number.isFinite(qty) && Number.isFinite(price)
                    ? qty * price
                    : 0;

                return (
                  <TableRow key={line.key}>
                    <TableCell>
                      <Select
                        value={line.productId}
                        onValueChange={(v) => handleSelectProduct(line.key, v)}
                      >
                        <SelectTrigger className="h-9">
                          <SelectValue placeholder="Choisir un article…" />
                        </SelectTrigger>
                        <SelectContent>
                          {products.map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.sku} — {p.name} ({formatQuantity(p.quantity)}{" "}
                              {p.unit})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {product ? (
                        <p
                          className={cn(
                            "mt-1 text-[11px] tabular-nums",
                            qty > product.quantity
                              ? "text-destructive font-medium"
                              : "text-muted-foreground"
                          )}
                        >
                          Stock dispo : {formatQuantity(product.quantity)}{" "}
                          {product.unit}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <Input
                        value={line.designation}
                        onChange={(e) =>
                          updateLine(line.key, "designation", e.target.value)
                        }
                        placeholder="Désignation sur le document"
                        required
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        step="0.001"
                        min="0.001"
                        className="text-right tabular-nums"
                        value={line.quantity}
                        onChange={(e) =>
                          updateLine(line.key, "quantity", e.target.value)
                        }
                        required
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        className="text-right tabular-nums"
                        value={line.unitPrice}
                        onChange={(e) =>
                          updateLine(line.key, "unitPrice", e.target.value)
                        }
                        required
                      />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right font-medium tabular-nums">
                      {formatCurrency(lineTotal, currency)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:bg-red-50"
                        disabled={lines.length === 1}
                        onClick={() =>
                          setLines((prev) =>
                            prev.filter((l) => l.key !== line.key)
                          )
                        }
                        title="Retirer la ligne"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Notes / Conditions</CardTitle>
          </CardHeader>
          <CardContent>
            <Textarea
              rows={4}
              placeholder="Observations, modalités de livraison ou de paiement…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Récapitulatif</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Total HT</span>
              <span className="font-medium tabular-nums">
                {formatCurrency(totals.ht, currency)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                TVA ({totals.rate} %)
              </span>
              <span className="tabular-nums">
                {formatCurrency(totals.vat, currency)}
              </span>
            </div>
            <div className="flex justify-between border-t pt-2 text-base font-semibold">
              <span>Total TTC</span>
              <span className="tabular-nums text-primary">
                {formatCurrency(totals.ttc, currency)}
              </span>
            </div>
            <p className="pt-1 text-[11px] text-muted-foreground">
              Le document est enregistré en <strong>brouillon</strong> : aucun
              impact sur le stock avant validation.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex items-center justify-end gap-2">
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel}>
            Annuler
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            onClick={() => router.push("/documents")}
          >
            Annuler
          </Button>
        )}
        <Button
          type="submit"
          disabled={submitting || clients.length === 0 || products.length === 0}
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          {isEditing
            ? "Enregistrer les modifications"
            : "Enregistrer en brouillon"}
        </Button>
      </div>
    </form>
  );
}
