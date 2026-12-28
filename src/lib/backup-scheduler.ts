import { prisma } from "@/lib/prisma";
import { saveBackupToDisk } from "@/lib/backup";

const TIME_ZONE = "Africa/Algiers";
const TARGET_HOUR = 23;
const TARGET_MINUTE = 59;

const GLOBAL_KEY = "__wmsDailyBackupSchedulerStarted";

/**
 * Calcule le délai en millisecondes jusqu'au prochain 23:59 (heure d'Algérie, UTC+1).
 */
export function getMsUntilNextAlgiers2359(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(now);

  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);

  const currentHour = get("hour") === 24 ? 0 : get("hour");
  const currentMinute = get("minute");
  const currentSecond = get("second");

  const secondsNow = currentHour * 3600 + currentMinute * 60 + currentSecond;
  const secondsTarget = TARGET_HOUR * 3600 + TARGET_MINUTE * 60;

  let diffSeconds = secondsTarget - secondsNow;
  if (diffSeconds <= 0) {
    diffSeconds += 24 * 3600;
  }

  return Math.max(1000, diffSeconds * 1000 - now.getMilliseconds());
}

async function runDailyBackupForAllWorkspaces(): Promise<void> {
  try {
    const workspaces = await prisma.workspace.findMany({
      select: { id: true },
    });
    for (const ws of workspaces) {
      try {
        const saved = await saveBackupToDisk(ws.id, "auto-23h59");
        await prisma.auditLog.create({
          data: {
            workspaceId: ws.id,
            userId: null,
            action: "BACKUP_AUTO_DAILY",
            entityType: "Workspace",
            entityId: ws.id,
            afterData: {
              filename: saved.filename,
              sizeBytes: saved.sizeBytes,
              schedule: "23:59 Africa/Algiers",
            },
          },
        });
        console.log(
          `[backup-scheduler] Sauvegarde automatique créée : ${ws.id}/${saved.filename} (${saved.sizeBytes} o)`
        );
      } catch (err) {
        console.error(
          `[backup-scheduler] Échec sauvegarde workspace ${ws.id}:`,
          err
        );
      }
    }
  } catch (err) {
    console.error("[backup-scheduler] Erreur lors de la liste des workspaces:", err);
  }
}

export function startDailyBackupScheduler(): void {
  const g = globalThis as Record<string, unknown>;
  if (g[GLOBAL_KEY]) return;
  g[GLOBAL_KEY] = true;

  const scheduleNext = () => {
    const delayMs = getMsUntilNextAlgiers2359();
    const minutes = Math.round(delayMs / 60000);
    console.log(
      `[backup-scheduler] Prochaine sauvegarde automatique à 23:59 (${TIME_ZONE}) dans ~${minutes} min.`
    );
    const timer = setTimeout(async () => {
      await runDailyBackupForAllWorkspaces();
      scheduleNext();
    }, delayMs);
    if (typeof timer.unref === "function") {
      timer.unref();
    }
  };

  scheduleNext();
}
