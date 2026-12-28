import { NextResponse } from "next/server";
import { z } from "zod";
import { describeError } from "@/lib/validation";
import { assertSafeExternalTarget, evaluateHeaders } from "@/lib/headers/auditor";
import { requireRole } from "@/lib/auth/rbac";
import { recordAuditLog } from "@/lib/db";

const HeaderAuditSchema = z.object({
  target: z.string().trim().min(1).max(500),
});

export async function POST(req: Request) {
  const session = await requireRole(req, "viewer");
  if (!session.ok) return session.response;

  let body: z.infer<typeof HeaderAuditSchema>;
  try {
    body = HeaderAuditSchema.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      { error: describeError(err, "Invalid audit target") },
      { status: 400 }
    );
  }

  if (body.target === "local-vulnerable" || body.target === "local-hardened") {
    const reqUrl = new URL(req.url);
    const routePath =
      body.target === "local-vulnerable"
        ? "/api/targets/vulnerable"
        : "/api/targets/hardened";
    const localUrl = `${reqUrl.origin}${routePath}`;
    const started = performance.now();
    const res = await fetch(localUrl, { cache: "no-store" });
    const latencyMs = Math.max(1, Math.round(performance.now() - started));

    const rawHeaders: Record<string, string> = {};
    res.headers.forEach((value, key) => {
      rawHeaders[key] = value;
    });
    const setCookies =
      typeof res.headers.getSetCookie === "function"
        ? res.headers.getSetCookie()
        : rawHeaders["set-cookie"]
        ? [rawHeaders["set-cookie"]]
        : [];

    const result = evaluateHeaders(
      localUrl,
      "local-sandbox",
      res.status,
      latencyMs,
      rawHeaders,
      setCookies
    );

    recordAuditLog(session.user.id, {
      actorName: session.actorName,
      actorRole: session.role,
      action: "HEADER_AUDIT_RUN",
      resourceType: "endpoint",
      resourceId: routePath,
      detail: `Audited ${routePath} -> ${result.score}/100 (Grade ${result.grade})`,
    });

    return NextResponse.json(result);
  }

  try {
    const safeUrl = await assertSafeExternalTarget(body.target);
    const started = performance.now();
    const res = await fetch(safeUrl.toString(), {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    const latencyMs = Math.max(1, Math.round(performance.now() - started));

    const rawHeaders: Record<string, string> = {};
    res.headers.forEach((value, key) => {
      rawHeaders[key] = value;
    });
    const setCookies =
      typeof res.headers.getSetCookie === "function"
        ? res.headers.getSetCookie()
        : rawHeaders["set-cookie"]
        ? [rawHeaders["set-cookie"]]
        : [];

    const result = evaluateHeaders(
      safeUrl.toString(),
      "live-http",
      res.status,
      latencyMs,
      rawHeaders,
      setCookies
    );

    recordAuditLog(session.user.id, {
      actorName: session.actorName,
      actorRole: session.role,
      action: "HEADER_AUDIT_RUN",
      resourceType: "external-url",
      resourceId: safeUrl.hostname,
      detail: `Audited ${safeUrl.origin} -> ${result.score}/100 (Grade ${result.grade})`,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to audit URL" },
      { status: 400 }
    );
  }
}
