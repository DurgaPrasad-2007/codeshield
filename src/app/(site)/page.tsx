import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check, X } from "lucide-react";
import { HeadersArt, HeroArt, LayerArt, StepArt, type ArtKind } from "@/components/Art";
import { ScanDemo, type DemoFinding } from "@/components/ScanDemo";
import { getCurrentUser } from "@/lib/auth/session";
import { runStaticScanSync } from "@/lib/scanner/engine";
import { SCAN_PRESETS } from "@/lib/scanner/presets";
import { RULE_CATALOG } from "@/lib/scanner/rules";

export const metadata = { title: { absolute: "CodeShield: find the holes in your code" } };

const STEPS: Array<{ art: ArtKind; title: string; text: string }> = [
  { art: "scan", title: "Scan", text: "Paste code or upload files. Source and dependency files are checked against fixed rules." },
  { art: "map", title: "Map", text: "See which entry points reach your database, shell, page or network, and which have no guard." },
  { art: "triage", title: "Triage", text: "Sort by severity, move findings through review, and keep an audit log of every decision." },
  { art: "fix", title: "Fix and rescan", text: "Apply a suggested change where one is safe to automate, then scan again to confirm it." },
];

// Screenshots of the Attack surface page showing the first sample project. Retake them if that page changes.
const PRODUCT_SHOTS = [
  { name: "wide-light", width: 2272, height: 1100, show: "max-sm:hidden dark:hidden" },
  { name: "wide-dark", width: 2272, height: 1100, show: "hidden sm:dark:block" },
  { name: "narrow-light", width: 776, height: 978, show: "sm:hidden dark:hidden" },
  { name: "narrow-dark", width: 776, height: 978, show: "hidden max-sm:dark:block" },
];

