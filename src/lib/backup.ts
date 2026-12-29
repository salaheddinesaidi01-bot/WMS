import { mkdir, readdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/prisma";

const BACKUP_ROOT = path.join(process.cwd(), "backups");
const MAX_BACKUPS_PER_WORKSPACE = 30;
const SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]+\.json$/;
const SAFE_WS_RE = /^[a-zA-Z0-9_-]+$/;

export interface BackupFileInfo {
  filename: string;
  sizeBytes: number;
  createdAt: string;
}

export interface WorkspaceBackupPayload {
  schemaVersion: number;
  exportedAt: string;
  reason: string;
  workspaceId: string;
  counts: Record<string, number>;
  data: {
    workspace: unknown;
    warehouses: unknown[];
    products: unknown[];
    warehouseStocks: unknown[];
    stockMovements: unknown[];
    customers: unknown[];
    suppliers: unknown[];
    purchases: unknown[];
    purchaseItems: unknown[];
    orders: unknown[];
    orderItems: unknown[];
    creditNotes: unknown[];
    codLedgerEntries: unknown[];
    employees: unknown[];
    salaryPayments: unknown[];
    employeeAbsences: unknown[];
    employeeAttendances: unknown[];
    employeeLeaves: unknown[];
    rawMaterials: unknown[];
    rawMaterialMovements: unknown[];
    productionRecipeItems: unknown[];
    productionRuns: unknown[];
  };
}

function getWorkspaceBackupDir(workspaceId: string): string {
  if (!SAFE_WS_RE.test(workspaceId)) {
    throw new Error("Identifiant de workspace invalide.");
  }
  return path.join(BACKUP_ROOT, workspaceId);
}

export async function exportWorkspaceBackup(
  workspaceId: string,
  reason = "manual"
): Promise<WorkspaceBackupPayload> {
  const [
    workspace,
    warehouses,
    products,
    warehouseStocks,
    stockMovements,
    customers,
    suppliers,
    purchases,
    purchaseItems,
    orders,
    orderItems,
    creditNotes,
    codLedgerEntries,
    employees,
    salaryPayments,
    employeeAbsences,
    employeeAttendances,
    employeeLeaves,
    rawMaterials,
    rawMaterialMovements,
    productionRecipeItems,
    productionRuns,
  ] = await Promise.all([
    prisma.workspace.findUnique({ where: { id: workspaceId } }),
    prisma.warehouse.findMany({ where: { workspaceId } }),
    prisma.product.findMany({ where: { workspaceId } }),
    prisma.warehouseStock.findMany({
      where: { warehouse: { workspaceId } },
    }),
    prisma.stockMovement.findMany({ where: { workspaceId } }),
    prisma.customer.findMany({ where: { workspaceId } }),
    prisma.supplier.findMany({ where: { workspaceId } }),
    prisma.purchase.findMany({ where: { workspaceId } }),
    prisma.purchaseItem.findMany({
      where: { purchase: { workspaceId } },
    }),
    prisma.order.findMany({ where: { workspaceId } }),
    prisma.orderItem.findMany({
      where: { order: { workspaceId } },
    }),
    prisma.creditNote.findMany({ where: { workspaceId } }),
    prisma.codLedgerEntry.findMany({ where: { workspaceId } }),
    prisma.employee.findMany({ where: { workspaceId } }),
    prisma.salaryPayment.findMany({ where: { workspaceId } }),
    prisma.employeeAbsence.findMany({ where: { workspaceId } }),
    prisma.employeeAttendance.findMany({ where: { workspaceId } }),
    prisma.employeeLeave.findMany({ where: { workspaceId } }),
    prisma.rawMaterial.findMany({ where: { workspaceId } }),
    prisma.rawMaterialMovement.findMany({ where: { workspaceId } }),
    prisma.productionRecipeItem.findMany({
      where: { product: { workspaceId } },
    }),
    prisma.productionRun.findMany({ where: { workspaceId } }),
  ]);

  const data = {
    workspace,
    warehouses,
    products,
    warehouseStocks,
    stockMovements,
    customers,
    suppliers,
    purchases,
    purchaseItems,
    orders,
    orderItems,
    creditNotes,
    codLedgerEntries,
    employees,
    salaryPayments,
    employeeAbsences,
    employeeAttendances,
    employeeLeaves,
    rawMaterials,
    rawMaterialMovements,
    productionRecipeItems,
    productionRuns,
  };

  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    reason,
    workspaceId,
    counts: {
      products: products.length,
      customers: customers.length,
      suppliers: suppliers.length,
      orders: orders.length,
      purchases: purchases.length,
      stockMovements: stockMovements.length,
      codLedgerEntries: codLedgerEntries.length,
      employees: employees.length,
      creditNotes: creditNotes.length,
      rawMaterials: rawMaterials.length,
      rawMaterialMovements: rawMaterialMovements.length,
      productionRecipeItems: productionRecipeItems.length,
      productionRuns: productionRuns.length,
    },
    data,
  };
}

