import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/rbac";
import { deleteScanById, getScanDetail, recordAuditLog } from "@/lib/db";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const viewer = await requireRole(req, "viewer");
  if (!viewer.ok) return viewer.response;
  const { id } = await context.params;
  const detail = getScanDetail(viewer.user.id, id);
  if (!detail) {
    return NextResponse.json({ error: "Scan not found" }, { status: 404 });
  }
  return NextResponse.json(detail);
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const guard = await requireRole(req, "admin");
  if (!guard.ok) {
    if (guard.session) recordAuditLog(guard.session.user.id, {
      actorName: guard.session.actorName,
      actorRole: guard.session.role,
      action: "RBAC_DENIED",
      resourceType: "scan",
      resourceId: id,
      detail: `Blocked scan deletion (${id}) for '${guard.session?.role}' role (admin required).`,
    });
    return guard.response;
  }

  const deleted = deleteScanById(guard.user.id, id, guard.actorName, guard.role);
  if (!deleted) {
    return NextResponse.json({ error: "Scan not found" }, { status: 404 });
  }
  return NextResponse.json({ deleted: true, id });
}
