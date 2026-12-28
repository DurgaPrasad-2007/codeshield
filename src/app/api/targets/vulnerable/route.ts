import { NextResponse } from "next/server";

export async function GET() {
  const res = NextResponse.json({
    service: "legacy-checkout-demo",
    warning: "Intentionally misconfigured local target for header grading demo",
  });
  res.headers.set("Access-Control-Allow-Origin", "*");
  res.headers.set("X-Powered-By", "Express 4.17.1 (Demo)");
  res.headers.append("Set-Cookie", "demo_sid=insecure_session_value; Path=/");
  return res;
}
