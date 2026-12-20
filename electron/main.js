"use strict";

const { app, BrowserWindow, dialog } = require("electron");
const { spawn, execFile } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);

const APP_PORT = 3000;
const PG_PORT = 5433; // Port dédié pour éviter tout conflit avec un PostgreSQL déjà installé
const PG_DB = "wms_erp";
const PG_USER = "postgres";

// Évite les caractères spéciaux (&, espaces) dans userData/pgdata sur Windows
app.setName("mini-erp-stock");

let mainWindow = null;
let nextProcess = null;
let pgStartedByUs = false;
let isShuttingDown = false;

function getResourcesBase() {
  return app.isPackaged
    ? process.resourcesPath
    : path.resolve(__dirname, "..");
}

function getPgPaths() {
  const base = getResourcesBase();
  const pgRoot = app.isPackaged
    ? path.join(base, "postgres")
    : path.join(base, "vendor", "postgres-win");
  const binDir = path.join(pgRoot, "bin");
  const ext = process.platform === "win32" ? ".exe" : "";
  return {
    root: pgRoot,
    binDir,
    initdb: path.join(binDir, `initdb${ext}`),
    pgCtl: path.join(binDir, `pg_ctl${ext}`),
    pgIsReady: path.join(binDir, `pg_isready${ext}`),
    createdb: path.join(binDir, `createdb${ext}`),
    pgDump: path.join(binDir, `pg_dump${ext}`),
    psql: path.join(binDir, `psql${ext}`),
  };
}

function loadOrCreateConfig() {
  const configDir = app.getPath("userData");
  fs.mkdirSync(configDir, { recursive: true });
  const configFile = path.join(configDir, "wms-config.json");

  if (fs.existsSync(configFile)) {
    return JSON.parse(fs.readFileSync(configFile, "utf8"));
  }

  const config = {
    authSecret: crypto.randomBytes(32).toString("hex"),
    pgPassword: crypto.randomBytes(18).toString("hex"),
  };
  fs.writeFileSync(configFile, JSON.stringify(config, null, 2), { mode: 0o600 });
  return config;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForPostgres(pgPaths, timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await execFileAsync(pgPaths.pgIsReady, [
        "-h",
        "127.0.0.1",
        "-p",
        String(PG_PORT),
        "-U",
        PG_USER,
      ]);
      return;
    } catch {
      await sleep(500);
    }
  }
  throw new Error("Délai dépassé lors du démarrage de PostgreSQL embarqué.");
}

async function startEmbeddedPostgres(pgPaths, pgPassword) {
  if (!fs.existsSync(pgPaths.pgCtl)) {
    throw new Error(
      `Binaires PostgreSQL introuvables dans : ${pgPaths.binDir}`
    );
  }

  const dataDir = path.join(app.getPath("userData"), "pgdata");
  const logFile = path.join(app.getPath("userData"), "postgres.log");
  const pgVersionFile = path.join(dataDir, "PG_VERSION");
  const env = { ...process.env, PGPASSWORD: pgPassword };

  if (!fs.existsSync(pgVersionFile)) {
    fs.mkdirSync(dataDir, { recursive: true });
    const pwFile = path.join(app.getPath("userData"), ".pgpass-init");
    fs.writeFileSync(pwFile, pgPassword, { mode: 0o600 });
    try {
      await execFileAsync(
        pgPaths.initdb,
        [
          "-D",
          dataDir,
          "-U",
          PG_USER,
          "--auth=scram-sha-256",
          "--encoding=UTF8",
          "--locale=C",
          `--pwfile=${pwFile}`,
        ],
        { env }
      );
    } finally {
      if (fs.existsSync(pwFile)) fs.unlinkSync(pwFile);
    }
  }

  // Vérifie si PostgreSQL tourne déjà sur ce port
  let alreadyRunning = false;
  try {
    await execFileAsync(pgPaths.pgIsReady, [
      "-h",
      "127.0.0.1",
      "-p",
      String(PG_PORT),
      "-U",
      PG_USER,
    ]);
    alreadyRunning = true;
  } catch {
    alreadyRunning = false;
  }

  if (!alreadyRunning) {
    await execFileAsync(
      pgPaths.pgCtl,
      [
        "-D",
        dataDir,
        "-l",
        logFile,
        "-o",
        `-p ${PG_PORT} -h 127.0.0.1`,
        "start",
      ],
      { env }
    );
    pgStartedByUs = true;
    await waitForPostgres(pgPaths);
  }

  // Crée la base wms_erp si elle n'existe pas encore
  try {
    await execFileAsync(
      pgPaths.psql,
      [
        "-h",
        "127.0.0.1",
        "-p",
        String(PG_PORT),
        "-U",
        PG_USER,
        "-d",
        "postgres",
        "-tAc",
        `SELECT 1 FROM pg_database WHERE datname='${PG_DB}'`,
      ],
      { env }
    ).then(async ({ stdout }) => {
      if (stdout.trim() !== "1") {
        await execFileAsync(
          pgPaths.createdb,
          [
            "-h",
            "127.0.0.1",
            "-p",
            String(PG_PORT),
            "-U",
            PG_USER,
            PG_DB,
          ],
          { env }
        );
      }
    });
  } catch (err) {
    throw new Error(`Impossible de créer/vérifier la base ${PG_DB} : ${err.message}`);
  }
}

