import type { Metadata } from "next";
import {
  getMovements,
  getProducts,
  getSupplierOptions,
} from "@/lib/queries/stock";
import { MovementsView } from "@/components/stock/movements-view";

export const metadata: Metadata = {
  title: "Mouvements de stock",
};

export const dynamic = "force-dynamic";

export default async function MovementsPage() {
  const [movements, products, suppliers] = await Promise.all([
    getMovements({ limit: 200 }),
    getProducts(),
    getSupplierOptions(),
  ]);

  return (
    <MovementsView
      movements={movements}
      products={products}
      suppliers={suppliers}
    />
  );
}
