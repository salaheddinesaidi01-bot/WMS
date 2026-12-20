import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const standaloneDir = path.join(root, ".next", "standalone");
const staticSrc = path.join(root, ".next", "static");
const staticDst = path.join(standaloneDir, ".next", "static");
const publicSrc = path.join(root, "public");
const publicDst = path.join(standaloneDir, "public");

const electronBuildDir = path.join(root, "build-electron");
const appStageDir = path.join(electronBuildDir, "app");
const standaloneStageDir = path.join(electronBuildDir, "standalone");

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

// 3. Garantir la présence de bcryptjs dans standalone/node_modules
const bcryptSrc = path.join(root, "node_modules", "bcryptjs");
const bcryptDst = path.join(standaloneDir, "node_modules", "bcryptjs");
if (fs.existsSync(bcryptSrc) && !fs.existsSync(bcryptDst)) {
  fs.cpSync(bcryptSrc, bcryptDst, { recursive: true });
  console.log("Copié : node_modules/bcryptjs -> standalone/node_modules/bcryptjs");
}

// 4. Garantir la présence des polices standard pdfkit pour @react-pdf/renderer
for (const sub of ["standard-fonts", "data"]) {
  const fontSrc = path.join(root, "node_modules", "pdfkit", "js", sub);
  const fontDst = path.join(standaloneDir, "node_modules", "pdfkit", "js", sub);
  if (fs.existsSync(fontSrc) && !fs.existsSync(fontDst)) {
    fs.mkdirSync(path.dirname(fontDst), { recursive: true });
    fs.cpSync(fontSrc, fontDst, { recursive: true });
    console.log(`Copié : pdfkit/js/${sub} -> standalone/node_modules/pdfkit/js/${sub}`);
  }
}

// 5. Garantir la présence de @prisma/client et .prisma dans standalone/node_modules
for (const prismaSub of ["@prisma", ".prisma"]) {
  const src = path.join(root, "node_modules", prismaSub);
  const dst = path.join(standaloneDir, "node_modules", prismaSub);
  if (fs.existsSync(src)) {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.cpSync(src, dst, { recursive: true, force: true });
    console.log(`Synchronisé : node_modules/${prismaSub} -> standalone/node_modules/${prismaSub}`);
  }
}

// 6. Vérifier server.js et prisma/migrations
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

// 7. Préparer un dossier app Electron minimal (sans dependencies npm dans app.asar)
const rootPkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
fs.rmSync(electronBuildDir, { recursive: true, force: true });
fs.mkdirSync(path.join(appStageDir, "electron"), { recursive: true });

fs.writeFileSync(
  path.join(appStageDir, "package.json"),
  JSON.stringify(
    {
      name: "mini-erp-stock",
      productName: "Mini-ERP Stock et Facturation",
      version: rootPkg.version,
      description: "Mini-ERP de gestion de stock et facturation (LAN Windows)",
      main: "electron/main.js",
    },
    null,
    2
  )
);

fs.cpSync(path.join(root, "electron"), path.join(appStageDir, "electron"), {
  recursive: true,
});

// 8. Copier standalone vers build-electron/standalone (évite les filtres de dossiers cachés .next)
fs.cpSync(standaloneDir, standaloneStageDir, { recursive: true });
for (const envName of [".env", ".env.local", ".env.production"]) {
  const envPath = path.join(standaloneStageDir, envName);
  if (fs.existsSync(envPath)) fs.unlinkSync(envPath);
}

// 9. Vérifications spécifiques Windows
const winEngine = path.join(
  standaloneStageDir,
  "node_modules",
  ".prisma",
  "client",
  "query_engine-windows.dll.node"
);
if (process.platform === "win32" && !fs.existsSync(winEngine)) {
  console.error(`Erreur : moteur Prisma Windows introuvable : ${winEngine}`);
  process.exit(1);
}

const pgWinDir = path.join(root, "vendor", "postgres-win", "bin");
if (!fs.existsSync(pgWinDir)) {
  console.warn(
    "Avertissement : vendor/postgres-win/bin introuvable. Consultez WINDOWS_PACKAGING.md avant de lancer 'npm run dist:win'."
  );
} else {
  console.log("PostgreSQL portable détecté dans vendor/postgres-win/bin.");
}

console.log("Préparation Electron terminée (build-electron/app & build-electron/standalone).");
