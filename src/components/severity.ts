/**
 * The one definition of severity: order, names, icons and colours.
 * Class names are written out in full so Tailwind can find them.
 */
import { CircleAlert, Info, OctagonAlert, TriangleAlert } from "lucide-react";
import type { Severity } from "@/types";

/** Worst first. Every list, bar and legend follows this order. */
export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low"];

export const SEVERITY: Record<Severity, { label: string; icon: typeof Info; fill: string; on: string; tint: string; color: string }> = {
  critical: { label: "Critical", icon: OctagonAlert, fill: "bg-sev-critical", on: "text-on-sev-strong", tint: "bg-sev-critical/15", color: "var(--sev-critical)" },
  high: { label: "High", icon: TriangleAlert, fill: "bg-sev-high", on: "text-on-sev-light", tint: "bg-sev-high/20", color: "var(--sev-high)" },
  medium: { label: "Medium", icon: CircleAlert, fill: "bg-sev-medium", on: "text-on-sev-light", tint: "bg-sev-medium/20", color: "var(--sev-medium)" },
  low: { label: "Low", icon: Info, fill: "bg-sev-low", on: "text-on-sev-strong", tint: "bg-sev-low/15", color: "var(--sev-low)" },
};

export type SeverityCounts = Record<Severity, number>;

export function countBySeverity(items: Array<{ severity: Severity }>): SeverityCounts {
  const counts: SeverityCounts = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const item of items) counts[item.severity] += 1;
  return counts;
}

/** "4 critical, 2 high": the split in words, for readers who cannot tell the colours apart. */
export function describeCounts(counts: SeverityCounts): string {
  return SEVERITIES.filter((s) => counts[s]).map((s) => `${counts[s]} ${s}`).join(", ");
}
