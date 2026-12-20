import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getClients } from "@/lib/queries/parties";
import { getProducts } from "@/lib/queries/stock";
import { getShellData } from "@/lib/queries/shell";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DocumentEditor } from "@/components/documents/document-editor";

export const metadata: Metadata = {
  title: "Nouveau document",
};

export const dynamic = "force-dynamic";

export default async function NewDocumentPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; clientId?: string }>;
}) {
  const params = await searchParams;
  const [clients, products, shell] = await Promise.all([
    getClients(),
    getProducts(),
    getShellData(),
  ]);

  const initialType = params.type === "INVOICE" ? "INVOICE" : "BL";

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader
        title={
          initialType === "INVOICE"
            ? "Nouvelle Facture"
            : "Nouveau Bon de Livraison"
        }
        description="Création en brouillon — le stock n'est déduit qu'à la validation."
        actions={
          <Button variant="outline" asChild>
            <Link href="/documents">
              <ArrowLeft className="h-4 w-4" />
              Retour
            </Link>
          </Button>
        }
      />
      <div className="flex-1 space-y-4 p-6">
        {clients.length === 0 ? (
          <Alert variant="warning">
            <AlertDescription>
              Aucun client n&apos;est encore enregistré.{" "}
              <Link href="/clients" className="font-semibold underline">
                Créez d&apos;abord un client
              </Link>
              .
            </AlertDescription>
          </Alert>
        ) : null}
        {products.length === 0 ? (
          <Alert variant="warning">
            <AlertDescription>
              Aucun produit n&apos;est encore référencé.{" "}
              <Link href="/produits" className="font-semibold underline">
                Créez d&apos;abord un produit
              </Link>
              .
            </AlertDescription>
          </Alert>
        ) : null}
        <DocumentEditor
          clients={clients}
          products={products}
          currency={shell.currency}
          defaultVatRate={shell.defaultVatRate}
          initialType={initialType}
          initialClientId={params.clientId}
        />
      </div>
    </div>
  );
}
