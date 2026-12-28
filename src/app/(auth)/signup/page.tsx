import { SignupForm } from "@/components/AuthForms";

export const metadata = { title: "Create account" };

export default function SignupPage() {
  return (
    <>
      <h1 className="text-4xl font-semibold tracking-[-0.04em]">Create your account</h1>
      <p className="hint mb-8 mt-2">Your workspace starts with three sample projects already scanned.</p>
      <SignupForm />
    </>
  );
}
