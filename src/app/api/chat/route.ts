import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { isDataset } from "@/lib/db";
import { chat, hasApiKey, newSessionId, ProviderError } from "@/lib/copilot/agent";
import { clampAsOf, getData } from "@/lib/metrics";
import { currentActor } from "@/lib/page";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request) {
  const b = await req.json();
  if (!hasApiKey()) return NextResponse.json({ error: "The copilot needs a model key: set HF_TOKEN (Hugging Face) or COPILOT_API_KEY (Claude) in .env.local and restart. See README → Setup." }, { status: 503 });
  if (!isDataset(b.dataset) || typeof b.message !== "string" || !b.message.trim()) return NextResponse.json({ error: "bad request" }, { status: 400 });
  try {
    const d = await getData(b.dataset);
    const sid = typeof b.session_id === "string" && b.session_id ? b.session_id : newSessionId();
    const r = await chat(sid, b.message.slice(0, 4000), { dataset: b.dataset, asOf: clampAsOf(d, b.asOf), actor: await currentActor() });
    return NextResponse.json(r);
  } catch (e) {
    if (e instanceof ProviderError) return NextResponse.json({ error: e.message }, { status: e.status === 429 ? 429 : 502 });
    if (e instanceof Anthropic.RateLimitError) return NextResponse.json({ error: "Rate limited by the model API; try again in a moment." }, { status: 429 });
    if (e instanceof Anthropic.AuthenticationError) return NextResponse.json({ error: "Model API key rejected (check COPILOT_API_KEY)." }, { status: 401 });
    if (e instanceof Anthropic.APIError) return NextResponse.json({ error: `Model API error ${e.status}: ${e.message}` }, { status: 502 });
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
