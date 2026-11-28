"use client";
import { useState } from "react";
import { useMutate } from "./client-api";
import { CustomSelect } from "./CustomSelect";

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
    <div className="card form-row">
      <label className="field">Budget ₹<input className="inp w-36" type="number" value={b} onChange={(e) => setB(e.target.value)} /></label>
      <label className="field">Status<CustomSelect ariaLabel="Campaign status" className="w-40" value={st} onChange={setSt} options={["planned", "active", "paused", "stopped", "completed"].map((x) => ({ value: x, label: x }))} /></label>
      <label className="field">Owner<CustomSelect ariaLabel="Campaign owner" className="w-44" value={o} onChange={setO} options={Object.entries(owners).map(([value, label]) => ({ value, label }))} /></label>
      <button className="btn" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save campaign"}</button>
      {saved && <span className="text-emerald-700 text-sm">Saved · analytics updated</span>}
      {error && <span className="text-red-700 text-sm">{error}</span>}
    </div>
  );
}
