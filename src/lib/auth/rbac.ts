/**
 * Who is calling an API route, and what their chosen role allows.
 * Accounts decide whose data is touched. The role is a preview the owner picks to try
 * analyst or viewer limits inside their own workspace.
 */
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { Role } from "@/types";
import { SESSION_COOKIE, userForToken, type User } from "./accounts";

export const ROLE_COOKIE_NAME = "codeshield_role";

const ROLE_WEIGHT: Record<Role, number> = {
  viewer: 1,
  analyst: 2,
  admin: 3,
};

function getSigningSecret(): string {
  return process.env.CODESHIELD_SESSION_SECRET ?? "codeshield-local-college-hmac-dev-key-v1";
}

export function signRoleToken(role: Role): string {
  const sig = crypto.createHmac("sha256", getSigningSecret()).update(role).digest("hex");
  return `${role}.${sig}`;
}

/** No cookie means the owner's own role; a cookie that does not verify means the least access. */
export function verifyRoleToken(token: string | undefined): Role {
  if (!token) return "admin";
  const [rawRole, rawSig = ""] = token.split(".", 2);
  if (rawRole !== "viewer" && rawRole !== "analyst" && rawRole !== "admin") return "viewer";
  const expected = Buffer.from(signRoleToken(rawRole).split(".")[1], "utf8");
  const actual = Buffer.from(rawSig, "utf8");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected) ? rawRole : "viewer";
}

export function readCookie(req: Request, name: string): string | undefined {
  const match = req.headers.get("cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return match?.slice(name.length + 1);
}

export interface Session {
  user: User;
  role: Role;
  actorName: string;
}

const signedOut = () => NextResponse.json({ error: "Sign in to continue." }, { status: 401 });

export async function requireRole(
  req: Request,
  minRole: Role
): Promise<({ ok: true } & Session) | { ok: false; session: Session | null; response: NextResponse }> {
  const user = userForToken(readCookie(req, SESSION_COOKIE));
  if (!user) return { ok: false, session: null, response: signedOut() };
  const role = verifyRoleToken(readCookie(req, ROLE_COOKIE_NAME));
  const session: Session = { user, role, actorName: user.name };
  if (ROLE_WEIGHT[role] >= ROLE_WEIGHT[minRole]) return { ok: true, ...session };
  return {
    ok: false,
    session,
    response: NextResponse.json(
      {
        error: `The ${role} role cannot do this because it needs ${minRole} access. Change the role in the top bar.`,
        requiredRole: minRole,
        currentRole: role,
      },
      { status: 403 }
    ),
  };
}
