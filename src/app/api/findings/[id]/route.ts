import { NextResponse } from "next/server";
import { z } from "zod";
import { describeError } from "@/lib/validation";
import { requireRole } from "@/lib/auth/rbac";
import { recordAuditLog, updateFindingStatus } from "@/lib/db";

const PatchFindingSchema = z.object({
  status: z.enum(["open", "in_review", "mitigated", "false_positive"]),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const viewer = await requireRole(req, "viewer");
  if (!viewer.ok) return viewer.response;
  const { id } = await context.params;
  let parsed: z.infer<typeof PatchFindingSchema>;
  try {
    parsed = PatchFindingSchema.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      { error: describeError(err, "Invalid status payload") },
      { status: 400 }
    );
  }

  const requiredRole = parsed.status === "in_review" ? "analyst" : "admin";
  const guard = await requireRole(req, requiredRole);
  if (!guard.ok) {
    if (guard.session) recordAuditLog(guard.session.user.id, {
      actorName: guard.session.actorName,
      actorRole: guard.session.role,
      action: "RBAC_DENIED",
      resourceType: "finding",
      resourceId: id,
      detail: `Blocked status change to '${parsed.status}' for '${guard.session?.role}' (requires ${requiredRole}).`,
    });
    return guard.response;
  }

  const updated = updateFindingStatus(guard.user.id, id, parsed.status, guard.actorName, guard.role);
  if (!updated) {
    return NextResponse.json({ error: "Finding not found" }, { status: 404 });
  }
  return NextResponse.json({ finding: updated });
}
