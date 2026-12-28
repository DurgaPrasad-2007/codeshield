import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import Libsql from "libsql";
import type {
  AuditLogRecord,
  FindingRecord,
  FindingStatus,
  ProjectRecord,
  Role,
  ScanAnalysisOutput,
  ScanRecord,
  SurfaceEdge,
  SurfaceNode,
} from "@/types";
import { plural } from "@/lib/utils";
import { runStaticScanSync } from "@/lib/scanner/engine";
import { SCAN_PRESETS } from "@/lib/scanner/presets";

/** The id of the first account, which also owns any data from before accounts. */
export const OWNER_ID = "usr-owner";

export const AUDIT_DELETE_GUARD = `CREATE TRIGGER IF NOT EXISTS audit_logs_no_delete BEFORE DELETE ON audit_logs
    BEGIN SELECT RAISE(ABORT, 'audit_logs is append-only'); END;`;

let _db: DatabaseSync | null = null;
let _initializedPath: string | null = null;

function resolveDbPath(): string {
  if (process.env.CODESHIELD_DB_PATH) {
    return process.env.CODESHIELD_DB_PATH;
  }
  if (process.env.TURSO_DATABASE_URL) {
    return process.env.TURSO_DATABASE_URL;
  }
  // Vercel only lets a function write to the temp dir, which is neither shared nor kept.
  const dir = process.env.VERCEL ? os.tmpdir() : path.join(process.cwd(), "data");
  return path.join(dir, "codeshield.db");
}

function toPlain<T>(row: Record<string, unknown> | undefined): T | undefined {
  return row ? (Object.assign({}, row) as T) : undefined;
}

function toPlainArray<T>(rows: Record<string, unknown>[]): T[] {
  return rows.map((row) => Object.assign({}, row) as T);
}

