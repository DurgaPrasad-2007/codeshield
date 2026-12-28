"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, Copy, Loader2, XCircle } from "lucide-react";
import { ScoreRing } from "./ScoreRing";
import { HeadersArt } from "./Art";
import { NextStep } from "./NextStep";
import { Banner, PageHeader } from "./ui";
import type { HeaderAuditResult } from "@/types";

const LOCAL_TARGETS = [
  { id: "local-vulnerable", label: "Insecure demo" },
  { id: "local-hardened", label: "Hardened demo" },
];
const CHECKED = [
  "Content-Security-Policy",
  "Strict-Transport-Security",
  "X-Frame-Options",
  "X-Content-Type-Options",
  "Referrer-Policy",
  "Permissions-Policy",
  "Access-Control-Allow-Origin",
  "X-Powered-By",
  "Set-Cookie flags",
];
const ORDER = ["fail", "warn", "pass"];
const STATUS = {
  pass: { label: "Pass", tone: "bg-success", icon: CheckCircle2 },
  warn: { label: "Warning", tone: "bg-warning", icon: AlertCircle },
  fail: { label: "Fail", tone: "bg-danger", icon: XCircle },
};

export function HeadersClient() {
  const [url, setUrl] = useState("");
  const [running, setRunning] = useState<string | null>(null);
  const [runs, setRuns] = useState(0);
  const [error, setError] = useState<{ text: string; field: boolean } | null>(null);
  const [result, setResult] = useState<HeaderAuditResult | null>(null);
  const [copy, setCopy] = useState<{ key: string; ok: boolean } | null>(null);

  const audit = async (target: string) => {
    const custom = !target.startsWith("local-");
    setRunning(target);
    setRuns((n) => n + 1);
    setError(null);
    try {
      const res = await fetch("/api/headers-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target }),
      });
      const data = (await res.json()) as HeaderAuditResult & { error?: string };
      if (!res.ok) {
        setResult(null);
        setError({ text: data.error ?? "The check failed.", field: custom });
      } else setResult(data);
    } catch {
      setResult(null);
      setError({ text: "The target could not be reached. Check the address and your connection.", field: custom });
    } finally {
      setRunning(null);
    }
  };

  const copySnippet = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopy({ key, ok: true });
    } catch {
      setCopy({ key, ok: false });
    }
    setTimeout(() => setCopy(null), 2000);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Headers" description="Grade the security headers and cookie flags that a URL actually returns." />

      <div className="card relative space-y-4 p-4 sm:p-5">
        {runs > 0 && <span key={runs} aria-hidden className="orbit" />}
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (url.trim()) audit(url.trim());
            else {
              setResult(null);
              setError({ text: "Enter a URL to check, such as https://example.com.", field: true });
            }
          }}
        >
          <label htmlFor="target-url" className="text-sm font-medium">
            URL to check
          </label>
          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
            <input
              id="target-url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              aria-invalid={error?.field ?? false}
              aria-describedby="target-help"
              className="input"
            />
            <button type="submit" disabled={running !== null} className="btn btn-primary sm:w-32">
              {running && !running.startsWith("local-") && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Check URL
            </button>
          </div>
          <p id="target-help" className="mt-1.5 text-xs text-muted-foreground">
            Public addresses only. Private, loopback and cloud metadata addresses are blocked.
          </p>
        </form>

        <div className="flex flex-wrap items-center gap-2 border-t pt-4">
          <span className="hint mr-1">Or try a built-in demo</span>
          {LOCAL_TARGETS.map((t) => (
            <button key={t.id} onClick={() => audit(t.id)} disabled={running !== null} className="btn btn-secondary btn-sm">
              {running === t.id && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
              {t.label}
            </button>
          ))}
        </div>

        {error && <Banner notice={{ kind: "err", text: error.text }} />}
      </div>

      {!result ? (
        <section className="card grid gap-6 p-5 sm:p-8 lg:grid-cols-12" aria-label="What gets checked">
          <div className="lg:col-span-4">
            <HeadersArt className="mb-5 max-w-64" />
            <h2 className="section-title">{running ? "Checking…" : "No results yet"}</h2>
            <p className="hint mt-1 max-w-xs">Enter a URL or pick a demo. Each response is checked for these.</p>
          </div>
          <ul className="grid gap-x-8 sm:grid-cols-2 lg:col-span-8 lg:grid-cols-3">
            {CHECKED.map((name) => (
              <li key={name} className="break-words border-t py-3 font-mono text-xs text-muted-foreground">
                {name}
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <div className={`space-y-6 ${running ? "opacity-50" : ""}`} aria-busy={running !== null}>
          <section className="rise card flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center" aria-label="Result summary">
            <div className="min-w-0">
              <h2 className="break-all font-mono text-base">{result.targetUrl}</h2>
              <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                HTTP {result.statusCode} · {result.latencyMs} ms · {result.mode === "local-sandbox" ? "built-in demo" : "live request"}
              </p>
              <ul className="mt-3 space-y-1">
                {result.cookieFindings.map((finding) => (
                  <li key={finding} className="hint break-words">
                    {finding}
                  </li>
                ))}
              </ul>
            </div>
            <ScoreRing score={result.score} grade={result.grade} />
          </section>

          <ul className="card divide-y overflow-hidden" aria-label="Header checks, failures first">
            {[...result.checks]
              .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status))
              .map((item, i) => {
                const s = STATUS[item.status];
                return (
                  <li key={item.header} className="rise grid min-w-0 gap-3 p-4 sm:p-5 lg:grid-cols-12 lg:gap-6" style={{ "--i": i } as React.CSSProperties}>
                    <div className="min-w-0 lg:col-span-3">
                      <span className={`badge border-transparent font-semibold text-primary-foreground ${s.tone}`}>
                        <s.icon className="size-3.5" aria-hidden /> {s.label}
                      </span>
                      <h3 className="mt-1.5 break-words font-mono text-sm">{item.header}</h3>
                    </div>
                    <pre className="code-block h-fit min-w-0 lg:col-span-4">{item.value ?? "Header not sent"}</pre>
                    <div className="min-w-0 space-y-1.5 lg:col-span-5">
                      <p className="hint">{item.impact}</p>
                      <p className="break-words text-sm">
                        <span className="font-semibold">{item.status === "pass" ? "Note: " : "Fix: "}</span>
                        {item.recommendation}
                      </p>
                    </div>
                  </li>
                );
              })}
          </ul>

          <div className="grid gap-4 lg:grid-cols-2">
            {[
              { key: "nextjs", title: "Next.js configuration", code: result.fixSnippets.nextjs },
              { key: "fastapi", title: "FastAPI middleware", code: result.fixSnippets.fastapi },
            ].map((snippet) => (
              <section key={snippet.key} className="card min-w-0 space-y-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="section-title">{snippet.title}</h2>
                  <button onClick={() => copySnippet(snippet.key, snippet.code)} className="btn btn-secondary btn-sm w-28" aria-live="polite">
                    <Copy className="size-3.5" aria-hidden />
                    {copy?.key === snippet.key ? (copy.ok ? "Copied" : "Copy failed") : "Copy"}
                  </button>
                </div>
                <pre className="code-block">{snippet.code}</pre>
              </section>
            ))}
          </div>
        </div>
      )}

      {result && <NextStep art="scan" text="Headers are one layer. Check the code behind them too." href="/scanner" label="Open scanner" />}
    </div>
  );
}
