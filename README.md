# CodeShield — Full-Stack Web Security & OWASP Audit Portal

A full-stack **Web Security, Attack-Surface & RBAC Governance Platform** built with **Next.js 16 (App Router)**, **React 19**, **Tailwind CSS v4**, **Node 22 built-in SQLite (`node:sqlite` WAL)**, and an **optional Python FastAPI AST Worker**.

## Key Capabilities

1. **Multi-File Live SSE Scanner (`/scanner`):** Streams 5 analysis stages (`Parse -> OWASP & Secrets -> Python AST -> Attack Surface -> Score & Patches`) over Server-Sent Events, supports multi-file upload, and provides one-click **Apply Suggested Fix** diffs inside the editor.
2. **Interactive Attack-Surface Graph (`/surface`):** Maps HTTP Entry Routes -> Authentication/Schema Guards -> Sensitive Sinks (SQL, Shell, DOM, File/Network) as an interactive SVG topology.
3. **Live HTTP Header & Cookie Auditor (`/headers`):** Inspects `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `CORS`, `X-Powered-By`, and `Set-Cookie` flags (`HttpOnly`, `Secure`, `SameSite`) with built-in SSRF IP/DNS blocking and local vulnerable/hardened demo targets.
4. **RBAC Remediation & Immutable Audit Trail (`/findings`):** Server-side HMAC-SHA256 signed role enforcement (`Viewer` / `Analyst` / `Admin`) blocking unauthorized state changes (`403 Forbidden`) and recording every decision in SQLite `audit_logs`, plus Markdown/JSON report exports.
5. **Reproducible Benchmark Suite (`/architecture`):** Evaluates Precision, Recall, and F1 live against annotated vulnerable and hardened code fixtures.

## Architecture

```mermaid
flowchart LR
  UI["Next.js 16 App Router + Tailwind v4 UI"] -->|"SSE / REST + HMAC Cookie"| API["Route Handlers + Zod + RBAC Guard"]
  API -->|"Static & Supply-Chain Rules"| TS["TS Security & Attack-Surface Engine"]
  API -.->|"Optional HTTP"| PY["FastAPI Python AST Worker"]
  API -->|"WAL Persistence"| DB["SQLite (projects, scans, findings, surface, audit_logs)"]
```

## Quick Start (Zero-Config Single Command)

Requirements: **Node.js >= 22.5** (built-in `node:sqlite`).

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Verification Commands

```bash
npm run typecheck
npm test
npm run lint
npm run build
```

## Optional Python FastAPI AST Worker

```bash
cd python-worker
pip install -r requirements.txt
uvicorn app:app --host 127.0.0.1 --port 8001
```

Then set `PYTHON_WORKER_URL=http://127.0.0.1:8001` in `.env.local`.

## Deploy to Vercel

1. Create a [Turso](https://turso.tech) database (or add Turso from the Vercel Marketplace).
2. Set `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` and `CODESHIELD_SESSION_SECRET` in the Vercel project.
3. Import the repo, and deploy (if Vercel does not detect the services, set the Framework Preset to **Services**). `vercel.json` runs the Next.js app publicly and the Python worker privately; Vercel sets `PYTHON_WORKER_URL`, so do not set it yourself.

Without the Turso variables the app still boots, but uses a temporary SQLite file: accounts and scans vanish at any time and sign-in can fail between requests.

## Accounts

Sign up at `/signup`. Each account has a private workspace; the first account also receives any data created before accounts existed. There is no password reset (it needs an email service).

In production set `CODESHIELD_SESSION_SECRET` to a long random value, and serve the app over HTTPS: the session cookie is not sent over plain HTTP.
