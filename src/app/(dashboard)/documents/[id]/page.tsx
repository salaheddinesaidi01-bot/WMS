import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDocumentDetail } from "@/lib/queries/documents";
import { getClients } from "@/lib/queries/parties";
import { getProducts } from "@/lib/queries/stock";
import { getShellData } from "@/lib/queries/shell";
import { DocumentDetailView } from "@/components/documents/document-detail-view";

export const metadata: Metadata = {
  title: "Détail document",
};

export const dynamic = "force-dynamic";

export default async function DocumentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [doc, clients, products, shell] = await Promise.all([
    getDocumentDetail(id),
    getClients(),
    getProducts(),
    getShellData(),
  ]);

  if (!doc) notFound();

  return (
    <DocumentDetailView
      document={doc}
      clients={clients}
      products={products}
      currency={shell.currency}
    />
  );
}
