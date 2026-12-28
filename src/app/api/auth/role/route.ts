import { NextResponse } from "next/server";
import { z } from "zod";
import { describeError } from "@/lib/validation";
import { requireRole, ROLE_COOKIE_NAME, signRoleToken } from "@/lib/auth/rbac";
import { recordAuditLog } from "@/lib/db";

const RoleSchema = z.object({
  role: z.enum(["viewer", "analyst", "admin"]),
});

export async function GET(req: Request) {
  const session = await requireRole(req, "viewer");
  if (!session.ok) return session.response;
  return NextResponse.json({ role: session.role, actorName: session.actorName });
}

export async function POST(req: Request) {
  const session = await requireRole(req, "viewer");
  if (!session.ok) return session.response;
  try {
    const body = RoleSchema.parse(await req.json());
    recordAuditLog(session.user.id, {
      actorName: session.actorName,
      actorRole: body.role,
      action: "RBAC_ROLE_SWITCHED",
      resourceType: "session",
      resourceId: body.role,
      detail: `Switched workspace RBAC role from '${session.role}' to '${body.role}'`,
    });

    const response = NextResponse.json({ role: body.role, actorName: session.actorName });
    response.cookies.set(ROLE_COOKIE_NAME, signRoleToken(body.role), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return response;
  } catch (err) {
    return NextResponse.json({ error: describeError(err, "Invalid role payload") }, { status: 400 });
  }
}
