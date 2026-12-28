import { cn } from "@/lib/utils";
import { SEVERITIES, SEVERITY, describeCounts, type SeverityCounts } from "./severity";

/**
 * A stacked bar of severities. Its width is set by the parent, so length can encode the total.
 * Square at the baseline, rounded at the data end, 2px between segments, and no track behind it.
 */
export function SeverityBar({ counts, className }: { counts: SeverityCounts; className?: string }) {
  return (
    <div role="img" aria-label={describeCounts(counts) || "none"} className={cn("grow-x flex h-3 gap-0.5 overflow-hidden rounded-r-[4px]", className)}>
      {SEVERITIES.map((s) =>
        counts[s] ? <div key={s} title={`${counts[s]} ${SEVERITY[s].label.toLowerCase()}`} className={cn("min-w-1 transition-[filter] hover:brightness-110", SEVERITY[s].fill)} style={{ flex: counts[s] }} /> : null
      )}
    </div>
  );
}
