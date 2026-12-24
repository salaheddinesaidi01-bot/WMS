import type { WorkspaceRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export interface CodShellData {
  workspace: {
    id: string;
    name: string;
    storeName: string;
    currency: string;
  };
  workspaces: Array<{
    id: string;
    name: string;
    role: WorkspaceRole;
  }>;
  pendingConfirmCount: number;
  readyToShipCount: number;
  lowStockCount: number;
}

export async function getCodShellData(
  userId: string,
  workspaceId: string
): Promise<CodShellData> {
  const [workspace, memberships, pendingConfirmCount, readyToShipCount, lowRows] =
    await Promise.all([
      prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: { id: true, name: true, storeName: true, currency: true },
      }),
      prisma.membership.findMany({
        where: { userId, isActive: true },
        include: {
          workspace: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.order.count({
        where: {
          workspaceId,
          status: { in: ["NEW", "CALLBACK"] },
        },
      }),
      prisma.order.count({
        where: {
          workspaceId,
          status: { in: ["CONFIRMED", "PREPARED"] },
        },
      }),
      prisma.$queryRaw<Array<{ count: number }>>`
        SELECT COUNT(DISTINCT p."id")::int AS count
        FROM "Product" p
        JOIN "WarehouseStock" ws ON ws."productId" = p."id"
        WHERE p."workspaceId" = ${workspaceId}
          AND p."isActive" = true
          AND ws."quantityAvailable" <= p."alertLevel"
      `,
    ]);

  return {
    workspace: workspace ?? {
      id: workspaceId,
      name: "Mon Espace",
      storeName: "Ma Boutique",
      currency: "DZD",
    },
    workspaces: memberships.map((m) => ({
      id: m.workspace.id,
      name: m.workspace.name,
      role: m.role,
    })),
    pendingConfirmCount,
    readyToShipCount,
    lowStockCount: lowRows[0]?.count ?? 0,
  };
}
