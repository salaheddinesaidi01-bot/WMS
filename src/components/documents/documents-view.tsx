"use client";

import * as React from "react";
import Link from "next/link";
import type { DocumentStatus, DocumentType, PaymentStatus } from "@prisma/client";
import { Download, Eye, FileText, Plus, RotateCcw, Search } from "lucide-react";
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
import {
  countsTowardClientDebt,
  DOCUMENT_STATUS_LABELS,
  DOCUMENT_TYPE_LABELS,
  PAYMENT_STATUS_LABELS,
  type DocumentListItemDTO,
} from "@/lib/types/erp";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  DocumentStatusBadge,
  DocumentTypeBadge,
  PaymentStatusBadge,
} from "./document-badges";

interface DocumentsViewProps {
  documents: DocumentListItemDTO[];
  currency: string;
}

export function DocumentsView({ documents, currency }: DocumentsViewProps) {
  const [search, setSearch] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState<DocumentType | "all">("all");
  const [statusFilter, setStatusFilter] = React.useState<DocumentStatus | "all">(
    "all"
  );
  const [paymentFilter, setPaymentFilter] = React.useState<PaymentStatus | "all">(
    "all"
  );

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((doc) => {
      if (typeFilter !== "all" && doc.type !== typeFilter) return false;
      if (statusFilter !== "all" && doc.status !== statusFilter) return false;
      if (paymentFilter !== "all") {
        if (!countsTowardClientDebt(doc)) return false;
        if (doc.paymentStatus !== paymentFilter) return false;
      }
      if (q) {
        const hay = [
          doc.number,
          doc.clientName,
          doc.sourceBlNumber ?? "",
          doc.invoiceNumber ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [documents, search, typeFilter, statusFilter, paymentFilter]);

  const hasActiveFilters =
    search.trim() !== "" ||
    typeFilter !== "all" ||
    statusFilter !== "all" ||
    paymentFilter !== "all";

  const summary = React.useMemo(() => {
    let drafts = 0;
    let unpaidCount = 0;
    let remainingTotal = 0;
    for (const doc of filtered) {
      if (doc.status === "DRAFT") drafts += 1;
      if (countsTowardClientDebt(doc) && doc.remainingAmount > 0.009) {
        unpaidCount += 1;
        remainingTotal += doc.remainingAmount;
      }
    }
    return { drafts, unpaidCount, remainingTotal };
  }, [filtered]);

  function handleExportCsv() {
    downloadCsv(
      `documents-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Numéro",
        "Type",
        "Client",
        "Date",
        "Statut",
        "Paiement",
        `Total HT (${currency})`,
        `TVA (%)`,
        `Total TTC (${currency})`,
        `Payé (${currency})`,
        `Reste (${currency})`,
      ],
      filtered.map((d) => [
        d.number,
        DOCUMENT_TYPE_LABELS[d.type],
        d.clientName,
        formatDate(d.date),
        DOCUMENT_STATUS_LABELS[d.status],
        countsTowardClientDebt(d) ? PAYMENT_STATUS_LABELS[d.paymentStatus] : "—",
        d.subtotalHT.toFixed(2),
        d.vatRate,
        d.totalTTC.toFixed(2),
        d.amountPaid.toFixed(2),
        countsTowardClientDebt(d) ? d.remainingAmount.toFixed(2) : "0.00",
      ])
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader
        title="Bons de Livraison & Factures"
        description={`${documents.length} document(s) enregistré(s)`}
        actions={
          <>
            <Button
              variant="outline"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
            >
              <Download className="h-4 w-4" />
              CSV
            </Button>
            <Button variant="outline" asChild>
              <Link href="/documents/nouveau?type=BL">
                <Plus className="h-4 w-4" />
                Nouveau BL
              </Link>
            </Button>
            <Button asChild>
              <Link href="/documents/nouveau?type=INVOICE">
                <Plus className="h-4 w-4" />
                Nouvelle Facture
              </Link>
            </Button>
          </>
        }
      />

      <div className="flex-1 space-y-4 p-6">
        <section className="grid gap-3 sm:grid-cols-3">
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Brouillons
              </p>
              <p className="mt-0.5 text-xl font-semibold tabular-nums">
                {summary.drafts}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Documents non soldés
              </p>
              <p className="mt-0.5 text-xl font-semibold tabular-nums text-amber-700">
                {summary.unpaidCount}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Reste total à encaisser
              </p>
              <p className="mt-0.5 text-xl font-semibold tabular-nums text-red-700">
                {formatCurrency(summary.remainingTotal, currency)}
              </p>
            </CardContent>
          </Card>
        </section>

        <Card>
          <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 lg:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Rechercher par numéro ou client…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Select
                value={typeFilter}
                onValueChange={(v) => setTypeFilter(v as DocumentType | "all")}
              >
                <SelectTrigger className="w-full sm:w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous types</SelectItem>
                  <SelectItem value="BL">Bons de livraison</SelectItem>
                  <SelectItem value="INVOICE">Factures</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={statusFilter}
                onValueChange={(v) =>
                  setStatusFilter(v as DocumentStatus | "all")
                }
              >
                <SelectTrigger className="w-full sm:w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous statuts</SelectItem>
                  <SelectItem value="DRAFT">Brouillon</SelectItem>
                  <SelectItem value="VALIDATED">Validé</SelectItem>
                  <SelectItem value="CANCELLED">Annulé</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={paymentFilter}
                onValueChange={(v) =>
                  setPaymentFilter(v as PaymentStatus | "all")
                }
              >
                <SelectTrigger className="w-full sm:w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Paiement : tous</SelectItem>
                  <SelectItem value="UNPAID">Impayé</SelectItem>
                  <SelectItem value="PARTIAL">Partiel</SelectItem>
                  <SelectItem value="PAID">Payé</SelectItem>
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
                    setStatusFilter("all");
                    setPaymentFilter("all");
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Réinitialiser
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Card>
          {filtered.length === 0 ? (
            <CardContent className="flex flex-col items-center justify-center py-14 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <FileText className="h-6 w-6" />
              </div>
              <p className="text-sm font-medium text-foreground">
                {documents.length === 0
                  ? "Aucun document créé pour le moment"
                  : "Aucun document ne correspond aux filtres"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Créez un bon de livraison ou une facture depuis les boutons
                ci-dessus.
              </p>
            </CardContent>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Numéro</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Client</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead>Règlement</TableHead>
                  <TableHead className="text-right">Total TTC</TableHead>
                  <TableHead className="text-right">Reste</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((doc) => {
                  const activeDebt = countsTowardClientDebt(doc);
                  return (
                    <TableRow key={doc.id}>
                      <TableCell>
                        <Link
                          href={`/documents/${doc.id}`}
                          className="font-mono text-xs font-semibold text-primary hover:underline"
                        >
                          {doc.number}
                        </Link>
                        {doc.sourceBlNumber ? (
                          <div className="font-mono text-[10px] text-muted-foreground">
                            ← {doc.sourceBlNumber}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <DocumentTypeBadge type={doc.type} />
                      </TableCell>
                      <TableCell>
                        <Link
                          href={`/clients/${doc.clientId}`}
                          className="font-medium text-foreground hover:text-primary hover:underline"
                        >
                          {doc.clientName}
                        </Link>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                        {formatDate(doc.date)}
                      </TableCell>
                      <TableCell>
                        <DocumentStatusBadge
                          status={doc.status}
                          convertedInvoiceNumber={doc.invoiceNumber}
                        />
                      </TableCell>
                      <TableCell>
                        {activeDebt ? (
                          <PaymentStatusBadge status={doc.paymentStatus} />
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right font-medium tabular-nums">
                        {formatCurrency(doc.totalTTC, currency)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">
                        {activeDebt && doc.remainingAmount > 0.009 ? (
                          <span className="font-semibold text-red-700">
                            {formatCurrency(doc.remainingAmount, currency)}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-primary"
                            title="Ouvrir le document"
                            asChild
                          >
                            <Link href={`/documents/${doc.id}`}>
                              <Eye className="h-4 w-4" />
                            </Link>
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            title="Télécharger PDF"
                            asChild
                          >
                            <a
                              href={`/api/documents/${doc.id}/pdf`}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <Download className="h-4 w-4" />
                            </a>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>
    </div>
  );
}
