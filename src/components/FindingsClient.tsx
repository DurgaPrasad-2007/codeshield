"use client";

import { useEffect, useState } from "react";
import { Box, Download, FileText, Flag, GlobeLock, ScanSearch, ShieldX, Trash2, UserCog, X } from "lucide-react";
import { NextStep } from "./NextStep";
import { SeverityBadge, STATUS_ICONS, STATUS_LABELS } from "./SeverityBadge";
import { Code } from "./Code";
import { SEVERITIES } from "./severity";
import { cn } from "@/lib/utils";
import { EmptyState, PageHeader, TimeAgo, Toast, plural, type Notice } from "./ui";
import type { AuditLogRecord, FindingRecord, FindingStatus, Severity } from "@/types";

type Finding = FindingRecord & { targetLabel: string };

const ACTION_LABELS: Record<string, string> = {
  RBAC_DENIED: "Access denied",
  RBAC_ROLE_SWITCHED: "Role changed",
  FINDING_STATUS_UPDATED: "Status changed",
  SCAN_EXECUTED: "Scan run",
  SCAN_DELETED: "Scan deleted",
  HEADER_AUDIT_RUN: "Header check",
  WORKSPACE_INITIALIZED: "Workspace created",
};

const ACTION_ICONS: Record<string, { icon: typeof Box; tone: string }> = {
  RBAC_DENIED: { icon: ShieldX, tone: "text-danger" },
  RBAC_ROLE_SWITCHED: { icon: UserCog, tone: "text-accent" },
  FINDING_STATUS_UPDATED: { icon: Flag, tone: "text-keyword" },
  SCAN_EXECUTED: { icon: ScanSearch, tone: "text-primary" },
  SCAN_DELETED: { icon: Trash2, tone: "text-danger" },
  HEADER_AUDIT_RUN: { icon: GlobeLock, tone: "text-success" },
  WORKSPACE_INITIALIZED: { icon: Box, tone: "text-foreground" },
};