async function stopEmbeddedPostgres() {
  if (!pgStartedByUs) return;
  const pgPaths = getPgPaths();
  const dataDir = path.join(app.getPath("userData"), "pgdata");
  try {
    await execFileAsync(pgPaths.pgCtl, ["-D", dataDir, "-m", "fast", "stop"]);
  } catch {
    // Processus déjà arrêté
  } finally {
    pgStartedByUs = false;
  }
}

async function applySchemaMigrations(pgPaths, databaseUrl, pgPassword) {
  const base = getResourcesBase();
  const migrationsDir = path.join(base, "prisma", "migrations");
  if (!fs.existsSync(migrationsDir)) return;

  const env = { ...process.env, DATABASE_URL: databaseUrl, PGPASSWORD: pgPassword };

  // Table de suivi simple des migrations SQL appliquées (autonome, sans CLI prisma)
  await execFileAsync(
    pgPaths.psql,
    [
      "-h",
      "127.0.0.1",
      "-p",
      String(PG_PORT),
      "-U",
      PG_USER,
      "-d",
      PG_DB,
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      `CREATE TABLE IF NOT EXISTS "_wms_applied_migrations" (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ DEFAULT NOW());`,
    ],
    { env }
  );

  const entries = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  for (const name of entries) {
    const sqlPath = path.join(migrationsDir, name, "migration.sql");
    if (!fs.existsSync(sqlPath)) continue;

    const { stdout } = await execFileAsync(
      pgPaths.psql,
      [
        "-h",
        "127.0.0.1",
        "-p",
        String(PG_PORT),
        "-U",
        PG_USER,
        "-d",
        PG_DB,
        "-tAc",
        `SELECT 1 FROM "_wms_applied_migrations" WHERE name='${name.replace(/'/g, "''")}'`,
      ],
      { env }
    );

    if (stdout.trim() === "1") continue;

    await execFileAsync(
      pgPaths.psql,
      [
        "-h",
        "127.0.0.1",
        "-p",
        String(PG_PORT),
        "-U",
        PG_USER,
        "-d",
        PG_DB,
        "-v",
        "ON_ERROR_STOP=1",
        "-f",
        sqlPath,
      ],
      { env }
    );

    await execFileAsync(
      pgPaths.psql,
      [
        "-h",
        "127.0.0.1",
        "-p",
        String(PG_PORT),
        "-U",
        PG_USER,
        "-d",
        PG_DB,
        "-c",
        `INSERT INTO "_wms_applied_migrations" (name) VALUES ('${name.replace(/'/g, "''")}');`,
      ],
      { env }
    );
  }
}

async function runInitialSeed(databaseUrl) {
  const base = getResourcesBase();
  const seedScript = path.join(base, "scripts", "init-standalone-db.mjs");
  if (!fs.existsSync(seedScript)) return;

  const standaloneDir = app.isPackaged
    ? path.join(base, "standalone")
    : path.join(base, ".next", "standalone");

  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [seedScript], {
      cwd: standaloneDir,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: "1",
        DATABASE_URL: databaseUrl,
      },
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Le script d'initialisation a échoué (code ${code}).`));
    });
  });
}

