/** Accounts, sessions, route protection and the separation between accounts. */
import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";

process.env.CODESHIELD_DB_PATH = ":memory:";

import { changePassword, checkCredentials, createSession, createUser, deleteSession, deleteAccount, takeAttempt, userForToken } from "../src/lib/auth/accounts";
import { hashPassword, verifyPassword } from "../src/lib/auth/password";
import { requireRole, signRoleToken } from "../src/lib/auth/rbac";
import {
  OWNER_ID,
  createScanFromAnalysis,
  deleteScanById,
  getDb,
  getScanDetail,
  listAllFindings,
  listAuditLogs,
  listProjects,
  listScans,
  resetDbForTesting,
  updateFindingStatus,
} from "../src/lib/db";
import { runStaticScanSync } from "../src/lib/scanner/engine";

const request = (cookie = "") => new Request("http://localhost/api/x", { headers: cookie ? { cookie } : {} });
const signUp = async (email: string) => (await createUser({ email, name: email.split("@")[0], password: "correct horse battery" }))!;

after(() => resetDbForTesting());

describe("accounts and sessions", () => {
  it("never stores the password or the session token", async () => {
    const hash = await hashPassword("correct horse battery");
    assert.ok(!hash.includes("correct horse"));
    assert.ok(await verifyPassword("correct horse battery", hash));
    assert.ok(!(await verifyPassword("wrong horse battery", hash)));
    const user = await signUp("hash@example.com");
    const token = createSession(user.id);
    assert.equal(userForToken(token)?.email, "hash@example.com");
    assert.ok(!JSON.stringify(getDb().prepare("SELECT * FROM sessions").all()).includes(token));
  });

  it("refuses a second account on one email, whatever its case", async () => {
    await signUp("case@example.com");
    assert.equal(await createUser({ email: "CASE@example.com", name: "x", password: "correct horse battery" }), null);
    assert.ok(await checkCredentials("Case@Example.com", "correct horse battery"));
    assert.equal(await checkCredentials("case@example.com", "nope"), null);
    assert.equal(await checkCredentials("nobody@example.com", "nope"), null);
  });

  it("ends sessions on sign out, expiry and password change", async () => {
    const user = await signUp("end@example.com");
    const [a, b] = [createSession(user.id), createSession(user.id)];
    deleteSession(a);
    assert.equal(userForToken(a), null);
    assert.ok(userForToken(b));
    assert.equal(await changePassword(user, "wrong", "another long password"), false);
    assert.equal(await changePassword(user, "correct horse battery", "another long password"), true);
    assert.equal(userForToken(b), null);
    const c = createSession(user.id);
    getDb().prepare("UPDATE sessions SET expires_at = 0").run();
    assert.equal(userForToken(c), null);
  });

  it("lets only five of twenty parallel guesses reach the password check", async () => {
    let checked = 0;
    await Promise.all(
      Array.from({ length: 20 }, async () => {
        if (!takeAttempt("lock@example.com")) return;
        checked++;
        await checkCredentials("lock@example.com", "guess");
      })
    );
    assert.equal(checked, 5);
    assert.ok(takeAttempt("other@example.com"));
  });

  it("gives no access without a valid session, whatever the role cookie says", async () => {
    for (const cookie of ["", "codeshield_session=made-up", `codeshield_role=${signRoleToken("admin")}`]) {
      const guard = await requireRole(request(cookie), "viewer");
      assert.equal(guard.ok, false);
      assert.equal(!guard.ok && guard.response.status, 401);
    }
  });
});

describe("every API route", () => {
  // Public on purpose: health and benchmarks hold no user data, and the header sandbox fetches targets without cookies.
  const PUBLIC = ["health", "benchmarks", "targets"];
  const root = path.join("src", "app", "api");
  const routes = (fs.readdirSync(root, { recursive: true }) as string[])
    .filter((file) => file.endsWith("route.ts"))
    .filter((file) => !PUBLIC.includes(file.split(path.sep)[0]));

  it("answers 401 when signed out", async () => {
    assert.ok(routes.length >= 6);
    for (const file of routes) {
      const handlers = await import(pathToFileURL(path.resolve(root, file)).href);
      for (const method of ["GET", "POST", "PATCH", "PUT", "DELETE"].filter((m) => handlers[m])) {
        const req = new Request("http://localhost/api/x", { method, body: method === "GET" ? undefined : "{}" });
        const res = await handlers[method](req, { params: Promise.resolve({ id: "x" }) });
        assert.equal(res.status, 401, `${method} ${file}`);
      }
    }
  });
});

