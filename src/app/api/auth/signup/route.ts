import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/session-token";

const signupSchema = z.object({
  companyName: z
    .string()
    .trim()
    .min(2, "Le nom de l'entreprise doit contenir au moins 2 caractères.")
    .max(100),
  storeName: z
    .string()
    .trim()
    .min(2, "Le nom de la boutique doit contenir au moins 2 caractères.")
    .max(100),
  currency: z.string().trim().min(2).max(6).default("DZD"),
  name: z
    .string()
    .trim()
    .min(2, "Votre nom complet est requis.")
    .max(100),
  email: z.string().trim().email("Adresse e-mail invalide."),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  password: z
    .string()
    .min(6, "Le mot de passe doit contenir au moins 6 caractères.")
    .max(100),
  requireSupplierOnPurchase: z.boolean().optional(),
  requireClientOnSale: z.boolean().optional(),
  showFiscalFields: z.boolean().optional(),
  profitMode: z.enum(["REAL", "CASH"]).optional(),
  enableClientsModule: z.boolean().optional(),
  enableSuppliersModule: z.boolean().optional(),
  enablePersonnelModule: z.boolean().optional(),
  enableProductionModule: z.boolean().optional(),
});

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const parsed = signupSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Données invalides." },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const email = data.email.toLowerCase();

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return NextResponse.json(
        { error: "Un compte utilise déjà cette adresse e-mail." },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(data.password, 12);
    const baseSlug = slugify(data.companyName) || "workspace";
    const uniqueSlug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          name: data.name,
          phone: data.phone ?? "",
          passwordHash,
        },
      });

      const workspace = await tx.workspace.create({
        data: {
          name: data.companyName,
          slug: uniqueSlug,
          storeName: data.storeName,
          currency: data.currency.toUpperCase(),
          phone: data.phone ?? "",
          email,
          requireSupplierOnPurchase: data.requireSupplierOnPurchase ?? false,
          requireClientOnSale: data.requireClientOnSale ?? false,
          showFiscalFields: data.showFiscalFields ?? true,
          profitMode: data.profitMode ?? "REAL",
          enableClientsModule: data.enableClientsModule ?? true,
          enableSuppliersModule: data.enableSuppliersModule ?? true,
          enablePersonnelModule: data.enablePersonnelModule ?? true,
          enableProductionModule: data.enableProductionModule ?? false,
        },
      });

      await tx.membership.create({
        data: {
          workspaceId: workspace.id,
          userId: user.id,
          role: "OWNER",
        },
      });

      await tx.warehouse.create({
        data: {
          workspaceId: workspace.id,
          name: "Entrepôt Principal",
          wilaya: "Alger",
          isDefault: true,
        },
      });

      await tx.courierConfig.createMany({
        data: [
          {
            workspaceId: workspace.id,
            provider: "YALIDINE",
            label: "Yalidine Express",
            isActive: false,
          },
          {
            workspaceId: workspace.id,
            provider: "ZREXPRESS",
            label: "ZR Express",
            isActive: false,
          },
        ],
      });

      return { user, workspace };
    });

    const token = await signSessionToken({
      sub: created.user.id,
      email: created.user.email,
      name: created.user.name,
      workspaceId: created.workspace.id,
      role: "OWNER",
    });

    const response = NextResponse.json(
      { ok: true, workspaceId: created.workspace.id },
      { status: 201 }
    );
    response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    return response;
  } catch (error) {
    console.error("[auth/signup] Erreur :", error);
    return NextResponse.json(
      { error: "Impossible de provisionner l'espace de travail." },
      { status: 500 }
    );
  }
}