function download(name: string, type: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function FindingsClient({
  scans,
  initialFindings,
  initialAuditLogs,
  initialScanId,
  initialSeverity,
  initialStatus,
  initialCategory,
}: {
  scans: Array<{ id: string; label: string; createdAt: string }>;
  initialFindings: Finding[];
  initialAuditLogs: AuditLogRecord[];
  initialScanId?: string;
  initialSeverity?: Severity;
  initialStatus?: "active";
  initialCategory?: string;
}) {
  const [findings, setFindings] = useState(initialFindings);
  const [auditLogs, setAuditLogs] = useState(initialAuditLogs);
  const [search, setSearch] = useState("");
  const [severity, setSeverity] = useState<Severity | "all">(initialSeverity ?? "all");
  const [status, setStatus] = useState<FindingStatus | "active" | "all">(initialStatus ?? "all");
  const [category, setCategory] = useState(initialCategory ?? "");
  const [scanId, setScanId] = useState(initialScanId ?? "all");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [justMitigated, setJustMitigated] = useState<string | null>(null);

  const term = search.trim().toLowerCase();
  // Every filter but severity; the severity tiles count within this and then narrow it.
  const inScope = findings.filter(
    (f) =>
      (scanId === "all" || f.scanId === scanId) &&
      (status === "all" || (status === "active" ? f.status === "open" || f.status === "in_review" : f.status === status)) &&
      (!category || f.owaspCategory === category) &&
      (!term || `${f.ruleId} ${f.cweId} ${f.title} ${f.filePath} ${f.owaspCategory}`.toLowerCase().includes(term))
  );
  const filtered = inScope.filter((f) => severity === "all" || f.severity === severity);
  const scoped = findings.filter((f) => scanId === "all" || f.scanId === scanId);
  const closed = scoped.filter((f) => f.status === "mitigated" || f.status === "false_positive").length;

  const refresh = async () => {
    const res = await fetch("/api/findings");
    if (!res.ok) return;
    const data = (await res.json()) as { findings: Finding[]; auditLogs: AuditLogRecord[] };
    setFindings(data.findings);
    setAuditLogs(data.auditLogs);
  };

  useEffect(() => {
    const onRole = () => {
      setNotice(null);
      refresh().catch(() => {});
    };
    window.addEventListener("codeshield-role-changed", onRole);
    return () => window.removeEventListener("codeshield-role-changed", onRole);
  }, []);

  const updateStatus = async (finding: Finding, next: FindingStatus) => {
    setBusyId(finding.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/findings/${encodeURIComponent(finding.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      const data = (await res.json()) as { error?: string };
      await refresh();
      setJustMitigated(res.ok && next === "mitigated" ? finding.id : null);
      setNotice(
        res.ok
          ? { kind: "ok", text: `“${finding.title}” is now ${STATUS_LABELS[next].toLowerCase()}.` }
          : { kind: "err", text: data.error ?? `The status was not changed (status ${res.status}).` }
      );
    } catch {
      setNotice({ kind: "err", text: "The server could not be reached. The status was not changed." });
    } finally {
      setBusyId(null);
    }
  };

  const exportMarkdown = () => {
    const cell = (value: string) => value.replaceAll("|", "\\|");
    const lines = [
      "# CodeShield security audit report",
      "",
      `Generated: ${new Date().toISOString()}`,
      `Findings in this report: ${filtered.length}`,
      "",
      "| Rule | Severity | CWE | Target | File:Line | Status | Title |",
      "| --- | --- | --- | --- | --- | --- | --- |",
      ...filtered.map((f) =>
        `| ${[f.ruleId, f.severity, f.cweId, f.targetLabel, `${f.filePath}:${f.lineNumber}`, STATUS_LABELS[f.status], f.title].map(cell).join(" | ")} |`
      ),
      "",
      "## Remediation guidance",
      "",
      ...filtered.map(
        (f) =>
          `### ${f.ruleId}: ${f.title} (${f.filePath}:${f.lineNumber})\n\n- OWASP: ${f.owaspCategory}\n- Fix: ${f.fixSummary}\n\nSuggested pattern (review before using):\n\n\`\`\`\n${f.patchedSnippet}\n\`\`\`\n`
      ),
    ];
    download("codeshield-audit-report.md", "text/markdown", lines.join("\n"));
  };

  const exportJson = () =>
    download("codeshield-audit-export.json", "application/json", JSON.stringify({ findings: filtered, auditLogs }, null, 2));

  const clearFilters = () => {
    setSearch("");
    setSeverity("all");
    setStatus("all");
    setScanId("all");
    setCategory("");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Findings" description="Analysts can move a finding to review. Only admins can mark it mitigated or a false positive.">
        <button onClick={exportMarkdown} disabled={filtered.length === 0} className="btn btn-secondary">
          <FileText className="size-4" aria-hidden /> Export Markdown
        </button>
        <button onClick={exportJson} disabled={filtered.length === 0} className="btn btn-secondary">
          <Download className="size-4" aria-hidden /> Export JSON
        </button>
      </PageHeader>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" role="search">
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search rule, CWE or file…" aria-label="Search findings" className="input" />
        <select aria-label="Scan" value={scanId} onChange={(e) => setScanId(e.target.value)} className="input">
          <option value="all">All scans</option>
          {scans.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label} ({s.createdAt.slice(0, 16).replace("T", " ")})
            </option>
          ))}
        </select>
        <select aria-label="Severity" value={severity} onChange={(e) => setSeverity(e.target.value as Severity | "all")} className="input">
          <option value="all">All severities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as FindingStatus | "active" | "all")} className="input">
          <option value="all">All statuses</option>
          <option value="active">Open or in review</option>
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <Toast notice={notice} onDismiss={() => setNotice(null)} />

      <section aria-label="Summary" className="card grid gap-4 p-4 lg:grid-cols-12 lg:items-center">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:col-span-8" role="group" aria-label="Filter by severity">
          {SEVERITIES.map((level) => {
            const count = inScope.filter((f) => f.severity === level).length;
            return (
              <button
                key={level}
                onClick={() => setSeverity(severity === level ? "all" : level)}
                aria-pressed={severity === level}
                className="chip rounded-lg border p-3 text-left transition-colors aria-[pressed=false]:hover:bg-muted"
              >
                <span className="flex items-center justify-between gap-2">
                  <SeverityBadge severity={level} />
                  <span className="text-2xl font-semibold tabular-nums">{count}</span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="lg:col-span-4 lg:pl-4">
          <p className="flex justify-between gap-3 text-sm font-medium">
            <span>Triage progress</span>
            <span className="tabular-nums">
              {closed} of {scoped.length} closed
            </span>
          </p>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Findings closed" aria-valuemin={0} aria-valuemax={scoped.length} aria-valuenow={closed}>
            <div
              className="h-full origin-left rounded-full bg-[linear-gradient(90deg,var(--accent),var(--success))] transition-[scale] duration-700 ease-out"
              style={{ scale: `${scoped.length ? closed / scoped.length : 0} 1` }}
            />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Closed means mitigated or marked a false positive.</p>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-12">
        <section aria-label="Findings list" className="min-w-0 space-y-3 lg:col-span-8">
          <div className="flex flex-wrap items-center gap-2">
            <p className="hint" aria-live="polite">
              {plural(filtered.length, "finding")}
            </p>
            {category && (
              <button onClick={() => setCategory("")} className="btn btn-secondary btn-sm">
                {category}
                <X className="size-3.5 text-primary" aria-label="Remove category filter" />
              </button>
            )}
          </div>
          <div className={filtered.length ? "card divide-y overflow-hidden" : "hidden"}>
          {filtered.map((f) => (
            <article key={f.id} className="@container p-4 sm:p-5">
              <div className="grid gap-3 @3xl:grid-cols-2 @3xl:gap-6">
              <div className="min-w-0 space-y-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <SeverityBadge severity={f.severity} />
                  <span className="font-mono">{f.ruleId}</span>
                  <span>{f.cweId}</span>
                </div>
                <h2 className="mt-2 font-semibold">{f.title}</h2>
                <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                  {f.targetLabel} · <span className="font-mono">{f.filePath}:{f.lineNumber}</span>
                </p>
              </div>

              <pre className="code-block">
                <Code text={f.codeSnippet.trim()} />
              </pre>
              </div>
              <div className="flex min-w-0 flex-col items-start justify-between gap-3">
              <p className="hint">
                <strong className="font-semibold text-foreground">Fix: </strong>
                {f.fixSummary}
              </p>

              {/* One control shows the status and changes it. */}
              <div className="grid w-full grid-cols-2 gap-1 rounded-xl border bg-background p-1 @md:grid-cols-4 @3xl:grid-cols-2" role="group" aria-label={`Set status of ${f.title}`}>
                {(["open", "in_review", "mitigated", "false_positive"] as const).map((value) => {
                  const { icon: Icon, tone } = STATUS_ICONS[value];
                  const chosen = f.status === value;
                  return (
                    <button
                      key={value}
                      disabled={busyId === f.id}
                      aria-pressed={chosen}
                      onClick={() => !chosen && updateStatus(f, value)}
                      className={cn(
                        "chip flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-medium transition-colors aria-[pressed=false]:enabled:hover:bg-muted disabled:opacity-50 sm:h-8",
                        value === "mitigated" && justMitigated === f.id && "ripple"
                      )}
                    >
                      <Icon className={`size-3.5 ${chosen ? (value === "mitigated" ? "draw-check" : "") : tone}`} aria-hidden />
                      {STATUS_LABELS[value]}
                    </button>
                  );
                })}
              </div>
              </div>
              </div>
            </article>
          ))}
          </div>

          {filtered.length === 0 && (
            <EmptyState
              title={findings.length === 0 ? "No findings" : "No findings match these filters"}
              description={findings.length === 0 ? "Run a scan and its findings will appear here." : "Try a different search or clear the filters."}
            >
              {findings.length > 0 && (
                <button onClick={clearFilters} className="btn btn-secondary">
                  Clear filters
                </button>
              )}
            </EmptyState>
          )}
        </section>

        <section className="card h-fit p-5 lg:sticky lg:top-20 lg:col-span-4">
          <h2 className="section-title">Audit log</h2>
          <p className="hint mt-1">Entries can be added but never edited or removed.</p>
          <ol className="mt-4 max-h-[min(40rem,calc(100svh-14rem))] overflow-y-auto" tabIndex={0} aria-label="Audit log entries">
            {auditLogs.map((log) => (
              <li
                key={log.id}
                className="relative pb-5 pl-9 text-sm before:absolute before:left-3 before:top-7 before:h-[calc(100%-2rem)] before:w-px before:bg-border last:pb-1 last:before:hidden"
              >
                {(() => {
                  const { icon: Icon, tone } = ACTION_ICONS[log.action] ?? ACTION_ICONS.WORKSPACE_INITIALIZED;
                  return (
                    <span aria-hidden className="absolute -top-1 left-0 flex size-6 items-center justify-center rounded-full border bg-card">
                      <Icon className={`size-3.5 ${tone}`} />
                    </span>
                  );
                })()}
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold">
                    {ACTION_LABELS[log.action] ?? log.action}
                  </span>
                  <span className="text-muted-foreground">
                    <TimeAgo iso={log.createdAt} />
                  </span>
                </div>
                <p className="mt-1 break-words">{log.detail}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {log.actorName} · {log.actorRole}
                </p>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <NextStep art="fix" text="Changed some code? Scan it again to confirm the fix worked." href="/scanner" label="Open scanner" />
    </div>
  );
}
