import { NextResponse } from "next/server";
import { listAllFindings, listAuditLogs } from "@/lib/db";
import { requireRole } from "@/lib/auth/rbac";

export async function GET(req: Request) {
  const guard = await requireRole(req, "viewer");
  if (!guard.ok) return guard.response;
  return NextResponse.json({
    findings: listAllFindings(guard.user.id),
    auditLogs: listAuditLogs(guard.user.id, 80),
  });
}
