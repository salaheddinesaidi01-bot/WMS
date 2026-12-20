import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const adminPassword = process.env.ADMIN_DEFAULT_PASSWORD ?? "admin123";
  const passwordHash = await bcrypt.hash(adminPassword, 12);

  await prisma.user.upsert({
    where: { username: "admin" },
    update: {},
    create: {
      username: "admin",
      passwordHash,
    },
  });

  await prisma.companySettings.upsert({
    where: { id: "default" },
    update: {},
    create: {
      id: "default",
      name: "Mon Entreprise SARL",
      address: "Alger, Algérie",
      phone: "",
      email: "",
      rc: "",
      nif: "",
      nis: "",
      ai: "",
      defaultCurrency: "DZD",
      defaultVatRate: 19,
      blPrefix: "BL",
      invoicePrefix: "FAC",
    },
  });

  console.log("Seed terminé : compte 'admin' et paramètres entreprise initialisés.");
}

main()
  .catch((error) => {
    console.error("Erreur lors du seed :", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
