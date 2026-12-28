import { AppShell } from "@/components/AppShell";
import { verifyRoleToken, ROLE_COOKIE_NAME } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";
import { cookies } from "next/headers";

export default async function SignedInLayout({ children }: { children: React.ReactNode }) {
  const { name, email } = await requireUser();
  const role = verifyRoleToken((await cookies()).get(ROLE_COOKIE_NAME)?.value);

  return (
    <AppShell initialRole={role} user={{ name, email }}>
      {children}
    </AppShell>
  );
}
