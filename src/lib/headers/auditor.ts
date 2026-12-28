import dns from "node:dns/promises";
import net from "node:net";
import type { HeaderAuditResult, HeaderCheckItem } from "@/types";
import { gradeFromScore } from "@/lib/utils";

function isPrivateOrBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80")) return true;
    if (lower.startsWith("::ffff:")) {
      return isPrivateOrBlockedIp(lower.replace("::ffff:", ""));
    }
    return false;
  }
  return true;
}

export async function assertSafeExternalTarget(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Enter a full URL that starts with https://, such as https://example.com.");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Only HTTP/HTTPS targets are permitted");
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === "localhost" ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new Error("SSRF guard blocked a private or local hostname. Use a public address.");
  }
  if (net.isIP(hostname) && isPrivateOrBlockedIp(hostname)) {
    throw new Error("SSRF guard blocked a private or loopback IP address. Use a public address.");
  }
  const records = await dns.lookup(hostname, { all: true }).catch(() => {
    throw new Error(`Could not find the host "${hostname}". Check the spelling of the URL.`);
  });
  for (const record of records) {
    if (isPrivateOrBlockedIp(record.address)) {
      throw new Error(`SSRF guard blocked resolved private IP (${record.address})`);
    }
  }
  return parsed;
}

export function evaluateHeaders(
  targetUrl: string,
  mode: "local-sandbox" | "live-http",
  statusCode: number,
  latencyMs: number,
  headersMap: Record<string, string>,
  setCookieHeaders: string[]
): HeaderAuditResult {
  const get = (name: string): string | null => {
    const entry = Object.entries(headersMap).find(
      ([k]) => k.toLowerCase() === name.toLowerCase()
    );
    return entry ? entry[1] : null;
  };

  const checks: HeaderCheckItem[] = [];
  let score = 100;

  const csp = get("content-security-policy");
  if (!csp) {
    score -= 22;
    checks.push({
      header: "Content-Security-Policy",
      status: "fail",
      present: false,
      value: null,
      impact: "Allows inline script execution & third-party XSS payloads.",
      recommendation: "default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'",
    });
  } else {
    const unsafe = /unsafe-inline|unsafe-eval|\*/.test(csp);
    if (unsafe) score -= 8;
    checks.push({
      header: "Content-Security-Policy",
      status: unsafe ? "warn" : "pass",
      present: true,
      value: csp,
      impact: unsafe ? "Contains permissive directives (unsafe-inline/eval)." : "Restricts script & frame origins.",
      recommendation: unsafe ? "Tighten script-src to nonces/hashes." : "Keep strict CSP policy.",
    });
  }

  const hsts = get("strict-transport-security");
  if (!hsts) {
    score -= 16;
    checks.push({
      header: "Strict-Transport-Security",
      status: "fail",
      present: false,
      value: null,
      impact: "Browsers may downgrade first request to plaintext HTTP.",
      recommendation: "max-age=63072000; includeSubDomains; preload",
    });
  } else {
    checks.push({
      header: "Strict-Transport-Security",
      status: "pass",
      present: true,
      value: hsts,
      impact: "Enforces HTTPS transport pinning.",
      recommendation: "Maintain max-age >= 31536000.",
    });
  }

  const xfo = get("x-frame-options");
  if (!xfo) {
    score -= 12;
    checks.push({
      header: "X-Frame-Options",
      status: "fail",
      present: false,
      value: null,
      impact: "Pages can be embedded in invisible iframes (clickjacking).",
      recommendation: "DENY",
    });
  } else {
    checks.push({
      header: "X-Frame-Options",
      status: "pass",
      present: true,
      value: xfo,
      impact: "Blocks unauthorized cross-origin framing.",
      recommendation: "Pair with CSP frame-ancestors 'none'.",
    });
  }

  const xcto = get("x-content-type-options");
  if (!xcto || xcto.toLowerCase() !== "nosniff") {
    score -= 10;
    checks.push({
      header: "X-Content-Type-Options",
      status: "fail",
      present: Boolean(xcto),
      value: xcto,
      impact: "Browsers could MIME-sniff uploaded text/assets into executable scripts.",
      recommendation: "nosniff",
    });
  } else {
    checks.push({
      header: "X-Content-Type-Options",
      status: "pass",
      present: true,
      value: xcto,
      impact: "Prevents MIME-type confusion attacks.",
      recommendation: "Verified.",
    });
  }

  const refPol = get("referrer-policy");
  if (!refPol) {
    score -= 8;
    checks.push({
      header: "Referrer-Policy",
      status: "warn",
      present: false,
      value: null,
      impact: "Sensitive tokens or paths in URLs may leak to external links.",
      recommendation: "strict-origin-when-cross-origin",
    });
  } else {
    checks.push({
      header: "Referrer-Policy",
      status: "pass",
      present: true,
      value: refPol,
      impact: "Controls cross-origin referrer metadata.",
      recommendation: "Verified.",
    });
  }

  const permPol = get("permissions-policy");
  if (!permPol) {
    score -= 6;
    checks.push({
      header: "Permissions-Policy",
      status: "warn",
      present: false,
      value: null,
      impact: "Browser hardware APIs (camera/mic/geo) are not explicitly scoped.",
      recommendation: "camera=(), microphone=(), geolocation=()",
    });
  } else {
    checks.push({
      header: "Permissions-Policy",
      status: "pass",
      present: true,
      value: permPol,
      impact: "Restricts sensitive browser feature permissions.",
      recommendation: "Verified.",
    });
  }

  const acao = get("access-control-allow-origin");
  if (acao === "*") {
    score -= 14;
    checks.push({
      header: "Access-Control-Allow-Origin",
      status: "fail",
      present: true,
      value: acao,
      impact: "Wildcard CORS allows any third-party site to read API responses.",
      recommendation: "Restrict to explicit origin allowlist.",
    });
  } else {
    checks.push({
      header: "Access-Control-Allow-Origin",
      status: "pass",
      present: Boolean(acao),
      value: acao ?? "Not wildcarded (same-origin default)",
      impact: "No wildcard cross-origin data exposure.",
      recommendation: "Keep explicit allowlist.",
    });
  }

  const poweredBy = get("x-powered-by");
  if (poweredBy) {
    score -= 8;
    checks.push({
      header: "X-Powered-By",
      status: "warn",
      present: true,
      value: poweredBy,
      impact: "Discloses exact framework/runtime fingerprint to automated scanners.",
      recommendation: "Disable with poweredByHeader: false in Next.js.",
    });
  } else {
    checks.push({
      header: "X-Powered-By",
      status: "pass",
      present: false,
      value: "Suppressed",
      impact: "No server framework banner leaked.",
      recommendation: "Keep suppressed.",
    });
  }

  const cookieFindings: string[] = [];
  for (const cookieStr of setCookieHeaders) {
    const lower = cookieStr.toLowerCase();
    const missing: string[] = [];
    if (!lower.includes("httponly")) missing.push("HttpOnly");
    if (!lower.includes("secure")) missing.push("Secure");
    if (!lower.includes("samesite")) missing.push("SameSite");
    if (missing.length > 0) {
      score -= 10;
      cookieFindings.push(`Cookie "${cookieStr.split("=")[0]}" missing flags: ${missing.join(", ")}`);
    } else {
      cookieFindings.push(`Cookie "${cookieStr.split("=")[0]}" properly hardened (HttpOnly, Secure, SameSite).`);
    }
  }
  if (cookieFindings.length === 0) {
    cookieFindings.push("No Set-Cookie headers emitted on this endpoint.");
  }

  const finalScore = Math.max(0, Math.min(100, score));
  return {
    targetUrl,
    mode,
    statusCode,
    latencyMs,
    score: finalScore,
    grade: gradeFromScore(finalScore),
    checks,
    rawHeaders: headersMap,
    cookieFindings,
    fixSnippets: {
      nextjs: `// next.config.ts\npoweredByHeader: false,\nasync headers() {\n  return [{\n    source: "/(.*)",\n    headers: [\n      { key: "Content-Security-Policy", value: "default-src 'self'; object-src 'none'; frame-ancestors 'none'" },\n      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },\n      { key: "X-Frame-Options", value: "DENY" },\n      { key: "X-Content-Type-Options", value: "nosniff" },\n      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },\n      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" }\n    ]\n  }];\n}`,
      fastapi: `# FastAPI SecurityHeadersMiddleware\nresponse.headers["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none'"\nresponse.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains"\nresponse.headers["X-Frame-Options"] = "DENY"\nresponse.headers["X-Content-Type-Options"] = "nosniff"\nresponse.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"`,
    },
  };
}
