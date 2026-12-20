"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";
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
import { recordPayment } from "@/lib/actions/documents";
import { PAYMENT_METHOD_LABELS } from "@/lib/types/erp";
import { formatCurrency } from "@/lib/utils";

interface PaymentFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  documentId: string;
  documentNumber: string;
  remainingAmount: number;
  currency: string;
}

export function PaymentFormDialog({
  open,
  onOpenChange,
  documentId,
  documentNumber,
  remainingAmount,
  currency,
}: PaymentFormDialogProps) {
  const router = useRouter();
  const [amount, setAmount] = React.useState("");
  const [method, setMethod] = React.useState<"CASH" | "CHECK" | "TRANSFER" | "OTHER">("CASH");
  const [date, setDate] = React.useState("");
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setAmount(remainingAmount.toFixed(2));
      setMethod("CASH");
      setDate(new Date().toISOString().slice(0, 10));
      setNote("");
      setError(null);
    }
  }, [open, remainingAmount]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await recordPayment({
        documentId,
        amount: Number(amount),
        method,
        date,
        note,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      onOpenChange(false);
      router.refresh();
    } catch {
      setError("Erreur lors de l'enregistrement du versement.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Enregistrer un versement</DialogTitle>
          <DialogDescription>
            Document <span className="font-mono font-medium">{documentNumber}</span>{" "}
            — Reste à payer :{" "}
            <strong className="tabular-nums text-foreground">
              {formatCurrency(remainingAmount, currency)}
            </strong>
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
              <Label htmlFor="pay-amount">Montant ({currency}) *</Label>
              <Input
                id="pay-amount"
                type="number"
                step="0.01"
                min="0.01"
                max={remainingAmount}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pay-date">Date *</Label>
              <Input
                id="pay-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pay-method">Mode de règlement</Label>
            <Select
              value={method}
              onValueChange={(v) =>
                setMethod(v as "CASH" | "CHECK" | "TRANSFER" | "OTHER")
              }
            >
              <SelectTrigger id="pay-method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(
                  Object.keys(PAYMENT_METHOD_LABELS) as Array<
                    keyof typeof PAYMENT_METHOD_LABELS
                  >
                ).map((key) => (
                  <SelectItem key={key} value={key}>
                    {PAYMENT_METHOD_LABELS[key]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="pay-note">Note / Référence (optionnel)</Label>
            <Textarea
              id="pay-note"
              rows={2}
              placeholder="Ex : Chèque n° 458921, virement BNA…"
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
            <Button type="submit" disabled={submitting}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Enregistrer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