export function getDb(): DatabaseSync {
  const targetPath = resolveDbPath();
  if (_db && _initializedPath === targetPath) {
    return _db;
  }
  const remote = /^(libsql|https?):\/\//.test(targetPath);
  if (!remote && targetPath !== ":memory:") {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }
  // libsql has the same synchronous prepare/exec calls, so callers do not care which one this is.
  const db = remote
    ? (new Libsql(targetPath, { authToken: process.env.TURSO_AUTH_TOKEN } as Libsql.Options) as unknown as DatabaseSync)
    : new DatabaseSync(targetPath);
  if (!remote) db.exec("PRAGMA journal_mode = WAL");
  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT '${OWNER_ID}',
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      framework TEXT NOT NULL,
      environment TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scans (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      trigger_type TEXT NOT NULL,
      target_label TEXT NOT NULL,
      files_count INTEGER NOT NULL,
      security_score INTEGER NOT NULL,
      grade TEXT NOT NULL,
      critical_count INTEGER NOT NULL,
      high_count INTEGER NOT NULL,
      medium_count INTEGER NOT NULL,
      low_count INTEGER NOT NULL,
      duration_ms INTEGER NOT NULL,
      status TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS findings (
      id TEXT PRIMARY KEY,
      scan_id TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
      rule_id TEXT NOT NULL,
      owasp_category TEXT NOT NULL,
      cwe_id TEXT NOT NULL,
      title TEXT NOT NULL,
      severity TEXT NOT NULL,
      confidence TEXT NOT NULL,
      file_path TEXT NOT NULL,
      line_number INTEGER NOT NULL,
      code_snippet TEXT NOT NULL,
      description TEXT NOT NULL,
      fix_summary TEXT NOT NULL,
      patched_snippet TEXT NOT NULL,
      engine TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      verified_at TEXT
    );

    CREATE TABLE IF NOT EXISTS surface_snapshots (
      scan_id TEXT PRIMARY KEY REFERENCES scans(id) ON DELETE CASCADE,
      nodes_json TEXT NOT NULL,
      edges_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT '${OWNER_ID}',
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      detail TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TRIGGER IF NOT EXISTS audit_logs_no_update BEFORE UPDATE ON audit_logs
    BEGIN SELECT RAISE(ABORT, 'audit_logs is append-only'); END;
    ${AUDIT_DELETE_GUARD}
  `);

  addOwnerColumns(db);
  _db = db;
  _initializedPath = targetPath;
  return db;
}

/**
 * Upgrades a database from before accounts. Old rows get the owner id, which the first
 * account to sign up receives. Slugs gain the same prefix so two users never share a project.
 */
function addOwnerColumns(db: DatabaseSync) {
  const has = (table: string) => db.prepare(`PRAGMA table_info(${table})`).all().some((column) => column.name === "user_id");
  if (has("projects") && has("audit_logs")) return;
  db.exec("BEGIN");
  try {
    if (!has("projects")) {
      db.exec(`ALTER TABLE projects ADD COLUMN user_id TEXT NOT NULL DEFAULT '${OWNER_ID}'`);
      db.exec(`UPDATE projects SET slug = '${OWNER_ID}:' || slug`);
    }
    if (!has("audit_logs")) db.exec(`ALTER TABLE audit_logs ADD COLUMN user_id TEXT NOT NULL DEFAULT '${OWNER_ID}'`);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

/** Scans the three sample projects into a new account, so it does not start empty. */
export function seedSamples(user: { id: string; name: string }) {
  const db = getDb();
  if (db.prepare("SELECT 1 FROM projects WHERE user_id = ? LIMIT 1").get(user.id)) return;

  const baseNow = Date.now();
  db.exec("BEGIN");
  try {
    SCAN_PRESETS.forEach((preset, idx) => {
      const projectId = `proj-${crypto.randomUUID().slice(0, 8)}`;
      const createdAt = new Date(baseNow - (3 - idx) * 3600_000 * 6).toISOString();

      db.prepare(
        `INSERT INTO projects (id, user_id, name, slug, framework, environment, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(projectId, user.id, preset.name, `${user.id}:${preset.id}`, preset.framework, preset.environment, createdAt);

      persistScanGraph(db, {
        scanId: `scan-${crypto.randomUUID().slice(0, 8)}`,
        projectId,
        triggerType: "baseline-audit",
        targetLabel: preset.name,
        analysis: runStaticScanSync(preset.files),
        createdBy: user.name,
        createdAt,
      });
    });

    recordAuditLog(user.id, {
      actorName: user.name,
      actorRole: "admin",
      action: "WORKSPACE_INITIALIZED",
      resourceType: "system",
      resourceId: "codeshield",
      detail: "Seeded 3 baseline project scans across Next.js, FastAPI, and Hardened Auth profiles.",
    });

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function persistScanGraph(
  db: DatabaseSync,
  params: {
    scanId: string;
    projectId: string;
    triggerType: string;
    targetLabel: string;
    analysis: ScanAnalysisOutput;
    createdBy: string;
    createdAt?: string;
  }
) {
  const createdAt = params.createdAt ?? new Date().toISOString();
  const { analysis } = params;

  db.prepare(
    `INSERT INTO scans (
      id, project_id, trigger_type, target_label, files_count,
      security_score, grade, critical_count, high_count, medium_count, low_count,
      duration_ms, status, created_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.scanId,
    params.projectId,
    params.triggerType,
    params.targetLabel,
    analysis.filesCount,
    analysis.score,
    analysis.grade,
    analysis.counts.critical,
    analysis.counts.high,
    analysis.counts.medium,
    analysis.counts.low,
    analysis.durationMs,
    "completed",
    params.createdBy,
    createdAt
  );

  const insertFinding = db.prepare(
    `INSERT INTO findings (
      id, scan_id, rule_id, owasp_category, cwe_id, title, severity, confidence,
      file_path, line_number, code_snippet, description, fix_summary, patched_snippet,
      engine, status, verified_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', NULL)`
  );

  analysis.findings.forEach((f, idx) => {
    insertFinding.run(
      `${params.scanId}-f-${idx + 1}`,
      params.scanId,
      f.ruleId,
      f.owaspCategory,
      f.cweId,
      f.title,
      f.severity,
      f.confidence,
      f.filePath,
      f.lineNumber,
      f.codeSnippet,
      f.description,
      f.fixSummary,
      f.patchedSnippet,
      f.engine
    );
  });

  db.prepare(
    `INSERT INTO surface_snapshots (scan_id, nodes_json, edges_json) VALUES (?, ?, ?)`
  ).run(
    params.scanId,
    JSON.stringify(analysis.surfaceNodes),
    JSON.stringify(analysis.surfaceEdges)
  );
}

export function listProjects(userId: string): ProjectRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, name, slug, framework, environment, created_at as createdAt
       FROM projects WHERE user_id = ? ORDER BY created_at DESC`
    )
    .all(userId);
  return toPlainArray<ProjectRecord>(rows);
}

export function listScans(userId: string): ScanRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
        s.id,
        s.project_id as projectId,
        p.name as projectName,
        s.trigger_type as triggerType,
        s.target_label as targetLabel,
        s.files_count as filesCount,
        s.security_score as securityScore,
        s.grade,
        s.critical_count as criticalCount,
        s.high_count as highCount,
        s.medium_count as mediumCount,
        s.low_count as lowCount,
        s.duration_ms as durationMs,
        s.status,
        s.created_by as createdBy,
        s.created_at as createdAt
      FROM scans s
      JOIN projects p ON p.id = s.project_id
      WHERE p.user_id = ?
      ORDER BY s.created_at DESC`
    )
    .all(userId);
  return toPlainArray<ScanRecord>(rows);
}

export function getScanDetail(userId: string, scanId: string): {
  scan: ScanRecord;
  findings: FindingRecord[];
  surfaceNodes: SurfaceNode[];
  surfaceEdges: SurfaceEdge[];
} | null {
  const db = getDb();
  const scanRow = db
    .prepare(
      `SELECT
        s.id, s.project_id as projectId, p.name as projectName,
        s.trigger_type as triggerType, s.target_label as targetLabel,
        s.files_count as filesCount, s.security_score as securityScore, s.grade,
        s.critical_count as criticalCount, s.high_count as highCount,
        s.medium_count as mediumCount, s.low_count as lowCount,
        s.duration_ms as durationMs, s.status, s.created_by as createdBy, s.created_at as createdAt
      FROM scans s
      JOIN projects p ON p.id = s.project_id
      WHERE s.id = ? AND p.user_id = ?`
    )
    .get(scanId, userId);

  const scan = toPlain<ScanRecord>(scanRow);
  if (!scan) return null;

  const findings = toPlainArray<FindingRecord>(
    db
      .prepare(
        `SELECT
          id, scan_id as scanId, rule_id as ruleId, owasp_category as owaspCategory,
          cwe_id as cweId, title, severity, confidence, file_path as filePath,
          line_number as lineNumber, code_snippet as codeSnippet, description,
          fix_summary as fixSummary, patched_snippet as patchedSnippet,
          engine, status, verified_at as verifiedAt
        FROM findings WHERE scan_id = ?
        ORDER BY CASE severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, line_number ASC`
      )
      .all(scanId)
  );

  const snapRow = db
    .prepare(`SELECT nodes_json, edges_json FROM surface_snapshots WHERE scan_id = ?`)
    .get(scanId) as { nodes_json: string; edges_json: string } | undefined;

  return {
    scan,
    findings,
    surfaceNodes: snapRow ? (JSON.parse(snapRow.nodes_json) as SurfaceNode[]) : [],
    surfaceEdges: snapRow ? (JSON.parse(snapRow.edges_json) as SurfaceEdge[]) : [],
  };
}

export function listAllFindings(userId: string): Array<FindingRecord & { targetLabel: string }> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
        f.id, f.scan_id as scanId, f.rule_id as ruleId, f.owasp_category as owaspCategory,
        f.cwe_id as cweId, f.title, f.severity, f.confidence, f.file_path as filePath,
        f.line_number as lineNumber, f.code_snippet as codeSnippet, f.description,
        f.fix_summary as fixSummary, f.patched_snippet as patchedSnippet,
        f.engine, f.status, f.verified_at as verifiedAt,
        s.target_label as targetLabel
      FROM findings f
      JOIN scans s ON s.id = f.scan_id
      JOIN projects p ON p.id = s.project_id
      WHERE p.user_id = ?
      ORDER BY s.created_at DESC, CASE f.severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END`
    )
    .all(userId);
  return toPlainArray<FindingRecord & { targetLabel: string }>(rows);
}

export function updateFindingStatus(
  userId: string,
  findingId: string,
  status: FindingStatus,
  actorName: string,
  actorRole: Role
): FindingRecord | null {
  const db = getDb();
  const existing = toPlain<FindingRecord>(
    db
      .prepare(
        `SELECT f.id, f.scan_id as scanId, f.title, f.status FROM findings f
         JOIN scans s ON s.id = f.scan_id JOIN projects p ON p.id = s.project_id
         WHERE f.id = ? AND p.user_id = ?`
      )
      .get(findingId, userId)
  );
  if (!existing) return null;

  const verifiedAt = status === "mitigated" ? new Date().toISOString() : null;
  db.prepare(`UPDATE findings SET status = ?, verified_at = ? WHERE id = ?`).run(
    status,
    verifiedAt,
    findingId
  );

  recordAuditLog(userId, {
    actorName,
    actorRole,
    action: "FINDING_STATUS_UPDATED",
    resourceType: "finding",
    resourceId: findingId,
    detail: `Updated "${existing.title}" from ${existing.status.replace("_", " ")} to ${status.replace("_", " ")}`,
  });

  return (
    toPlain<FindingRecord>(
      db
        .prepare(
          `SELECT
            id, scan_id as scanId, rule_id as ruleId, owasp_category as owaspCategory,
            cwe_id as cweId, title, severity, confidence, file_path as filePath,
            line_number as lineNumber, code_snippet as codeSnippet, description,
            fix_summary as fixSummary, patched_snippet as patchedSnippet,
            engine, status, verified_at as verifiedAt
          FROM findings WHERE id = ?`
        )
        .get(findingId)
    ) ?? null
  );
}

export function deleteScanById(userId: string, scanId: string, actorName: string, actorRole: Role): boolean {
  const db = getDb();
  const existing = toPlain<{ id: string; targetLabel: string }>(
    db
      .prepare(
        `SELECT s.id, s.target_label as targetLabel FROM scans s JOIN projects p ON p.id = s.project_id WHERE s.id = ? AND p.user_id = ?`
      )
      .get(scanId, userId)
  );
  if (!existing) return false;

  const res = db.prepare(`DELETE FROM scans WHERE id = ?`).run(scanId);
  if (res.changes > 0) {
    recordAuditLog(userId, {
      actorName,
      actorRole,
      action: "SCAN_DELETED",
      resourceType: "scan",
      resourceId: scanId,
      detail: `Deleted scan "${existing.targetLabel}" (${scanId})`,
    });
    return true;
  }
  return false;
}

export function createScanFromAnalysis(params: {
  userId: string;
  projectName: string;
  framework: string;
  environment: string;
  triggerType: string;
  analysis: ScanAnalysisOutput;
  actorName: string;
  actorRole: Role;
}): ScanRecord {
  const db = getDb();
  const slug =
    params.projectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "custom-project";
  const ownedSlug = `${params.userId}:${slug}`;

  let project = toPlain<ProjectRecord>(
    db.prepare(`SELECT id, name, slug, framework, environment, created_at as createdAt FROM projects WHERE slug = ? AND user_id = ?`).get(ownedSlug, params.userId)
  );

  const now = new Date().toISOString();
  if (!project) {
    const projectId = `proj-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      `INSERT INTO projects (id, user_id, name, slug, framework, environment, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(projectId, params.userId, params.projectName, ownedSlug, params.framework, params.environment, now);
    project = {
      id: projectId,
      name: params.projectName,
      slug: ownedSlug,
      framework: params.framework,
      environment: params.environment,
      createdAt: now,
    };
  }

  const scanId = `scan-${crypto.randomUUID().slice(0, 8)}`;
  db.exec("BEGIN");
  try {
    persistScanGraph(db, {
      scanId,
      projectId: project.id,
      triggerType: params.triggerType,
      targetLabel: params.projectName,
      analysis: params.analysis,
      createdBy: params.actorName,
      createdAt: now,
    });
    recordAuditLog(params.userId, {
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: "SCAN_EXECUTED",
      resourceType: "scan",
      resourceId: scanId,
      detail: `Scanned "${params.projectName}" (${plural(params.analysis.filesCount, "file")}): score ${params.analysis.score}/100 (${params.analysis.grade}), ${plural(params.analysis.findings.length, "finding")}.`,
    });
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return getScanDetail(params.userId, scanId)!.scan;
}

export function recordAuditLog(userId: string, entry: {
  actorName: string;
  actorRole: Role;
  action: string;
  resourceType: string;
  resourceId: string;
  detail: string;
}) {
  const db = getDb();
  db.prepare(
    `INSERT INTO audit_logs (id, user_id, actor_name, actor_role, action, resource_type, resource_id, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `audit-${crypto.randomUUID()}`,
    userId,
    entry.actorName,
    entry.actorRole,
    entry.action,
    entry.resourceType,
    entry.resourceId,
    entry.detail,
    new Date().toISOString()
  );
}

export function listAuditLogs(userId: string, limit = 50): AuditLogRecord[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
        id, actor_name as actorName, actor_role as actorRole,
        action, resource_type as resourceType, resource_id as resourceId,
        detail, created_at as createdAt
      FROM audit_logs
      WHERE user_id = ?
      ORDER BY created_at DESC, rowid DESC
      LIMIT ?`
    )
    .all(userId, limit);
  return toPlainArray<AuditLogRecord>(rows);
}

export function resetDbForTesting() {
  if (_db) {
    _db.close();
    _db = null;
    _initializedPath = null;
  }
}