export async function listBackups(workspaceId: string): Promise<BackupFileInfo[]> {
  const dir = getWorkspaceBackupDir(workspaceId);
  try {
    const names = await readdir(dir);
    const jsonNames = names.filter((n) => SAFE_FILENAME_RE.test(n));
    const infos: BackupFileInfo[] = [];
    for (const filename of jsonNames) {
      try {
        const s = await stat(path.join(dir, filename));
        infos.push({
          filename,
          sizeBytes: s.size,
          createdAt: s.mtime.toISOString(),
        });
      } catch {
        // ignore vanished file
      }
    }
    infos.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return infos;
  } catch {
    return [];
  }
}

export async function saveBackupToDisk(
  workspaceId: string,
  reason = "auto"
): Promise<BackupFileInfo> {
  const dir = getWorkspaceBackupDir(workspaceId);
  await mkdir(dir, { recursive: true });

  const payload = await exportWorkspaceBackup(workspaceId, reason);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const safeReason = reason.replace(/[^a-z0-9_-]/gi, "").toLowerCase() || "auto";
  const filename = `backup-${safeReason}-${stamp}.json`;
  const fullPath = path.join(dir, filename);
  const content = JSON.stringify(payload, null, 2);

  await writeFile(fullPath, content, "utf8");
  const s = await stat(fullPath);

  // Rotation: keep latest MAX_BACKUPS_PER_WORKSPACE files
  const all = await listBackups(workspaceId);
  if (all.length > MAX_BACKUPS_PER_WORKSPACE) {
    const toDelete = all.slice(MAX_BACKUPS_PER_WORKSPACE);
    await Promise.all(
      toDelete.map((f) => unlink(path.join(dir, f.filename)).catch(() => undefined))
    );
  }

  return {
    filename,
    sizeBytes: s.size,
    createdAt: s.mtime.toISOString(),
  };
}

export async function readBackupFile(
  workspaceId: string,
  filename: string
): Promise<string | null> {
  const base = path.basename(filename);
  if (!SAFE_FILENAME_RE.test(base)) return null;
  const fullPath = path.join(getWorkspaceBackupDir(workspaceId), base);
  try {
    return await readFile(fullPath, "utf8");
  } catch {
    return null;
  }
}

export async function ensureDailyAutoBackup(
  workspaceId: string
): Promise<BackupFileInfo | null> {
  const todayKey = new Date().toISOString().slice(0, 10);
  const existing = await listBackups(workspaceId);
  const hasToday = existing.some((b) => b.createdAt.slice(0, 10) === todayKey);
  if (hasToday) return existing[0] ?? null;
  try {
    return await saveBackupToDisk(workspaceId, "auto");
  } catch (err) {
    console.error("[ensureDailyAutoBackup]", err);
    return null;
  }
}
