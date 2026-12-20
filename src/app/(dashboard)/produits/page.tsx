import type { Metadata } from "next";
import {
  getCategories,
  getProducts,
  getSupplierOptions,
} from "@/lib/queries/stock";
import { getShellData } from "@/lib/queries/shell";
import type { StockStatus } from "@/lib/types/stock";
import { ProductsView } from "@/components/stock/products-view";

export const metadata: Metadata = {
  title: "Produits",
};

export const dynamic = "force-dynamic";

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const params = await searchParams;
  const [products, categories, suppliers, shell] = await Promise.all([
    getProducts(),
    getCategories(),
    getSupplierOptions(),
    getShellData(),
  ]);

  const initialStatusFilter: StockStatus | "all" =
    params.status === "low" ||
    params.status === "out" ||
    params.status === "ok"
      ? params.status
      : "all";

  return (
    <ProductsView
      products={products}
      categories={categories}
      suppliers={suppliers}
      currency={shell.currency}
      initialStatusFilter={initialStatusFilter}
    />
  );
}
