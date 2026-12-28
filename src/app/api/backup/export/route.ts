import { NextResponse } from "next/server";
import { getSession, hasRole } from "@/lib/auth";
import { exportWorkspaceBackup, saveBackupToDisk } from "@/lib/backup";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  }
  if (!hasRole(session, ["OWNER"])) {
    return NextResponse.json(
      { error: "Réservé au propriétaire du compte." },
      { status: 403 }
    );
  }

  try {
    const payload = await exportWorkspaceBackup(session.workspaceId, "manual");
    await saveBackupToDisk(session.workspaceId, "manual").catch(() => undefined);

    await prisma.auditLog.create({
      data: {
        workspaceId: session.workspaceId,
        userId: session.sub,
        action: "BACKUP_EXPORTED",
        entityType: "Workspace",
        entityId: session.workspaceId,
        afterData: payload.counts,
      },
    });

    const dateTag = new Date().toISOString().slice(0, 10);
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="erp-backup-${dateTag}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[GET /api/backup/export]", err);
    return NextResponse.json(
      { error: "Erreur lors de la génération de la sauvegarde." },
      { status: 500 }
    );
  }
}
