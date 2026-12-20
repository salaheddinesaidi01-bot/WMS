import { createRequire } from "node:module";
import path from "node:path";

// Résout @prisma/client et bcryptjs depuis le dossier cwd (resources/standalone)
const require = createRequire(import.meta.url);
const { PrismaClient } = require(path.join(process.cwd(), "node_modules", "@prisma", "client"));
const bcrypt = require(path.join(process.cwd(), "node_modules", "bcryptjs"));

const prisma = new PrismaClient();

async function main() {
  const existingAdmin = await prisma.user.findUnique({
    where: { username: "admin" },
  });

  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash("admin123", 12);
    await prisma.user.create({
      data: {
        username: "admin",
        passwordHash,
      },
    });
    console.log("[init-db] Compte 'admin' initialisé.");
  }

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
  console.log("[init-db] Paramètres entreprise vérifiés.");
}

main()
  .catch((err) => {
    console.error("[init-db] Erreur :", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
