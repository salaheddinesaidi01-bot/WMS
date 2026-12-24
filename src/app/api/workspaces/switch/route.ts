import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/session-token";

const switchSchema = z.object({
  workspaceId: z.string().min(1),
});

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Session expirée." }, { status: 401 });
  }

  const body: unknown = await request.json();
  const parsed = switchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Workspace invalide." }, { status: 400 });
  }

  const membership = await prisma.membership.findUnique({
    where: {
      workspaceId_userId: {
        workspaceId: parsed.data.workspaceId,
        userId: session.sub,
      },
    },
  });

  if (!membership || !membership.isActive) {
    return NextResponse.json({ error: "Accès refusé." }, { status: 403 });
  }

  const token = await signSessionToken({
    sub: session.sub,
    email: session.email,
    name: session.name,
    workspaceId: membership.workspaceId,
    role: membership.role,
  });

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
  return response;
}
