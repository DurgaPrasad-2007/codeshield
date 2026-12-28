"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Circle } from "lucide-react";
import { NextStep } from "./NextStep";
import { StepArt } from "./Art";
import { SeverityBadge, StatusBadge } from "./SeverityBadge";
import { SEVERITY } from "./severity";
import { Stats } from "./Stats";
import { cn } from "@/lib/utils";
import { Banner, EmptyState, PageHeader, plural } from "./ui";
import type { FindingRecord, ScanRecord, SurfaceEdge, SurfaceNode } from "@/types";

interface ScanDetail {
  scan: ScanRecord;
  findings: FindingRecord[];
  surfaceNodes: SurfaceNode[];
  surfaceEdges: SurfaceEdge[];
}

type Risk = SurfaceNode["risk"];

const RISK: Record<Risk, { label: string; color: string; text: string; fill: string; on: string; icon: typeof Circle }> = {
  critical: { label: "Critical", color: SEVERITY.critical.color, text: "text-sev-critical", fill: SEVERITY.critical.fill, on: SEVERITY.critical.on, icon: AlertTriangle },
  high: { label: "High risk", color: SEVERITY.high.color, text: "text-sev-high", fill: SEVERITY.high.fill, on: SEVERITY.high.on, icon: AlertTriangle },
  guarded: { label: "Guarded", color: "var(--success)", text: "text-success", fill: "bg-success", on: "text-primary-foreground", icon: CheckCircle2 },
  neutral: { label: "No finding", color: "var(--muted-foreground)", text: "text-muted-foreground", fill: "bg-muted-foreground", on: "text-primary-foreground", icon: Circle },
};

const KIND_LABELS = { entry: "Entry point", guard: "Guard", service: "Service", sink: "Sensitive call" };
const COLUMNS = [
  { x: 140, title: "Entry points", kinds: ["entry"] },
  { x: 480, title: "Auth and validation", kinds: ["guard", "service"] },
  { x: 820, title: "Sensitive calls", kinds: ["sink"] },
];
const NODE_W = 240;
const ROW = 96;

function RiskTile({ risk }: { risk: Risk }) {
  const { fill, on, icon: Icon } = RISK[risk];
  return (
    <span aria-hidden className={`flex size-5 shrink-0 items-center justify-center rounded-md ${fill} ${on}`}>
      <Icon className="size-3" />
    </span>
  );
}

