import { scoreTone } from "./ui";

export function ScoreRing({ score, grade, size = 96 }: { score: number; grade: string; size?: number }) {
  const stroke = size > 120 ? 10 : 8;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  // The ring is a graphic, so a failing score uses the same red as Critical.
  const tone = scoreTone(clamped).replace("text-danger", "text-sev-critical");
  const circle = { cx: size / 2, cy: size / 2, r: radius, fill: "none", stroke: "currentColor", strokeWidth: stroke };

  return (
    <div
      role="img"
      aria-label={`Grade ${grade}, ${clamped} out of 100`}
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle {...circle} className="text-muted" />
        <circle
          {...circle}
          strokeDasharray={circumference}
          strokeDashoffset={circumference - (clamped / 100) * circumference}
          className={`draw ${tone}`}
          style={{ "--from": circumference } as React.CSSProperties}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden>
        <span className={`${size > 120 ? "text-5xl" : "text-2xl"} font-semibold leading-none`}>{grade}</span>
        <span className="mt-1 text-xs tabular-nums text-muted-foreground">{clamped}/100</span>
      </div>
    </div>
  );
}
