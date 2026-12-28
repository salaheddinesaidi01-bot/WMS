import { NextRequest, NextResponse } from "next/server";
import { getSession, hasRole } from "@/lib/auth";
import { readBackupFile } from "@/lib/backup";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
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

  const file = request.nextUrl.searchParams.get("file") ?? "";
  if (!file) {
    return NextResponse.json({ error: "Nom de fichier requis." }, { status: 400 });
  }

  const content = await readBackupFile(session.workspaceId, file);
  if (!content) {
    return NextResponse.json({ error: "Sauvegarde introuvable." }, { status: 404 });
  }

  return new NextResponse(content, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file.replace(/[^a-zA-Z0-9._-]/g, "")}"`,
      "Cache-Control": "no-store",
    },
  });
}
