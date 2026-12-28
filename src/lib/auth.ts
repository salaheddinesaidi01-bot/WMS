import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { WorkspaceRole } from "@prisma/client";
import {
  SESSION_COOKIE_NAME,
  type SessionPayload,
  verifySessionToken,
} from "./session-token";

export async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }
  return verifySessionToken(token);
}

export async function requireSession(): Promise<SessionPayload> {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }
  return session;
}

export function hasRole(
  session: SessionPayload,
  allowedRoles: readonly WorkspaceRole[]
): boolean {
  return allowedRoles.includes(session.role);
}

export function checkRole(
  session: SessionPayload,
  allowedRoles: readonly WorkspaceRole[],
  errorMessage = "Accès refusé : vous n'avez pas les permissions nécessaires."
): { ok: false; error: string } | null {
  if (!hasRole(session, allowedRoles)) {
    return { ok: false, error: errorMessage };
  }
  return null;
}
