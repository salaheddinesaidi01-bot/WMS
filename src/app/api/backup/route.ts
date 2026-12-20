import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const execFileAsync = promisify(execFile);

function timestampSlug(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}`;
}

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: "Authentification requise." },
      { status: 401 }
    );
  }

  const url = new URL(request.url);
  const format = url.searchParams.get("format") === "json" ? "json" : "sql";
  const slug = timestampSlug();

  if (format === "json") {
    try {
      const [
        companySettings,
        categories,
        products,
        suppliers,
        clients,
        documents,
        documentItems,
        payments,
        stockMovements,
        documentSequences,
      ] = await Promise.all([
        prisma.companySettings.findMany(),
        prisma.category.findMany(),
        prisma.product.findMany(),
        prisma.supplier.findMany(),
        prisma.client.findMany(),
        prisma.document.findMany(),
        prisma.documentItem.findMany(),
        prisma.payment.findMany(),
        prisma.stockMovement.findMany(),
        prisma.documentSequence.findMany(),
      ]);

      const payload = {
        meta: {
          application: "Mini-ERP Stock & Facturation",
          exportedAt: new Date().toISOString(),
          format: "json-v1",
        },
        data: {
          companySettings,
          categories,
          products,
          suppliers,
          clients,
          documents,
          documentItems,
          payments,
          stockMovements,
          documentSequences,
        },
      };

      const body = JSON.stringify(payload, null, 2);
      return new NextResponse(body, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="wms-backup-${slug}.json"`,
          "Cache-Control": "no-store",
        },
      });
    } catch (error) {
      console.error("[backup:json]", error);
      return NextResponse.json(
        { error: "Impossible de générer l'export JSON." },
        { status: 500 }
      );
    }
  }

  // Export SQL natif via pg_dump (exécuté sans shell pour éviter toute injection)
  const dbUrlRaw = process.env.DATABASE_URL;
  if (!dbUrlRaw) {
    return NextResponse.json(
      { error: "Variable DATABASE_URL manquante." },
      { status: 500 }
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(dbUrlRaw);
  } catch {
    return NextResponse.json(
      { error: "URL PostgreSQL invalide." },
      { status: 500 }
    );
  }

  const host = parsedUrl.hostname || "127.0.0.1";
  const port = parsedUrl.port || "5432";
  const dbName = parsedUrl.pathname.replace(/^\//, "");
  const dbUser = decodeURIComponent(parsedUrl.username || "postgres");
  const dbPassword = decodeURIComponent(parsedUrl.password || "");
  const pgDumpBin = process.env.PG_DUMP_PATH || "pg_dump";

  try {
    const { stdout } = await execFileAsync(
      pgDumpBin,
      [
        "--host",
        host,
        "--port",
        port,
        "--username",
        dbUser,
        "--dbname",
        dbName,
        "--clean",
        "--if-exists",
        "--no-owner",
        "--no-privileges",
      ],
      {
        env: { ...process.env, PGPASSWORD: dbPassword },
        maxBuffer: 100 * 1024 * 1024, // 100 Mo
        timeout: 60_000,
      }
    );

    return new NextResponse(stdout, {
      status: 200,
      headers: {
        "Content-Type": "application/sql; charset=utf-8",
        "Content-Disposition": `attachment; filename="wms-backup-${slug}.sql"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === "ENOENT") {
      return NextResponse.json(
        {
          error:
            "L'utilitaire pg_dump n'est pas installé sur ce serveur. Utilisez l'export JSON ou installez PostgreSQL client tools (inclus automatiquement dans l'installeur Windows Electron).",
        },
        { status: 501 }
      );
    }
    console.error("[backup:sql]", error);
    return NextResponse.json(
      { error: "Échec de la sauvegarde PostgreSQL (pg_dump)." },
      { status: 500 }
    );
  }
}
