import { z } from "zod";
import { describeError } from "@/lib/validation";
import { requireRole } from "@/lib/auth/rbac";
import { createScanFromAnalysis, getScanDetail, recordAuditLog } from "@/lib/db";
import { runSecurityScan } from "@/lib/scanner/engine";

const StreamScanSchema = z.object({
  projectName: z.string().trim().min(2, "use at least 2 characters").max(120, "use 120 characters or fewer"),
  framework: z.string().trim().min(1).max(80).default("Next.js / TypeScript"),
  environment: z.string().trim().min(1).max(40).default("staging"),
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

export async function POST(req: Request) {
  const guard = await requireRole(req, "analyst");
  if (!guard.ok) {
    if (guard.session) recordAuditLog(guard.session.user.id, {
      actorName: guard.session.actorName,
      actorRole: guard.session.role,
      action: "RBAC_DENIED",
      resourceType: "scan-stream",
      resourceId: "stream",
      detail: `Blocked SSE scan stream for '${guard.session?.role}' role (requires analyst or admin).`,
    });
    return guard.response;
  }

  let parsed: z.infer<typeof StreamScanSchema>;
  try {
    parsed = StreamScanSchema.parse(await req.json());
  } catch (err) {
    return new Response(
      JSON.stringify({ error: describeError(err, "Invalid scan payload") }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
        );
      };

      try {
        send("status", { stage: "init", message: `Queued ${parsed.files.length} file(s) for analysis...` });
        const analysis = await runSecurityScan(parsed.files);

        for (const stage of analysis.stages) {
          send("stage", stage);
        }

        const scan = createScanFromAnalysis({
          userId: guard.user.id,
          projectName: parsed.projectName,
          framework: parsed.framework,
          environment: parsed.environment,
          triggerType: "sse-live-scan",
          analysis,
          actorName: guard.actorName,
          actorRole: guard.role,
        });

        const detail = getScanDetail(guard.user.id, scan.id);
        send("complete", { scan, detail, analysis });
      } catch (err) {
        send("error", {
          message: err instanceof Error ? err.message : "Scan pipeline failed",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
