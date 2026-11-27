import { NextResponse } from "next/server";
import { resetSession } from "@/lib/copilot/agent";
export async function POST(req: Request) {
  const b = await req.json();
  if (typeof b.session_id === "string") await resetSession(b.session_id);
  return NextResponse.json({ ok: true });
}
