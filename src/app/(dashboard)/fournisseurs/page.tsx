import type { Metadata } from "next";
import { getSuppliers } from "@/lib/queries/parties";
import { SuppliersView } from "@/components/parties/suppliers-view";

export const metadata: Metadata = {
  title: "Fournisseurs",
};

export const dynamic = "force-dynamic";

export default async function SuppliersPage() {
  const suppliers = await getSuppliers();
  return <SuppliersView suppliers={suppliers} />;
}
