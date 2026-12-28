import { requireUser } from "@/lib/auth/session";
import { OverviewClient, type PresetCard } from "@/components/OverviewClient";
import { listAllFindings, listProjects, listScans } from "@/lib/db";
import { runStaticScanSync } from "@/lib/scanner/engine";
import { SCAN_PRESETS } from "@/lib/scanner/presets";

export const dynamic = "force-dynamic";
export const metadata = { title: "Overview" };

export default async function OverviewPage() {
  const user = await requireUser();
  // Each preview is a real excerpt of the project's first file, starting just above its first flagged line.
  const presets: PresetCard[] = SCAN_PRESETS.map((p) => {
    const { findings } = runStaticScanSync(p.files);
    const first = p.files[0];
    const flagged = new Map(findings.filter((f) => f.filePath === first.path).map((f) => [f.lineNumber, f.severity]));
    const start = flagged.size ? Math.max(0, Math.min(...flagged.keys()) - 3) : 0;
    return {
      id: p.id,
      name: p.name,
      framework: p.framework,
      description: p.description,
      fileCount: p.files.length,
      findingCount: findings.length,
      path: first.path,
      preview: first.content
        .split("\n")
        .slice(start, start + 7)
        .map((text, i) => ({ number: start + i + 1, text, severity: flagged.get(start + i + 1) ?? null })),
    };
  });

  return (
    <OverviewClient
      projectCount={listProjects(user.id).length}
      initialScans={listScans(user.id)}
      initialFindings={listAllFindings(user.id)}
      presets={presets}
    />
  );
}
