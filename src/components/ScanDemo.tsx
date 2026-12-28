"use client";

import { useState } from "react";
import { Code } from "./Code";
import { SeverityBadge } from "./SeverityBadge";
import type { Severity } from "@/types";

export interface DemoFinding {
  ruleId: string;
  title: string;
  severity: Severity;
  path: string;
  line: number;
  code: string;
  fix: string;
  advice: string;
}

/** Findings from a real scan of the sample code: pick one to see the flagged line and its fix. */
export function ScanDemo({ findings }: { findings: DemoFinding[] }) {
  const [index, setIndex] = useState(0);
  const found = findings[index];

  return (
    <div className="card grid overflow-hidden lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
      <ul className="divide-y border-b lg:border-b-0 lg:border-r" aria-label="Sample findings">
        {findings.map((f, i) => (
          <li key={f.ruleId}>
            <button
              onClick={() => setIndex(i)}
              aria-pressed={i === index}
              className="flex w-full flex-col items-start gap-2 p-4 text-left transition-colors hover:bg-muted aria-pressed:bg-muted"
            >
              <SeverityBadge severity={f.severity} />
              <span className="text-sm font-medium">{f.title}</span>
            </button>
          </li>
        ))}
      </ul>
      <div key={found.ruleId} className="rise min-w-0 space-y-4 p-4 sm:p-6">
        <p className="break-all font-mono text-xs text-muted-foreground">
          {found.path}:{found.line} · {found.ruleId}
        </p>
        {(
          [
            ["Flagged", found.code],
            ["Suggested fix", found.fix],
          ] as const
        ).map(([label, code]) => (
          <figure key={label}>
            <figcaption className="mb-1.5 text-sm font-semibold">{label}</figcaption>
            <pre className="overflow-x-auto rounded-lg border bg-background p-4 font-mono text-[0.8125rem] leading-6">
              <Code text={code} />
            </pre>
          </figure>
        ))}
        <p className="text-sm text-muted-foreground">{found.advice}</p>
      </div>
    </div>
  );
}
