"use client";

import React, { useState } from "react";
import { ArrowRight, CheckCircle2, Loader2, Play, XCircle } from "lucide-react";
import { LayerArt } from "./Art";
import { NextStep } from "./NextStep";
import { SeverityBadge } from "./SeverityBadge";
import { Stats } from "./Stats";
import { Banner, PageHeader } from "./ui";
import type { Severity } from "@/types";

interface RuleCatalogItem {
  id: string;
  owaspCategory: string;
  cweId: string;
  title: string;
  severity: Severity;
  description: string;
  fixSummary: string;
}

interface BenchmarkResponse {
  summary: {
    totalCases: number;
    passedCases: number;
    tp: number;
    fp: number;
    tn: number;
    fn: number;
    precision: number;
    recall: number;
    f1: number;
    totalDurationMs: number;
  };
  cases: Array<{
    id: string;
    title: string;
    expectedSafe: boolean;
    expectedRuleIds: string[];
    detectedRuleIds: string[];
    score: number;
    durationMs: number;
    passed: boolean;
  }>;
}

const LAYERS = [
  { name: "Interface", tech: "Next.js 16 and Tailwind CSS 4", text: "App Router pages, light and dark themes, a keyboard command menu and a live scan stream." },
  { name: "API and access", tech: "Route handlers, Zod and HMAC", text: "Input validation, signed role cookies (viewer, analyst, admin), blocked internal addresses and security headers." },
  { name: "Analysis", tech: "TypeScript rules and FastAPI", text: "Deterministic code, secret and dependency rules, with an optional Python syntax-tree worker." },
  { name: "Storage", tech: "SQLite in WAL mode", text: "Projects, scans, findings, surface graphs and an append-only audit log, with no setup." },
];

export function ArchitectureClient({ rules }: { rules: RuleCatalogItem[] }) {
  const [query, setQuery] = useState("");
  const [benchmark, setBenchmark] = useState<BenchmarkResponse | null>(null);
  const [running, setRunning] = useState(false);
  const [failed, setFailed] = useState(false);

  const runBenchmark = async () => {
    setRunning(true);
    setFailed(false);
    try {
      const res = await fetch("/api/benchmarks");
      if (!res.ok) throw new Error();
      setBenchmark((await res.json()) as BenchmarkResponse);
    } catch {
      setFailed(true);
    } finally {
      setRunning(false);
    }
  };

  const filtered = rules.filter((r) =>
    `${r.id} ${r.cweId} ${r.title} ${r.owaspCategory}`.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div className="space-y-8">
      <PageHeader title="Rules & benchmarks" description="What the scanner looks for, how it is built, and a live measure of its accuracy.">
        <button onClick={runBenchmark} disabled={running} className="btn btn-primary w-40">
          {running ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Play className="size-4" aria-hidden />}
          {running ? "Running…" : "Run benchmark"}
        </button>
      </PageHeader>

      {failed && <Banner notice={{ kind: "err", text: "The benchmark did not run. Check that the server is up and try again." }} />}

      {benchmark && (
        <section className="rise card relative overflow-hidden" aria-label="Benchmark results">
          <span key={benchmark.summary.totalDurationMs} aria-hidden className="orbit" />
          <div className="border-b p-5">
            <h2 className="section-title">Benchmark results</h2>
            <p className="hint mt-1">Run just now against {benchmark.summary.totalCases} small code samples, some vulnerable and some safe.</p>
            <Stats
              className="mt-4"
              items={[
                ["Passed", `${benchmark.summary.passedCases}/${benchmark.summary.totalCases}`],
                ["Precision", `${(benchmark.summary.precision * 100).toFixed(1)}%`],
                ["Recall", `${(benchmark.summary.recall * 100).toFixed(1)}%`],
                ["F1 score", benchmark.summary.f1.toFixed(3)],
              ]}
            />
          </div>
          <ul className="divide-y">
            {benchmark.cases.map((c) => (
              <li key={c.id} className="grid gap-2 px-5 py-3 text-sm md:grid-cols-[minmax(0,1fr)_12rem_12rem_5rem] md:items-center">
                <span className="font-medium">{c.title}</span>
                <span className="text-xs text-muted-foreground">Expected: <span className="font-mono">{c.expectedSafe ? "nothing" : c.expectedRuleIds.join(", ")}</span></span>
                <span className="text-xs text-muted-foreground">Found: <span className="font-mono">{c.detectedRuleIds.join(", ") || "nothing"}</span></span>
                <span className="inline-flex items-center gap-1 text-xs font-medium">
                  {c.passed ? <CheckCircle2 className="size-4 text-success" aria-hidden /> : <XCircle className="size-4 text-danger" aria-hidden />}
                  {c.passed ? "Pass" : "Fail"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="section-title">How it is built</h2>
        {/* A request passes through these from left to right. */}
        <ol className="card mt-4 grid sm:grid-cols-2 xl:grid-cols-4">
          {LAYERS.map((layer, i) => (
            <li key={layer.name} className="rise relative border-t p-5 first:border-t-0 sm:[&:nth-child(2)]:border-t-0 sm:even:border-l xl:border-l xl:border-t-0 xl:first:border-l-0" style={{ "--i": i } as React.CSSProperties}>
              {i > 0 && (
                <span aria-hidden className="absolute -left-3 top-5 hidden size-6 items-center justify-center rounded-full border bg-card text-muted-foreground xl:flex">
                  <ArrowRight className="size-3.5" />
                </span>
              )}
              <LayerArt active={i} className="mb-3 w-20" />
              <h3 className="font-semibold">{layer.name}</h3>
              <p className="mt-1 text-xs font-medium text-primary">{layer.tech}</p>
              <p className="hint mt-2">{layer.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section>
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <h2 className="section-title">Rule catalog ({rules.length})</h2>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter by ID, CWE or title…" aria-label="Filter rules" className="input sm:w-72" />
        </div>
        {filtered.length === 0 && <p className="card hint mt-4 p-8 text-center">No rule matches “{query}”.</p>}
        <ul className={filtered.length ? "card divide-y overflow-hidden mt-4" : "hidden"}>
          {filtered.map((rule) => (
            <li key={rule.id} className="grid min-w-0 gap-2 p-4 transition-colors hover:bg-elevated/60 sm:px-5 lg:grid-cols-[10rem_minmax(0,5fr)_minmax(0,6fr)_5.5rem] lg:gap-6">
              <div className="flex items-center justify-between gap-2 lg:block">
                <p className="font-mono text-xs">{rule.id}</p>
                <p className="font-mono text-xs text-muted-foreground">{rule.cweId}</p>
                <span className="lg:hidden">
                  <SeverityBadge severity={rule.severity} />
                </span>
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold">{rule.title}</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">{rule.owaspCategory}</p>
              </div>
              <p className="hint">{rule.description}</p>
              <div className="hidden justify-self-end lg:block">
                <SeverityBadge severity={rule.severity} />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <NextStep art="scan" text="Try these rules on real code." href="/scanner" label="Open scanner" />
    </div>
  );
}
