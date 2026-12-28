"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  changePassword,
  checkCredentials,
  clearFailures,
  createSession,
  createUser,
  deleteAccount,
  deleteSession,
  takeAttempt,
  SESSION_COOKIE,
  SESSION_SECONDS,
} from "@/lib/auth/accounts";
import { ROLE_COOKIE_NAME } from "@/lib/auth/rbac";
import { requireUser } from "@/lib/auth/session";

export interface FormState {
  error?: string;
  done?: string;
  /** Sent back so the form keeps what was typed. Passwords never are. */
  name?: string;
  email?: string;
}

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(254));
const newPassword = z.string().min(10, "Use at least 10 characters for the password.").max(200, "Use 200 characters or fewer.");
const SignUp = z.object({ name: z.string().trim().min(2, "Enter your name.").max(60, "Use 60 characters or fewer for your name."), email, password: newPassword });
const LogIn = z.object({ email, password: z.string().min(1, "Enter your password.").max(200) });

async function startSession(userId: string) {
  const store = await cookies();
  deleteSession(store.get(SESSION_COOKIE)?.value);
  store.set(SESSION_COOKIE, createSession(userId), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
  store.delete(ROLE_COOKIE_NAME);
}

export async function signUp(_state: FormState, form: FormData): Promise<FormState> {
  const typed = { name: String(form.get("name") ?? ""), email: String(form.get("email") ?? "") };
  const parsed = SignUp.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ...typed, error: parsed.error.issues[0].message };
  const user = await createUser(parsed.data);
  if (!user) return { ...typed, error: "An account with that email already exists. Sign in instead." };
  await startSession(user.id);
  redirect("/overview");
}

export async function logIn(_state: FormState, form: FormData): Promise<FormState> {
  const typed = { email: String(form.get("email") ?? "") };
  const parsed = LogIn.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ...typed, error: parsed.error.issues[0].message };
  const { email: address, password } = parsed.data;
  if (!takeAttempt(address)) return { ...typed, error: "Too many attempts. Wait 15 minutes and try again." };
  const user = await checkCredentials(address, password);
  if (!user) {
    return { ...typed, error: "That email and password do not match." };
  }
  clearFailures(address);
  await startSession(user.id);
  redirect("/overview");
}

export async function logOut() {
  const store = await cookies();
  deleteSession(store.get(SESSION_COOKIE)?.value);
  store.delete(SESSION_COOKIE);
  store.delete(ROLE_COOKIE_NAME);
  redirect("/login");
}

export async function updatePassword(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = newPassword.safeParse(form.get("password"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (!takeAttempt(user.email)) return { error: "Too many attempts. Wait 15 minutes and try again." };
  if (!(await changePassword(user, String(form.get("current") ?? ""), parsed.data))) {
    return { error: "The current password is not right." };
  }
  clearFailures(user.email);
  await startSession(user.id);
  return { done: "Password changed. Other devices have been signed out." };
}

export async function removeAccount(_state: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  if (!takeAttempt(user.email)) return { error: "Too many attempts. Wait 15 minutes and try again." };
  if (!(await checkCredentials(user.email, String(form.get("current") ?? "")))) return { error: "That password is not right." };
  clearFailures(user.email);
  deleteAccount(user.id);
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  store.delete(ROLE_COOKIE_NAME);
  redirect("/");
}
