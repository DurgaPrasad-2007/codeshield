import { Ban, CircleDashed, Clock, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { SEVERITY } from "./severity";
import type { FindingStatus, Severity } from "@/types";

export const STATUS_LABELS: Record<FindingStatus, string> = {
  open: "Open",
  in_review: "In review",
  mitigated: "Mitigated",
  false_positive: "False positive",
};

// Status is a neutral pill told apart by its icon, so it never repeats the severity colour beside it.
export const STATUS_ICONS: Record<FindingStatus, { icon: typeof Clock; tone: string }> = {
  open: { icon: CircleDashed, tone: "text-accent" },
  in_review: { icon: Clock, tone: "text-keyword" },
  mitigated: { icon: ShieldCheck, tone: "text-success" },
  false_positive: { icon: Ban, tone: "text-muted-foreground" },
};

export function SeverityBadge({ severity }: { severity: Severity }) {
  const { label, icon: Icon, fill, on } = SEVERITY[severity];
  return (
    <span className={cn("badge border-transparent font-semibold", fill, on)}>
      <Icon className="size-3.5" aria-hidden />
      {label}
    </span>
  );
}

export function StatusBadge({ status }: { status: FindingStatus }) {
  const { icon: Icon, tone } = STATUS_ICONS[status];
  return (
    <span className="badge bg-card text-foreground">
      <Icon className={cn("size-3.5", tone)} aria-hidden />
      {STATUS_LABELS[status]}
    </span>
  );
}
