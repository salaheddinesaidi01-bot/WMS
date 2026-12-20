import type { Metadata } from "next";
import { getDocuments } from "@/lib/queries/documents";
import { getShellData } from "@/lib/queries/shell";
import { DocumentsView } from "@/components/documents/documents-view";

export const metadata: Metadata = {
  title: "BL & Factures",
};

export const dynamic = "force-dynamic";

export default async function DocumentsPage() {
  const [documents, shell] = await Promise.all([
    getDocuments(),
    getShellData(),
  ]);

  return <DocumentsView documents={documents} currency={shell.currency} />;
}
