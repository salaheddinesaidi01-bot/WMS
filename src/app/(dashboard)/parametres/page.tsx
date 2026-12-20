import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { getLocalNetworkInfo } from "@/lib/network";
import { SettingsView } from "@/components/settings/settings-view";

export const metadata: Metadata = {
  title: "Paramètres",
};

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const settings = await prisma.companySettings.findUnique({
    where: { id: "default" },
  });
  const networkInfo = getLocalNetworkInfo();

  return (
    <SettingsView
      settings={{
        name: settings?.name ?? "Mon Entreprise SARL",
        address: settings?.address ?? "",
        phone: settings?.phone ?? "",
        email: settings?.email ?? "",
        logo: settings?.logo ?? null,
        rc: settings?.rc ?? "",
        nif: settings?.nif ?? "",
        nis: settings?.nis ?? "",
        ai: settings?.ai ?? "",
        defaultCurrency: settings?.defaultCurrency ?? "DZD",
        defaultVatRate: settings ? Number(settings.defaultVatRate) : 19,
        blPrefix: settings?.blPrefix ?? "BL",
        invoicePrefix: settings?.invoicePrefix ?? "FAC",
      }}
      networkInfo={networkInfo}
    />
  );
}