export function SurfaceClient({ scans, initialDetail }: { scans: ScanRecord[]; initialDetail: ScanDetail | null }) {
  const [detail, setDetail] = useState(initialDetail);
  const [selectedId, setSelectedId] = useState(initialDetail?.surfaceNodes[0]?.id ?? "");
  const [filter, setFilter] = useState<"all" | "risky" | "guarded">("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const gradient = useId();

  const selectScan = async (scanId: string) => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/scans/${encodeURIComponent(scanId)}`);
      if (!res.ok) throw new Error();
      const next = (await res.json()) as ScanDetail;
      setDetail(next);
      setSelectedId(next.surfaceNodes[0]?.id ?? "");
    } catch {
      setError("That scan could not be loaded. It may have been deleted. Reload the page and try again.");
    } finally {
      setLoading(false);
    }
  };

  const header = (
    <PageHeader title="Attack surface" description="Follow each entry point through its guards to the database, shell, DOM and network calls it reaches.">
      {scans.length > 0 && (
        <select aria-label="Scan" value={detail?.scan.id ?? ""} disabled={loading} onChange={(e) => selectScan(e.target.value)} className="input sm:w-96">
          {scans.map((s) => (
            <option key={s.id} value={s.id}>
              {s.targetLabel} ({s.grade}, {s.securityScore}/100)
            </option>
          ))}
        </select>
      )}
    </PageHeader>
  );

  if (!detail) {
    return (
      <div className="space-y-6">
        {header}
        <EmptyState title="Nothing to map yet" description="The graph is built from a scan of your code.">
          <StepArt kind="map" className="w-40" />
          <Link href="/scanner" className="btn btn-primary">
            Open scanner
          </Link>
        </EmptyState>
      </div>
    );
  }

  const nodes = detail.surfaceNodes.filter((n) =>
    filter === "risky" ? n.risk === "critical" || n.risk === "high" : filter === "guarded" ? n.risk === "guarded" : true
  );
  const columns = COLUMNS.map((c) => ({ ...c, nodes: nodes.filter((n) => c.kinds.includes(n.kind)) }));
  const positions = new Map(columns.flatMap((c) => c.nodes.map((n, i) => [n.id, { x: c.x, y: 80 + i * ROW }] as const)));
  const edges = detail.surfaceEdges.filter((e) => positions.has(e.source) && positions.has(e.target));
  const height = 40 + Math.max(3, ...columns.map((c) => c.nodes.length)) * ROW;

  // An edge straight from an entry point to a sensitive call passed no guard. Read from the whole
  // scan, so filtering guards out of view cannot make a protected path look exposed.
  const kindOf = new Map(detail.surfaceNodes.map((n) => [n.id, n.kind]));
  const unguarded = (e: SurfaceEdge) => kindOf.get(e.source) === "entry" && kindOf.get(e.target) === "sink";
  const summary = [
    ["Entry points", detail.surfaceNodes.filter((n) => n.kind === "entry").length],
    ["Paths with no guard", detail.surfaceEdges.filter(unguarded).length],
    ["Critical sensitive calls", detail.surfaceNodes.filter((n) => n.kind === "sink" && n.risk === "critical").length],
  ] as const;

  const selected = nodes.find((n) => n.id === selectedId) ?? null;
  const linked = selected
    ? detail.findings.filter((f) => f.filePath === selected.filePath && (selected.kind === "entry" || f.lineNumber === selected.lineNumber))
    : [];

  return (
    <div className="space-y-6">
      {header}
      {error && <Banner notice={{ kind: "err", text: error }} onDismiss={() => setError("")} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2" role="group" aria-label="Filter nodes">
          {(["all", "risky", "guarded"] as const).map((value) => (
            <button
              key={value}
              onClick={() => setFilter(value)}
              aria-pressed={filter === value}
              className="btn btn-secondary btn-sm chip capitalize"
            >
              {value}
            </button>
          ))}
        </div>
        <p className="hint tabular-nums" aria-live="polite">
          {loading ? "Loading…" : `${plural(nodes.length, "node")}, ${plural(edges.length, "path")} · risk as of scan time`}
        </p>
      </div>

      <div className="grid items-start gap-4 2xl:grid-cols-12">
        <section aria-label="Graph" className="card min-w-0 p-4 2xl:sticky 2xl:top-20 2xl:col-span-9">
          <ul className="flex flex-wrap gap-4 border-b pb-3 text-xs">
            {Object.values(RISK).map((r) => (
              <li key={r.label} className="flex items-center gap-1.5">
                <r.icon className={`size-3.5 ${r.text}`} aria-hidden />
                {r.label}
              </li>
            ))}
          </ul>

          {nodes.length === 0 ? (
            <p className="hint py-16 text-center">No nodes match this filter.</p>
          ) : (
            <>
              <svg viewBox={`0 0 960 ${height}`} className="mt-3 hidden h-auto w-full select-none rounded-lg bg-background [background-image:radial-gradient(var(--border)_1px,transparent_1px)] [background-size:20px_20px] xl:block" role="group" aria-label="Attack surface graph">
                <defs>
                  <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="260" y1="0" x2="700" y2="0">
                    <stop offset="0" stopColor="var(--accent)" />
                    <stop offset="0.5" stopColor="var(--syntax-keyword)" />
                    <stop offset="1" stopColor="var(--danger)" />
                  </linearGradient>
                </defs>
                {columns.map((c) => (
                  <text key={c.title} x={c.x} y="20" textAnchor="middle" className="fill-muted-foreground text-xs font-medium">
                    {c.title}
                  </text>
                ))}
                {edges.map((edge) => {
                  const src = positions.get(edge.source)!;
                  const dst = positions.get(edge.target)!;
                  const from = src.x + NODE_W / 2;
                  const to = dst.x - NODE_W / 2;
                  const mid = (from + to) / 2;
                  const color = RISK[edge.risk].color;
                  const active = selected !== null && (edge.source === selected.id || edge.target === selected.id);
                  const risky = edge.risk === "critical" || edge.risk === "high";
                  return (
                    // Paths that do not touch the selected node fade back.
                    <g key={`${detail.scan.id}-${edge.id}`} className="reveal">
                      <path
                        d={`M ${from} ${src.y} C ${mid} ${src.y}, ${mid} ${dst.y}, ${to} ${dst.y}`}
                        fill="none"
                        stroke={color}
                        strokeWidth={active ? 2.25 : 1.5}
                        strokeDasharray={risky ? "6 4" : undefined}
                        className={cn("transition-opacity duration-300", active && risky && "flow")}
                        opacity={!selected || active ? 1 : 0.4}
                      />
                      {active &&
                        [
                          [10, 0.25],
                          [3.5, 1],
                        ].map(([width, opacity]) => (
                          <path
                            key={width}
                            d={`M ${from} ${src.y} C ${mid} ${src.y}, ${mid} ${dst.y}, ${to} ${dst.y}`}
                            pathLength={100}
                            fill="none"
                            stroke={`url(#${gradient})`}
                            strokeWidth={width}
                            strokeOpacity={opacity}
                            strokeLinecap="round"
                            className="comet"
                          />
                        ))}
                      {active && (
                        <rect x={to - 4} y={dst.y - 32} width={NODE_W + 8} height="64" rx="12" fill="none" stroke={color} strokeWidth="2.5" className="land" />
                      )}
                      <text x={to - 8} y={dst.y - 8} textAnchor="end" className="fill-foreground text-xs">
                        {edge.label}
                      </text>
                      {unguarded(edge) && (
                        <g transform={`translate(${mid - 46}, ${(src.y + dst.y) / 2 - 11})`}>
                          <rect width="92" height="22" rx="11" className="fill-card stroke-muted-foreground" strokeDasharray="4 3" />
                          <text x="46" y="15" textAnchor="middle" className="fill-foreground text-xs font-medium">
                            No guard
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}
                {nodes.map((node) => {
                  const pos = positions.get(node.id)!;
                  return (
                    <g
                      key={node.id}
                      transform={`translate(${pos.x - NODE_W / 2}, ${pos.y - 28})`}
                      role="button"
                      tabIndex={0}
                      aria-pressed={selected?.id === node.id}
                      onClick={() => setSelectedId(node.id)}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter" && e.key !== " ") return;
                        e.preventDefault();
                        setSelectedId(node.id);
                      }}
                      className="group cursor-pointer outline-none"
                    >
                      <rect x="-4" y="-4" width={NODE_W + 8} height="64" rx="12" fill="none" className="stroke-accent stroke-2 opacity-0 group-focus-visible:opacity-100" />
                      <rect width={NODE_W} height="56" rx="10" className={selected?.id === node.id ? "fill-muted stroke-foreground stroke-2" : "fill-card stroke-border group-hover:fill-elevated"} />
                      <title>{node.label}</title>
                      <foreignObject x="10" y="18" width="20" height="20">
                        <RiskTile risk={node.risk} />
                      </foreignObject>
                      <text x="40" y="24" className="fill-foreground font-mono text-xs">
                        {node.label.length > 25 ? `${node.label.slice(0, 24)}…` : node.label}
                      </text>
                      <text x="40" y="43" className="fill-muted-foreground text-xs">
                        {KIND_LABELS[node.kind]} · {RISK[node.risk].label}
                      </text>
                    </g>
                  );
                })}
              </svg>

              <Stats items={summary} className="mt-3 rounded-lg border p-3 sm:p-4" />

              {/* Small screens get a list: the graph would have to scroll sideways or shrink to illegibility. */}
              <div className="mt-3 space-y-4 xl:hidden">
                {columns
                  .filter((c) => c.nodes.length > 0)
                  .map((c) => (
                    <div key={c.title}>
                      <h2 className="text-xs font-medium text-muted-foreground">{c.title}</h2>
                      <ul className="mt-2 space-y-2">
                        {c.nodes.map((node) => (
                          <li key={node.id}>
                            <button
                              onClick={() => {
                                setSelectedId(node.id);
                                // The details card sits below this list, so bring it into view.
                                requestAnimationFrame(() => document.getElementById("node-details")?.scrollIntoView({ block: "nearest" }));
                              }}
                              aria-pressed={selected?.id === node.id}
                              className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left aria-pressed:border-foreground aria-pressed:bg-muted"
                            >
                              <span className="min-w-0 break-all font-mono text-xs">{node.label}</span>
                              <span className="flex shrink-0 items-center gap-1.5 text-xs">
                                <RiskTile risk={node.risk} />
                                {RISK[node.risk].label}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
              </div>
            </>
          )}
        </section>

        <section id="node-details" className="card scroll-mt-20 p-5 2xl:col-span-3" aria-live="polite">
          <h2 className="section-title">Node details</h2>
          {!selected ? (
            <p className="hint mt-2">Select a node to see its location and findings.</p>
          ) : (
            <div className="mt-3 space-y-3">
              <div>
                <p className="break-all font-mono text-sm">{selected.label}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {KIND_LABELS[selected.kind]} · <span className="text-foreground">{RISK[selected.risk].label}</span>
                </p>
                <p className="break-all font-mono text-xs text-muted-foreground">
                  {selected.filePath}:{selected.lineNumber}
                </p>
              </div>
              <h3 className="text-sm font-semibold">{plural(linked.length, "linked finding")}</h3>
              {linked.length === 0 && <p className="hint">No rule reported a problem at this location.</p>}
              <ul className="grid gap-2 md:grid-cols-2 2xl:max-h-[calc(100svh-20rem)] 2xl:grid-cols-1 2xl:overflow-y-auto">
                {linked.map((f) => (
                  <li key={f.id} className="space-y-2 rounded-lg border p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <SeverityBadge severity={f.severity} />
                      <StatusBadge status={f.status} />
                      <span className="text-xs text-muted-foreground">{f.cweId}</span>
                    </div>
                    <p className="text-sm font-semibold">{f.title}</p>
                    <p className="font-mono text-xs [overflow-wrap:anywhere]">
                      {f.filePath.split("/").slice(-2).join("/")}:{f.lineNumber}
                    </p>
                    <p className="text-xs text-muted-foreground">{f.fixSummary}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      <NextStep art="triage" text="Decide what happens to each finding on these paths." href={`/findings?scanId=${encodeURIComponent(detail.scan.id)}`} label="Triage findings" />
    </div>
  );
}
