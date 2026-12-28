import { NextResponse } from "next/server";
import { getSession, hasRole } from "@/lib/auth";
import { listBackups, saveBackupToDisk } from "@/lib/backup";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST() {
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
    const saved = await saveBackupToDisk(session.workspaceId, "auto");
    await prisma.auditLog.create({
      data: {
        workspaceId: session.workspaceId,
        userId: session.sub,
        action: "BACKUP_AUTO_CREATED",
        entityType: "Workspace",
        entityId: session.workspaceId,
        afterData: { filename: saved.filename, sizeBytes: saved.sizeBytes },
      },
    });
    const backups = await listBackups(session.workspaceId);
    return NextResponse.json({ ok: true, saved, backups });
  } catch (err) {
    console.error("[POST /api/backup/auto]", err);
    return NextResponse.json(
      { error: "Erreur lors de la sauvegarde automatique." },
      { status: 500 }
    );
  }
}
