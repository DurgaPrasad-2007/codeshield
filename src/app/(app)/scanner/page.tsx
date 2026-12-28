import { requireUser } from "@/lib/auth/session";
import { ScannerClient } from "@/components/ScannerClient";
import { SCAN_PRESETS } from "@/lib/scanner/presets";

export const dynamic = "force-dynamic";
export const metadata = { title: "Scanner" };

export default async function ScannerPage({
  searchParams,
}: {
  searchParams: Promise<{ preset?: string }>;
}) {
  await requireUser();
  const params = await searchParams;
  return (
    <ScannerClient
      key={params.preset ?? "default"}
      presets={SCAN_PRESETS}
      initialPresetId={params.preset}
    />
  );
}
