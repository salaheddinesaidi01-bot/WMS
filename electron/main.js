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
let nextExitInfo = null;
let pgStartedByUs = false;
let isShuttingDown = false;
let logStream = null;
const recentServerLogs = [];

function getLogFilePath() {
  return path.join(app.getPath("userData"), "app.log");
}

function initLogger() {
  const dir = app.getPath("userData");
  fs.mkdirSync(dir, { recursive: true });
  logStream = fs.createWriteStream(getLogFilePath(), { flags: "a" });
  logLine("==========================================");
  logLine(`Démarrage Mini-ERP v${app.getVersion()} (${process.platform} ${process.arch})`);
}

function logLine(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  if (logStream && !logStream.destroyed) {
    logStream.write(`${line}\n`);
  }
  recentServerLogs.push(line);
  if (recentServerLogs.length > 40) {
    recentServerLogs.shift();
  }
}

function appendChildOutput(tag, chunk) {
  const text = chunk.toString("utf8");
  for (const raw of text.split(/\r?\n/)) {
    const trimmed = raw.trimEnd();
    if (trimmed) logLine(`[${tag}] ${trimmed}`);
  }
}

function setSplashStatus(text) {
  logLine(`[status] ${text}`);
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const escaped = JSON.stringify(text);
  mainWindow.webContents
    .executeJavaScript(
      `var el = document.getElementById("status"); if (el) el.textContent = ${escaped};`,
      true
    )
    .catch(() => {});
}

function getResourcesBase() {
  return app.isPackaged
    ? process.resourcesPath
    : path.resolve(__dirname, "..");
}

function getStandaloneDir() {
  const base = getResourcesBase();
  return app.isPackaged
    ? path.join(base, "standalone")
    : path.join(base, ".next", "standalone");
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

function execQuiet(file, args, options = {}) {
  return execFileAsync(file, args, {
    windowsHide: true,
    timeout: 20000,
    ...options,
  });
}

function readOwnPostgresPort(dataDir) {
  const pidFile = path.join(dataDir, "postmaster.pid");
  if (!fs.existsSync(pidFile)) return null;
  const lines = fs.readFileSync(pidFile, "utf8").split(/\r?\n/);
  const port = Number.parseInt(lines[3] ?? "", 10);
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : null;
}

function isLocalPortFree(port) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once("error", () => resolve(false));
    tester.once("listening", () => {
      tester.close(() => resolve(true));
    });
    tester.listen(port, "127.0.0.1");
  });
}

async function findFreeLocalPort(startPort = PG_PORT) {
  for (let p = startPort; p <= startPort + 30; p += 1) {
    if (await isLocalPortFree(p)) return p;
  }
  return new Promise((resolve, reject) => {
    const tester = net.createServer();
    tester.once("error", reject);
    tester.once("listening", () => {
      const addr = tester.address();
      const port = typeof addr === "object" && addr ? addr.port : startPort;
      tester.close(() => resolve(port));
    });
    tester.listen(0, "127.0.0.1");
  });
}

