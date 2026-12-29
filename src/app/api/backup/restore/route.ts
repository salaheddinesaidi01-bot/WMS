import { NextRequest, NextResponse } from "next/server";
import { getSession, hasRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;

function mapDates(row: Row, fields: string[]): Row {
  const out: Row = { ...row };
  for (const f of fields) {
    if (out[f] && typeof out[f] === "string") {
      out[f] = new Date(out[f] as string);
    }
  }
  return out;
}

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  }
  if (!hasRole(session, ["OWNER"])) {
    return NextResponse.json(
      { error: "Réservé au propriétaire du compte." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    if (!body || body.schemaVersion !== 1 || !body.data || typeof body.data !== "object") {
      return NextResponse.json(
        { error: "Fichier de sauvegarde invalide ou version incompatible." },
        { status: 400 }
      );
    }

    const wsId = session.workspaceId;
    const d = body.data as Record<string, unknown>;
    const arr = (k: string): Row[] => (Array.isArray(d[k]) ? (d[k] as Row[]) : []);

    await prisma.$transaction(async (tx) => {
      // Clear current workspace business records (respecting FK order)
      await tx.rawMaterialMovement.deleteMany({ where: { workspaceId: wsId } });
      await tx.productionRecipeItem.deleteMany({ where: { product: { workspaceId: wsId } } });
      await tx.productionRun.deleteMany({ where: { workspaceId: wsId } });
      await tx.rawMaterial.deleteMany({ where: { workspaceId: wsId } });
      await tx.creditNote.deleteMany({ where: { workspaceId: wsId } });
      await tx.codLedgerEntry.deleteMany({ where: { workspaceId: wsId } });
      await tx.stockMovement.deleteMany({ where: { workspaceId: wsId } });
      await tx.orderItem.deleteMany({ where: { order: { workspaceId: wsId } } });
      await tx.order.deleteMany({ where: { workspaceId: wsId } });
      await tx.purchaseItem.deleteMany({ where: { purchase: { workspaceId: wsId } } });
      await tx.purchase.deleteMany({ where: { workspaceId: wsId } });
      await tx.warehouseStock.deleteMany({ where: { warehouse: { workspaceId: wsId } } });
      await tx.product.deleteMany({ where: { workspaceId: wsId } });
      await tx.customer.deleteMany({ where: { workspaceId: wsId } });
      await tx.supplier.deleteMany({ where: { workspaceId: wsId } });
      await tx.employeeAttendance.deleteMany({ where: { workspaceId: wsId } });
      await tx.employeeLeave.deleteMany({ where: { workspaceId: wsId } });
      await tx.employeeAbsence.deleteMany({ where: { workspaceId: wsId } });
      await tx.salaryPayment.deleteMany({ where: { workspaceId: wsId } });
      await tx.employee.deleteMany({ where: { workspaceId: wsId } });
      await tx.warehouse.deleteMany({ where: { workspaceId: wsId } });

      // Update workspace settings if present (never change id/slug)
      const ws = d.workspace as Row | undefined;
      if (ws && typeof ws === "object") {
        await tx.workspace.update({
          where: { id: wsId },
          data: {
            storeName: String(ws.storeName ?? "Mon Entreprise"),
            phone: String(ws.phone ?? ""),
            email: String(ws.email ?? ""),
            address: String(ws.address ?? ""),
            rc: String(ws.rc ?? ""),
            nif: String(ws.nif ?? ""),
            nis: String(ws.nis ?? ""),
            ai: String(ws.ai ?? ""),
            logoDataUrl: String(ws.logoDataUrl ?? ""),
            vatRate: Number(ws.vatRate ?? 19),
            defaultShippingFee: Number(ws.defaultShippingFee ?? 600),
            requireSupplierOnPurchase: Boolean(ws.requireSupplierOnPurchase ?? false),
            requireClientOnSale: Boolean(ws.requireClientOnSale ?? false),
            showFiscalFields: Boolean(ws.showFiscalFields ?? true),
            profitMode: ws.profitMode === "CASH" ? "CASH" : "REAL",
            enableClientsModule: Boolean(ws.enableClientsModule ?? true),
            enableSuppliersModule: Boolean(ws.enableSuppliersModule ?? true),
            enablePersonnelModule: Boolean(ws.enablePersonnelModule ?? true),
            enableProductionModule: Boolean(ws.enableProductionModule ?? false),
          },
        });
      }

      // Restore rows scoped to current workspaceId
      const withWs = (rows: Row[], dateFields: string[]) =>
        rows.map((r) => ({ ...mapDates(r, dateFields), workspaceId: wsId }));

      if (arr("warehouses").length) {
        await tx.warehouse.createMany({
          data: withWs(arr("warehouses"), ["createdAt", "updatedAt"]) as never,
          skipDuplicates: true,
        });
      }
      if (arr("products").length) {
        await tx.product.createMany({
          data: withWs(arr("products"), ["createdAt", "updatedAt"]) as never,
          skipDuplicates: true,
        });
      }
      if (arr("warehouseStocks").length) {
        await tx.warehouseStock.createMany({
          data: arr("warehouseStocks").map((r) => mapDates(r, ["updatedAt"])) as never,
          skipDuplicates: true,
        });
      }
      if (arr("customers").length) {
        await tx.customer.createMany({
          data: withWs(arr("customers"), ["createdAt", "updatedAt"]) as never,
          skipDuplicates: true,
        });
      }
      if (arr("suppliers").length) {
        await tx.supplier.createMany({
          data: withWs(arr("suppliers"), ["createdAt", "updatedAt"]) as never,
          skipDuplicates: true,
        });
      }
      if (arr("purchases").length) {
        await tx.purchase.createMany({
          data: withWs(arr("purchases"), ["receivedAt", "createdAt", "updatedAt"]) as never,
          skipDuplicates: true,
        });
      }
      if (arr("purchaseItems").length) {
        await tx.purchaseItem.createMany({
          data: arr("purchaseItems") as never,
          skipDuplicates: true,
        });
      }
      if (arr("orders").length) {
        await tx.order.createMany({
          data: withWs(arr("orders"), [
            "lockedUntil",
            "confirmedAt",
            "shippedAt",
            "deliveredAt",
            "createdAt",
            "updatedAt",
          ]) as never,
          skipDuplicates: true,
        });
      }
      if (arr("orderItems").length) {
        await tx.orderItem.createMany({
          data: arr("orderItems") as never,
          skipDuplicates: true,
        });
      }
      if (arr("stockMovements").length) {
        await tx.stockMovement.createMany({
          data: withWs(arr("stockMovements"), ["createdAt"]) as never,
          skipDuplicates: true,
        });
      }
      if (arr("creditNotes").length) {
        await tx.creditNote.createMany({
          data: withWs(arr("creditNotes"), ["createdAt"]) as never,
          skipDuplicates: true,
        });
      }
      if (arr("codLedgerEntries").length) {
        await tx.codLedgerEntry.createMany({
          data: withWs(arr("codLedgerEntries"), ["entryDate", "createdAt"]) as never,
          skipDuplicates: true,
        });
      }
      if (arr("employees").length) {
        await tx.employee.createMany({
          data: withWs(arr("employees"), ["birthDate", "hiredAt", "createdAt", "updatedAt"]) as never,
          skipDuplicates: true,
        });
      }
      if (arr("salaryPayments").length) {
        await tx.salaryPayment.createMany({
          data: withWs(arr("salaryPayments"), ["paidAt", "createdAt"]) as never,
          skipDuplicates: true,
        });
      }
      if (arr("employeeAbsences").length) {
        await tx.employeeAbsence.createMany({
          data: withWs(arr("employeeAbsences"), ["absenceDate", "createdAt"]) as never,
          skipDuplicates: true,
        });
      }
      if (arr("employeeAttendances").length) {
        await tx.employeeAttendance.createMany({
          data: withWs(arr("employeeAttendances"), ["createdAt", "updatedAt"]) as never,
          skipDuplicates: true,
        });
      }
      if (arr("employeeLeaves").length) {
        await tx.employeeLeave.createMany({
          data: withWs(arr("employeeLeaves"), ["startDate", "endDate", "createdAt"]) as never,
          skipDuplicates: true,
        });
      }
      if (arr("rawMaterials").length) {
        await tx.rawMaterial.createMany({
          data: withWs(arr("rawMaterials"), ["createdAt", "updatedAt"]) as never,
          skipDuplicates: true,
        });
      }
      if (arr("productionRecipeItems").length) {
        await tx.productionRecipeItem.createMany({
          data: arr("productionRecipeItems") as never,
          skipDuplicates: true,
        });
      }
      if (arr("productionRuns").length) {
        await tx.productionRun.createMany({
          data: withWs(arr("productionRuns"), ["createdAt"]) as never,
          skipDuplicates: true,
        });
      }
      if (arr("rawMaterialMovements").length) {
        await tx.rawMaterialMovement.createMany({
          data: withWs(arr("rawMaterialMovements"), ["createdAt"]) as never,
          skipDuplicates: true,
        });
      }

      await tx.auditLog.create({
        data: {
          workspaceId: wsId,
          userId: session.sub,
          action: "BACKUP_RESTORED",
          entityType: "Workspace",
          entityId: wsId,
          afterData: (body.counts as Record<string, number>) ?? {},
        },
      });
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[POST /api/backup/restore]", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Échec de la restauration : ${err.message}`
            : "Échec de la restauration.",
      },
      { status: 500 }
    );
  }
}
