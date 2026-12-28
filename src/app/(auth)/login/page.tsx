import { LoginForm } from "@/components/AuthForms";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <>
      <h1 className="text-4xl font-semibold tracking-[-0.04em]">Welcome back</h1>
      <p className="hint mb-8 mt-2">Sign in to your workspace.</p>
      <LoginForm />
    </>
  );
}
