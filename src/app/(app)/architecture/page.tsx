import { requireUser } from "@/lib/auth/session";
import { ArchitectureClient } from "@/components/ArchitectureClient";
import { RULE_CATALOG } from "@/lib/scanner/rules";

export const metadata = { title: "Rules & benchmarks" };

export default async function ArchitecturePage() {
  await requireUser();
  return <ArchitectureClient rules={RULE_CATALOG} />;
}
