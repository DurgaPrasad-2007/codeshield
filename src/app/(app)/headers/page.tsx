import { requireUser } from "@/lib/auth/session";
import { HeadersClient } from "@/components/HeadersClient";

export const metadata = { title: "Headers" };

export default async function HeadersPage() {
  await requireUser();
  return <HeadersClient />;
}
