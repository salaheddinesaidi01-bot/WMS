import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText, Plus, Wallet } from "lucide-react";
import { getClientDetail } from "@/lib/queries/parties";
import { getShellData } from "@/lib/queries/shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DocumentStatusBadge,
  DocumentTypeBadge,
  PaymentStatusBadge,
} from "@/components/documents/document-badges";
import {
  PAYMENT_METHOD_LABELS,
  countsTowardClientDebt,
} from "@/lib/types/erp";
import { formatCurrency, formatDate } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Fiche client",
};

export const dynamic = "force-dynamic";

export default async function ClientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [client, shell] = await Promise.all([
    getClientDetail(id),
    getShellData(),
  ]);

  if (!client) notFound();

  const totalPaid = client.payments.reduce((sum, p) => sum + p.amount, 0);

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader
        title={client.name}
        description="Fiche client, coordonnées fiscales, créances en cours et historique"
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/clients">
                <ArrowLeft className="h-4 w-4" />
                Retour
              </Link>
            </Button>
            <Button asChild>
              <Link href={`/documents/nouveau?clientId=${client.id}&type=BL`}>
                <Plus className="h-4 w-4" />
                Nouveau BL / Facture
              </Link>
            </Button>
          </>
        }
      />

      <div className="flex-1 space-y-6 p-6">
        {/* Résumé financier */}
        <section className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardContent className="p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Total facturé (validé)
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums">
                {formatCurrency(client.totalBilled, shell.currency)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {client.documentCount} document(s) au total
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Total encaissé
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-emerald-700">
                {formatCurrency(totalPaid, shell.currency)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {client.payments.length} règlement(s)
              </p>
            </CardContent>
          </Card>

          <Card className={client.totalDebt > 0.009 ? "border-red-200 bg-red-50/40" : ""}>
            <CardContent className="p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Dettes en cours (reste à payer)
              </p>
              <p
                className={`mt-1 text-xl font-semibold tabular-nums ${
                  client.totalDebt > 0.009
                    ? "text-red-700"
                    : "text-emerald-700"
                }`}
              >
                {formatCurrency(client.totalDebt, shell.currency)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {client.unpaidDocumentCount} document(s) non soldé(s)
              </p>
            </CardContent>
          </Card>
        </section>

        {/* Coordonnées & fiscalité */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Coordonnées & fiscalité</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-xs text-muted-foreground">Téléphone</p>
              <p className="font-medium">{client.phone || "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Email</p>
              <p className="font-medium">{client.email || "—"}</p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs text-muted-foreground">Adresse</p>
              <p className="font-medium">{client.address || "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">RC</p>
              <p className="font-mono text-xs">{client.rc || "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">NIF</p>
              <p className="font-mono text-xs">{client.nif || "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">NIS</p>
              <p className="font-mono text-xs">{client.nis || "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">AI</p>
              <p className="font-mono text-xs">{client.ai || "—"}</p>
            </div>
          </CardContent>
        </Card>

        {/* Historique des documents */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="h-4 w-4 text-primary" />
              Historique des BL & Factures
            </CardTitle>
            <CardDescription>
              Les BL convertis en facture ne sont pas comptés deux fois dans la
              dette.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {client.documents.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-muted-foreground">
                Aucun document pour ce client.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Numéro</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead>Paiement</TableHead>
                    <TableHead className="text-right">Total TTC</TableHead>
                    <TableHead className="text-right">Reste à payer</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {client.documents.map((doc) => {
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
                        </TableCell>
                        <TableCell>
                          <DocumentTypeBadge type={doc.type} />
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
                            <span className="text-xs text-muted-foreground">
                              —
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums">
                          {formatCurrency(doc.totalTTC, shell.currency)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums">
                          {activeDebt && doc.remainingAmount > 0.009 ? (
                            <span className="font-semibold text-red-700">
                              {formatCurrency(doc.remainingAmount, shell.currency)}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              —
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Historique des versements */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Wallet className="h-4 w-4 text-emerald-600" />
              Historique des versements
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {client.payments.length === 0 ? (
              <p className="px-6 py-8 text-center text-sm text-muted-foreground">
                Aucun versement enregistré.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Document</TableHead>
                    <TableHead>Mode</TableHead>
                    <TableHead>Note</TableHead>
                    <TableHead className="text-right">Montant</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {client.payments.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                        {formatDate(p.date)}
                      </TableCell>
                      <TableCell>
                        <Link
                          href={`/documents/${p.documentId}`}
                          className="font-mono text-xs font-medium text-primary hover:underline"
                        >
                          {p.documentNumber}
                        </Link>
                      </TableCell>
                      <TableCell className="text-xs">
                        {PAYMENT_METHOD_LABELS[p.method]}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {p.note || "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums text-emerald-700">
                        {formatCurrency(p.amount, shell.currency)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
