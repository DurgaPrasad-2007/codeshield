import { logOut } from "@/app/auth-actions";
import { DeleteAccount } from "@/components/DeleteAccount";
import { PasswordForm } from "@/components/AuthForms";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth/session";

export const metadata = { title: "Account" };

export default async function AccountPage() {
  const user = await requireUser();

  return (
    <div className="space-y-6">
      <PageHeader title="Account" description={`Signed in as ${user.name}, ${user.email}.`}>
        <form action={logOut}>
          <button className="btn btn-secondary">Sign out</button>
        </form>
      </PageHeader>
      <section className="card max-w-md p-5 sm:p-6">
        <h2 className="section-title mb-4">Change password</h2>
        <PasswordForm email={user.email} />
      </section>
      <section className="card max-w-md p-5 sm:p-6">
        <h2 className="section-title">Delete account</h2>
        <p className="hint mb-4 mt-1">Removes your profile and everything in your workspace.</p>
        <DeleteAccount />
      </section>
    </div>
  );
}
