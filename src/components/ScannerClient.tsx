"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, FileCode2, Loader2, Play, Plus, Upload, Wrench, X } from "lucide-react";
import { ScoreRing } from "./ScoreRing";
import { SeverityBadge } from "./SeverityBadge";
import { Code } from "./Code";
import { CleanArt } from "./Art";
import { NextStep } from "./NextStep";
import { PageHeader, Toast, plural, type Notice } from "./ui";
import { applyPatch } from "@/lib/scanner/patch";
import type { CodeFileInput, DetectedFinding, ScanAnalysisOutput, ScanRecord } from "@/types";
import type { ScanPreset } from "@/lib/scanner/presets";

interface StageState {
  id: string;
  label: string;
  done: boolean;
  durationMs?: number;
  detail?: string;
}

const STAGES: StageState[] = [
  { id: "parse", label: "Read source files", done: false },
  { id: "owasp", label: "Check OWASP rules and secrets", done: false },
  { id: "ast", label: "Analyze Python syntax", done: false },
  { id: "surface", label: "Map the attack surface", done: false },
  { id: "score", label: "Score and suggest fixes", done: false },
];

const MAX_UPLOADS = 25;
const MAX_CHARS = 250_000;

export function ScannerClient({ presets, initialPresetId }: { presets: ScanPreset[]; initialPresetId?: string }) {
  const start = presets.find((p) => p.id === initialPresetId) ?? presets[0];

  const [presetId, setPresetId] = useState<string | null>(start.id);
  const [projectName, setProjectName] = useState(start.name);
  const [framework, setFramework] = useState(start.framework);
  const [files, setFiles] = useState<CodeFileInput[]>(start.files);
  const [activeIdx, setActiveIdx] = useState(0);
  const [stages, setStages] = useState(STAGES);
  const [scanning, setScanning] = useState(false);
  const [sweep, setSweep] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [result, setResult] = useState<{ scan: ScanRecord; analysis: ScanAnalysisOutput } | null>(null);
  const [applied, setApplied] = useState<Set<number>>(new Set());

  const activeFile = files[activeIdx] ?? files[0];
  const nameInvalid = projectName.trim().length < 2;

  const reset = () => {
    setStages(STAGES);
    setResult(null);
    setNotice(null);
    setApplied(new Set());
  };

  const loadPreset = (preset: ScanPreset) => {
    setPresetId(preset.id);
    setProjectName(preset.name);
    setFramework(preset.framework);
    setFiles(preset.files.map((f) => ({ ...f })));
    setActiveIdx(0);
    reset();
  };

  const updateActive = (patch: Partial<CodeFileInput>) =>
    setFiles((prev) => prev.map((f, i) => (i === activeIdx ? { ...f, ...patch } : f)));

  const addFile = () => {
    let n = files.length + 1;
    while (files.some((f) => f.path === `src/module_${n}.ts`)) n += 1;
    setFiles([...files, { path: `src/module_${n}.ts`, content: "export async function handler() {\n  return { ok: true };\n}" }]);
    setActiveIdx(files.length);
  };

  const removeFile = (idx: number) => {
    const next = files.filter((_, i) => i !== idx);
    setFiles(next);
    setActiveIdx(Math.min(idx < activeIdx ? activeIdx - 1 : activeIdx, next.length - 1));
  };

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (selected.length === 0) return;
    const read = await Promise.all(selected.map(async (file) => ({ path: file.name, content: await file.text() })));
    const usable = read.filter((f) => f.content.trim() && f.content.length <= MAX_CHARS).slice(0, MAX_UPLOADS);
    const skipped = read.length - usable.length;
    const skippedText = `${plural(skipped, "file")} skipped. Each file must be non-empty, under 250,000 characters, and at most ${MAX_UPLOADS} can be scanned at once.`;
    if (usable.length === 0) {
      setNotice({ kind: "err", text: skippedText });
      return;
    }
    reset();
    setPresetId(null);
    setProjectName(`Upload: ${usable[0].path}`);
    setFramework("Uploaded files");
    setFiles(usable);
    setActiveIdx(0);
    if (skipped) setNotice({ kind: "err", text: skippedText });
  };

  const runScan = async () => {
    // Earlier results stay on screen (dimmed) until new ones arrive, so the page does not jump.
    setNotice(null);
    if (nameInvalid) {
      setNotice({ kind: "err", text: "Project name needs at least 2 characters. Edit it above the code." });
      return;
    }
    const empty = files.find((f) => !f.content.trim() || !f.path.trim());
    if (empty) {
      setNotice({ kind: "err", text: `${empty.path || "A file"} is missing a name or code. Fill it in or remove the file.` });
      return;
    }
    setScanning(true);
    setSweep((n) => n + 1);
    setStages(STAGES);

    try {
      const res = await fetch("/api/scans/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectName, framework: framework.trim() || undefined, environment: "staging", files }),
      });

      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setNotice({ kind: "err", text: body.error ?? `The scan was rejected (status ${res.status}).` });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finished = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const chunk of events) {
          const lines = chunk.split("\n");
          const event = lines.find((l) => l.startsWith("event:"))?.slice(6).trim();
          const data = lines.find((l) => l.startsWith("data:"))?.slice(5);
          if (!event || !data) continue;
          const payload = JSON.parse(data);

          if (event === "stage") {
            setStages((prev) =>
              prev.map((s) => (s.id === payload.id ? { ...s, done: true, durationMs: payload.durationMs, detail: payload.detail } : s))
            );
          } else if (event === "complete") {
            finished = true;
            setResult({ scan: payload.scan, analysis: payload.analysis });
            setApplied(new Set());
          } else if (event === "error") {
            finished = true;
            setNotice({ kind: "err", text: payload.message ?? "The scan failed." });
          }
        }
      }
      if (!finished) setNotice({ kind: "err", text: "The scan stopped before finishing. Run it again." });
    } catch {
      setNotice({ kind: "err", text: "The connection was lost during the scan. Run it again." });
    } finally {
      setScanning(false);
    }
  };

  const applyFix = (finding: DetectedFinding, index: number) => {
    const fileIndex = files.findIndex((f) => f.path === finding.filePath);
    const next =
      fileIndex === -1
        ? null
        : applyPatch(files[fileIndex].content, finding.lineNumber, finding.codeSnippet, finding.patchedSnippet, finding.fixImport);
    if (next === null) {
      setNotice({ kind: "err", text: `Line ${finding.lineNumber} of ${finding.filePath} has changed. Scan again to get a current fix.` });
      return;
    }
    setFiles(files.map((f, i) => (i === fileIndex ? { ...f, content: next } : f)));
    setActiveIdx(fileIndex);
    setApplied((prev) => new Set(prev).add(index));
    setNotice({ kind: "ok", text: `Fix applied to ${finding.filePath}. Scan again to confirm it.` });
  };

  const findings = result?.analysis.findings ?? [];

  // Mark a line only while it still holds the flagged code, so edits never leave a stale mark behind.
  const lines = activeFile.content.split("\n");
  const flagged = new Map(
    findings
      .filter((f) => f.filePath === activeFile.path && lines[f.lineNumber - 1]?.includes(f.codeSnippet.trim()))
      .map((f) => [f.lineNumber, f.title])
  );
  // The editor is as wide as its longest line, so one box scrolls both ways. Tabs are drawn 2 wide.
  const widest = lines.reduce((max, line) => Math.max(max, line.replaceAll("\t", "  ").length), 0);
  const nextStage = scanning ? stages.findIndex((s) => !s.done) : -1;

  return (
    <div className="space-y-6">
      <PageHeader title="Scanner" description="Check your code and dependency files against the OWASP rules, then apply suggested fixes and scan again.">
        <label className="btn btn-secondary cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
          <Upload className="size-4" aria-hidden />
          Upload files
          <input type="file" multiple accept=".ts,.tsx,.js,.jsx,.py,.json,.txt,.env" onChange={upload} className="sr-only" />
        </label>
        <button onClick={runScan} disabled={scanning} className="btn btn-primary w-32">
          {scanning ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Play className="size-4" aria-hidden />}
          {scanning ? "Scanning…" : "Run scan"}
        </button>
      </PageHeader>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Sample projects">
        <span className="hint mr-1">Samples</span>
        {presets.map((p) => (
          <button
            key={p.id}
            onClick={() => loadPreset(p)}
            aria-pressed={presetId === p.id}
            className="btn btn-secondary btn-sm chip"
          >
            {p.name}
          </button>
        ))}
      </div>

      <Toast notice={notice} onDismiss={() => setNotice(null)} />

      <div className="grid gap-4 lg:grid-cols-12">
        <section aria-label="Code editor" className="card relative flex min-w-0 flex-col overflow-hidden lg:col-span-8">
          <div className="grid gap-3 border-b p-4 sm:grid-cols-2">
            <label className="text-xs font-medium text-muted-foreground">
              Project name
              <input
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                aria-invalid={nameInvalid}
                maxLength={120}
                className="input mt-1"
              />
              {nameInvalid && <span className="mt-1 block text-danger">Enter at least 2 characters.</span>}
            </label>
            <label className="text-xs font-medium text-muted-foreground">
              Framework
              <input value={framework} onChange={(e) => setFramework(e.target.value)} maxLength={80} className="input mt-1" />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-b bg-elevated p-3">
            {files.map((file, idx) => (
              <div
                key={idx}
                className={`flex min-w-0 max-w-full items-center rounded-lg border ${idx === activeIdx ? "border-foreground/25 bg-card" : "border-transparent text-muted-foreground"}`}
              >
                <button
                  onClick={() => setActiveIdx(idx)}
                  aria-pressed={idx === activeIdx}
                  className="flex h-11 min-w-0 items-center gap-1.5 rounded-lg px-2.5 font-mono text-xs sm:h-8"
                >
                  <FileCode2 className={`size-3.5 shrink-0 ${idx === activeIdx ? "text-primary" : ""}`} aria-hidden />
                  <span className="truncate">{file.path || "untitled"}</span>
                </button>
                {files.length > 1 && (
                  <button
                    onClick={() => removeFile(idx)}
                    aria-label={`Remove ${file.path}`}
                    className="flex h-11 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-danger sm:size-8"
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                )}
              </div>
            ))}
            <button onClick={addFile} disabled={files.length >= MAX_UPLOADS} className="btn btn-secondary btn-sm">
              <Plus className="size-4" aria-hidden /> Add file
            </button>
          </div>

          <input
            value={activeFile.path}
            onChange={(e) => updateActive({ path: e.target.value })}
            aria-label="File path"
            maxLength={260}
            className="h-11 w-full border-b bg-background px-4 font-mono text-base focus-visible:-outline-offset-2 sm:h-9 sm:text-xs"
          />
          {sweep > 0 && (
            <span key={sweep} aria-hidden className="beam pointer-events-none absolute inset-0 z-20 border-b-2 border-accent" />
          )}
          {sweep > 0 && (
            <span key={`rim-${sweep}`} aria-hidden className="orbit" />
          )}

          {/* Lines never wrap, so each gutter number stays level with its line. */}
          <div className="h-[30rem] min-h-60 flex-none resize-y overflow-auto bg-background">
            <div className="relative flex min-h-full w-max min-w-full">
              {[...flagged.keys()].map((n) => (
                <span key={n} aria-hidden className="pointer-events-none absolute inset-x-0 h-6 bg-danger/12" style={{ top: `${12 + (n - 1) * 24}px` }} />
              ))}
              <div aria-hidden className="sticky left-0 z-10 w-12 shrink-0 select-none border-r bg-background py-3 text-right font-mono text-xs leading-6 text-muted-foreground">
                {/* One text block for all numbers keeps typing fast in long files. */}
                <div className="whitespace-pre pr-3">{lines.map((_, i) => i + 1).join("\n")}</div>
                {[...flagged].map(([n, title]) => (
                  <span
                    key={n}
                    title={title}
                    className="absolute inset-x-0 block h-6 bg-[color-mix(in_oklab,var(--danger)_18%,var(--background))] pr-3 text-foreground"
                    style={{ top: `${12 + (n - 1) * 24}px` }}
                  >
                    {n}
                  </span>
                ))}
              </div>
              <textarea
                value={activeFile.content}
                onChange={(e) => updateActive({ content: e.target.value })}
                aria-label={`Code in ${activeFile.path}`}
                spellCheck={false}
                wrap="off"
                rows={lines.length}
                style={{ minWidth: `calc(${widest}ch + 3rem)` }}
                className="relative block flex-1 resize-none overflow-hidden whitespace-pre bg-transparent px-4 py-3 font-mono text-base leading-6 [tab-size:2] focus-visible:-outline-offset-2 sm:text-xs"
              />
            </div>
          </div>
          {flagged.size > 0 && (
            <p className="border-t px-4 py-2 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">{plural(flagged.size, "flagged line")}</span> in this file. Details and fixes are below.
            </p>
          )}
        </section>

        <div className="space-y-4 lg:sticky lg:top-20 lg:col-span-4 lg:self-start">
          <section className="card p-5">
            <h2 className="section-title">Scan progress</h2>
            <ol className="mt-4" aria-live="polite">
              {stages.map((stage, idx) => (
                <li key={stage.id} className="relative flex gap-3 pb-5 text-sm last:pb-0">
                  {idx < stages.length - 1 && (
                    <span aria-hidden className={`absolute bottom-0 left-2.5 top-6 w-px transition-colors duration-300 ${stage.done ? "bg-success/60" : "bg-border"}`} />
                  )}
                  <span className="flex size-5 shrink-0 items-center justify-center">
                    {stage.done ? (
                      <CheckCircle2 className="rise size-5 text-success" aria-label="Done" />
                    ) : idx === nextStage ? (
                      <Loader2 className="size-5 animate-spin text-primary" aria-label="Running" />
                    ) : (
                      <span className="flex size-5 items-center justify-center rounded-full border text-xs tabular-nums text-muted-foreground">{idx + 1}</span>
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={stage.done ? "font-medium" : "text-muted-foreground"}>{stage.label}</p>
                    {stage.detail && <p className="mt-0.5 text-xs text-muted-foreground">{stage.detail}</p>}
                  </div>
                  {stage.done && <span className="text-xs tabular-nums text-muted-foreground">{stage.durationMs} ms</span>}
                </li>
              ))}
            </ol>
          </section>

          {result && (
            <section className={`rise card flex items-center justify-between gap-4 p-5 ${scanning ? "opacity-50" : ""}`} aria-label="Scan result" aria-busy={scanning}>
              <div>
                <p className="section-title">{plural(findings.length, "finding")}</p>
                <p className="text-xs text-muted-foreground">Saved. Analysis took {result.analysis.durationMs} ms.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href={`/surface?scanId=${encodeURIComponent(result.scan.id)}`} className="btn btn-secondary btn-sm">
                    Surface
                  </Link>
                  <Link href={`/findings?scanId=${encodeURIComponent(result.scan.id)}`} className="btn btn-secondary btn-sm">
                    Triage
                  </Link>
                </div>
              </div>
              <ScoreRing score={result.analysis.score} grade={result.analysis.grade} />
            </section>
          )}
        </div>
      </div>

      {result && (
        <section className={`space-y-4 ${scanning ? "opacity-50" : ""}`} aria-busy={scanning}>
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-3 sm:min-h-9">
            <h2 className="section-title">Findings and fixes</h2>
            {applied.size > 0 && (
              <button onClick={runScan} disabled={scanning} className="btn btn-primary">
                <Play className="size-4" aria-hidden /> Scan again
              </button>
            )}
          </div>

          {findings.length === 0 ? (
            <div className="card flex flex-col items-center gap-2 p-8 text-center">
              <CleanArt className="w-28" />
              <p className="section-title">No issues found</p>
              <p className="hint">None of the rules matched these files.</p>
            </div>
          ) : (
            findings.map((f, idx) => (
              <article key={`${result.scan.id}-${idx}`} className="rise card space-y-3 p-4 sm:p-5" style={{ "--i": Math.min(idx, 6) } as React.CSSProperties}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <SeverityBadge severity={f.severity} />
                      <span className="font-mono">{f.ruleId}</span>
                      <span>
                        {f.cweId} · {f.owaspCategory}
                      </span>
                    </div>
                    <h3 className="mt-2 font-semibold">{f.title}</h3>
                    <p className="break-all font-mono text-xs text-muted-foreground">
                      {f.filePath}:{f.lineNumber}
                    </p>
                  </div>
                  {f.autoFix ? (
                    <button onClick={() => applyFix(f, idx)} disabled={scanning || applied.has(idx)} className="btn btn-secondary">
                      {applied.has(idx) ? <CheckCircle2 className="size-4 text-success" aria-hidden /> : <Wrench className="size-4" aria-hidden />}
                      {applied.has(idx) ? "Fix applied" : "Apply fix"}
                    </button>
                  ) : (
                    <span className="badge text-muted-foreground">Fix by hand</span>
                  )}
                </div>

                <p className="hint">{f.description}</p>
                {f.autoFix && f.fixImport?.includes("isomorphic-dompurify") && (
                  <p className="text-sm">
                    <span className="font-semibold">Before running: </span>
                    this fix needs the <code className="font-mono">isomorphic-dompurify</code> package installed in your project.
                  </p>
                )}

                <div className="grid gap-3 md:grid-cols-2">
                  <figure className="min-w-0">
                    <figcaption className="mb-1 text-xs font-medium text-danger">Current line</figcaption>
                    <pre className="code-block">
                      <Code text={f.codeSnippet} />
                    </pre>
                  </figure>
                  <figure className="min-w-0">
                    <figcaption className="mb-1 text-xs font-medium text-success">{f.autoFix ? "Replacement" : "Example pattern to adapt"}</figcaption>
                    <pre className="code-block">
                      <Code text={f.patchedSnippet} />
                    </pre>
                  </figure>
                </div>
              </article>
            ))
          )}
        </section>
      )}

      {result && !scanning && (
        <NextStep art="map" text="See how an attacker could reach what this scan found." href={`/surface?scanId=${encodeURIComponent(result.scan.id)}`} label="Open attack surface" />
      )}
    </div>
  );
}
