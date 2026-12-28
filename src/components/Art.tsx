/*
 * One illustration family: isometric slabs, one stroke weight, light from the top right.
 * Every colour is a theme token, and the un-animated drawing is the complete picture.
 */
import { cn } from "@/lib/utils";
import { SEVERITY } from "./severity";

const INK = "var(--muted-foreground)";

/** Projects a point on the isometric grid to the drawing. */
const at = (x: number, y: number, z = 0) => `${((x - y) * 0.866).toFixed(1)},${((x + y) * 0.5 - z).toFixed(1)}`;
const face = (...points: string[]) => points.join(" ");

/** A box of w by d, h tall, whose far corner sits at (x, y, z). */
function Slab({ x = 0, y = 0, z = 0, w, d, h = 8, top = "var(--elevated)" }: { x?: number; y?: number; z?: number; w: number; d: number; h?: number; top?: string }) {
  return (
    <g stroke={INK} strokeOpacity={0.55} strokeWidth={1.25} strokeLinejoin="round">
      <polygon fill="var(--muted)" points={face(at(x, y + d, z), at(x + w, y + d, z), at(x + w, y + d, z + h), at(x, y + d, z + h))} />
      <polygon fill="var(--card)" points={face(at(x + w, y, z), at(x + w, y + d, z), at(x + w, y + d, z + h), at(x + w, y, z + h))} />
      <polygon fill={top} points={face(at(x, y, z + h), at(x + w, y, z + h), at(x + w, y + d, z + h), at(x, y + d, z + h))} />
    </g>
  );
}

/** A flat bar lying on a surface: a line of code. */
function Bar({ x, y, z, length, color = INK, thick = 5 }: { x: number; y: number; z: number; length: number; color?: string; thick?: number }) {
  return <polygon fill={color} points={face(at(x, y, z), at(x + length, y, z), at(x + length, y + thick, z), at(x, y + thick, z))} />;
}

function Tick({ x, y, color = "var(--success)" }: { x: number; y: number; color?: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r="13" fill={color} />
      <path d="M-5.5 0.5 -1.5 4.500 6 -4" fill="none" stroke="var(--primary-foreground)" strokeWidth="2.750" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

function Svg({ box, className, children }: { box: string; className?: string; children: React.ReactNode }) {
  return (
    <svg viewBox={box} className={cn("h-auto w-full overflow-visible", className)} aria-hidden focusable="false">
      {children}
    </svg>
  );
}

const ROWS = [
  { y: 16, x: 16, length: 70 },
  { y: 32, x: 28, length: 104 },
  { y: 48, x: 28, length: 128, flag: SEVERITY.critical.color },
  { y: 64, x: 40, length: 80 },
  { y: 80, x: 40, length: 116 },
  { y: 96, x: 28, length: 92, flag: SEVERITY.high.color },
  { y: 112, x: 16, length: 48 },
];

/** A scan plane crosses a source file once, and the two flawed lines lift out of it. */
export function HeroArt({ className }: { className?: string }) {
  return (
    <Svg box="-132 -62 318 218" className={className}>
      <Slab w={176} d={132} z={-14} h={6} />
      <Slab w={176} d={132} h={8} />
      {ROWS.map((r) => (
        <Bar key={r.y} x={r.x} y={r.y} z={8} length={r.length} color={r.flag ?? "var(--border)"} />
      ))}
      {ROWS.filter((r) => r.flag).map((r, i) => (
        <g key={r.y} className="art-lift" style={{ "--i": i } as React.CSSProperties}>
          <path d={`M${at(r.x, r.y + 2, 8)} L${at(r.x, r.y + 2, 44)}`} stroke={INK} strokeDasharray="3 4" fill="none" />
          <Slab x={r.x - 6} y={r.y - 5} z={44} w={r.length + 12} d={15} h={6} top="var(--card)" />
          <Bar x={r.x} y={r.y} z={50} length={r.length} color={r.flag} />
        </g>
      ))}
      <g className="art-sweep">
        <linearGradient id="scan-plane" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--accent)" />
          <stop offset="1" stopColor="var(--primary)" />
        </linearGradient>
        <polygon
          fill="url(#scan-plane)"
          fillOpacity={0.3}
          stroke="url(#scan-plane)"
          strokeWidth={1.5}
          strokeLinejoin="round"
          points={face(at(176, -6, 0), at(176, 138, 0), at(176, 138, 58), at(176, -6, 58))}
        />
      </g>
    </Svg>
  );
}

export type ArtKind = "scan" | "map" | "triage" | "fix";

/** A spot illustration for each step of the workflow; also used by empty states. */
export function StepArt({ kind, className }: { kind: ArtKind; className?: string }) {
  return (
    <Svg box="-62 -36 124 100" className={className}>
      {kind === "scan" && (
        <>
          <Slab w={56} d={56} h={6} />
          {[10, 22, 34, 44].map((y, i) => (
            <Bar key={y} x={8} y={y} z={6} length={[30, 40, 24, 34][i]} color={i === 1 ? "var(--primary)" : "var(--border)"} />
          ))}
          <polygon fill="var(--accent)" fillOpacity={0.2} stroke="var(--accent)" strokeWidth={1.25} points={face(at(46, -4, 2), at(46, 60, 2), at(46, 60, 34), at(46, -4, 34))} />
        </>
      )}
      {kind === "map" && (
        <>
          <Slab x={-8} y={46} w={20} d={20} h={10} />
          <Slab x={24} y={20} w={20} d={20} h={18} />
          <Slab x={54} y={-10} w={20} d={20} h={14} top="var(--primary)" />
          {/* Drawn last, from roof to roof, so the path is never hidden behind a block. */}
          <path d={`M${at(2, 56, 10)} L${at(34, 30, 18)} L${at(64, 0, 14)}`} stroke="var(--accent)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          {[at(2, 56, 10), at(34, 30, 18), at(64, 0, 14)].map((point) => (
            <circle key={point} cx={point.split(",")[0]} cy={point.split(",")[1]} r="3.5" fill="var(--accent)" />
          ))}
        </>
      )}
      {kind === "triage" && (
        <>
          {[SEVERITY.low.color, SEVERITY.medium.color, SEVERITY.critical.color].map((color, i) => (
            <g key={color}>
              <Slab w={52} d={44} z={i * 15} h={7} />
              <Bar x={8} y={32} z={i * 15 + 7} length={32} color={color} thick={6} />
            </g>
          ))}
        </>
      )}
      {kind === "fix" && (
        <>
          <Slab w={56} d={56} h={6} />
          {[10, 22, 34, 44].map((y, i) => (
            <Bar key={y} x={8} y={y} z={6} length={[30, 40, 24, 34][i]} color={i === 1 ? "var(--success)" : "var(--border)"} />
          ))}
          <Tick x={34} y={-6} />
        </>
      )}
    </Svg>
  );
}

