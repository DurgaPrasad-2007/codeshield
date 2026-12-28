import { requireUser } from "@/lib/auth/session";
import { SurfaceClient } from "@/components/SurfaceClient";
import { getScanDetail, listScans } from "@/lib/db";

export const dynamic = "force-dynamic";
export const metadata = { title: "Attack surface" };

export default async function SurfacePage({
  searchParams,
}: {
  searchParams: Promise<{ scanId?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const scans = listScans(user.id);
  const detail =
    (params.scanId ? getScanDetail(user.id, params.scanId) : null) ?? (scans[0] ? getScanDetail(user.id, scans[0].id) : null);

  return <SurfaceClient key={detail?.scan.id ?? "none"} scans={scans} initialDetail={detail} />;
}
