import { NextResponse } from "next/server";
import { isDataset } from "@/lib/db";
import * as repo from "@/lib/repo";
import { currentActor } from "@/lib/page";

export const dynamic = "force-dynamic";

/** Single write endpoint for the UI. Every op is audited and bumps the dataset version. */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (!isDataset(body.dataset)) return NextResponse.json({ error: "bad dataset" }, { status: 400 });
    const ctx: repo.Ctx = { dataset: body.dataset, actor: await currentActor(), via: "ui" };
    const a = body.args ?? {};
    let result: unknown;
    switch (body.op) {
      case "createTask": result = await repo.createTask(ctx, a); break;
      case "updateTask": result = await repo.updateTask(ctx, Number(a.id), a.patch ?? {}); break;
      case "deleteTask": result = await repo.deleteTask(ctx, Number(a.id)); break;
      case "createCampaign": result = await repo.createCampaign(ctx, a); break;
      case "updateCampaign": result = await repo.updateCampaign(ctx, String(a.campaign_id), a.patch ?? {}); break;
      case "deleteCampaign": result = await repo.deleteCampaign(ctx, String(a.campaign_id)); break;
      case "addSpend": result = await repo.addSpendEntry(ctx, a); break;
      case "updateSpend": result = await repo.updateSpendRow(ctx, String(a.activity_id), Number(a.spend)); break;
      case "deleteSpend": result = await repo.deleteSpendRow(ctx, String(a.activity_id)); break;
      case "addManual": result = await repo.addManualEntry(ctx, a); break;
      case "deleteManual": result = await repo.deleteManualEntry(ctx, Number(a.id)); break;
      case "setRegStatus": result = await repo.setRegistrationStatus(ctx, String(a.registration_id), String(a.status), String(a.effective_at)); break;
      case "findRegistrations": result = await repo.findRegistrations(ctx, a); break;
      case "updateSetting": result = await repo.updateSetting(ctx, a.key, a.value); break;
      case "updateBet": result = await repo.updateBet(ctx, String(a.bet_id), a.patch ?? {}); break;
      case "updateTarget": result = await repo.updateTarget(ctx, String(a.version), a.patch ?? {}); break;
      case "reset": result = await repo.reset(ctx, !!a.resetTasks); break;
      default: return NextResponse.json({ error: `unknown op ${body.op}` }, { status: 400 });
    }
    return NextResponse.json({ ok: true, result: result ?? null });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