function startNextServer(databaseUrl, authSecret, pgDumpPath) {
  const base = getResourcesBase();
  const standaloneDir = app.isPackaged
    ? path.join(base, "standalone")
    : path.join(base, ".next", "standalone");
  const serverEntry = path.join(standaloneDir, "server.js");

  if (!fs.existsSync(serverEntry)) {
    throw new Error(
      `Serveur Next.js standalone introuvable : ${serverEntry}. Lancez npm run build && npm run electron:prepare.`
    );
  }

  nextProcess = spawn(process.execPath, [serverEntry], {
    cwd: standaloneDir,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      HOSTNAME: "0.0.0.0", // Écoute sur toutes les interfaces pour le réseau local (LAN)
      PORT: String(APP_PORT),
      DATABASE_URL: databaseUrl,
      AUTH_SECRET: authSecret,
      COOKIE_SECURE: "false",
      PG_DUMP_PATH: pgDumpPath,
    },
    stdio: "inherit",
  });

  nextProcess.on("exit", (code) => {
    if (!isShuttingDown && code !== 0) {
      dialog.showErrorBox(
        "Erreur serveur",
        `Le serveur interne s'est arrêté de façon inattendue (code ${code}).`
      );
      app.quit();
    }
  });
}

function waitForHealth(timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(`http://127.0.0.1:${APP_PORT}/api/health`, (res) => {
        res.resume();
        if (res.statusCode === 200) {
          resolve();
        } else if (Date.now() < deadline) {
          setTimeout(attempt, 400);
        } else {
          reject(new Error("Le serveur local ne répond pas."));
        }
      });
      req.on("error", () => {
        if (Date.now() < deadline) setTimeout(attempt, 400);
        else reject(new Error("Délai dépassé lors du démarrage du serveur local."));
      });
      req.end();
    };
    attempt();
  });
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 820,
    minWidth: 1024,
    minHeight: 680,
    title: "Mini-ERP Stock & Facturation",
    autoHideMenuBar: true,
    backgroundColor: "#0f172a",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  await mainWindow.loadFile(path.join(__dirname, "loading.html"));
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function ensurePortAvailable(port) {
  return new Promise((resolve, reject) => {
    const tester = net.createServer();
    tester.once("error", (err) => {
      if (err && err.code === "EADDRINUSE") {
        reject(
          new Error(
            `Le port réseau ${port} est déjà utilisé par une autre application. Fermez-la puis relancez le Mini-ERP.`
          )
        );
      } else {
        reject(err);
      }
    });
    tester.once("listening", () => {
      tester.close(() => resolve());
    });
    tester.listen(port, "0.0.0.0");
  });
}

async function stopNextServer() {
  if (!nextProcess || nextProcess.killed) {
    nextProcess = null;
    return;
  }
  const pid = nextProcess.pid;
  nextProcess = null;
  if (!pid) return;

  if (process.platform === "win32") {
    try {
      await execFileAsync("taskkill", ["/pid", String(pid), "/T", "/F"]);
    } catch {
      // Déjà terminé
    }
  } else {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // Déjà terminé
    }
  }
}

async function cleanup() {
  if (isShuttingDown) return;
  isShuttingDown = true;

  await stopNextServer();
  await stopEmbeddedPostgres();
}

const singleLock = app.requestSingleInstanceLock();
if (!singleLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      await createWindow();
      await ensurePortAvailable(APP_PORT);
      const config = loadOrCreateConfig();
      const pgPaths = getPgPaths();
      const databaseUrl = `postgresql://${PG_USER}:${encodeURIComponent(config.pgPassword)}@127.0.0.1:${PG_PORT}/${PG_DB}?schema=public`;

      await startEmbeddedPostgres(pgPaths, config.pgPassword);
      await applySchemaMigrations(pgPaths, databaseUrl, config.pgPassword);
      await runInitialSeed(databaseUrl);
      startNextServer(databaseUrl, config.authSecret, pgPaths.pgDump);
      await waitForHealth();

      if (mainWindow) {
        await mainWindow.loadURL(`http://127.0.0.1:${APP_PORT}`);
      }
    } catch (error) {
      dialog.showErrorBox(
        "Échec du démarrage",
        error instanceof Error ? error.message : String(error)
      );
      await cleanup();
      app.quit();
    }
  });

  app.on("before-quit", async (event) => {
    if (!isShuttingDown) {
      event.preventDefault();
      await cleanup();
      app.exit(0);
    }
  });

  app.on("window-all-closed", async () => {
    await cleanup();
    app.quit();
  });
}
