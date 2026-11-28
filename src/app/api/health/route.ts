import { NextResponse } from "next/server";
import { q, getVersion } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Latency diagnostics: function region and database round-trip time. Exposes no secrets. */
export async function GET() {
  const t0 = Date.now();
  await getVersion("orig2025"); // includes one-time schema check on a cold instance
  const first = Date.now() - t0;
  const pings: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t = Date.now();
    await q("SELECT 1");
    pings.push(Date.now() - t);
  }
  const host = (process.env.TURSO_DATABASE_URL || process.env.DATABASE_URL || "file:local").replace(/^[a-z]+:\/\//, "");
  const dbRegion = host.match(/\.(aws-[a-z0-9-]+|gcp-[a-z0-9-]+)\.turso\.io/)?.[1] ?? (host.startsWith("file:") ? "local-file" : "unknown");
  return NextResponse.json({ function_region: process.env.VERCEL_REGION ?? "local", db_region: dbRegion, first_query_ms: first, db_roundtrip_ms: pings });
}
