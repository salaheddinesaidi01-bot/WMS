import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/session-token";
import {
  checkLoginRateLimit,
  clearLoginAttempts,
  getClientIp,
  recordFailedLogin,
} from "@/lib/rate-limit";

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Veuillez saisir une adresse e-mail valide."),
  password: z.string().min(1, "Le mot de passe est requis."),
});

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const limit = checkLoginRateLimit(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `Trop de tentatives échouées. Réessayez dans ${limit.retryAfterSeconds} seconde(s).`,
      },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(limit.retryAfterSeconds),
        },
      }
    );
  }

  try {
    const body: unknown = await request.json();
    const parsed = loginSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Identifiants invalides." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          where: { isActive: true },
          orderBy: { createdAt: "asc" },
          take: 1,
        },
      },
    });

    if (!user) {
      recordFailedLogin(ip);
      return NextResponse.json(
        { error: "E-mail ou mot de passe incorrect." },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!valid) {
      recordFailedLogin(ip);
      return NextResponse.json(
        { error: "E-mail ou mot de passe incorrect." },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const membership = user.memberships[0];
    if (!membership) {
      return NextResponse.json(
        { error: "Aucun espace de travail actif associé à ce compte." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    clearLoginAttempts(ip);

    const token = await signSessionToken({
      sub: user.id,
      email: user.email,
      name: user.name,
      workspaceId: membership.workspaceId,
      role: membership.role,
    });

    const response = NextResponse.json(
      {
        ok: true,
        user: { email: user.email, name: user.name, role: membership.role },
      },
      { headers: NO_STORE_HEADERS }
    );
    response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    return response;
  } catch (error) {
    console.error("[auth/login] Erreur :", error);
    return NextResponse.json(
      { error: "Erreur serveur lors de la connexion." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
