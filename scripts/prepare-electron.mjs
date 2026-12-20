import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const standaloneDir = path.join(root, ".next", "standalone");
const staticSrc = path.join(root, ".next", "static");
const staticDst = path.join(standaloneDir, ".next", "static");
const publicSrc = path.join(root, "public");
const publicDst = path.join(standaloneDir, "public");

if (!fs.existsSync(standaloneDir)) {
  console.error(
    "Erreur : .next/standalone est introuvable. Lancez d'abord 'npm run build'."
  );
  process.exit(1);
}

// 1. Copier .next/static dans .next/standalone/.next/static
if (fs.existsSync(staticSrc)) {
  fs.rmSync(staticDst, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(staticDst), { recursive: true });
  fs.cpSync(staticSrc, staticDst, { recursive: true });
  console.log("Copié : .next/static -> .next/standalone/.next/static");
}

// 2. Copier public dans .next/standalone/public
if (fs.existsSync(publicSrc)) {
  fs.rmSync(publicDst, { recursive: true, force: true });
  fs.cpSync(publicSrc, publicDst, { recursive: true });
  console.log("Copié : public -> .next/standalone/public");
}

// 3. Vérifier que bcryptjs est présent pour scripts/init-standalone-db.mjs
const bcryptSrc = path.join(root, "node_modules", "bcryptjs");
const bcryptDst = path.join(standaloneDir, "node_modules", "bcryptjs");
if (fs.existsSync(bcryptSrc) && !fs.existsSync(bcryptDst)) {
  fs.cpSync(bcryptSrc, bcryptDst, { recursive: true });
  console.log("Copié : node_modules/bcryptjs -> standalone/node_modules/bcryptjs");
}

// 3b. Copier les polices standard pdfkit nécessaires à @react-pdf/renderer en standalone
for (const sub of ["standard-fonts", "data"]) {
  const fontSrc = path.join(root, "node_modules", "pdfkit", "js", sub);
  const fontDst = path.join(standaloneDir, "node_modules", "pdfkit", "js", sub);
  if (fs.existsSync(fontSrc) && !fs.existsSync(fontDst)) {
    fs.mkdirSync(path.dirname(fontDst), { recursive: true });
    fs.cpSync(fontSrc, fontDst, { recursive: true });
    console.log(`Copié : pdfkit/js/${sub} -> standalone/node_modules/pdfkit/js/${sub}`);
  }
}

// 4. Vérifier la présence de server.js et prisma/migrations
const serverEntry = path.join(standaloneDir, "server.js");
if (!fs.existsSync(serverEntry)) {
  console.error("Erreur : .next/standalone/server.js est introuvable.");
  process.exit(1);
}
const migrationsDir = path.join(root, "prisma", "migrations");
if (!fs.existsSync(migrationsDir)) {
  console.error("Erreur : prisma/migrations est introuvable.");
  process.exit(1);
}

// 5. Vérifier que le dossier vendor/postgres-win existe avant packaging Windows
const pgWinDir = path.join(root, "vendor", "postgres-win", "bin");
if (!fs.existsSync(pgWinDir)) {
  console.warn(
    "Avertissement : vendor/postgres-win/bin introuvable. Consultez WINDOWS_PACKAGING.md avant de lancer 'npm run dist:win'."
  );
} else {
  console.log("PostgreSQL portable détecté dans vendor/postgres-win/bin.");
}

console.log("Préparation Electron terminée.");