export default async function LandingPage() {
  const user = await getCurrentUser();
  // Real output: the first sample project, scanned as the page is rendered. One finding per rule.
  const demo: DemoFinding[] = [...new Map(runStaticScanSync(SCAN_PRESETS[0].files).findings.map((f) => [f.ruleId, f])).values()]
    .slice(0, 4)
    .map((f) => ({ ruleId: f.ruleId, title: f.title, severity: f.severity, path: f.filePath, line: f.lineNumber, code: f.codeSnippet.trim(), fix: f.patchedSnippet.trim(), advice: f.fixSummary }));
  const categories = [...new Set(RULE_CATALOG.map((r) => r.owaspCategory))].sort();
  const primary = user ? { href: "/overview", label: "Open your dashboard" } : { href: "/signup", label: "Create your account" };

  return (
    <>
        <section className="hero mx-auto grid max-w-7xl items-center gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            <h1 className="max-w-[14ch] text-balance text-[clamp(2.75rem,6vw,5.25rem)] font-semibold leading-[1.02] tracking-[-0.045em]">
              Find the holes in your code <span className="text-muted-foreground">before someone else does.</span>
            </h1>
            <p className="mt-6 max-w-[46ch] text-base leading-relaxed text-muted-foreground sm:text-lg">
              CodeShield checks your files, shows how an attacker could reach each flaw and helps you fix it.
            </p>
            <div className="mt-8 flex flex-wrap gap-2">
              <Link href={primary.href} className="btn btn-primary btn-lg">
                {primary.label}
                <ArrowRight className="size-4" aria-hidden />
              </Link>
              <a href="#demo" className="btn btn-secondary btn-lg">
                See a real scan
              </a>
            </div>
          </div>
          <div className="relative min-w-0">
            <div aria-hidden className="blade" />
            <HeroArt className="relative mx-auto w-full max-w-md lg:max-w-none" />
          </div>
        </section>

        <section aria-labelledby="map-title" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <h2 id="map-title" className="landing-title">See how an attacker would get there.</h2>
          <p className="landing-lead">Each entry point is traced to the database, page and shell calls it reaches. This is the sample project, as the app draws it.</p>
          <div className="reveal-up mx-auto mt-10 max-w-md rounded-3xl border bg-muted/40 p-2 shadow-overlay sm:max-w-none sm:p-3">
            {PRODUCT_SHOTS.map((shot) => (
              <Image
                key={shot.name}
                src={`/product/surface-${shot.name}.png`}
                width={shot.width}
                height={shot.height}
                unoptimized
                alt="CodeShield's attack surface map: two entry points reaching three sensitive calls with no guard"
                className={`h-auto w-full rounded-2xl ${shot.show}`}
              />
            ))}
          </div>
        </section>

        <section id="demo" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-20 sm:px-6">
          <h2 className="landing-title">The line, the risk, the fix.</h2>
          <p className="landing-lead">These findings come from scanning a sample project that was written with flaws on purpose.</p>
          <div className="reveal-up mt-10">
            <ScanDemo findings={demo} />
          </div>
        </section>

        <section id="workflow" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-20 sm:px-6">
          <h2 className="landing-title">Four steps, then round again.</h2>
          <ol className="mt-10 grid border-t sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li key={step.title} className="reveal-up border-b py-8 sm:px-6 lg:border-b-0 lg:[&:not(:first-child)]:border-l">
                <StepArt kind={step.art} className="w-32" />
                <h3 className="mt-6 text-lg font-semibold">
                  {i + 1}. {step.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="checks" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-20 sm:px-6">
          <h2 className="landing-title">What it checks.</h2>
          <div className="mt-10 grid gap-4 lg:grid-cols-6">
            <article className="card reveal-up p-6 sm:p-8 lg:col-span-4">
              <p className="text-6xl font-semibold tracking-[-0.04em]">{RULE_CATALOG.length} rules</p>
              <p className="hint mt-2">Across {categories.length} OWASP Top 10 (2021) categories. Every one is listed in the app.</p>
              <ul className="mt-6 grid gap-x-8 border-t sm:grid-cols-2">
                {categories.map((c) => (
                  <li key={c} className="flex items-center justify-between gap-3 border-b py-2.5 text-sm">
                    <span>
                      <span className="mr-3 font-mono text-xs text-muted-foreground">{c.slice(0, 3)}</span>
                      {c.slice(9)}
                    </span>
                    <span className="font-semibold tabular-nums">{RULE_CATALOG.filter((r) => r.owaspCategory === c).length}</span>
                  </li>
                ))}
              </ul>
            </article>
            <article className="card reveal-up p-6 sm:p-8 lg:col-span-2">
              <HeadersArt className="mx-auto w-48" />
              <h3 className="mt-4 text-lg font-semibold">Security headers</h3>
              <p className="hint mt-2">Give it a public URL and get a grade for its HTTP headers and cookies.</p>
            </article>
            <article className="card reveal-up p-6 sm:p-8 lg:col-span-2">
              <LayerArt active={1} className="w-24" />
              <h3 className="mt-4 text-lg font-semibold">Private by account</h3>
              <p className="hint mt-2">Your scans, findings and audit log can be opened only from your account.</p>
            </article>
            <article className="card reveal-up p-6 sm:p-8 lg:col-span-4">
              <h3 className="text-lg font-semibold">Know its limits</h3>
              <div className="mt-4 grid gap-6 sm:grid-cols-2">
                {[
                  { heading: "It does", icon: Check, color: "text-success", items: ["Match known risky patterns in your source and dependency files", "Show the flagged line and a suggested change", "Work the same way every time you run it"] },
                  { heading: "It does not", icon: X, color: "text-sev-critical", items: ["Run your code or test a live system for flaws", "Catch every flaw, or avoid every false alarm", "Prove that software with a clean scan is secure"] },
                ].map(({ heading, icon: Icon, color, items }) => (
                  <div key={heading}>
                    <h4 className="text-sm font-semibold">{heading}</h4>
                    <ul className="mt-2 space-y-2">
                      {items.map((item) => (
                        <li key={item} className="flex gap-2 text-sm text-muted-foreground">
                          <Icon className={`mt-0.5 size-4 shrink-0 ${color}`} aria-hidden />
                          {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <p className="hint mt-4 border-t pt-4">Flagged lines are saved with your results as written, so do not paste real secrets.</p>
            </article>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-24 text-center sm:px-6">
          <h2 className="landing-title mx-auto">Scan your first file.</h2>
          <p className="landing-lead mx-auto">A new workspace comes with three sample projects, so there is something to explore straight away.</p>
          <Link href={primary.href} className="btn btn-primary btn-lg mt-8">
            {primary.label}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </section>
    </>
  );
}
