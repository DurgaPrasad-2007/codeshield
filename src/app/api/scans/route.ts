import { NextResponse } from "next/server";
import { z } from "zod";
import { describeError } from "@/lib/validation";
import { requireRole } from "@/lib/auth/rbac";
import {
  createScanFromAnalysis,
  getScanDetail,
  listProjects,
  listScans,
  recordAuditLog,
} from "@/lib/db";
import { runSecurityScan } from "@/lib/scanner/engine";

const CreateScanSchema = z.object({
  projectName: z.string().trim().min(2, "use at least 2 characters").max(120, "use 120 characters or fewer"),
  framework: z.string().trim().min(1).max(80).default("Next.js / TypeScript"),
  environment: z.string().trim().min(1).max(40).default("staging"),
  triggerType: z.string().trim().min(1).max(40).default("manual-scan"),
  files: z
    .array(
      z.object({
        path: z.string().trim().min(1, "enter a file name").max(260, "use 260 characters or fewer"),
        content: z.string().min(1, "add some code or remove the file").max(250_000, "keep each file under 250,000 characters"),
      })
    )
    .min(1)
    .max(25),
});

export async function GET(req: Request) {
  const viewer = await requireRole(req, "viewer");
  if (!viewer.ok) return viewer.response;
  return NextResponse.json({
    projects: listProjects(viewer.user.id),
    scans: listScans(viewer.user.id),
  });
}

export async function POST(req: Request) {
  const guard = await requireRole(req, "analyst");
  if (!guard.ok) {
    if (guard.session) recordAuditLog(guard.session.user.id, {
      actorName: guard.session.actorName,
      actorRole: guard.session.role,
      action: "RBAC_DENIED",
      resourceType: "scan",
      resourceId: "new",
      detail: `Blocked scan creation for '${guard.session?.role}' role (requires analyst or admin).`,
    });
    return guard.response;
  }

  try {
    const parsed = CreateScanSchema.parse(await req.json());
    const analysis = await runSecurityScan(parsed.files);
    const scan = createScanFromAnalysis({
      userId: guard.user.id,
      projectName: parsed.projectName,
      framework: parsed.framework,
      environment: parsed.environment,
      triggerType: parsed.triggerType,
      analysis,
      actorName: guard.actorName,
      actorRole: guard.role,
    });
    const detail = getScanDetail(guard.user.id, scan.id);
    return NextResponse.json({ scan, detail, analysis }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: describeError(err, "Invalid scan request") },
      { status: 400 }
    );
  }
}
