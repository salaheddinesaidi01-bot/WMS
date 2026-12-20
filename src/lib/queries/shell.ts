import { prisma } from "@/lib/prisma";

export interface ShellData {
  companyName: string;
  currency: string;
  defaultVatRate: number;
  blPrefix: string;
  invoicePrefix: string;
  lowStockCount: number;
}

export async function getShellData(): Promise<ShellData> {
  const [settings, lowStockRows] = await Promise.all([
    prisma.companySettings.findUnique({ where: { id: "default" } }),
    prisma.$queryRaw<Array<{ count: number }>>`
      SELECT COUNT(*)::int AS count
      FROM "Product"
      WHERE "quantity" <= "alertLevel"
    `,
  ]);

  return {
    companyName: settings?.name ?? "Mon Entreprise",
    currency: settings?.defaultCurrency ?? "DZD",
    defaultVatRate: settings ? Number(settings.defaultVatRate) : 19,
    blPrefix: settings?.blPrefix ?? "BL",
    invoicePrefix: settings?.invoicePrefix ?? "FAC",
    lowStockCount: lowStockRows[0]?.count ?? 0,
  };
}