/** A browser asks, a server answers with headers. */
export function HeadersArt({ className }: { className?: string }) {
  return (
    <Svg box="-100 -52 220 146" className={className}>
      <path d={`M${at(34, 62, 12)} L${at(108, 4, 20)}`} stroke="var(--accent)" strokeWidth={2} strokeDasharray="5 5" fill="none" className="flow" />
      <Slab x={-14} y={34} w={62} d={56} h={8} />
      <Bar x={-6} y={42} z={8} length={46} color="var(--primary)" thick={7} />
      {[58, 70].map((y) => (
        <Bar key={y} x={-6} y={y} z={8} length={36} color="var(--border)" />
      ))}
      {[0, 18, 36].map((z) => (
        <g key={z}>
          <Slab x={92} y={-22} z={z} w={42} d={42} h={13} />
          <Bar x={100} y={-10} z={z + 13} length={14} color={z === 36 ? "var(--success)" : "var(--border)"} />
        </g>
      ))}
    </Svg>
  );
}

/** A file that passed. */
export function CleanArt({ className }: { className?: string }) {
  return <StepArt kind="fix" className={className} />;
}

/** A sheet with a tile missing from it. */
export function MissingArt({ className }: { className?: string }) {
  return (
    <Svg box="-96 -40 192 150" className={className}>
      <Slab w={96} d={96} h={8} />
      <polygon fill="var(--background)" stroke={INK} strokeDasharray="4 4" points={face(at(34, 34, 8), at(66, 34, 8), at(66, 66, 8), at(34, 66, 8))} />
      <Slab x={34} y={34} z={40} w={32} d={32} h={8} top="var(--primary)" />
    </Svg>
  );
}

/** Four stacked layers with the current one lit. */
export function LayerArt({ active, className }: { active: number; className?: string }) {
  return (
    <Svg box="-42 -46 84 90" className={className}>
      {[3, 2, 1, 0].map((layer) => (
        <Slab key={layer} w={40} d={40} z={(3 - layer) * 12} h={6} top={layer === active ? "var(--primary)" : "var(--elevated)"} />
      ))}
    </Svg>
  );
}

/** The CodeShield mark: a shield holding a pair of code brackets. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <g transform="translate(11 10)">
        <path d="M13 2C20.5 2 24.5 4.5 24.5 4.5C24.5 4.5 24.5 13.5 23 18C21 24 13 27 13 27C13 27 5 24 3 18C1.5 13.5 1.5 4.5 1.5 4.5C1.5 4.5 5.5 2 13 2Z" strokeWidth="2.5" />
        <path d="M10.5 10.5 7 14.5l3.5 4M15.5 10.5l3.5 4-3.5 4" strokeWidth="2.2" />
      </g>
    </svg>
  );
}
