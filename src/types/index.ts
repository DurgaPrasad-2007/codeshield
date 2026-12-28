export type Role = "viewer" | "analyst" | "admin";

export type Severity = "critical" | "high" | "medium" | "low";

export type FindingStatus = "open" | "in_review" | "mitigated" | "false_positive";

export interface CodeFileInput {
  path: string;
  content: string;
}

export interface DetectedFinding {
  ruleId: string;
  owaspCategory: string;
  cweId: string;
  title: string;
  severity: Severity;
  confidence: "high" | "medium";
  filePath: string;
  lineNumber: number;
  codeSnippet: string;
  description: string;
  fixSummary: string;
  patchedSnippet: string;
  engine: "ts-static" | "supply-chain" | "python-ast";
  /** True when patchedSnippet can replace codeSnippet as-is. Not persisted. */
  autoFix?: boolean;
  fixImport?: string;
}

export interface SurfaceNode {
  id: string;
  label: string;
  kind: "entry" | "guard" | "service" | "sink";
  filePath: string;
  lineNumber: number;
  risk: "critical" | "high" | "guarded" | "neutral";
}

export interface SurfaceEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  risk: "critical" | "high" | "guarded" | "neutral";
}

export interface ScanAnalysisOutput {
  score: number;
  grade: string;
  durationMs: number;
  filesCount: number;
  counts: Record<Severity, number>;
  findings: DetectedFinding[];
  surfaceNodes: SurfaceNode[];
  surfaceEdges: SurfaceEdge[];
  stages: Array<{
    id: string;
    label: string;
    durationMs: number;
    detail: string;
  }>;
  workerUsed: boolean;
}

export interface ProjectRecord {
  id: string;
  name: string;
  slug: string;
  framework: string;
  environment: string;
  createdAt: string;
}

export interface ScanRecord {
  id: string;
  projectId: string;
  projectName: string;
  triggerType: string;
  targetLabel: string;
  filesCount: number;
  securityScore: number;
  grade: string;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  durationMs: number;
  status: string;
  createdBy: string;
  createdAt: string;
}

export interface FindingRecord extends DetectedFinding {
  id: string;
  scanId: string;
  status: FindingStatus;
  verifiedAt: string | null;
}

export interface AuditLogRecord {
  id: string;
  actorName: string;
  actorRole: Role;
  action: string;
  resourceType: string;
  resourceId: string;
  detail: string;
  createdAt: string;
}

export interface HeaderCheckItem {
  header: string;
  status: "pass" | "warn" | "fail";
  present: boolean;
  value: string | null;
  recommendation: string;
  impact: string;
}

export interface HeaderAuditResult {
  targetUrl: string;
  mode: "local-sandbox" | "live-http";
  statusCode: number;
  latencyMs: number;
  score: number;
  grade: string;
  checks: HeaderCheckItem[];
  rawHeaders: Record<string, string>;
  cookieFindings: string[];
  fixSnippets: {
    nextjs: string;
    fastapi: string;
  };
}
