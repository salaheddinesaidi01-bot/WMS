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
  username: z.string().trim().min(1, "L'identifiant est requis."),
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

    const { username, password } = parsed.data;
    const user = await prisma.user.findUnique({
      where: { username },
    });

    if (!user) {
      recordFailedLogin(ip);
      return NextResponse.json(
        { error: "Identifiant ou mot de passe incorrect." },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      recordFailedLogin(ip);
      return NextResponse.json(
        { error: "Identifiant ou mot de passe incorrect." },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    clearLoginAttempts(ip);

    const token = await signSessionToken({
      sub: user.id,
      username: user.username,
    });

    const response = NextResponse.json(
      {
        ok: true,
        user: { username: user.username },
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
