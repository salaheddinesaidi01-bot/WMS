import { NextRequest, NextResponse } from "next/server";
import { getSession, hasRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = FORMULA_PREFIX.test(raw) ? `'${raw}` : raw;
  if (/[;"\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function buildCsvResponse(
  filename: string,
  headers: string[],
  rows: Array<Array<unknown>>
): NextResponse {
  const lines = [
    headers.map(escapeCsvCell).join(";"),
    ...rows.map((row) => row.map(escapeCsvCell).join(";")),
  ];
  const body = `\uFEFF${lines.join("\r\n")}`;
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ entity: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  }

  const { entity } = await context.params;
  const date = new Date().toISOString().slice(0, 10);
  const wsId = session.workspaceId;

  if (
    ["purchases", "suppliers", "finance", "personnel"].includes(entity) &&
    !hasRole(session, ["OWNER", "ADMIN"])
  ) {
    return NextResponse.json(
      { error: "Accès refusé pour cet export." },
      { status: 403 }
    );
  }

  switch (entity) {
    case "orders": {
      const orders = await prisma.order.findMany({
        where: { workspaceId: wsId },
        orderBy: { createdAt: "desc" },
      });
      return buildCsvResponse(
        `ventes-${date}.csv`,
        ["Numéro", "Client", "Téléphone", "Wilaya", "Statut", "Paiement", "Sous-total", "Remise", "Livraison", "Total", "Payé", "Reste", "Date"],
        orders.map((o) => [
          o.orderNumber,
          o.customerName,
          o.customerPhone,
          o.wilayaName,
          o.status,
          o.paymentStatus,
          Number(o.subtotal),
          Number(o.discount),
          Number(o.shippingFee),
          Number(o.totalCOD),
          Number(o.amountPaid),
          Math.max(0, Number(o.totalCOD) - Number(o.amountPaid)),
          o.createdAt.toISOString().slice(0, 10),
        ])
      );
    }

    case "clients": {
      const customers = await prisma.customer.findMany({
        where: { workspaceId: wsId },
        orderBy: { name: "asc" },
      });
      return buildCsvResponse(
        `clients-${date}.csv`,
        ["Nom", "Téléphone", "Wilaya", "Commune", "Adresse", "RC", "NIF", "NIS", "AI"],
        customers.map((c) => [
          c.name,
          c.phone,
          c.wilayaName,
          c.commune,
          c.address,
          c.rc,
          c.nif,
          c.nis,
          c.ai,
        ])
      );
    }

    case "purchases": {
      const purchases = await prisma.purchase.findMany({
        where: { workspaceId: wsId },
        orderBy: { createdAt: "desc" },
      });
      return buildCsvResponse(
        `achats-${date}.csv`,
        ["Numéro", "Fournisseur", "Téléphone", "Statut", "Paiement", "Total", "Payé", "Reste", "Date"],
        purchases.map((p) => [
          p.purchaseNumber,
          p.supplierName,
          p.supplierPhone,
          p.status,
          p.paymentStatus,
          Number(p.totalAmount),
          Number(p.amountPaid),
          Math.max(0, Number(p.totalAmount) - Number(p.amountPaid)),
          p.createdAt.toISOString().slice(0, 10),
        ])
      );
    }

    case "suppliers": {
      const suppliers = await prisma.supplier.findMany({
        where: { workspaceId: wsId },
        orderBy: { name: "asc" },
      });
      return buildCsvResponse(
        `fournisseurs-${date}.csv`,
        ["Nom", "Téléphone", "Adresse", "RC", "NIF", "NIS"],
        suppliers.map((s) => [s.name, s.phone, s.address, s.rc, s.nif, s.nis])
      );
    }

    case "stock": {
      const products = await prisma.product.findMany({
        where: { workspaceId: wsId },
        include: { stocks: true },
        orderBy: { name: "asc" },
      });
      return buildCsvResponse(
        `stock-produits-${date}.csv`,
        ["SKU", "Produit", "Catégorie", "Prix achat", "Prix vente", "Seuil alerte", "Stock disponible", "Stock réservé"],
        products.map((p) => [
          p.sku,
          p.name,
          p.category,
          Number(p.costPrice),
          Number(p.salePrice),
          p.alertLevel,
          p.stocks.reduce((s, st) => s + st.quantityAvailable, 0),
          p.stocks.reduce((s, st) => s + st.quantityReserved, 0),
        ])
      );
    }

    case "finance": {
      const entries = await prisma.codLedgerEntry.findMany({
        where: { workspaceId: wsId },
        orderBy: { entryDate: "desc" },
      });
      return buildCsvResponse(
        `finance-${date}.csv`,
        ["Date", "Type", "Sens", "Catégorie", "Compte", "Référence", "Montant", "COGS", "Note"],
        entries.map((e) => [
          e.entryDate.toISOString().slice(0, 10),
          e.type,
          e.direction,
          e.category,
          e.account,
          e.reference,
          Number(e.amount),
          Number(e.cogs),
          e.note ?? "",
        ])
      );
    }

    case "personnel": {
      const employees = await prisma.employee.findMany({
        where: { workspaceId: wsId },
        orderBy: { fullName: "asc" },
      });
      return buildCsvResponse(
        `personnel-${date}.csv`,
        ["Nom", "Poste", "Téléphone", "Date de naissance", "Type de paie", "Salaire fixe", "Tarif jour", "Actif", "Date embauche"],
        employees.map((e) => [
          e.fullName,
          e.roleTitle,
          e.phone,
          e.birthDate ? e.birthDate.toISOString().slice(0, 10) : "",
          e.payFrequency,
          Number(e.monthlySalary),
          Number(e.dailyRate),
          e.isActive ? "Oui" : "Non",
          e.hiredAt.toISOString().slice(0, 10),
        ])
      );
    }

    case "raw-materials": {
      const items = await prisma.rawMaterial.findMany({
        where: { workspaceId: wsId, category: "MP" },
        orderBy: { code: "asc" },
      });
      return buildCsvResponse(
        `stock-mp-${date}.csv`,
        ["Code", "Matière première", "Unité", "Stock", "PMP (DA)", "Valeur (DA)", "Seuil alerte"],
        items.map((m) => [
          m.code,
          m.name,
          m.unit,
          Number(m.stock),
          Number(m.costPrice),
          Math.round(Number(m.stock) * Number(m.costPrice) * 100) / 100,
          Number(m.alertLevel),
        ])
      );
    }

    case "supplies": {
      const items = await prisma.rawMaterial.findMany({
        where: { workspaceId: wsId, category: "SUPPLY" },
        orderBy: { code: "asc" },
      });
      return buildCsvResponse(
        `stock-consommables-${date}.csv`,
        ["Code", "Consommable", "Unité", "Stock", "PMP (DA)", "Valeur (DA)", "Seuil alerte"],
        items.map((m) => [
          m.code,
          m.name,
          m.unit,
          Number(m.stock),
          Number(m.costPrice),
          Math.round(Number(m.stock) * Number(m.costPrice) * 100) / 100,
          Number(m.alertLevel),
        ])
      );
    }

    case "finished-products": {
      const products = await prisma.product.findMany({
        where: { workspaceId: wsId, isFinishedProduct: true },
        include: { stocks: true },
        orderBy: { sku: "asc" },
      });
      return buildCsvResponse(
        `produits-finis-${date}.csv`,
        ["Référence", "Produit fini", "Unité", "Sur mesure", "Coût revient", "Prix détail", "Prix demi-gros", "Prix gros", "Stock disponible", "Valeur stock (DA)"],
        products.map((p) => {
          const qty = p.stocks.reduce((s, st) => s + st.quantityAvailable, 0);
          return [
            p.sku,
            p.name,
            p.unit,
            p.isCustomProduct ? "Oui" : "Non",
            Number(p.costPrice),
            Number(p.salePrice),
            Number(p.semiWholesalePrice ?? 0),
            Number(p.wholesalePrice ?? 0),
            qty,
            Math.round(qty * Number(p.costPrice) * 100) / 100,
          ];
        })
      );
    }

    case "production-runs": {
      const runs = await prisma.productionRun.findMany({
        where: { workspaceId: wsId },
        include: {
          product: { select: { sku: true, name: true, unit: true } },
          order: { select: { orderNumber: true, customerName: true } },
        },
        orderBy: { createdAt: "desc" },
      });
      return buildCsvResponse(
        `lots-production-${date}.csv`,
        ["Date", "Référence", "Produit", "Quantité", "Unité", "Commande liée", "Coût MP", "Charges", "Chutes", "Coût total", "Coût unitaire", "Note"],
        runs.map((r) => [
          r.createdAt.toISOString().slice(0, 10),
          r.product.sku,
          r.product.name,
          r.quantity,
          r.product.unit,
          r.order ? `${r.order.orderNumber} (${r.order.customerName})` : "",
          Number(r.mpCost),
          Number(r.extraCost) + Number(r.batchExtraCost),
          Number(r.wasteCost),
          Number(r.totalCost),
          Number(r.unitCost),
          r.note ?? "",
        ])
      );
    }

    default:
      return NextResponse.json({ error: "Module d'export inconnu." }, { status: 400 });
  }
}
