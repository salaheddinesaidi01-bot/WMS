"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRightLeft,
  Ban,
  CheckCircle2,
  Download,
  Loader2,
  Pencil,
  Trash2,
  Wallet,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  cancelDocument,
  convertBlToInvoice,
  deleteDocumentDraft,
  deletePayment,
  markDocumentPaid,
  validateDocument,
} from "@/lib/actions/documents";
import {
  countsTowardClientDebt,
  DOCUMENT_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  type ClientListItemDTO,
  type DocumentDetailDTO,
} from "@/lib/types/erp";
import type { ProductDTO } from "@/lib/types/stock";
import { formatCurrency, formatDate, formatQuantity } from "@/lib/utils";
import {
  DocumentStatusBadge,
  DocumentTypeBadge,
  PaymentStatusBadge,
} from "./document-badges";
import { DocumentEditor } from "./document-editor";
import { PaymentFormDialog } from "./payment-form-dialog";

interface DocumentDetailViewProps {
  document: DocumentDetailDTO;
  clients: ClientListItemDTO[];
  products: ProductDTO[];
  currency: string;
}

export function DocumentDetailView({
  document: doc,
  clients,
  products,
  currency,
}: DocumentDetailViewProps) {
  const router = useRouter();
  const [editing, setEditing] = React.useState(false);
  const [paymentOpen, setPaymentOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{
    kind: "error" | "success";
    text: string;
  } | null>(null);

  const isConvertedBl = doc.type === "BL" && doc.invoiceId !== null;
  const tracksDebt = countsTowardClientDebt(doc);
  const canPay =
    tracksDebt && doc.status === "VALIDATED" && doc.remainingAmount > 0.009;

  async function runAction(
    key: string,
    fn: () => Promise<{ ok: boolean; error?: string; message?: string; data?: { id?: string } }>,
    redirectOnId?: boolean
  ) {
    setFeedback(null);
    setBusyAction(key);
    try {
      const res = await fn();
      if (!res.ok) {
        setFeedback({ kind: "error", text: res.error ?? "Opération refusée." });
        return;
      }
      if (res.message) {
        setFeedback({ kind: "success", text: res.message });
      }
      if (redirectOnId && res.data?.id) {
        router.push(`/documents/${res.data.id}`);
      }
      router.refresh();
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader
        title={`${DOCUMENT_TYPE_LABELS[doc.type]} ${doc.number}`}
        description={`Émis le ${formatDate(doc.date)} pour ${doc.client.name}`}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/documents">
                <ArrowLeft className="h-4 w-4" />
                Retour
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <a
                href={`/api/documents/${doc.id}/pdf`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Download className="h-4 w-4" />
                Exporter PDF
              </a>
            </Button>
          </>
        }
      />

      <div className="flex-1 space-y-5 p-6">
        {feedback ? (
          <Alert variant={feedback.kind === "error" ? "destructive" : "success"}>
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{feedback.text}</AlertDescription>
          </Alert>
        ) : null}

        {/* Barre d'actions cycle de vie */}
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <DocumentTypeBadge type={doc.type} />
              <DocumentStatusBadge
                status={doc.status}
                convertedInvoiceNumber={doc.invoiceNumber}
              />
              {tracksDebt ? (
                <PaymentStatusBadge status={doc.paymentStatus} />
              ) : null}
              {doc.sourceBlId && doc.sourceBlNumber ? (
                <Link
                  href={`/documents/${doc.sourceBlId}`}
                  className="text-xs text-primary hover:underline"
                >
                  Issue du BL{" "}
                  <span className="font-mono font-semibold">
                    {doc.sourceBlNumber}
                  </span>
                </Link>
              ) : null}
              {doc.invoiceId && doc.invoiceNumber ? (
                <Link
                  href={`/documents/${doc.invoiceId}`}
                  className="text-xs text-primary hover:underline"
                >
                  Facture liée :{" "}
                  <span className="font-mono font-semibold">
                    {doc.invoiceNumber}
                  </span>
                </Link>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {doc.status === "DRAFT" ? (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setEditing((v) => !v)}
                  >
                    <Pencil className="h-4 w-4" />
                    {editing ? "Fermer l'édition" : "Modifier"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-destructive hover:bg-red-50 hover:text-destructive"
                    onClick={() => setDeleteOpen(true)}
                  >
                    <Trash2 className="h-4 w-4" />
                    Supprimer
                  </Button>
                  <Button
                    size="sm"
                    disabled={busyAction === "validate"}
                    onClick={() =>
                      runAction("validate", () => validateDocument(doc.id))
                    }
                  >
                    {busyAction === "validate" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    Valider (déduire le stock)
                  </Button>
                </>
              ) : null}

              {doc.status === "VALIDATED" &&
              doc.type === "BL" &&
              !isConvertedBl ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busyAction === "convert"}
                  onClick={() =>
                    runAction(
                      "convert",
                      () => convertBlToInvoice(doc.id),
                      true
                    )
                  }
                >
                  {busyAction === "convert" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowRightLeft className="h-4 w-4" />
                  )}
                  Convertir en Facture
                </Button>
              ) : null}

              {canPay ? (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPaymentOpen(true)}
                  >
                    <Wallet className="h-4 w-4" />
                    Enregistrer un versement
                  </Button>
                  <Button
                    size="sm"
                    disabled={busyAction === "pay"}
                    onClick={() =>
                      runAction("pay", () => markDocumentPaid(doc.id, "CASH"))
                    }
                  >
                    {busyAction === "pay" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    Marquer comme payé
                  </Button>
                </>
              ) : null}

              {doc.status === "VALIDATED" && !isConvertedBl ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="text-destructive hover:bg-red-50 hover:text-destructive"
                  onClick={() => setCancelOpen(true)}
                >
                  <Ban className="h-4 w-4" />
                  Annuler
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {editing && doc.status === "DRAFT" ? (
          <DocumentEditor
            clients={clients}
            products={products}
            currency={currency}
            defaultVatRate={doc.vatRate}
            existingDocument={doc}
            onCancel={() => setEditing(false)}
            onSaved={() => setEditing(false)}
          />
        ) : (
          <>
            {/* Informations client + totaux */}
            <div className="grid gap-5 lg:grid-cols-12">
              <Card className="lg:col-span-7">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Client</CardTitle>
                </CardHeader>
                <CardContent className="space-y-1 text-sm">
                  <Link
                    href={`/clients/${doc.client.id}`}
                    className="text-base font-semibold text-primary hover:underline"
                  >
                    {doc.client.name}
                  </Link>
                  {doc.client.address ? (
                    <p className="text-muted-foreground">{doc.client.address}</p>
                  ) : null}
                  <p className="text-xs text-muted-foreground">
                    {[doc.client.phone, doc.client.email]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </p>
                  <div className="flex flex-wrap gap-3 pt-2 font-mono text-[11px] text-muted-foreground">
                    {doc.client.rc ? <span>RC : {doc.client.rc}</span> : null}
                    {doc.client.nif ? <span>NIF : {doc.client.nif}</span> : null}
                    {doc.client.nis ? <span>NIS : {doc.client.nis}</span> : null}
                    {doc.client.ai ? <span>AI : {doc.client.ai}</span> : null}
                  </div>
                </CardContent>
              </Card>

              <Card className="lg:col-span-5">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Montants</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Total HT</span>
                    <span className="tabular-nums">
                      {formatCurrency(doc.subtotalHT, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">
                      TVA ({doc.vatRate} %)
                    </span>
                    <span className="tabular-nums">
                      {formatCurrency(doc.vatAmount, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t pt-2 font-semibold">
                    <span>Total TTC</span>
                    <span className="tabular-nums">
                      {formatCurrency(doc.totalTTC, currency)}
                    </span>
                  </div>
                  {tracksDebt ? (
                    <>
                      <div className="flex justify-between text-emerald-700">
                        <span>Déjà réglé</span>
                        <span className="tabular-nums font-medium">
                          {formatCurrency(doc.amountPaid, currency)}
                        </span>
                      </div>
                      <div className="flex justify-between border-t pt-2 font-semibold">
                        <span>Reste à payer</span>
                        <span
                          className={`tabular-nums ${
                            doc.remainingAmount > 0.009
                              ? "text-red-700"
                              : "text-emerald-700"
                          }`}
                        >
                          {formatCurrency(doc.remainingAmount, currency)}
                        </span>
                      </div>
                    </>
                  ) : null}
                </CardContent>
              </Card>
            </div>

            {/* Lignes */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Détail des articles</CardTitle>
                <CardDescription>
                  Stock déduit :{" "}
                  <strong>{doc.stockDeducted ? "Oui" : "Non"}</strong>
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>SKU</TableHead>
                      <TableHead>Désignation</TableHead>
                      <TableHead className="text-right">Quantité</TableHead>
                      <TableHead className="text-right">P.U. HT</TableHead>
                      <TableHead className="text-right">Total HT</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {doc.items.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {item.productSku}
                        </TableCell>
                        <TableCell className="font-medium">
                          {item.designation}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums">
                          {formatQuantity(item.quantity)} {item.productUnit}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums text-muted-foreground">
                          {formatCurrency(item.unitPrice, currency)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right font-medium tabular-nums">
                          {formatCurrency(item.totalLine, currency)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            {doc.notes ? (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Notes</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="whitespace-pre-line text-sm text-muted-foreground">
                    {doc.notes}
                  </p>
                </CardContent>
              </Card>
            ) : null}

            {/* Règlements */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Wallet className="h-4 w-4 text-emerald-600" />
                  Règlements enregistrés ({doc.payments.length})
                </CardTitle>
                {isConvertedBl ? (
                  <CardDescription>
                    Les règlements de ce BL ont été transférés vers la facture{" "}
                    <Link
                      href={`/documents/${doc.invoiceId}`}
                      className="font-mono font-semibold text-primary underline"
                    >
                      {doc.invoiceNumber}
                    </Link>
                    .
                  </CardDescription>
                ) : null}
              </CardHeader>
              <CardContent className="p-0">
                {doc.payments.length === 0 ? (
                  <p className="px-6 py-8 text-center text-sm text-muted-foreground">
                    Aucun règlement enregistré pour ce document.
                  </p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Mode</TableHead>
                        <TableHead>Note</TableHead>
                        <TableHead className="text-right">Montant</TableHead>
                        <TableHead className="w-[60px]" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {doc.payments.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                            {formatDate(p.date)}
                          </TableCell>
                          <TableCell className="text-xs">
                            {PAYMENT_METHOD_LABELS[p.method]}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {p.note || "—"}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums text-emerald-700">
                            {formatCurrency(p.amount, currency)}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive hover:bg-red-50"
                              title="Supprimer ce règlement"
                              disabled={busyAction === p.id}
                              onClick={() =>
                                runAction(p.id, () => deletePayment(p.id))
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>

      <PaymentFormDialog
        open={paymentOpen}
        onOpenChange={setPaymentOpen}
        documentId={doc.id}
        documentNumber={doc.number}
        remainingAmount={doc.remainingAmount}
        currency={currency}
      />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Supprimer ce brouillon ?"
        description={`Le brouillon ${doc.number} sera définitivement supprimé. Aucun impact sur le stock.`}
        onConfirm={async () => {
          const res = await deleteDocumentDraft(doc.id);
          if (res.ok) {
            router.push("/documents");
            router.refresh();
          }
          return res;
        }}
      />

      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Annuler ce document ?"
        description={
          doc.stockDeducted
            ? `Le document ${doc.number} sera annulé et des mouvements inverses (IN) réintégreront automatiquement les quantités en stock.`
            : `Le document ${doc.number} sera marqué comme annulé.`
        }
        confirmLabel="Confirmer l'annulation"
        onConfirm={async () => {
          const res = await cancelDocument(doc.id);
          if (res.ok) router.refresh();
          return res;
        }}
      />
    </div>
  );
}
