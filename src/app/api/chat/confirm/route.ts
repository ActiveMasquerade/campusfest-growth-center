import { NextResponse } from "next/server";
import { isDataset } from "@/lib/db";
import * as repo from "@/lib/repo";
import { addSessionEvent } from "@/lib/copilot/agent";
import { currentActor } from "@/lib/page";

export const dynamic = "force-dynamic";

/** The ONLY path by which a copilot proposal is written: an explicit user confirmation. */
export async function POST(req: Request) {
  const b = await req.json();
  if (!isDataset(b.dataset)) return NextResponse.json({ error: "bad dataset" }, { status: 400 });
  const ctx: repo.Ctx = { dataset: b.dataset, actor: await currentActor(), via: "copilot" };
  const p = b.proposal ?? {};
  try {
    if (b.decision === "cancel") {
      if (b.session_id) await addSessionEvent(b.session_id, `User CANCELLED proposal ${p.id} (${p.summary}). Nothing was written.`);
      return NextResponse.json({ ok: true });
    }
    let result: unknown;
    let note: string;
    if (p.kind === "create_task") {
      const t = await repo.createTask(ctx, { ...p.payload, source: "ai" });
      result = t;
      note = `User CONFIRMED proposal ${p.id}: task #${t.id} "${String(p.payload?.title ?? "")}" created${b.edited ? " (user edited the draft first)" : ""}.`;
    } else if (p.kind === "update_campaign") {
      result = await repo.updateCampaign(ctx, String(p.payload.campaign_id), p.payload.patch ?? {});
      note = `User CONFIRMED proposal ${p.id}: campaign ${p.payload.campaign_id} updated ${JSON.stringify(p.payload.patch)}${b.edited ? " (edited)" : ""}. Analytics now reflect it.`;
    } else return NextResponse.json({ error: "unknown proposal kind" }, { status: 400 });
    if (b.session_id) await addSessionEvent(b.session_id, note);
    return NextResponse.json({ ok: true, result });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
