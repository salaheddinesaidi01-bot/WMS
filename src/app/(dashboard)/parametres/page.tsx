import { hasRole, requireSession } from "@/lib/auth";
import { ensureDailyAutoBackup, listBackups } from "@/lib/backup";
import { prisma } from "@/lib/prisma";
import { SettingsView } from "@/components/settings/settings-view";

export const dynamic = "force-dynamic";

export default async function ParametresPage() {
  const session = await requireSession();
  const isOwner = hasRole(session, ["OWNER"]);

  const [ws, backups] = await Promise.all([
    prisma.workspace.findUniqueOrThrow({
      where: { id: session.workspaceId },
      select: {
        storeName: true,
        phone: true,
        email: true,
        address: true,
        rc: true,
        nif: true,
        nis: true,
        ai: true,
        logoDataUrl: true,
        vatRate: true,
        defaultShippingFee: true,
        currency: true,
        requireSupplierOnPurchase: true,
        requireClientOnSale: true,
        showFiscalFields: true,
        profitMode: true,
        enableClientsModule: true,
        enableSuppliersModule: true,
        enablePersonnelModule: true,
        enableProductionModule: true,
      },
    }),
    isOwner
      ? ensureDailyAutoBackup(session.workspaceId).then(() =>
          listBackups(session.workspaceId)
        )
      : Promise.resolve([]),
  ]);

  return (
    <SettingsView
      isOwner={isOwner}
      initialBackups={backups}
      initial={{
        storeName: ws.storeName,
        phone: ws.phone,
        email: ws.email,
        address: ws.address,
        rc: ws.rc,
        nif: ws.nif,
        nis: ws.nis,
        ai: ws.ai,
        logoDataUrl: ws.logoDataUrl,
        vatRate: Number(ws.vatRate),
        defaultShippingFee: Number(ws.defaultShippingFee),
        currency: ws.currency,
        requireSupplierOnPurchase: ws.requireSupplierOnPurchase,
        requireClientOnSale: ws.requireClientOnSale,
        showFiscalFields: ws.showFiscalFields,
        profitMode: ws.profitMode === "CASH" ? "CASH" : "REAL",
        enableClientsModule: ws.enableClientsModule,
        enableSuppliersModule: ws.enableSuppliersModule,
        enablePersonnelModule: ws.enablePersonnelModule,
        enableProductionModule: ws.enableProductionModule,
      }}
    />
  );
}