async function waitForPostgres(pgPaths, pgPort, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await execQuiet(pgPaths.pgIsReady, [
        "-h",
        "127.0.0.1",
        "-p",
        String(pgPort),
        "-U",
        PG_USER,
      ]);
      return;
    } catch {
      await sleep(500);
    }
  }
  const pgLogPath = path.join(app.getPath("userData"), "postgres.log");
  let tail = "";
  if (fs.existsSync(pgLogPath)) {
    const lines = fs.readFileSync(pgLogPath, "utf8").trim().split(/\r?\n/);
    tail = `\n\n${lines.slice(-10).join("\n")}`;
  }
  throw new Error(`Délai dépassé lors du démarrage de PostgreSQL embarqué.${tail}`);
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
    setSplashStatus("Initialisation de la base PostgreSQL (1er lancement)…");
    fs.mkdirSync(dataDir, { recursive: true });
    const pwFile = path.join(app.getPath("userData"), ".pgpass-init");
    fs.writeFileSync(pwFile, pgPassword, { mode: 0o600 });
    try {
      await execQuiet(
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
      logLine("initdb terminé avec succès.");
    } finally {
      if (fs.existsSync(pwFile)) fs.unlinkSync(pwFile);
    }
  }

  // Vérifie UNIQUEMENT si NOTRE propre instance pgdata tourne déjà (pas un autre PostgreSQL sur 5433)
  let ownRunning = false;
  let pgPort = PG_PORT;
  try {
    await execQuiet(pgPaths.pgCtl, ["-D", dataDir, "status"]);
    ownRunning = true;
    pgPort = readOwnPostgresPort(dataDir) || PG_PORT;
    logLine(`Instance PostgreSQL interne déjà active sur 127.0.0.1:${pgPort}`);
  } catch {
    ownRunning = false;
  }

  if (!ownRunning) {
    pgPort = await findFreeLocalPort(PG_PORT);
    if (pgPort !== PG_PORT) {
      logLine(`Port ${PG_PORT} occupé par un autre service — utilisation du port libre ${pgPort}.`);
    }
    setSplashStatus(`Démarrage du moteur PostgreSQL embarqué (port ${pgPort})…`);
    const pgStartProc = spawn(
      pgPaths.pgCtl,
      [
        "-D",
        dataDir,
        "-l",
        logFile,
        "-W",
        "-o",
        `-p ${pgPort} -h 127.0.0.1`,
        "start",
      ],
      {
        env,
        windowsHide: true,
        detached: true,
        stdio: "ignore",
      }
    );
    pgStartProc.on("error", (err) => {
      logLine(`[pg_ctl:error] ${err.message}`);
    });
    pgStartProc.unref();
    pgStartedByUs = true;
    await waitForPostgres(pgPaths, pgPort);
    logLine("PostgreSQL prêt sur 127.0.0.1:" + pgPort);
  }

  try {
    const { stdout } = await execQuiet(
      pgPaths.psql,
      [
        "-h",
        "127.0.0.1",
        "-p",
        String(pgPort),
        "-U",
        PG_USER,
        "-d",
        "postgres",
        "-tAc",
        `SELECT 1 FROM pg_database WHERE datname='${PG_DB}'`,
      ],
      { env }
    );
    if (stdout.trim() !== "1") {
      await execQuiet(
        pgPaths.createdb,
        [
          "-h",
          "127.0.0.1",
          "-p",
          String(pgPort),
          "-U",
          PG_USER,
          PG_DB,
        ],
        { env }
      );
      logLine(`Base ${PG_DB} créée.`);
    }
  } catch (err) {
    throw new Error(`Impossible de créer/vérifier la base ${PG_DB} sur le port ${pgPort} : ${err.message}`);
  }

  return pgPort;
}

async function stopEmbeddedPostgres() {
  if (!pgStartedByUs) return;
  const pgPaths = getPgPaths();
  const dataDir = path.join(app.getPath("userData"), "pgdata");
  try {
    await execQuiet(pgPaths.pgCtl, ["-D", dataDir, "-m", "fast", "stop"]);
    logLine("PostgreSQL arrêté proprement.");
  } catch {
    // Processus déjà arrêté
  } finally {
    pgStartedByUs = false;
  }
}

