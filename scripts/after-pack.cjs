"use strict";

const fs = require("node:fs");
const path = require("node:path");

/**
 * Hook afterPack d'electron-builder :
 * Copie build-electron/standalone vers <appOutDir>/resources/standalone
 * avec fs.cpSync afin de garantir l'inclusion intégrale de .next, node_modules,
 * .prisma (query_engine-windows.dll.node) et pdfkit/js/standard-fonts.
 */
exports.default = async function afterPack(context) {
  const projectDir = context.packager.projectDir;
  const src = path.join(projectDir, "build-electron", "standalone");
  const dst = path.join(context.appOutDir, "resources", "standalone");

  if (!fs.existsSync(src)) {
    throw new Error(
      `Dossier standalone introuvable : ${src}. Lancez 'npm run electron:prepare'.`
    );
  }

  console.log(`[afterPack] Copie standalone -> ${dst}`);
  fs.rmSync(dst, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(src, dst, { recursive: true });

  const checks = [
    path.join(dst, "server.js"),
    path.join(dst, ".next", "static"),
    path.join(dst, "node_modules", "next"),
    path.join(dst, "node_modules", "bcryptjs"),
    path.join(dst, "node_modules", "@prisma", "client"),
    path.join(dst, "node_modules", "pdfkit", "js", "standard-fonts"),
  ];
  for (const target of checks) {
    if (!fs.existsSync(target)) {
      throw new Error(`[afterPack] Ressource manquante après copie : ${target}`);
    }
  }
  console.log("[afterPack] Bundle standalone vérifié avec succès.");
};