describe("one account cannot reach another's data", () => {
  it("keeps projects, scans, findings and the audit log apart", async () => {
    resetDbForTesting();
    const [ann, bob] = [await signUp("ann@example.com"), await signUp("bob@example.com")];
    const analysis = runStaticScanSync([{ path: "a.ts", content: "const x = await db.query(`SELECT * FROM t WHERE id = ${id}`);" }]);
    const make = (userId: string) =>
      createScanFromAnalysis({ userId, projectName: "Same Name", framework: "x", environment: "x", triggerType: "t", analysis, actorName: "a", actorRole: "admin" });
    const [annScan, bobScan] = [make(ann.id), make(bob.id)];
    assert.notEqual(annScan.projectId, bobScan.projectId);

    for (const [me, other, theirs] of [[ann, bob, bobScan], [bob, ann, annScan]] as const) {
      assert.equal(listScans(me.id).length, 4);
      assert.equal(listProjects(me.id).length, 4);
      assert.ok(!listScans(me.id).some((s) => s.id === theirs.id));
      assert.equal(getScanDetail(me.id, theirs.id), null);
      const finding = getScanDetail(other.id, theirs.id)!.findings[0];
      assert.equal(updateFindingStatus(me.id, finding.id, "mitigated", "a", "admin"), null);
      assert.equal(deleteScanById(me.id, theirs.id, "a", "admin"), false);
      assert.ok(!listAllFindings(me.id).some((f) => f.scanId === theirs.id));
      assert.ok(!listAuditLogs(me.id, 100).some((log) => log.resourceId === theirs.id));
      assert.equal(getScanDetail(other.id, theirs.id)!.findings[0].status, "open");
    }
  });
});

describe("a database from before accounts", () => {
  it("is upgraded in place and handed to the first account only", async () => {
    resetDbForTesting();
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cs-")), "old.db");
    const old = new DatabaseSync(file);
    old.exec(`
      CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, framework TEXT NOT NULL, environment TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE audit_logs (id TEXT PRIMARY KEY, actor_name TEXT NOT NULL, actor_role TEXT NOT NULL, action TEXT NOT NULL, resource_type TEXT NOT NULL, resource_id TEXT NOT NULL, detail TEXT NOT NULL, created_at TEXT NOT NULL);
      INSERT INTO projects VALUES ('p1','Old','old','x','x','2026-01-01');
      INSERT INTO audit_logs VALUES ('a1','n','admin','X','t','r','d','2026-01-01');
    `);
    old.close();
    process.env.CODESHIELD_DB_PATH = file;
    const first = await signUp("first@example.com");
    const second = await signUp("second@example.com");
    assert.equal(first.id, OWNER_ID);
    assert.deepEqual(listProjects(first.id).map((p) => p.name), ["Old"]);
    assert.equal(listAuditLogs(first.id).length, 1);
    assert.ok(!listProjects(second.id).some((p) => p.name === "Old"));
    assert.throws(() => getDb().prepare("UPDATE audit_logs SET detail = 'x'").run(), /append-only/);
    resetDbForTesting();
    process.env.CODESHIELD_DB_PATH = ":memory:";
  });
});

describe("deleting an account", () => {
  const counts = () => ["users", "sessions", "projects", "scans", "findings", "surface_snapshots", "audit_logs"].map((t) => (getDb().prepare(`SELECT COUNT(*) c FROM ${t}`).get() as { c: number }).c);

  it("removes everything of one account and nothing of another", async () => {
    resetDbForTesting();
    const ann = await signUp("gone@example.com");
    const before = counts();
    const bob = await signUp("stays@example.com");
    createSession(ann.id);
    createSession(bob.id);
    deleteAccount(ann.id);
    const [users, sessions, ...data] = counts();
    assert.equal(users, 1);
    assert.equal(sessions, 1);
    assert.deepEqual(data, before.slice(2));
    assert.equal(listScans(ann.id).length + listAuditLogs(ann.id).length + listProjects(ann.id).length, 0);
    assert.equal(listScans(bob.id).length, 3);
    assert.throws(() => getDb().prepare("DELETE FROM audit_logs").run(), /append-only/);
    assert.throws(() => getDb().prepare("UPDATE audit_logs SET detail = 'x'").run(), /append-only/);
  });

  it("leaves nothing for the next first account to inherit", async () => {
    resetDbForTesting();
    const only = await signUp("only@example.com");
    deleteAccount(only.id);
    assert.deepEqual(counts(), [0, 0, 0, 0, 0, 0, 0]);
    const next = await signUp("next@example.com");
    assert.equal(listScans(next.id).length, 3);
    assert.equal(listAuditLogs(next.id).length, 1);
  });
});
