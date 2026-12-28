import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET() {
  try {
    const db = getDb();
    const row = db.prepare("SELECT COUNT(*) as scansCount FROM scans").get() as {
      scansCount: number;
    };
    const workerUrl = process.env.PYTHON_WORKER_URL;
    let pythonWorker = "disabled";
    if (workerUrl) {
      try {
        const res = await fetch(`${workerUrl.replace(/\/$/, "")}/health`, {
          signal: AbortSignal.timeout(800),
        });
        pythonWorker = res.ok ? "connected" : "unreachable";
      } catch {
        pythonWorker = "unreachable";
      }
    }

    return NextResponse.json({
      status: "ok",
      database: "sqlite-ready",
      scansCount: row.scansCount,
      pythonWorker,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        status: "error",
        error: err instanceof Error ? err.message : "Database check failed",
      },
      { status: 500 }
    );
  }
}
