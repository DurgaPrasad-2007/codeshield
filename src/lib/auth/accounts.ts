/** Users and sessions. Framework-free, so route handlers, server actions and tests share it. */
import crypto from "node:crypto";
import { AUDIT_DELETE_GUARD, getDb, OWNER_ID, seedSamples } from "@/lib/db";
import { hashPassword, verifyPassword } from "./password";

export const SESSION_COOKIE = "codeshield_session";
export const SESSION_SECONDS = 60 * 60 * 24 * 7;

export interface User {
  id: string;
  email: string;
  name: string;
}

const sha256 = (value: string) => crypto.createHash("sha256").update(value).digest("hex");

/** Returns null when the email is already registered. */
export async function createUser(input: { email: string; name: string; password: string }): Promise<User | null> {
  const db = getDb();
  const passwordHash = await hashPassword(input.password);
  // The first account owns whatever was in the workspace before accounts existed.
  const first = !db.prepare("SELECT 1 FROM users LIMIT 1").get();
  const user: User = { id: first ? OWNER_ID : `usr-${crypto.randomUUID()}`, email: input.email.toLowerCase(), name: input.name };
  const result = db
    .prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING")
    .run(user.id, user.email, user.name, passwordHash, new Date().toISOString());
  if (!result.changes) return null;
  seedSamples(user);
  return user;
}

// A real hash to compare against when the email is unknown, so both cases take the same time.
let decoy: Promise<string> | null = null;

export async function checkCredentials(email: string, password: string): Promise<User | null> {
  const row = getDb().prepare("SELECT id, email, name, password_hash as hash FROM users WHERE email = ?").get(email.toLowerCase()) as
    | (User & { hash: string })
    | undefined;
  decoy ??= hashPassword(crypto.randomUUID());
  const matches = await verifyPassword(password, row?.hash ?? (await decoy));
  return row && matches ? { id: row.id, email: row.email, name: row.name } : null;
}

/** Stores only a hash of the token, so a copied database cannot be used to sign in. */
export function createSession(userId: string): string {
  const db = getDb();
  const token = crypto.randomBytes(32).toString("base64url");
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(sha256(token), userId, Date.now() + SESSION_SECONDS * 1000);
  return token;
}

export function userForToken(token: string | undefined): User | null {
  if (!token) return null;
  const row = getDb()
    .prepare("SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?")
    .get(sha256(token), Date.now()) as User | undefined;
  return row ? { id: row.id, email: row.email, name: row.name } : null;
}

export function deleteSession(token: string | undefined) {
  if (token) getDb().prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
}

/** Sets a new password and signs the account out everywhere. */
export async function changePassword(user: User, current: string, next: string): Promise<boolean> {
  if (!(await checkCredentials(user.email, current))) return false;
  const db = getDb();
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(await hashPassword(next), user.id);
  db.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
  return true;
}

/**
 * Removes an account and everything it owns, all or nothing. The audit log is append-only
 * for edits during use, so its delete guard is lifted only inside this transaction.
 * Nothing may be left behind: a later first account would inherit it.
 */
export function deleteAccount(userId: string) {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec("DROP TRIGGER audit_logs_no_delete");
    db.prepare("DELETE FROM audit_logs WHERE user_id = ?").run(userId);
    // Scans, findings and maps go with their projects; sessions go with the user.
    db.prepare("DELETE FROM projects WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM users WHERE id = ?").run(userId);
    db.exec(AUDIT_DELETE_GUARD);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

// ponytail: in-memory, so it resets on restart and is per server process. Use a shared store if you run several.
const failures = new Map<string, { count: number; until: number }>();
export const MAX_ATTEMPTS = 5;

/**
 * Counts an attempt before the password is checked, so parallel guesses cannot all slip
 * through while the slow hash runs. False once the limit is used up.
 */
export function takeAttempt(key: string): boolean {
  const entry = failures.get(key);
  const live = entry && entry.until > Date.now() ? entry : { count: 0, until: 0 };
  if (live.count >= MAX_ATTEMPTS) return false;
  failures.set(key, { count: live.count + 1, until: Date.now() + 15 * 60_000 });
  return true;
}

export const clearFailures = (key: string) => failures.delete(key);
