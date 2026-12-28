import type { CodeFileInput, DetectedFinding, Severity } from "@/types";
import { parameterizeSql, unshellPython } from "./patch";

/** A rewritten line (auto-applicable), or an example the developer adapts by hand. */
type Fix = string | { example: string } | { code: string; fixImport: string };

export interface RuleDefinition {
  id: string;
  owaspCategory: string;
  cweId: string;
  title: string;
  severity: Severity;
  confidence: "high" | "medium";
  languages: Array<"ts" | "js" | "py" | "config" | "all">;
  description: string;
  fixSummary: string;
  detect: (file: CodeFileInput, lines: string[]) => Omit<DetectedFinding, "engine">[];
}

function fileKind(path: string): "ts" | "js" | "py" | "config" | "other" {
  const lower = path.toLowerCase();
  if (lower.endsWith(".ts") || lower.endsWith(".tsx")) return "ts";
  if (lower.endsWith(".js") || lower.endsWith(".jsx") || lower.endsWith(".mjs")) return "js";
  if (lower.endsWith(".py")) return "py";
  if (
    lower.endsWith("package.json") ||
    lower.endsWith("requirements.txt") ||
    lower.includes(".env") ||
    lower.includes("next.config")
  ) {
    return "config";
  }
  return "other";
}

function isCommentLine(line: string, kind: ReturnType<typeof fileKind>): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (kind === "py") return trimmed.startsWith("#");
  if (trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*")) {
    return true;
  }
  return false;
}

function makeLineScanner(
  meta: Omit<RuleDefinition, "detect">,
  pattern: RegExp,
  patcher: (line: string, kind: ReturnType<typeof fileKind>) => Fix,
  extraCheck?: (line: string, lines: string[], idx: number) => boolean
): RuleDefinition {
  return {
    ...meta,
    detect(file, lines) {
      const kind = fileKind(file.path);
      if (
        !meta.languages.includes("all") &&
        !meta.languages.includes(kind === "other" ? "config" : kind)
      ) {
        return [];
      }
      const matches: Omit<DetectedFinding, "engine">[] = [];
      lines.forEach((line, idx) => {
        if (isCommentLine(line, kind)) return;
        pattern.lastIndex = 0;
        if (!pattern.test(line)) return;
        if (extraCheck && !extraCheck(line, lines, idx)) return;
        const fix = patcher(line.trimEnd(), kind);
        const code = typeof fix === "string" ? fix : "code" in fix ? fix.code : null;
        const autoFix = code !== null && code !== line.trimEnd();
        matches.push({
          ruleId: meta.id,
          owaspCategory: meta.owaspCategory,
          cweId: meta.cweId,
          title: meta.title,
          severity: meta.severity,
          confidence: meta.confidence,
          filePath: file.path,
          lineNumber: idx + 1,
          codeSnippet: line.trimEnd(),
          description: meta.description,
          fixSummary: meta.fixSummary,
          patchedSnippet: code ?? (fix as { example: string }).example,
          autoFix,
          fixImport: typeof fix !== "string" && "fixImport" in fix ? fix.fixImport : undefined,
        });
      });
      return matches;
    },
  };
}

