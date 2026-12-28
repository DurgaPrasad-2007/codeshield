import { after, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

process.env.CODESHIELD_DB_PATH = ":memory:";

import { runStaticScanSync } from "../src/lib/scanner/engine";
import { SCAN_PRESETS } from "../src/lib/scanner/presets";
import { applyPatch, parameterizeSql } from "../src/lib/scanner/patch";
import { assertSafeExternalTarget, evaluateHeaders } from "../src/lib/headers/auditor";
import { signRoleToken, verifyRoleToken } from "../src/lib/auth/rbac";
import { createSession, createUser } from "../src/lib/auth/accounts";
import {
  createScanFromAnalysis,
  deleteScanById,
  getScanDetail,
  listAllFindings,
  listAuditLogs,
  listScans,
  resetDbForTesting,
  seedSamples,
  updateFindingStatus,
} from "../src/lib/db";

import { GET as getHealth } from "../src/app/api/health/route";
import { GET as getBenchmarks } from "../src/app/api/benchmarks/route";
import { GET as getVulnerableTarget } from "../src/app/api/targets/vulnerable/route";
import { GET as getHardenedTarget } from "../src/app/api/targets/hardened/route";
import { POST as streamScan } from "../src/app/api/scans/stream/route";

describe("CodeShield Static Security Engine", () => {
  it("flags SQLi, XSS, hardcoded secrets, unauthenticated DELETE, and wildcard npm deps in vulnerable Next.js preset", () => {
    const preset = SCAN_PRESETS.find((p) => p.id === "preset-nextjs-checkout")!;
    const out = runStaticScanSync(preset.files);
    const rules = new Set(out.findings.map((f) => f.ruleId));

    assert.ok(rules.has("CS-SQLI-001"));
    assert.ok(rules.has("CS-XSS-002"));
    assert.ok(rules.has("CS-SEC-005"));
    assert.ok(rules.has("CS-JWT-006"));
    assert.ok(rules.has("CS-RBAC-017"));
    assert.ok(rules.has("CS-CFG-013"));
    assert.ok(rules.has("CS-DEP-018"));
    assert.ok(out.score < 50);
    assert.ok(out.surfaceNodes.length > 0);
    assert.ok(out.surfaceEdges.length > 0);
  });

  it("scores hardened baseline preset at 100 (A+) with zero false positives", () => {
    const preset = SCAN_PRESETS.find((p) => p.id === "preset-hardened-auth")!;
    const out = runStaticScanSync(preset.files);
    assert.equal(out.findings.length, 0);
    assert.equal(out.score, 100);
    assert.equal(out.grade, "A+");
  });
});

describe("HTTP Header Auditor & SSRF Guard", () => {
  it("blocks private metadata & loopback targets against SSRF", async () => {
    await assert.rejects(
      assertSafeExternalTarget("http://169.254.169.254/latest/meta-data"),
      /SSRF guard/
    );
    await assert.rejects(
      assertSafeExternalTarget("http://127.0.0.1:8080/admin"),
      /SSRF guard/
    );
    await assert.rejects(
      assertSafeExternalTarget("http://localhost:3000/api/health"),
      /SSRF guard/
    );
  });

  it("grades missing security headers & insecure cookies lower than hardened headers", () => {
    const weak = evaluateHeaders(
      "http://localhost/api/targets/vulnerable",
      "local-sandbox",
      200,
      3,
      { "access-control-allow-origin": "*", "x-powered-by": "Express" },
      ["sid=abc; Path=/"]
    );
    const strong = evaluateHeaders(
      "http://localhost/api/targets/hardened",
      "local-sandbox",
      200,
      2,
      {
        "content-security-policy": "default-src 'self'",
        "strict-transport-security": "max-age=63072000",
        "x-frame-options": "DENY",
        "x-content-type-options": "nosniff",
        "referrer-policy": "strict-origin-when-cross-origin",
        "permissions-policy": "camera=()",
      },
      ["sid=abc; Path=/; HttpOnly; Secure; SameSite=Strict"]
    );

    assert.ok(weak.score < 35);
    assert.equal(strong.score, 100);
    assert.equal(strong.grade, "A+");
  });
});

describe("HMAC RBAC Tokens & SQLite Persistence", () => {
  beforeEach(() => {
    resetDbForTesting();
  });

  after(() => {
    resetDbForTesting();
  });

  it("verifies valid signed role tokens and rejects tampered tokens to viewer", () => {
    const adminToken = signRoleToken("admin");
    assert.equal(verifyRoleToken(adminToken), "admin");

    const tampered = adminToken.replace("admin.", "admin.deadbeef");
    assert.equal(verifyRoleToken(tampered), "viewer");
  });

  it("seeds baseline scans and supports full scan create, finding triage, audit logs, and delete", () => {
    const me = { id: "usr-test", name: "Tester" };
    seedSamples(me);
    const initialScans = listScans(me.id);
    assert.equal(initialScans.length, 3);

    const analysis = runStaticScanSync([
      {
        path: "src/app/api/test/route.ts",
        content: 'const x = await db.query(`SELECT * FROM t WHERE id = ${id}`);',
      },
    ]);
    const created = createScanFromAnalysis({
      userId: me.id,
      projectName: "Test Service",
      framework: "Next.js",
      environment: "test",
      triggerType: "unit-test",
      analysis,
      actorName: "Security Analyst",
      actorRole: "analyst",
    });

    const detail = getScanDetail(me.id, created.id);
    assert.ok(detail);
    assert.ok(detail.findings.length >= 1);

    const findingId = detail.findings[0].id;
    const updated = updateFindingStatus(me.id, 
      findingId,
      "mitigated",
      "Lead Security Admin",
      "admin"
    );
    assert.equal(updated?.status, "mitigated");
    assert.ok(listAllFindings(me.id).some((f) => f.id === findingId && f.status === "mitigated"));
    assert.ok(listAuditLogs(me.id).some((l) => l.action === "FINDING_STATUS_UPDATED"));

    const deleted = deleteScanById(me.id, created.id, "Lead Security Admin", "admin");
    assert.equal(deleted, true);
    assert.equal(getScanDetail(me.id, created.id), null);
  });
});

describe("Next.js Route Handlers & SSE Stream", () => {
  beforeEach(() => {
    resetDbForTesting();
  });

  after(() => {
    resetDbForTesting();
  });

  it("returns ok from /api/health and 100% precision/recall on /api/benchmarks", async () => {
    seedSamples({ id: "usr-health", name: "Health" });
    const healthRes = await getHealth();
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { status: string; scansCount: number };
    assert.equal(healthJson.status, "ok");
    assert.equal(healthJson.scansCount, 3);

    const benchRes = await getBenchmarks();
    assert.equal(benchRes.status, 200);
    const benchJson = (await benchRes.json()) as {
      summary: { passedCases: number; totalCases: number; precision: number; recall: number; f1: number };
    };
    assert.equal(benchJson.summary.passedCases, benchJson.summary.totalCases);
    assert.equal(benchJson.summary.precision, 1);
    assert.equal(benchJson.summary.recall, 1);
    assert.equal(benchJson.summary.f1, 1);
  });

  it("emits contrasting security headers on vulnerable vs hardened local targets", async () => {
    const vulnRes = await getVulnerableTarget();
    const hardRes = await getHardenedTarget();

    assert.equal(vulnRes.headers.get("access-control-allow-origin"), "*");
    assert.equal(vulnRes.headers.get("content-security-policy"), null);
    assert.equal(hardRes.headers.get("x-frame-options"), "DENY");
    assert.equal(hardRes.headers.get("x-content-type-options"), "nosniff");
    assert.ok(hardRes.headers.get("content-security-policy"));
  });

  it("streams stage events and completion payload from POST /api/scans/stream", async () => {
    const req = new Request("http://localhost/api/scans/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectName: "SSE Smoke Test",
        framework: "Next.js",
        environment: "test",
        files: [
          {
            path: "src/app/api/items/route.ts",
            content: 'export async function DELETE() { return new Response("ok"); }',
          },
        ],
      }),
    });

    const user = await createUser({ email: "stream@example.com", name: "Stream", password: "a-long-password" });
    req.headers.set("cookie", `codeshield_session=${createSession(user!.id)}`);
    const res = await streamScan(req);
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.ok(text.includes("event: stage"));
    assert.ok(text.includes("event: complete"));
    assert.ok(text.includes("CS-RBAC-017"));
  });

  it("keeps light/dark theme switching decoupled from hardcoded html.dark SSR class", () => {
    const layoutSrc = fs.readFileSync(
      path.join(process.cwd(), "src", "app", "layout.tsx"),
      "utf8"
    );
    const cssSrc = fs.readFileSync(
      path.join(process.cwd(), "src", "app", "globals.css"),
      "utf8"
    );
    assert.ok(!/dark\s+h-full/.test(layoutSrc));
    assert.ok(cssSrc.includes('html[data-theme="light"]'));
    assert.ok(cssSrc.includes('html[data-theme="dark"]'));
  });
});