async function applySchemaMigrations(pgPaths, pgPort, databaseUrl, pgPassword) {
  setSplashStatus("Application des migrations de la base…");
  const base = getResourcesBase();
  const migrationsDir = path.join(base, "prisma", "migrations");
  if (!fs.existsSync(migrationsDir)) return;

  const env = { ...process.env, DATABASE_URL: databaseUrl, PGPASSWORD: pgPassword };

  await execQuiet(
    pgPaths.psql,
    [
      "-h",
      "127.0.0.1",
      "-p",
      String(pgPort),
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

    const { stdout } = await execQuiet(
      pgPaths.psql,
      [
        "-h",
        "127.0.0.1",
        "-p",
        String(pgPort),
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

    await execQuiet(
      pgPaths.psql,
      [
        "-h",
        "127.0.0.1",
        "-p",
        String(pgPort),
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

    await execQuiet(
      pgPaths.psql,
      [
        "-h",
        "127.0.0.1",
        "-p",
        String(pgPort),
        "-U",
        PG_USER,
        "-d",
        PG_DB,
        "-c",
        `INSERT INTO "_wms_applied_migrations" (name) VALUES ('${name.replace(/'/g, "''")}');`,
      ],
      { env }
    );
    logLine(`Migration appliquée : ${name}`);
  }
}

function getPrismaEngineEnv(standaloneDir) {
  const engineFile = path.join(
    standaloneDir,
    "node_modules",
    ".prisma",
    "client",
    process.platform === "win32"
      ? "query_engine-windows.dll.node"
      : "libquery_engine-debian-openssl-3.0.x.so.node"
  );
  if (fs.existsSync(engineFile)) {
    return { PRISMA_QUERY_ENGINE_LIBRARY: engineFile };
  }
  return {};
}

async function runInitialSeed(databaseUrl) {
  setSplashStatus("Vérification du compte administrateur et des paramètres…");
  const base = getResourcesBase();
  const seedScript = path.join(base, "scripts", "init-standalone-db.mjs");
  if (!fs.existsSync(seedScript)) return;

  const standaloneDir = getStandaloneDir();
  const engineEnv = getPrismaEngineEnv(standaloneDir);

  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [seedScript], {
      cwd: standaloneDir,
      windowsHide: true,
      env: {
        ...process.env,
        ...engineEnv,
        ELECTRON_RUN_AS_NODE: "1",
        DATABASE_URL: databaseUrl,
      },
      // IMPORTANT sous Windows GUI : ne jamais utiliser stdio: "inherit"
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout.on("data", (chunk) => appendChildOutput("seed", chunk));
    child.stderr.on("data", (chunk) => appendChildOutput("seed:err", chunk));
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Le script d'initialisation a échoué (code ${code}).`));
    });
  });
}

function startNextServer(appPort, databaseUrl, authSecret, pgDumpPath) {
  setSplashStatus(`Démarrage du serveur applicatif local (port ${appPort})…`);
  const standaloneDir = getStandaloneDir();
  const serverEntry = path.join(standaloneDir, "server.js");

  if (!fs.existsSync(serverEntry)) {
    throw new Error(
      `Serveur Next.js standalone introuvable : ${serverEntry}. Lancez npm run build && npm run electron:prepare.`
    );
  }

  const engineEnv = getPrismaEngineEnv(standaloneDir);
  nextExitInfo = null;

  logLine(`Lancement Next.js sur le port ${appPort} : ${serverEntry}`);
  nextProcess = spawn(process.execPath, [serverEntry], {
    cwd: standaloneDir,
    windowsHide: true,
    env: {
      ...process.env,
      ...engineEnv,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      HOSTNAME: "0.0.0.0", // Écoute sur toutes les interfaces pour le réseau local (LAN)
      PORT: String(appPort),
      DATABASE_URL: databaseUrl,
      AUTH_SECRET: authSecret,
      COOKIE_SECURE: "false",
      PG_DUMP_PATH: pgDumpPath,
    },
    // IMPORTANT sous Windows GUI : piper stdout/stderr évite les crashes EBADF/inherit
    stdio: ["ignore", "pipe", "pipe"],
  });

  nextProcess.stdout.on("data", (chunk) => appendChildOutput("next", chunk));
  nextProcess.stderr.on("data", (chunk) => appendChildOutput("next:err", chunk));
  nextProcess.on("error", (err) => {
    logLine(`[next:spawn-error] ${err.message}`);
    nextExitInfo = { code: -1, error: err.message };
  });
  nextProcess.on("exit", (code, signal) => {
    logLine(`[next:exit] code=${code} signal=${signal ?? "none"}`);
    nextExitInfo = { code, signal };
  });
}

function waitForHealth(appPort, timeoutMs = 60000) {
  setSplashStatus("Vérification de la disponibilité du serveur…");
  const deadline = Date.now() + timeoutMs;
  let lastStatus = null;
  let lastBody = "";
  let lastErr = null;

  return new Promise((resolve, reject) => {
    const failWithDetail = (prefix) => {
      const tail = recentServerLogs.slice(-12).join("\n");
      const detail = [
        prefix,
        lastStatus !== null ? `Dernier statut HTTP : ${lastStatus}` : null,
        lastBody ? `Réponse : ${lastBody.slice(0, 220)}` : null,
        lastErr ? `Erreur réseau : ${lastErr}` : null,
        `Journal : ${getLogFilePath()}`,
        tail ? `\nDernières lignes du journal :\n${tail}` : null,
      ]
        .filter(Boolean)
        .join("\n");
      reject(new Error(detail));
    };

    const attempt = () => {
      if (nextExitInfo && !isShuttingDown) {
        failWithDetail(
          `Le serveur interne s'est arrêté prématurément (code ${nextExitInfo.code}).`
        );
        return;
      }

      const req = http.get(
        {
          hostname: "127.0.0.1",
          port: appPort,
          path: "/api/health",
          timeout: 4000,
        },
        (res) => {
          let body = "";
          res.on("data", (chunk) => {
            if (body.length < 512) body += chunk.toString("utf8");
          });
          res.on("end", () => {
            lastStatus = res.statusCode ?? null;
            lastBody = body.trim();
            lastErr = null;
            if (res.statusCode === 200) {
              logLine("Serveur prêt (HTTP 200 sur /api/health).");
              resolve();
            } else if (Date.now() < deadline) {
              setTimeout(attempt, 600);
            } else {
              failWithDetail("Le serveur local ne répond pas correctement.");
            }
          });
        }
      );
      req.on("timeout", () => {
        req.destroy();
      });
      req.on("error", (err) => {
        lastErr = err.code || err.message;
        if (Date.now() < deadline) {
          setTimeout(attempt, 500);
        } else {
          failWithDetail("Délai dépassé lors du démarrage du serveur local.");
        }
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

function canBindHost(port, host) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once("error", (err) => {
      if (err && (err.code === "EAFNOSUPPORT" || err.code === "EADDRNOTAVAIL")) {
        resolve(true);
      } else {
        resolve(false);
      }
    });
    tester.once("listening", () => {
      tester.close(() => resolve(true));
    });
    tester.listen({ port, host, exclusive: true });
  });
}

function isHttpPortSilent(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const req = http.get(
      { hostname: host, port, path: "/api/health", timeout: 800 },
      (res) => {
        res.resume();
        // Un serveur HTTP répond déjà sur ce port !
        resolve(false);
      }
    );
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
    req.on("error", (err) => {
      // ECONNREFUSED => rien n'écoute sur ce port
      resolve(Boolean(err && err.code === "ECONNREFUSED"));
    });
    req.end();
  });
}

async function isAppPortFree(port) {
  const [silentV4, v4Loopback, v4Any, v6Loopback] = await Promise.all([
    isHttpPortSilent(port, "127.0.0.1"),
    canBindHost(port, "127.0.0.1"),
    canBindHost(port, "0.0.0.0"),
    canBindHost(port, "::1"),
  ]);
  return silentV4 && v4Loopback && v4Any && v6Loopback;
}

async function findFreeAppPort(startPort = APP_PORT) {
  for (let p = startPort; p <= startPort + 30; p += 1) {
    if (await isAppPortFree(p)) {
      if (p !== startPort) {
        logLine(`Port ${startPort} occupé par une autre application — utilisation du port ${p}.`);
      }
      return p;
    }
  }
  throw new Error(
    `Aucun port libre trouvé entre ${startPort} et ${startPort + 30}.`
  );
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
      await execQuiet("taskkill", ["/pid", String(pid), "/T", "/F"]);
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
  if (logStream && !logStream.destroyed) {
    logStream.end();
  }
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
      initLogger();
      await createWindow();
      const appPort = await findFreeAppPort(APP_PORT);
      const config = loadOrCreateConfig();
      const pgPaths = getPgPaths();
      const pgPort = await startEmbeddedPostgres(pgPaths, config.pgPassword);
      const databaseUrl = `postgresql://${PG_USER}:${encodeURIComponent(config.pgPassword)}@127.0.0.1:${pgPort}/${PG_DB}?schema=public`;

      await applySchemaMigrations(pgPaths, pgPort, databaseUrl, config.pgPassword);
      await runInitialSeed(databaseUrl);
      startNextServer(appPort, databaseUrl, config.authSecret, pgPaths.pgDump);
      await waitForHealth(appPort);

      if (mainWindow) {
        await mainWindow.loadURL(`http://127.0.0.1:${appPort}`);
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      logLine(`[FATAL] ${msg}`);
      dialog.showErrorBox("Échec du démarrage", msg);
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
