"use client";

import { useActionState } from "react";
import Link from "next/link";
import { logIn, signUp, updatePassword, type FormState } from "@/app/auth-actions";
import { Banner } from "./ui";

type Action = (state: FormState, form: FormData) => Promise<FormState>;

function Field({ label, hint, ...input }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <input required className="input mt-1.5" {...input} />
      {hint && <span className="mt-1 block text-xs font-normal text-muted-foreground">{hint}</span>}
    </label>
  );
}

function Form({ action, submit, children }: { action: Action; submit: string; children: (state: FormState) => React.ReactNode }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-4">
      {state.error && <Banner notice={{ kind: "err", text: state.error }} />}
      {state.done && <Banner notice={{ kind: "ok", text: state.done }} />}
      {children(state)}
      <button disabled={pending} className="btn btn-primary btn-lg w-full">
        {pending ? "One moment…" : submit}
      </button>
    </form>
  );
}

export function LoginForm() {
  return (
    <Form action={logIn} submit="Sign in">
      {(state) => (
        <>
          <Field label="Email" name="email" type="email" autoComplete="email" defaultValue={state.email} />
          <Field label="Password" name="password" type="password" autoComplete="current-password" />
          <p className="hint">
            New here?{" "}
            <Link href="/signup" className="rounded font-medium text-foreground underline underline-offset-4">
              Create an account
            </Link>
          </p>
        </>
      )}
    </Form>
  );
}

export function SignupForm() {
  return (
    <Form action={signUp} submit="Create account">
      {(state) => (
        <>
          <Field label="Name" name="name" autoComplete="name" defaultValue={state.name} />
          <Field label="Email" name="email" type="email" autoComplete="email" defaultValue={state.email} />
          <Field label="Password" name="password" type="password" autoComplete="new-password" minLength={10} hint="At least 10 characters." />
          <p className="hint">
            Already have an account?{" "}
            <Link href="/login" className="rounded font-medium text-foreground underline underline-offset-4">
              Sign in
            </Link>
          </p>
        </>
      )}
    </Form>
  );
}

export function PasswordForm({ email }: { email: string }) {
  return (
    <Form action={updatePassword} submit="Change password">
      {() => (
        <>
          {/* Tells password managers which account this is. */}
          <input type="email" autoComplete="username" value={email} readOnly hidden />
          <Field label="Current password" name="current" type="password" autoComplete="current-password" />
          <Field label="New password" name="password" type="password" autoComplete="new-password" minLength={10} hint="At least 10 characters." />
        </>
      )}
    </Form>
  );
}
