"use client";
import { useState } from "react";
import { useMutate } from "./client-api";

export function CampaignQuickEdit({ campaign, owners }: { campaign: { campaign_id: string; budget: number; status: string; owner_id: string }; owners: Record<string, string> }) {
  const { run, busy, error } = useMutate();
  const [b, setB] = useState(String(campaign.budget));
  const [st, setSt] = useState(campaign.status);
  const [o, setO] = useState(campaign.owner_id);
  const [saved, setSaved] = useState(false);
  async function save() {
    const patch: Record<string, unknown> = {};
    if (Number(b) !== campaign.budget) patch.budget = Number(b);
    if (st !== campaign.status) patch.status = st;
    if (o !== campaign.owner_id) patch.owner_id = o;
    if (!Object.keys(patch).length) return;
    await run("updateCampaign", { campaign_id: campaign.campaign_id, patch }).then(() => { setSaved(true); setTimeout(() => setSaved(false), 2000); }).catch(() => {});
  }
  return (
    <div className="card flex flex-wrap items-end gap-3 text-sm">
      <label className="text-slate-500">Budget ₹<br /><input className="inp w-32" type="number" value={b} onChange={(e) => setB(e.target.value)} /></label>
      <label className="text-slate-500">Status<br /><select className="inp" value={st} onChange={(e) => setSt(e.target.value)}>{["planned", "active", "paused", "stopped", "completed"].map((x) => <option key={x}>{x}</option>)}</select></label>
      <label className="text-slate-500">Owner<br /><select className="inp" value={o} onChange={(e) => setO(e.target.value)}>{Object.entries(owners).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <button className="btn" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save campaign"}</button>
      {saved && <span className="text-emerald-700">Saved · analytics updated</span>}
      {error && <span className="text-red-700">{error}</span>}
    </div>
  );
}
