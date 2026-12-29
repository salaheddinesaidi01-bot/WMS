import type { Metadata } from "next";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  getProductsWithStock,
  getStockMovements,
  getWarehouses,
} from "@/lib/queries/stock";
import { StockPageTabs } from "@/components/stock/stock-page-tabs";

export const metadata: Metadata = {
  title: "Gestion de stock",
};

export const dynamic = "force-dynamic";

export default async function StockPage() {
  const session = await requireSession();
  const [products, warehouses, movements, workspace, allRaw, allMpMovements] =
    await Promise.all([
      getProductsWithStock(session.workspaceId),
      getWarehouses(session.workspaceId),
      getStockMovements(session.workspaceId, 200),
      prisma.workspace.findUnique({
        where: { id: session.workspaceId },
        select: { currency: true, enableProductionModule: true },
      }),
      prisma.rawMaterial.findMany({
        where: { workspaceId: session.workspaceId },
        orderBy: { code: "asc" },
      }),
      prisma.rawMaterialMovement.findMany({
        where: { workspaceId: session.workspaceId },
        include: {
          rawMaterial: { select: { code: true, name: true, unit: true, category: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 150,
      }),
    ]);

  const rawMaterials = allRaw.filter((m) => m.category !== "SUPPLY");
  const supplies = allRaw.filter((m) => m.category === "SUPPLY");
  const mpMovements = allMpMovements.filter((mv) => mv.rawMaterial.category !== "SUPPLY");
  const supplyMovements = allMpMovements.filter((mv) => mv.rawMaterial.category === "SUPPLY");

  return (
    <StockPageTabs
      products={products}
      warehouses={warehouses}
      movements={movements}
      currency={workspace?.currency ?? "DZD"}
      enableProductionModule={Boolean(workspace?.enableProductionModule)}
      supplies={supplies.map((m) => ({
        id: m.id,
        code: m.code,
        name: m.name,
        unit: m.unit,
        stock: Number(m.stock),
        costPrice: Number(m.costPrice),
        alertLevel: Number(m.alertLevel),
      }))}
      supplyMovements={supplyMovements.map((mv) => ({
        id: mv.id,
        code: mv.rawMaterial.code,
        name: mv.rawMaterial.name,
        unit: mv.rawMaterial.unit,
        type: mv.type,
        quantity: Number(mv.quantity),
        unitCost: Number(mv.unitCost),
        reason: mv.reason,
        note: mv.note ?? "",
        createdAt: mv.createdAt.toISOString(),
      }))}
      rawMaterials={rawMaterials.map((m) => ({
        id: m.id,
        code: m.code,
        name: m.name,
        unit: m.unit,
        stock: Number(m.stock),
        costPrice: Number(m.costPrice),
        alertLevel: Number(m.alertLevel),
      }))}
      mpMovements={mpMovements.map((mv) => ({
        id: mv.id,
        code: mv.rawMaterial.code,
        name: mv.rawMaterial.name,
        unit: mv.rawMaterial.unit,
        type: mv.type,
        quantity: Number(mv.quantity),
        unitCost: Number(mv.unitCost),
        reason: mv.reason,
        note: mv.note ?? "",
        createdAt: mv.createdAt.toISOString(),
      }))}
    />
  );
}
