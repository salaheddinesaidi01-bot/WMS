import React from "react";
import { NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getDocumentDetail } from "@/lib/queries/documents";
import { CommercialDocumentPdf } from "@/components/pdf/document-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { error: "Authentification requise." },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  const [doc, settings] = await Promise.all([
    getDocumentDetail(id),
    prisma.companySettings.findUnique({ where: { id: "default" } }),
  ]);

  if (!doc) {
    return NextResponse.json(
      { error: "Document introuvable." },
      { status: 404 }
    );
  }

  const company = {
    name: settings?.name ?? "Mon Entreprise",
    address: settings?.address ?? "",
    phone: settings?.phone ?? "",
    email: settings?.email ?? "",
    logo: settings?.logo ?? null,
    rc: settings?.rc ?? "",
    nif: settings?.nif ?? "",
    nis: settings?.nis ?? "",
    ai: settings?.ai ?? "",
    defaultCurrency: settings?.defaultCurrency ?? "DZD",
  };

  try {
    const buffer = await renderToBuffer(
      React.createElement(CommercialDocumentPdf, {
        document: doc,
        company,
      }) as React.ReactElement<React.ComponentProps<typeof CommercialDocumentPdf>> as unknown as Parameters<typeof renderToBuffer>[0]
    );

    const safeFilename = doc.number.replace(/[^A-Za-z0-9_-]/g, "_");
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${safeFilename}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[pdf] Erreur génération PDF :", error);
    return NextResponse.json(
      { error: "Impossible de générer le PDF." },
      { status: 500 }
    );
  }
}
