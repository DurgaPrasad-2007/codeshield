import { requireUser } from "@/lib/auth/session";
import { FindingsClient } from "@/components/FindingsClient";
import { SEVERITIES } from "@/components/severity";
import { listAllFindings, listAuditLogs, listScans } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Findings" };

export default async function FindingsPage({
  searchParams,
}: {
  searchParams: Promise<{ scanId?: string; severity?: string; status?: string; category?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const scans = listScans(user.id);
  const findings = listAllFindings(user.id);
  // Links from the Overview arrive pre-filtered. Anything unrecognised is ignored.
  const severity = SEVERITIES.find((s) => s === params.severity);
  const status = params.status === "active" ? "active" : undefined;
  const category = findings.find((f) => f.owaspCategory === params.category)?.owaspCategory;

  return (
    <FindingsClient
      key={[params.scanId, severity, status, category].join("|")}
      scans={scans.map((s) => ({ id: s.id, label: s.targetLabel, createdAt: s.createdAt }))}
      initialFindings={findings}
      initialSeverity={severity}
      initialStatus={status}
      initialCategory={category}
      initialAuditLogs={listAuditLogs(user.id, 80)}
      initialScanId={scans.some((s) => s.id === params.scanId) ? params.scanId : undefined}
    />
  );
}
