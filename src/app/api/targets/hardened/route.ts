import { NextResponse } from "next/server";

export async function GET() {
  const res = NextResponse.json({
    service: "hardened-auth-gateway",
    status: "compliant",
  });
  res.headers.set(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'"
  );
  res.headers.set(
    "Strict-Transport-Security",
    "max-age=63072000; includeSubDomains; preload"
  );
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.headers.append(
    "Set-Cookie",
    "demo_sid=hardened_token; Path=/; HttpOnly; Secure; SameSite=Strict"
  );
  return res;
}
