import { NextResponse } from "next/server";
import { isDataset } from "@/lib/db";
import { getData, planProjection } from "@/lib/metrics";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const b = await req.json();
    if (!isDataset(b.dataset)) return NextResponse.json({ error: "bad dataset" }, { status: 400 });
    const d = await getData(b.dataset);
    return NextResponse.json(await planProjection(d, b.changes ?? [], b.assumptions, b.scenario === "stretch" ? "stretch" : "base"));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