describe("Suggested fixes", () => {
  it("rewrites the flagged lines so a re-scan no longer reports them", () => {
    for (const preset of SCAN_PRESETS) {
      const files = preset.files.map((f) => ({ ...f }));
      const auto = runStaticScanSync(files).findings.filter((f) => f.autoFix);
      for (const f of auto) {
        const file = files.find((x) => x.path === f.filePath)!;
        const next = applyPatch(file.content, f.lineNumber, f.codeSnippet, f.patchedSnippet, f.fixImport);
        assert.ok(next, `${f.ruleId} did not apply`);
        file.content = next;
      }
      const left = runStaticScanSync(files).findings;
      assert.deepEqual(left.filter((f) => f.autoFix).map((f) => f.ruleId), [], preset.id);
      for (const file of files.filter((x) => x.path.endsWith(".json"))) JSON.parse(file.content);
    }
  });

  it("keeps the original query when parameterizing SQL", () => {
    assert.equal(
      parameterizeSql("  await db.query(`SELECT id FROM orders WHERE c LIKE '%${term}%'`);", false),
      '  await db.query("SELECT id FROM orders WHERE c LIKE $1", [`%${term}%`]);'
    );
    assert.equal(applyPatch("a\nb", 1, "missing", "c"), null);
  });
});
