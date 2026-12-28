import type { CodeFileInput } from "@/types";

export interface ScanPreset {
  id: string;
  name: string;
  framework: string;
  environment: string;
  description: string;
  files: CodeFileInput[];
}

export const SCAN_PRESETS: ScanPreset[] = [
  {
    id: "preset-nextjs-checkout",
    name: "Next.js E-Commerce Portal",
    framework: "Next.js 16 + SQLite",
    environment: "staging",
    description:
      "Multi-file checkout & admin API containing SQL injection, DOM XSS, unauthenticated DELETE, hardcoded secret, and build-check bypass.",
    files: [
      {
        path: "src/app/api/orders/route.ts",
        content: `import { NextResponse } from "next/server";
import { db } from "@/lib/db";

const STRIPE_SECRET = "sk_${"live"}_51DemoSyntheticKeyForCollegeAudit01";
const jwtSecret = process.env.JWT_SECRET || "dev-fallback-secret-123";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const term = searchParams.get("q") ?? "";
  const rows = await db.query(\`SELECT id, total, status FROM orders WHERE customer LIKE '%\${term}%'\`);
  return NextResponse.json({ rows, secretLoaded: Boolean(STRIPE_SECRET && jwtSecret) });
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const orderId = searchParams.get("id") ?? "";
  await db.query("DELETE FROM orders WHERE id = " + orderId);
  return NextResponse.json({ deleted: true });
}`,
      },
      {
        path: "src/components/ReviewCard.tsx",
        content: `"use client";

export function ReviewCard({ htmlBody, redirectTo }: { htmlBody: string; redirectTo: string }) {
  return (
    <article className="rounded-lg border p-4">
      <div dangerouslySetInnerHTML={{ __html: htmlBody }} />
      <a href={redirectTo}>Continue</a>
    </article>
  );
}`,
      },
      {
        path: "next.config.ts",
        content: `const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;`,
      },
      {
        path: "package.json",
        content: `{
  "name": "vulnerable-shop-demo",
  "dependencies": {
    "next": "16.1.0",
    "legacy-utils": "*"
  }
}`,
      },
    ],
  },
  {
    id: "preset-fastapi-saas",
    name: "FastAPI Multi-Tenant SaaS API",
    framework: "Python FastAPI + PostgreSQL",
    environment: "production",
    description:
      "Backend service with f-string SQL query, shell=True subprocess execution, MD5 password hashing, SSRF fetch, and wildcard CORS.",
    files: [
      {
        path: "app/routes/tenants.py",
        content: `import hashlib
import subprocess
import requests
from fastapi import APIRouter

router = APIRouter()
DEBUG = True
allow_origins = ["*"]

@router.post("/tenants/export")
async def export_tenant(tenant_id: str, webhook_url: str, cursor):
    cursor.execute(f"SELECT * FROM tenants WHERE id = '{tenant_id}'")
    digest = hashlib.md5(tenant_id.encode()).hexdigest()
    subprocess.run(f"tar -czf /tmp/{tenant_id}.tar.gz ./exports", shell=True)
    res = requests.get(webhook_url, verify=False)
    return {"digest": digest, "status": res.status_code}`,
      },
      {
        path: "requirements.txt",
        content: `fastapi==0.115.0
uvicorn
requests
pyyaml==5.4.1`,
      },
    ],
  },
  {
    id: "preset-hardened-auth",
    name: "Hardened Auth & Billing Gateway",
    framework: "Next.js 16 + TypeScript",
    environment: "production",
    description:
      "Reference security baseline using parameterized SQL, server-side RBAC, crypto.randomBytes, Zod validation, and strict compiler checks.",
    files: [
      {
        path: "src/app/api/billing/route.ts",
        content: `import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { db } from "@/lib/db";

const BodySchema = z.object({
  accountId: z.string().uuid(),
});

export async function POST(req: Request) {
  const guard = await requireRole("admin");
  if (!guard.ok) return guard.response;

  const parsed = BodySchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const nonce = crypto.randomBytes(16).toString("hex");
  const invoice = await db.query("SELECT id, amount_cents FROM invoices WHERE account_id = $1", [
    parsed.data.accountId,
  ]);
  return NextResponse.json({ invoice, nonce });
}`,
      },
      {
        path: "next.config.ts",
        content: `const nextConfig = {
  typescript: {
    ignoreBuildErrors: false,
  },
};

export default nextConfig;`,
      },
    ],
  },
];
