import type {
  CodeFileInput,
  DetectedFinding,
  ScanAnalysisOutput,
  Severity,
} from "@/types";
import { gradeFromScore, plural } from "@/lib/utils";
import {
  SECURITY_RULES,
  detectMissingRouteAuth,
  detectSupplyChainIssues,
} from "./rules";
import { extractAttackSurface } from "./surface";

export const SEVERITY_WEIGHT: Record<Severity, number> = {
  critical: 24,
  high: 14,
  medium: 7,
  low: 3,
};

export function computeSecurityScore(findings: DetectedFinding[]): {
  score: number;
  grade: string;
  counts: Record<Severity, number>;
} {
  const counts: Record<Severity, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
  };

  let penalty = 0;
  for (const f of findings) {
    counts[f.severity] += 1;
    penalty += SEVERITY_WEIGHT[f.severity];
  }

  const score = Math.max(0, Math.min(100, 100 - penalty));
  return {
    score,
    grade: gradeFromScore(score),
    counts,
  };
}

async function tryPythonAstWorker(files: CodeFileInput[]): Promise<DetectedFinding[]> {
  const workerUrl = process.env.PYTHON_WORKER_URL;
  const pythonFiles = files.filter((f) => f.path.toLowerCase().endsWith(".py"));
  if (!workerUrl || pythonFiles.length === 0) return [];

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000); // room for a cold start
    const res = await fetch(`${workerUrl.replace(/\/$/, "")}/analyze/python`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ files: pythonFiles }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = (await res.json()) as { findings?: DetectedFinding[] };
    return Array.isArray(data.findings) ? data.findings : [];
  } catch {
    return [];
  }
}

export function runStaticScanSync(files: CodeFileInput[]): ScanAnalysisOutput {
  const startedAt = performance.now();
  const stageMarks: ScanAnalysisOutput["stages"] = [];

  const t1 = performance.now();
  const tokenized = files.map((file) => ({
    file,
    lines: file.content.split(/\r?\n/),
  }));
  stageMarks.push({
    id: "parse",
    label: "Parse & Classify Source Files",
    durationMs: Math.max(1, Math.round(performance.now() - t1)),
    detail: `${plural(files.length, "file")}, ${plural(tokenized.reduce((acc, x) => acc + x.lines.length, 0), "line")}`,
  });

  const t2 = performance.now();
  const collected: DetectedFinding[] = [];
  for (const { file, lines } of tokenized) {
    for (const rule of SECURITY_RULES) {
      const hits = rule.detect(file, lines);
      for (const hit of hits) {
        collected.push({ ...hit, engine: "ts-static" });
      }
    }
    for (const hit of detectMissingRouteAuth(file)) {
      collected.push({ ...hit, engine: "ts-static" });
    }
    for (const hit of detectSupplyChainIssues(file)) {
      collected.push({ ...hit, engine: "supply-chain" });
    }
  }
  stageMarks.push({
    id: "owasp",
    label: "OWASP Top 10 & Secret Sweep",
    durationMs: Math.max(1, Math.round(performance.now() - t2)),
    detail: `${SECURITY_RULES.length + 5} rules across code and dependency files`,
  });

  return finalizeScanOutput(files, collected, stageMarks, false, startedAt);
}

function finalizeScanOutput(
  files: CodeFileInput[],
  collected: DetectedFinding[],
  stageMarks: ScanAnalysisOutput["stages"],
  workerUsed: boolean,
  startedAt: number
): ScanAnalysisOutput {
  const t4 = performance.now();
  const { nodes: surfaceNodes, edges: surfaceEdges } = extractAttackSurface(files, collected);
  stageMarks.push({
    id: "surface",
    label: "Attack Surface Graph Extraction",
    durationMs: Math.max(1, Math.round(performance.now() - t4)),
    detail: `${plural(surfaceNodes.length, "node")}, ${plural(surfaceEdges.length, "path")}`,
  });

  const t5 = performance.now();
  const severityOrder: Record<Severity, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
  };
  collected.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);
  const { score, grade, counts } = computeSecurityScore(collected);
  stageMarks.push({
    id: "score",
    label: "Score, Grade & Patch Synthesis",
    durationMs: Math.max(1, Math.round(performance.now() - t5)),
    detail: `Grade ${grade}, ${score}/100, ${plural(collected.length, "finding")}`,
  });

  return {
    score,
    grade,
    durationMs: Math.max(2, Math.round(performance.now() - startedAt)),
    filesCount: files.length,
    counts,
    findings: collected,
    surfaceNodes,
    surfaceEdges,
    stages: stageMarks,
    workerUsed,
  };
}

export async function runSecurityScan(files: CodeFileInput[]): Promise<ScanAnalysisOutput> {
  const startedAt = performance.now();
  const base = runStaticScanSync(files);
  const collected = [...base.findings];
  const stageMarks = base.stages.slice(0, 2);

  const t3 = performance.now();
  const workerFindings = await tryPythonAstWorker(files);
  let workerUsed = false;
  if (workerFindings.length > 0) {
    workerUsed = true;
    const dedupKeys = new Set(collected.map((f) => `${f.filePath}:${f.lineNumber}:${f.cweId}`));
    for (const wf of workerFindings) {
      const key = `${wf.filePath}:${wf.lineNumber}:${wf.cweId}`;
      if (!dedupKeys.has(key)) {
        collected.push({ ...wf, engine: "python-ast" });
      }
    }
  }
  stageMarks.push({
    id: "ast",
    label: "Python AST Worker Check",
    durationMs: Math.max(1, Math.round(performance.now() - t3)),
    detail: workerUsed
      ? `${plural(workerFindings.length, "result")} from the Python worker`
      : "No extra results from the Python worker",
  });

  return finalizeScanOutput(files, collected, stageMarks, workerUsed, startedAt);
}
