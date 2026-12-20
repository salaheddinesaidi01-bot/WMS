# Packaging Windows 1-clic (.exe) — Electron + PostgreSQL embarqué

Ce guide décrit comment générer l'installateur autonome Windows (`Mini-ERP-Stock-Setup-0.1.0.exe`) fonctionnant sur un réseau local (LAN).

## Prérequis (sur la machine de build Windows x64)
- Node.js 22 LTS
- Les binaires portables officiels **PostgreSQL 16 Windows x64** (archive ZIP EnterpriseDB : *PostgreSQL Binaries*).

## 1. Intégrer PostgreSQL portable
1. Téléchargez l'archive `postgresql-16.x-windows-x64-binaries.zip`.
2. Extrayez les sous-dossiers suivants dans `vendor/postgres-win/` à la racine du projet :
   ```text
   vendor/
     postgres-win/
       bin/      (initdb.exe, pg_ctl.exe, pg_isready.exe, createdb.exe, psql.exe, pg_dump.exe, DLLs)
       lib/
       share/
   ```
   *(N'ajoutez pas `vendor/` au dépôt Git.)*

## 2. Installer Electron et electron-builder
```bash
npm install -D electron electron-builder
```

## 3. Générer le build et l'installateur `.exe`
```bash
npm run dist:win
```
Cette commande exécute successivement :
1. `npm run build` (`prisma generate && next build` avec `output: "standalone"`)
2. `node scripts/prepare-electron.mjs` (copie `.next/static`, `public`, `bcryptjs`)
3. `electron-builder --win nsis --x64`

L'installateur 1-clic est produit dans :
```text
release/Mini-ERP-Stock-Setup-0.1.0.exe
```

## 4. Comportement au lancement sur le PC serveur Windows
- Stocke la base PostgreSQL de façon persistante dans `%APPDATA%\Mini-ERP Stock & Facturation\pgdata` (port local dédié `5433` pour éviter tout conflit).
- Génère un `AUTH_SECRET` et un mot de passe PostgreSQL uniques dans `%APPDATA%\...\wms-config.json`.
- Applique automatiquement les migrations SQL (`prisma/migrations/*`) et initialise le compte `admin` / `admin123` au premier démarrage.
- Démarre Next.js en écoute sur `0.0.0.0:3000`.
- Affiche l'URL LAN (`http://<IP_LOCALE>:3000`) en bas de la barre latérale.
- Arrête proprement Next.js et PostgreSQL (`pg_ctl stop -m fast`) à la fermeture.

## 5. Autoriser les autres PC du réseau local (Pare-feu Windows)
Sur le PC serveur uniquement, exécutez `electron\configure-firewall.bat` en tant qu'**Administrateur**, ou lancez dans PowerShell Administrateur :
```powershell
New-NetFirewallRule -DisplayName "Mini-ERP Stock LAN (TCP 3000)" -Direction Inbound -Protocol TCP -LocalPort 3000 -Profile Private -Action Allow
```
Les autres PC du bureau peuvent ensuite ouvrir un navigateur à l'adresse affichée dans la barre latérale (`http://192.168.x.x:3000`).

## 6. Sauvegardes
Depuis **Paramètres → Sauvegarde de la base PostgreSQL**, cliquez sur :
- **Sauvegarde SQL (`pg_dump`)** : utilise automatiquement `resources/postgres/bin/pg_dump.exe` embarqué.
- **Export JSON complet** : archive portable de toutes les tables métier.
