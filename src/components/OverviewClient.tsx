"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Play, Trash2 } from "lucide-react";
import { ScoreRing } from "./ScoreRing";
import { SeverityBadge } from "./SeverityBadge";
import { SeverityBar } from "./SeverityBar";
import { Stats } from "./Stats";
import { SEVERITIES, SEVERITY, countBySeverity, describeCounts } from "./severity";
import { Code } from "./Code";
import { StepArt, type ArtKind } from "./Art";
import { EmptyState, PageHeader, TimeAgo, Toast, plural, scoreTone, type Notice } from "./ui";
import { gradeFromScore } from "@/lib/utils";
import type { FindingRecord, ScanRecord, Severity } from "@/types";

export interface PresetCard {
  id: string;
  name: string;
  framework: string;
  description: string;
  fileCount: number;
  findingCount: number;
  path: string;
  preview: Array<{ number: number; text: string; severity: Severity | null }>;
}

function CodeExcerpt({ path, lines }: { path: string; lines: PresetCard["preview"] }) {
  return (
    <div className="border-b bg-background" aria-hidden>
      <p className="truncate border-b px-4 py-2 font-mono text-[0.6875rem] text-muted-foreground">{path}</p>
      <div className="h-36 overflow-hidden py-2 font-mono text-[0.6875rem] leading-[1.125rem] [mask-image:linear-gradient(90deg,#000_80%,transparent)]">
        {lines.map((line) => (
          <div key={line.number} className={`flex whitespace-pre ${line.severity ? SEVERITY[line.severity].tint : ""}`}>
            <span className="w-9 shrink-0 pr-3 text-right text-muted-foreground">{line.number}</span>
            <span>
              <Code text={line.text} />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The most severe open findings, one per rule, stacked in depth with the worst in front. */
function FindingStack({ findings }: { findings: Array<FindingRecord & { targetLabel: string }> }) {
  const tilt = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--rx", String((e.clientX - box.left) / box.width - 0.5));
    e.currentTarget.style.setProperty("--ry", String((e.clientY - box.top) / box.height - 0.5));
  };
  const rest = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.style.removeProperty("--rx");
    e.currentTarget.style.removeProperty("--ry");
  };

  return (
    <div className="stage min-w-0 lg:pr-8" onPointerMove={tilt} onPointerLeave={rest}>
      {/* Listed worst first; drawn in reverse so the worst sits at the bottom, nearest the viewer. */}
      <ol className="stack flex flex-col gap-3 lg:flex-col-reverse lg:gap-0">
        {findings.map((f, depth) => (
          <li
            key={f.id}
            style={{ "--d": depth, zIndex: findings.length - depth } as React.CSSProperties}
            className={`relative ${depth > 0 ? "lg:-mb-[4.5rem]" : ""}`}
          >
            <Link
              href={`/findings?scanId=${encodeURIComponent(f.scanId)}`}
              className="rise block overflow-hidden rounded-xl border bg-elevated shadow-overlay transition-colors hover:border-primary/50"
              style={{ "--i": findings.length - depth } as React.CSSProperties}
            >
              <span className="flex items-center gap-3 px-4 py-3">
                <SeverityBadge severity={f.severity} />
                <span className="min-w-0 flex-1 text-sm font-semibold lg:truncate">{f.title}</span>
              </span>
              {/* Cards behind the front one show only their title strip. */}
              <span className={`block border-t bg-background px-4 py-3 ${depth > 0 ? "lg:invisible" : ""}`}>
                <span className="block truncate font-mono text-xs text-muted-foreground">
                  {f.filePath}:{f.lineNumber}
                </span>
                <span className="mt-2 flex items-start gap-3 font-mono text-xs leading-5">
                  <span className="line-clamp-2 [overflow-wrap:anywhere]">
                    <Code text={f.codeSnippet.trim()} />
                  </span>
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function OverviewClient({
  projectCount,
  initialScans,
  initialFindings,
  presets,
}: {
  projectCount: number;
  initialScans: ScanRecord[];
  initialFindings: Array<FindingRecord & { targetLabel: string }>;
  presets: PresetCard[];
}) {
  const [scans, setScans] = useState(initialScans);
  const [findings, setFindings] = useState(initialFindings);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState<ScanRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const confirm = useRef<HTMLDialogElement>(null);

  const avgScore = scans.length ? Math.round(scans.reduce((sum, s) => sum + s.securityScore, 0) / scans.length) : null;
  const open = findings.filter((f) => f.status === "open" || f.status === "in_review");
  const urgent = open.filter((f) => f.severity === "critical" || f.severity === "high").length;
  const mitigated = findings.filter((f) => f.status === "mitigated").length;
  // Biggest category first; a tie goes to the one with the worse findings.
  const categories = [...Map.groupBy(open, (f) => f.owaspCategory)]
    .map(([name, list]) => ({ name, total: list.length, counts: countBySeverity(list) }))
    .sort((a, b) => b.total - a.total || SEVERITIES.reduce((diff, s) => diff || b.counts[s] - a.counts[s], 0));

  const deleteScan = async () => {
    if (!pending) return;
    setDeleting(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/scans/${encodeURIComponent(pending.id)}`, { method: "DELETE" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setNotice({ kind: "err", text: data.error ?? `The scan was not deleted (status ${res.status}).` });
        return;
      }
      setScans((prev) => prev.filter((s) => s.id !== pending.id));
      setFindings((prev) => prev.filter((f) => f.scanId !== pending.id));
      setNotice({ kind: "ok", text: `Deleted the scan of ${pending.targetLabel}. The audit log records it.` });
    } catch {
      setNotice({ kind: "err", text: "The server could not be reached. Try again." });
    } finally {
      setDeleting(false);
      confirm.current?.close();
    }
  };

  const worst = [
    ...new Map(
      [...open]
        .sort((a, b) => SEVERITIES.indexOf(b.severity) - SEVERITIES.indexOf(a.severity))
        .map((f) => [f.ruleId, f])
    ).values(),
  ]
    .reverse()
    .slice(0, 3);
  const counts = countBySeverity(open);

  const waiting = open.filter((f) => f.status === "in_review").length;
  const urgentNew = open.filter((f) => f.status === "open" && (f.severity === "critical" || f.severity === "high")).length;
  // One thing to do next, decided by the data.
  const next =
    scans.length === 0
      ? { step: 0, label: "Run your first scan", href: "/scanner", why: "Start with a sample project or upload your own files." }
      : urgentNew > 0
        ? { step: 2, label: `Review ${urgentNew} urgent ${urgentNew === 1 ? "finding" : "findings"}`, href: "/findings", why: "Critical and high findings are the ones an attacker would use first." }
        : waiting > 0
          ? { step: 2, label: `Sign off ${waiting} in review`, href: "/findings", why: "An admin can mark these mitigated or false positive." }
          : open.length > 0
            ? { step: 2, label: `Review ${plural(open.length, "open finding")}`, href: "/findings", why: "Nothing urgent is left. These are medium and low." }
            : { step: 3, label: "Scan again", href: "/scanner", why: "No open findings. Scan after your next change." };
  const steps: Array<{ art: ArtKind; title: string; text: string; href: string }> = [
    { art: "scan", title: "Scan", text: plural(scans.length, "saved scan"), href: "/scanner" },
    { art: "map", title: "Map", text: "See what each entry point reaches", href: "/surface" },
    { art: "triage", title: "Triage", text: `${open.length} open or in review`, href: "/findings" },
    { art: "fix", title: "Fix and rescan", text: `${mitigated} mitigated so far`, href: "/scanner" },
  ];
  const samples = new Set(presets.map((p) => p.name));

  return (
    <div className="space-y-8">
      <Toast notice={notice} onDismiss={() => setNotice(null)} />

      {/* The working dashboard: what to do next, then where you are in the loop. */}
      <div aria-label="Start here" role="group" className="space-y-6">
        <PageHeader title="Overview" description={next.why}>
          <Link href="/headers" className="btn btn-ghost">
            Check headers
          </Link>
          <Link href="/scanner" className="btn btn-secondary">
            <Play className="size-4 text-primary" aria-hidden />
            New scan
          </Link>
          <Link href={next.href} className="btn btn-primary">
            {next.label}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </PageHeader>

        <nav aria-label="Workflow">
          <ol className="card grid grid-cols-2 overflow-hidden lg:grid-cols-4">
            {steps.map((step, i) => (
              <li key={step.title} className="flex [&:nth-child(even)]:border-l [&:nth-child(n+3)]:border-t lg:[&:not(:first-child)]:border-l lg:[&:nth-child(n+3)]:border-t-0">
                <Link
                  href={step.href}
                  aria-current={i === next.step ? "step" : undefined}
                  className="group relative flex w-full items-center gap-4 p-3 transition-colors hover:bg-muted/60 aria-[current=step]:before:absolute aria-[current=step]:before:inset-x-0 aria-[current=step]:before:top-0 aria-[current=step]:before:h-0.5 aria-[current=step]:before:bg-foreground sm:p-4"
                >
                  <StepArt kind={step.art} className="hidden w-14 shrink-0 transition-[translate] duration-300 group-hover:-translate-y-1 sm:block" />
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2 font-semibold">
                      {i + 1}. {step.title}
                      {i === next.step && <span className="badge border-transparent bg-foreground text-background">You are here</span>}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">{step.text}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </nav>
      </div>

      <section aria-label="Security posture" className="card overflow-hidden">
        <div className="grid gap-8 p-5 sm:p-8 lg:grid-cols-12 lg:items-center">
        <div className="min-w-0 lg:col-span-5">
          <div className="flex flex-wrap items-center gap-5">
            {avgScore !== null && <ScoreRing score={avgScore} grade={gradeFromScore(avgScore)} size={148} />}
            <div className="min-w-0">
              <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
                {scans.length === 0 ? "Nothing scanned yet" : urgent ? `${urgent} urgent ${urgent === 1 ? "finding" : "findings"}` : "Nothing urgent"}
              </h2>
              <p className="hint mt-1 max-w-56">
                {scans.length === 0
                  ? "Run a scan to see your score."
                  : `Average score ${avgScore} across ${plural(scans.length, "scan")}. Urgent means critical or high.`}
              </p>
            </div>
          </div>
          <Stats
            className="mt-8 border-t pt-5"
            items={[
              ["Open or in review", open.length],
              ["Mitigated", mitigated],
              ["Projects", projectCount],
            ]}
          />
        </div>
        <div className="min-w-0 lg:col-span-7 lg:pt-4">
          {worst.length > 0 ? (
            <FindingStack findings={worst} />
          ) : (
            <p className="hint rounded-xl border border-dashed p-10 text-center">No open findings. The most severe ones will stack up here.</p>
          )}
        </div>
        </div>
      </section>

      <section className="card grid lg:grid-cols-5 lg:divide-x">
        <div className="p-5 sm:p-6 lg:col-span-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="section-title">Open findings by category</h2>
            <Link href="/findings" className="inline-flex shrink-0 items-center gap-1 rounded text-sm font-medium hover:underline">
              Triage <ArrowRight className="size-3.5 text-primary" aria-hidden />
            </Link>
          </div>
          {categories.length === 0 ? (
            <p className="hint py-10 text-center">No open findings.</p>
          ) : (
            <ul className="-mx-2 mt-3">
              {categories.map(({ name, total, counts }) => {
                const [code, ...words] = name.split(" ");
                return (
                  <li key={name}>
                    <Link
                      href={`/findings?status=active&category=${encodeURIComponent(name)}`}
                      className="grid grid-cols-[2.25rem_minmax(0,1fr)_2rem] items-center gap-x-3 gap-y-1.5 rounded-lg px-2 py-2 transition-colors hover:bg-muted sm:grid-cols-[2.25rem_minmax(0,1fr)_minmax(0,1fr)_2rem]"
                    >
                      <span className="font-mono text-xs text-muted-foreground">{code.split(":")[0]}</span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{words.join(" ")}</span>
                        <span className="block text-xs text-muted-foreground">{describeCounts(counts)}</span>
                      </span>
                      <span className="col-start-2 row-start-2 block sm:col-start-3 sm:row-start-1">
                        {/* Length is the share of the largest category. */}
                        <span className="block" style={{ width: `${(total / categories[0].total) * 100}%` }}>
                          <SeverityBar counts={counts} />
                        </span>
                      </span>
                      <span className="col-start-3 row-start-1 text-right text-sm font-semibold tabular-nums sm:col-start-4">{total}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex flex-col border-t p-5 sm:p-6 lg:col-span-2 lg:border-t-0">
          <h2 className="section-title">Open findings by severity</h2>
          <p className="mt-3 flex items-baseline gap-2">
            <span className="text-4xl font-semibold tracking-tight tabular-nums">{open.length}</span>
            <span className="hint">open or in review</span>
          </p>
          {open.length > 0 && <SeverityBar counts={counts} className="mt-3 h-5" />}
          <ul className="mt-3 flex flex-1 flex-col divide-y">
            {SEVERITIES.map((severity) => (
              <li key={severity} className="flex flex-1">
                <Link
                  href={`/findings?status=active&severity=${severity}`}
                  className="-mx-2 flex flex-1 items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-muted"
                  aria-label={`Show ${counts[severity]} ${severity} findings`}
                >
                  <SeverityBadge severity={severity} />
                  <span className="flex items-center gap-3">
                    <span className="text-lg font-semibold tabular-nums">{counts[severity]}</span>
                    <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section>
        <h2 className="section-title">Sample projects</h2>
        <p className="hint mt-1">Open one in the scanner. Tinted lines in each excerpt are flagged by the rules.</p>
        <ul className="mt-4 grid gap-4 md:grid-cols-3">
          {presets.map((preset) => (
            <li key={preset.id} className="flex min-w-0">
              <Link href={`/scanner?preset=${preset.id}`} className="card group flex w-full min-w-0 flex-col overflow-hidden transition-[border-color,translate] duration-300 ease-out hover:-translate-y-1 hover:border-primary/60">
                <CodeExcerpt path={preset.path} lines={preset.preview} />
                <div className="flex flex-1 flex-col p-4">
                  <h3 className="font-semibold group-hover:text-primary">{preset.name}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">{preset.framework}</p>
                  <p className="hint mt-2 flex-1">{preset.description}</p>
                  <p className="mt-4 flex justify-between text-xs">
                    <span className="text-muted-foreground">{plural(preset.fileCount, "file")}</span>
                    <span className={`font-medium ${preset.findingCount ? "text-danger" : "text-success"}`}>
                      {plural(preset.findingCount, "finding")}
                    </span>
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="section-title">Scan history</h2>
        <p className="hint mt-1">Only the Admin role can delete a scan.</p>
        {scans.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="No scans yet" description="Run your first scan to see its score and findings here.">
              <Link href="/scanner" className="btn btn-secondary">
                Open scanner
              </Link>
            </EmptyState>
          </div>
        ) : (
          <ul className="card divide-y overflow-hidden mt-4">
            {scans.map((scan) => (
              <li key={scan.id} className="grid gap-3 p-4 transition-colors hover:bg-elevated/60 lg:grid-cols-[minmax(0,1fr)_5rem_16rem_auto] lg:items-center">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-medium">
                    <span className="truncate">{scan.targetLabel}</span>
                    {samples.has(scan.targetLabel) && <span className="badge text-muted-foreground">Sample</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <TimeAgo iso={scan.createdAt} /> · {plural(scan.filesCount, "file")}
                  </p>
                </div>
                <p className={`text-sm font-semibold tabular-nums ${scoreTone(scan.securityScore)}`}>
                  {scan.grade} · {scan.securityScore}
                </p>
                <p className="text-xs tabular-nums text-muted-foreground">
                  {scan.criticalCount} critical, {scan.highCount} high, {scan.mediumCount} medium, {scan.lowCount} low
                </p>
                <div className="flex gap-2 lg:justify-end">
                  <Link href={`/surface?scanId=${encodeURIComponent(scan.id)}`} className="btn btn-secondary btn-sm">
                    Surface
                  </Link>
                  <Link href={`/findings?scanId=${encodeURIComponent(scan.id)}`} className="btn btn-secondary btn-sm">
                    Findings
                  </Link>
                  <button
                    onClick={() => {
                      setPending(scan);
                      confirm.current?.showModal();
                    }}
                    className="btn btn-danger btn-sm btn-icon sm:w-8"
                    aria-label={`Delete scan of ${scan.targetLabel}`}
                    title="Delete scan"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <dialog ref={confirm} aria-labelledby="delete-title" className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-xl border bg-card p-5 text-foreground shadow-overlay">
        <h2 id="delete-title" className="section-title">
          Delete this scan?
        </h2>
        <p className="hint mt-2">
          The scan of “{pending?.targetLabel}” and its findings will be removed. This cannot be undone.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={() => confirm.current?.close()} className="btn btn-secondary">
            Cancel
          </button>
          <button onClick={deleteScan} disabled={deleting} className="btn btn-danger-solid">
            {deleting ? "Deleting…" : "Delete scan"}
          </button>
        </div>
      </dialog>
    </div>
  );
}