export const SECURITY_RULES: RuleDefinition[] = [
  makeLineScanner(
    {
      id: "CS-SQLI-001",
      owaspCategory: "A03:2021 Injection",
      cweId: "CWE-89",
      title: "Unsanitized SQL query interpolation",
      severity: "critical",
      confidence: "high",
      languages: ["ts", "js", "py"],
      description:
        "SQL query strings are built using template interpolation, f-strings, or string concatenation before execution, allowing attackers to alter query logic or exfiltrate tables.",
      fixSummary:
        "Replace string interpolation with parameterized placeholders ($1, ?, or %s) bound separately by the database driver.",
    },
    /(?:\.(?:query|execute|exec|raw)\s*\(\s*(?:`[^`]*\$\{|f["'][^"']*\{|["'][^"']*["']\s*\+))|(?:(?:SELECT|INSERT|UPDATE|DELETE)\b[^;\n]*(?:\$\{|\+\s*[a-zA-Z_]|%s|f["']))/i,
    (line, kind) =>
      parameterizeSql(line, kind === "py") ?? {
        example: 'db.query("SELECT id FROM records WHERE id = $1", [recordId]);',
      },
    (line) => !/\?\s*[,)]|\$\d+/.test(line)
  ),
  makeLineScanner(
    {
      id: "CS-XSS-002",
      owaspCategory: "A03:2021 Injection",
      cweId: "CWE-79",
      title: "Unsafe HTML injection sink (DOM / React XSS)",
      severity: "high",
      confidence: "high",
      languages: ["ts", "js"],
      description:
        "Raw HTML strings are injected directly into the DOM via dangerouslySetInnerHTML, innerHTML, or document.write without sanitization.",
      fixSummary:
        "Render plain JSX text nodes or sanitize untrusted HTML with DOMPurify.sanitize() under a strict Content-Security-Policy.",
    },
    /(?:dangerouslySetInnerHTML\s*=\s*\{\s*\{\s*__html\s*:|\.innerHTML\s*=|document\.write\s*\()/,
    (line) => {
      if (/__html\s*:\s*[\w.]+\s*\}\s*\}/.test(line)) {
        return {
          code: line.replace(/(__html\s*:\s*)([\w.]+)/, "$1DOMPurify.sanitize($2)"),
          fixImport: 'import DOMPurify from "isomorphic-dompurify";',
        };
      }
      if (/\.innerHTML\s*=\s*[\w.]+;?$/.test(line)) return line.replace(".innerHTML", ".textContent");
      return { example: "element.textContent = userInput;" };
    },
    (line) => !/DOMPurify\.sanitize/i.test(line) && !/innerHTML\s*=\s*["']\s*["']/.test(line)
  ),
  makeLineScanner(
    {
      id: "CS-CMDI-003",
      owaspCategory: "A03:2021 Injection",
      cweId: "CWE-78",
      title: "OS command injection via shell invocation",
      severity: "critical",
      confidence: "high",
      languages: ["ts", "js", "py"],
      description:
        "Invoking a system shell (exec, execSync, os.system, or subprocess with shell=True) with interpolated strings lets attackers execute arbitrary OS commands.",
      fixSummary:
        "Use argument-array APIs (execFile / spawn / subprocess.run([...], shell=False)) and validate input against a strict allowlist.",
    },
    /(?:child_process\.(?:exec|execSync)|(?:^|[^a-zA-Z0-9_])(?:exec|execSync)\s*\(\s*(?:`[^`]*\$\{|["'][^"']*["']\s*\+)|os\.system\s*\(|subprocess\.(?:run|Popen|call)\s*\([^)]*shell\s*=\s*True)/,
    (line, kind) =>
      (kind === "py" ? unshellPython(line) : null) ?? {
        example:
          kind === "py"
            ? 'subprocess.run(["git", "status", path], shell=False, check=True)'
            : 'execFile("git", ["status", "--short", safePath]);',
      },
  ),
  makeLineScanner(
    {
      id: "CS-EVAL-004",
      owaspCategory: "A03:2021 Injection",
      cweId: "CWE-95",
      title: "Dynamic code evaluation (eval / new Function)",
      severity: "high",
      confidence: "high",
      languages: ["ts", "js", "py"],
      description:
        "Dynamic evaluation functions execute arbitrary strings as code and frequently lead to Remote Code Execution or stored XSS.",
      fixSummary:
        "Replace eval() / new Function() with JSON.parse(), structured lookup maps, or a sandboxed expression parser.",
    },
    /(?:^|[^.\w])(?:eval|exec)\s*\(|new\s+Function\s*\(/,
    () => ({ example: "const parsed = JSON.parse(rawPayload);" }),
    (line) => !/cursor\.execute|\.exec\(|RegExp/i.test(line)
  ),
  makeLineScanner(
    {
      id: "CS-SEC-005",
      owaspCategory: "A07:2021 Identification & Auth Failures",
      cweId: "CWE-798",
      title: "Hardcoded API key or cloud credential",
      severity: "critical",
      confidence: "high",
      languages: ["all"],
      description:
        "Static secret tokens or provider keys committed into source code can be extracted from git history, client bundles, or build artifacts.",
      fixSummary:
        "Move all secrets to server-only environment variables (process.env / os.environ) and rotate the exposed credential.",
    },
    /(?:AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|sk_(?:live|test)_[A-Za-z0-9_]{12,}|AIza[0-9A-Za-z_-]{20,}|(?:api_?key|secret_?key|jwt_?secret|private_?key)\s*[:=]\s*["'][^"'\s]{8,}["'])/i,
    (line, kind) => {
      const m = /([A-Za-z_]\w*)(["']?\s*[:=]\s*)(["'])[^"']+\3/.exec(line);
      if (!m || (kind !== "ts" && kind !== "js" && kind !== "py")) {
        return { example: "API_KEY=<load from your secret manager>" };
      }
      const name = m[1].replace(/([a-z])([A-Z])/g, "$1_$2").toUpperCase();
      const value = kind === "py" ? `os.environ["${name}"]` : `process.env.${name} ?? ""`;
      const code = line.replace(m[0], () => `${m[1]}${m[2]}${value}`);
      return kind === "py" ? { code, fixImport: "import os" } : code;
    },
    (line) => !/process\.env|os\.environ|os\.getenv|example|placeholder|changeme|\*{4}/i.test(line)
  ),
  makeLineScanner(
    {
      id: "CS-JWT-006",
      owaspCategory: "A07:2021 Identification & Auth Failures",
      cweId: "CWE-321",
      title: "Insecure JWT fallback secret or weak signing key",
      severity: "critical",
      confidence: "high",
      languages: ["ts", "js", "py"],
      description:
        "Falling back to a hardcoded string literal when JWT_SECRET is missing allows anyone who reads the code to forge valid admin tokens.",
      fixSummary:
        "Fail closed on startup if JWT_SECRET is unset or shorter than 32 bytes instead of falling back to a default literal.",
    },
    /(?:JWT_SECRET|SECRET_KEY|SIGNING_KEY)[^;\n]*(?:\|\||or|\?\?)\s*["'][^"']+["']/,
    (line, kind) =>
      kind === "py"
        ? { example: 'secret = os.environ["JWT_SECRET"]' }
        : line.replace(/\s*(?:\|\||\?\?)\s*(["'])[^"']+\1/, ""),
  ),
  makeLineScanner(
    {
      id: "CS-CRYPTO-007",
      owaspCategory: "A02:2021 Cryptographic Failures",
      cweId: "CWE-328",
      title: "Broken hash algorithm (MD5 / SHA-1) used in application code",
      severity: "high",
      confidence: "high",
      languages: ["ts", "js", "py"],
      description:
        "MD5 and SHA-1 are collision-broken and fast to brute-force; using them for passwords, tokens, or integrity verification exposes user credentials.",
      fixSummary:
        "Use Argon2id / bcrypt / scrypt for passwords and SHA-256 or HMAC-SHA256 for cryptographic digests.",
    },
    /(?:hashlib\.(?:md5|sha1)|createHash\s*\(\s*["'](?:md5|sha1)["']\s*\))/i,
    (line) => line.replace(/\b(hashlib\.)(?:md5|sha1)\b/g, "$1sha256").replace(/(["'])(?:md5|sha1)\1/gi, "$1sha256$1"),
  ),
  makeLineScanner(
    {
      id: "CS-RAND-008",
      owaspCategory: "A02:2021 Cryptographic Failures",
      cweId: "CWE-338",
      title: "Predictable PRNG (Math.random) for security token or ID",
      severity: "medium",
      confidence: "high",
      languages: ["ts", "js"],
      description:
        "Math.random() is not cryptographically secure; attackers observing several outputs can predict future session tokens, reset codes, or API keys.",
      fixSummary: "Use crypto.randomBytes() or crypto.randomUUID() for tokens, nonces, and OTPs.",
    },
    /(?:token|secret|otp|session|reset|key|nonce|password)[^=\n]*=.*Math\.random\s*\(/i,
    () => ({ example: 'const token = crypto.randomBytes(32).toString("hex");' }),
  ),
  makeLineScanner(
    {
      id: "CS-TLS-009",
      owaspCategory: "A02:2021 Cryptographic Failures",
      cweId: "CWE-295",
      title: "TLS certificate verification disabled",
      severity: "high",
      confidence: "high",
      languages: ["ts", "js", "py"],
      description:
        "Disabling SSL/TLS verification exposes outbound API calls and webhooks to silent Man-in-the-Middle interception.",
      fixSummary: "Remove verify=False / rejectUnauthorized: false and install proper CA certificates.",
    },
    /(?:rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*["']0["']|verify\s*=\s*False)/,
    (line) =>
      line
        .replace(/verify\s*=\s*False/, "verify=True")
        .replace(/(rejectUnauthorized\s*:\s*)false/, "$1true")
        .replace(/(NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*["'])0/, "$11"),
  ),
  makeLineScanner(
    {
      id: "CS-SSRF-010",
      owaspCategory: "A10:2021 Server-Side Request Forgery",
      cweId: "CWE-918",
      title: "Unvalidated server-side URL fetch (SSRF risk)",
      severity: "high",
      confidence: "medium",
      languages: ["ts", "js", "py"],
      description:
        "Passing user-supplied URL parameters directly into server-side HTTP clients enables probing internal cloud metadata (169.254.169.254) or localhost services.",
      fixSummary:
        "Enforce https:// scheme, resolve DNS before connecting, and block loopback, private RFC1918, and link-local IP ranges.",
    },
    /(?:fetch|axios\.(?:get|post)|requests\.(?:get|post)|httpx\.(?:get|post))\s*\(\s*(?:req\.(?:query|body|params)|request\.(?:args|json)|url\b|targetUrl\b)/,
    () => ({ example: 'const res = await fetch(assertPublicHttpsUrl(targetUrl), { redirect: "manual" });' }),
  ),
  makeLineScanner(
    {
      id: "CS-PATH-011",
      owaspCategory: "A01:2021 Broken Access Control",
      cweId: "CWE-22",
      title: "Potential path traversal via unsanitized file path",
      severity: "high",
      confidence: "medium",
      languages: ["ts", "js", "py"],
      description:
        "Joining request-controlled filenames directly into filesystem calls lets attackers traverse outside the base directory using ../ sequences.",
      fixSummary:
        "Resolve the canonical path with path.resolve() and assert it starts with the trusted base directory + path.sep.",
    },
    /(?:fs\.(?:readFile|readFileSync|writeFileSync|createReadStream)|open)\s*\([^)]*(?:req\.|params\.|query\.|filename|filePath)/,
    () => ({
      example:
        'const file = path.resolve(BASE_DIR, name);\nif (!file.startsWith(BASE_DIR + path.sep)) throw new Error("Invalid path");',
    }),
  ),
  makeLineScanner(
    {
      id: "CS-CORS-012",
      owaspCategory: "A05:2021 Security Misconfiguration",
      cweId: "CWE-942",
      title: "Overly permissive wildcard CORS policy",
      severity: "medium",
      confidence: "high",
      languages: ["ts", "js", "py"],
      description:
        "Allowing wildcard origins ('*')—especially alongside credentials or authenticated endpoints—lets malicious websites read sensitive API responses.",
      fixSummary:
        "Replace '*' with an explicit origin allowlist loaded from environment configuration.",
    },
    /(?:Access-Control-Allow-Origin["']?\s*[:=]\s*["']\*["']|allow_origins\s*=\s*\[\s*["']\*["']\s*\])/,
    () => ({ example: 'allow_origins=["https://your-app.example"]  # list your real origins' }),
  ),
  makeLineScanner(
    {
      id: "CS-CFG-013",
      owaspCategory: "A05:2021 Security Misconfiguration",
      cweId: "CWE-1188",
      title: "Build-time TypeScript/ESLint safety checks suppressed",
      severity: "medium",
      confidence: "high",
      languages: ["ts", "js", "config"],
      description:
        "Disabling TypeScript or ESLint checks in next.config hides broken input validation, unsafe casts, and vulnerable server boundaries in production builds.",
      fixSummary: "Remove ignoreBuildErrors and ignoreDuringBuilds and fix strict compiler errors in CI.",
    },
    /(?:ignoreBuildErrors\s*:\s*true|ignoreDuringBuilds\s*:\s*true)/,
    (line) => line.replace(/(ignore(?:BuildErrors|DuringBuilds)\s*:\s*)true/g, "$1false"),
  ),
  makeLineScanner(
    {
      id: "CS-DBG-014",
      owaspCategory: "A05:2021 Security Misconfiguration",
      cweId: "CWE-209",
      title: "Debug mode or raw stack trace exposed in response",
      severity: "medium",
      confidence: "high",
      languages: ["ts", "js", "py", "config"],
      description:
        "Returning err.stack or running with DEBUG=True leaks internal file paths, library versions, and database structure to attackers.",
      fixSummary: "Log full stack traces server-side and return generic sanitized error messages to clients.",
    },
    /(?:DEBUG\s*=\s*True|res\.(?:status\([^)]+\)\.)?json\([^)]*err\.stack|stack\s*:\s*(?:err|error)\.stack)/,
    (line) =>
      /DEBUG\s*=\s*True/.test(line)
        ? line.replace(/(DEBUG\s*=\s*)True/, "$1False")
        : { example: 'return NextResponse.json({ error: "Internal server error" }, { status: 500 });' },
  ),
  makeLineScanner(
    {
      id: "CS-COOKIE-015",
      owaspCategory: "A07:2021 Identification & Auth Failures",
      cweId: "CWE-614",
      title: "Session cookie missing HttpOnly / Secure hardening",
      severity: "medium",
      confidence: "medium",
      languages: ["ts", "js", "py"],
      description:
        "Cookies set with httpOnly: false or secure: false can be exfiltrated via XSS or intercepted over plaintext HTTP connections.",
      fixSummary: "Always set httpOnly: true, secure: true (in production), and sameSite: 'lax' or 'strict'.",
    },
    /(?:httpOnly\s*:\s*false|httponly\s*=\s*False|secure\s*:\s*false)/i,
    (line) => line.replace(/(httpOnly\s*[:=]\s*)false/i, "$1true").replace(/(secure\s*:\s*)false/i, "$1true"),
  ),
  makeLineScanner(
    {
      id: "CS-REDIR-016",
      owaspCategory: "A01:2021 Broken Access Control",
      cweId: "CWE-601",
      title: "Unvalidated open redirect target",
      severity: "medium",
      confidence: "medium",
      languages: ["ts", "js", "py"],
      description:
        "Redirecting directly to a user-supplied query parameter enables phishing campaigns hosted under your trusted domain.",
      fixSummary: "Only allow relative paths starting with '/' (not '//') or domains on an explicit allowlist.",
    },
    /(?:res\.redirect|NextResponse\.redirect|RedirectResponse)\s*\(\s*(?:req\.query|searchParams\.get|nextUrl|redirectTo)/,
    () => ({ example: 'const target = next.startsWith("/") && !next.startsWith("//") ? next : "/";' }),
  ),
];

export function detectMissingRouteAuth(file: CodeFileInput): Omit<DetectedFinding, "engine">[] {
  const kind = fileKind(file.path);
  if (kind !== "ts" && kind !== "js" && kind !== "py") return [];

  const findings: Omit<DetectedFinding, "engine">[] = [];
  const lowerPath = file.path.toLowerCase();
  const isSensitiveRoute =
    lowerPath.includes("/api/") ||
    lowerPath.includes("route.") ||
    lowerPath.includes("router") ||
    lowerPath.includes("views.py") ||
    lowerPath.includes("endpoints.py") ||
    /@(?:app|router)\.(?:post|put|patch|delete)\s*\(/i.test(file.content) ||
    /export\s+async\s+function\s+(?:POST|PUT|PATCH|DELETE)\s*\(/.test(file.content);

  if (!isSensitiveRoute) return [];

  const hasAuthCheck =
    /(?:requireRole|requireAuth|getSession|verifyToken|verifySession|get_current_user|Depends\s*\(|validate_internal_token|authorize|authMiddleware)/i.test(
      file.content
    );
  if (hasAuthCheck) return [];

  const lines = file.content.split(/\r?\n/);
  const triggerIdx = lines.findIndex((line) =>
    /(?:export\s+async\s+function\s+(?:POST|PUT|PATCH|DELETE)|@(?:app|router)\.(?:post|put|patch|delete))/i.test(
      line
    )
  );
  if (triggerIdx === -1) return [];

  const trigger = lines[triggerIdx].trimEnd();
  // Only a single-line handler signature can be guarded safely by inserting below it.
  const canInsert = kind !== "py" && trigger.endsWith("{");

  findings.push({
    ruleId: "CS-RBAC-017",
    owaspCategory: "A01:2021 Broken Access Control",
    cweId: "CWE-862",
    title: "Mutating API route lacks authentication / RBAC guard",
    severity: "high",
    confidence: "medium",
    filePath: file.path,
    lineNumber: triggerIdx + 1,
    codeSnippet: trigger,
    description:
      "State-changing HTTP endpoints (POST, PUT, PATCH, DELETE) must verify caller identity and role permissions before modifying records.",
    fixSummary:
      "Enforce server-side session verification and explicit role authorization (e.g. requireRole('admin')) at the top of the handler.",
    patchedSnippet: canInsert
      ? `${trigger}\n  const guard = await requireRole("admin");\n  if (!guard.ok) return guard.response;`
      : 'user = Depends(require_role("admin"))',
    autoFix: canInsert,
    fixImport: canInsert ? 'import { requireRole } from "@/lib/auth";' : undefined,
  });

  return findings;
}

export function detectSupplyChainIssues(file: CodeFileInput): Omit<DetectedFinding, "engine">[] {
  const lower = file.path.toLowerCase();
  const findings: Omit<DetectedFinding, "engine">[] = [];
  const lines = file.content.split(/\r?\n/);

  if (lower.endsWith("package.json")) {
    lines.forEach((line, idx) => {
      if (/"\*"|"latest"/.test(line)) {
        findings.push({
          ruleId: "CS-DEP-018",
          owaspCategory: "A08:2021 Software & Data Integrity Failures",
          cweId: "CWE-1104",
          title: "Unpinned wildcard/latest npm dependency",
          severity: "medium",
          confidence: "high",
          filePath: file.path,
          lineNumber: idx + 1,
          codeSnippet: line.trimEnd(),
          description:
            "Using '*' or 'latest' pulls unreviewed upstream releases directly into builds, exposing the app to supply-chain tampering.",
          fixSummary: "Pin explicit semantic versions and commit package-lock.json.",
          patchedSnippet: line.trimEnd().replace(/"(\*|latest)"/, '"<exact version>"'),
          autoFix: false,
        });
      }
      if (/"(?:serialize-javascript|node-serialize|vm2)"/.test(line)) {
        findings.push({
          ruleId: "CS-DEP-019",
          owaspCategory: "A06:2021 Vulnerable & Outdated Components",
          cweId: "CWE-1395",
          title: "High-risk / deprecated sandbox or serialization package",
          severity: "high",
          confidence: "high",
          filePath: file.path,
          lineNumber: idx + 1,
          codeSnippet: line.trimEnd(),
          description:
            "Packages like vm2 and node-serialize have historical sandbox-escape and RCE CVEs and should be replaced.",
          fixSummary: "Migrate to isolated worker processes or standard JSON serialization.",
          patchedSnippet: "// Remove deprecated package and use native JSON / isolated worker",
        });
      }
    });
  }

  if (lower.endsWith("requirements.txt")) {
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) return;
      if (!/[=<>~!]/.test(trimmed)) {
        findings.push({
          ruleId: "CS-DEP-020",
          owaspCategory: "A08:2021 Software & Data Integrity Failures",
          cweId: "CWE-1104",
          title: "Unpinned Python dependency in requirements.txt",
          severity: "low",
          confidence: "high",
          filePath: file.path,
          lineNumber: idx + 1,
          codeSnippet: line.trimEnd(),
          description:
            "Unpinned Python packages make builds non-reproducible and risk pulling breaking or compromised versions.",
          fixSummary: "Pin minimum compatible or exact versions (e.g. fastapi==0.115.6).",
          patchedSnippet: `${trimmed}==<exact version>`,
          autoFix: false,
        });
      }
      if (/^(?:pickle|django==2|flask==1|pyyaml\s*(?:==|<=?|~=)\s*[0-5]\.)/i.test(trimmed)) {
        findings.push({
          ruleId: "CS-DEP-021",
          owaspCategory: "A06:2021 Vulnerable & Outdated Components",
          cweId: "CWE-1104",
          title: "Outdated Python framework or unsafe loader dependency",
          severity: "medium",
          confidence: "medium",
          filePath: file.path,
          lineNumber: idx + 1,
          codeSnippet: line.trimEnd(),
          description:
            "Legacy framework pins or YAML loaders require updated patched releases and safe_load() enforcement.",
          fixSummary: "Upgrade to supported versions and enforce yaml.safe_load().",
          patchedSnippet: /^pyyaml/i.test(trimmed) ? "pyyaml>=6.0.2" : "# Upgrade to a supported release",
          autoFix: /^pyyaml/i.test(trimmed),
        });
      }
    });
  }

  return findings;
}

/** Every rule the scanner applies, including the checks written as separate detectors below the table. */
export const RULE_CATALOG = [
  ...SECURITY_RULES.map((r) => ({
    id: r.id,
    owaspCategory: r.owaspCategory,
    cweId: r.cweId,
    title: r.title,
    severity: r.severity,
    description: r.description,
    fixSummary: r.fixSummary,
  })),
  {
    id: "CS-RBAC-017",
    owaspCategory: "A01:2021 Broken Access Control",
    cweId: "CWE-862",
    title: "Mutating API route lacks authentication / RBAC guard",
    severity: "high" as const,
    description:
      "State-changing HTTP endpoints (POST, PUT, PATCH, DELETE) must verify caller identity and role permissions before modifying records.",
    fixSummary: "Enforce server-side session & role checks before mutating state.",
  },
  {
    id: "CS-DEP-018",
    owaspCategory: "A08:2021 Software & Data Integrity Failures",
    cweId: "CWE-1104",
    title: "Unpinned wildcard/latest npm dependency",
    severity: "medium" as const,
    description:
      "Using '*' or 'latest' pulls unreviewed upstream releases directly into builds.",
    fixSummary: "Pin explicit semantic versions and commit lockfiles.",
  },
  {
    id: "CS-DEP-019",
    owaspCategory: "A06:2021 Vulnerable & Outdated Components",
    cweId: "CWE-1395",
    title: "High-risk / deprecated sandbox or serialization package",
    severity: "high" as const,
    description: "Packages like vm2 or node-serialize carry critical historical CVEs.",
    fixSummary: "Replace with native JSON parsing or isolated workers.",
  },
  {
    id: "CS-DEP-020",
    owaspCategory: "A08:2021 Software & Data Integrity Failures",
    cweId: "CWE-1104",
    title: "Unpinned Python dependency in requirements.txt",
    severity: "low" as const,
    description: "Unpinned Python requirements break reproducible deployments.",
    fixSummary: "Pin explicit version constraints.",
  },
  {
    id: "CS-DEP-021",
    owaspCategory: "A06:2021 Vulnerable & Outdated Components",
    cweId: "CWE-1104",
    title: "Outdated Python framework or unsafe loader dependency",
    severity: "medium" as const,
    description: "Legacy YAML/framework pins require updated patched versions.",
    fixSummary: "Upgrade dependencies and enforce safe loaders.",
  },
];
