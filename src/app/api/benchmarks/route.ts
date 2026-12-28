import { NextResponse } from "next/server";
import { runStaticScanSync } from "@/lib/scanner/engine";
import type { CodeFileInput } from "@/types";

interface BenchmarkFixture {
  id: string;
  title: string;
  expectedRuleIds: string[];
  expectedSafe: boolean;
  files: CodeFileInput[];
}

const FIXTURES: BenchmarkFixture[] = [
  {
    id: "fx-sqli-ts",
    title: "Template SQL Injection (TS)",
    expectedRuleIds: ["CS-SQLI-001"],
    expectedSafe: false,
    files: [
      {
        path: "src/repo/users.ts",
        content:
          'export async function findUser(db: any, q: string) {\n  return db.query(`SELECT id, email FROM users WHERE name = \'${q}\'`);\n}',
      },
    ],
  },
  {
    id: "fx-sqli-safe",
    title: "Parameterized SQL Baseline (TS)",
    expectedRuleIds: [],
    expectedSafe: true,
    files: [
      {
        path: "src/repo/users.ts",
        content:
          'export async function findUser(db: any, q: string) {\n  return db.query("SELECT id, email FROM users WHERE name = $1", [q]);\n}',
      },
    ],
  },
  {
    id: "fx-xss-react",
    title: "React dangerouslySetInnerHTML Sink",
    expectedRuleIds: ["CS-XSS-002"],
    expectedSafe: false,
    files: [
      {
        path: "src/components/Bio.tsx",
        content:
          'export function Bio({ html }: { html: string }) {\n  return <div dangerouslySetInnerHTML={{ __html: html }} />;\n}',
      },
    ],
  },
  {
    id: "fx-xss-safe",
    title: "DOMPurify Sanitized JSX",
    expectedRuleIds: [],
    expectedSafe: true,
    files: [
      {
        path: "src/components/Bio.tsx",
        content:
          'import DOMPurify from "isomorphic-dompurify";\nexport function Bio({ html }: { html: string }) {\n  return <div dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(html) }} />;\n}',
      },
    ],
  },
  {
    id: "fx-cmd-py",
    title: "Python Subprocess Shell Injection",
    expectedRuleIds: ["CS-CMDI-003"],
    expectedSafe: false,
    files: [
      {
        path: "app/jobs.py",
        content:
          'import subprocess\ndef zip_folder(name: str):\n    subprocess.run(f"zip -r {name}.zip ./data", shell=True)\n',
      },
    ],
  },
  {
    id: "fx-secret-jwt",
    title: "Hardcoded JWT Fallback Secret",
    expectedRuleIds: ["CS-JWT-006"],
    expectedSafe: false,
    files: [
      {
        path: "src/lib/jwt.ts",
        content: 'const secret = process.env.JWT_SECRET || "insecure-default-key";',
      },
    ],
  },
  {
    id: "fx-rbac-route",
    title: "Unprotected Mutating DELETE API Route",
    expectedRuleIds: ["CS-RBAC-017"],
    expectedSafe: false,
    files: [
      {
        path: "src/app/api/admin/route.ts",
        content:
          'import { NextResponse } from "next/server";\nexport async function DELETE(req: Request) {\n  return NextResponse.json({ ok: true });\n}',
      },
    ],
  },
  {
    id: "fx-rbac-safe",
    title: "RBAC-Protected DELETE API Route",
    expectedRuleIds: [],
    expectedSafe: true,
    files: [
      {
        path: "src/app/api/admin/route.ts",
        content:
          'import { NextResponse } from "next/server";\nimport { requireRole } from "@/lib/auth";\nexport async function DELETE(req: Request) {\n  const guard = await requireRole("admin");\n  if (!guard.ok) return guard.response;\n  return NextResponse.json({ ok: true });\n}',
      },
    ],
  },
];

export async function GET() {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  let totalDurationMs = 0;

  const cases = FIXTURES.map((fx) => {
    const out = runStaticScanSync(fx.files);
    totalDurationMs += out.durationMs;
    const detectedIds = out.findings.map((f) => f.ruleId);

    if (fx.expectedSafe) {
      if (detectedIds.length === 0) tn += 1;
      else fp += detectedIds.length;
    } else {
      for (const expected of fx.expectedRuleIds) {
        if (detectedIds.includes(expected)) tp += 1;
        else fn += 1;
      }
      for (const got of detectedIds) {
        if (!fx.expectedRuleIds.includes(got)) fp += 1;
      }
    }

    const passed = fx.expectedSafe
      ? detectedIds.length === 0
      : fx.expectedRuleIds.every((id) => detectedIds.includes(id));

    return {
      id: fx.id,
      title: fx.title,
      expectedSafe: fx.expectedSafe,
      expectedRuleIds: fx.expectedRuleIds,
      detectedRuleIds: detectedIds,
      score: out.score,
      durationMs: out.durationMs,
      passed,
    };
  });

  const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);

  return NextResponse.json({
    summary: {
      totalCases: cases.length,
      passedCases: cases.filter((c) => c.passed).length,
      tp,
      fp,
      tn,
      fn,
      precision: Number(precision.toFixed(4)),
      recall: Number(recall.toFixed(4)),
      f1: Number(f1.toFixed(4)),
      totalDurationMs,
    },
    cases,
  });
}
