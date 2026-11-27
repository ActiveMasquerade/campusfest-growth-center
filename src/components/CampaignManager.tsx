"use client";
import { useState } from "react";
import { useMutate } from "./client-api";
import { CustomSelect } from "./CustomSelect";

type C = { campaign_id: string; name: string; channel: string; owner_id: string; budget: number; status: string; planned_start: string; planned_end: string; objective: string };
const STATUSES = ["planned", "active", "paused", "stopped", "completed"];

export function CampaignManager({ campaigns, owners, canDelete }: { campaigns: C[]; owners: Record<string, string>; canDelete: boolean }) {
  const { run, busy, error } = useMutate();
  const [rows, setRows] = useState(campaigns);
  const [nw, setNw] = useState({ name: "", channel: "", owner_id: Object.keys(owners)[0] ?? "", budget: 0, status: "planned", planned_start: "", planned_end: "" });
  const dirty = (r: C) => { const o = campaigns.find((c) => c.campaign_id === r.campaign_id)!; return (Object.keys(r) as (keyof C)[]).filter((k) => r[k] !== o[k]); };
  const set = (id: string, k: keyof C, v: string | number) => setRows(rows.map((r) => (r.campaign_id === id ? { ...r, [k]: v } : r)));
  async function save(r: C) {
    const ks = dirty(r);
    if (!ks.length) return;
    const patch: Record<string, unknown> = {};
    for (const k of ks) patch[k] = k === "planned_start" || k === "planned_end" ? (r[k] ? `${r[k]}T09:00:00` : null) : r[k];
    await run("updateCampaign", { campaign_id: r.campaign_id, patch }).catch(() => {});
  }
  return (
    <section className="card">
      <h2 className="h2">Campaigns</h2>
      <p className="muted mb-3">Edit inline, then Save the row. Budget/status changes feed the plan projection and health flags immediately.</p>
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>ID</th><th>Name</th><th>Channel</th><th>Owner</th><th className="num">Budget ₹</th><th>Status</th><th>Start</th><th>End</th><th /></tr></thead>
          <tbody>{rows.map((r) => {
            const d = dirty(r).length > 0;
            return (
              <tr key={r.campaign_id} className={d ? "bg-amber-50" : ""}>
                <td>{r.campaign_id}</td>
                <td><input className="inp w-48" value={r.name} onChange={(e) => set(r.campaign_id, "name", e.target.value)} /></td>
                <td><input className="inp w-32" value={r.channel} onChange={(e) => set(r.campaign_id, "channel", e.target.value)} /></td>
                <td><CustomSelect ariaLabel={`Owner for ${r.campaign_id}`} className="campaign-select" value={r.owner_id} onChange={(value) => set(r.campaign_id, "owner_id", value)} options={Object.entries(owners).map(([value, label]) => ({ value, label }))} /></td>
                <td className="num"><input type="number" step={1000} className="inp w-28 text-right" value={r.budget} onChange={(e) => set(r.campaign_id, "budget", Number(e.target.value))} /></td>
                <td><CustomSelect ariaLabel={`Status for ${r.campaign_id}`} className="campaign-select" value={r.status} onChange={(value) => set(r.campaign_id, "status", value)} options={STATUSES.map((s) => ({ value: s, label: s }))} /></td>
                <td><input type="date" className="inp" value={r.planned_start} onChange={(e) => set(r.campaign_id, "planned_start", e.target.value)} /></td>
                <td><input type="date" className="inp" value={r.planned_end} onChange={(e) => set(r.campaign_id, "planned_end", e.target.value)} /></td>
                <td className="space-x-2"><button className="btn" disabled={!d || busy} onClick={() => save(r)}>Save</button>
                  {canDelete && <button className="text-xs text-red-700 hover:underline" onClick={() => confirm(`Delete ${r.campaign_id}?`) && run("deleteCampaign", { campaign_id: r.campaign_id }).catch(() => {})}>delete</button>}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      <form className="mt-3 grid gap-2 rounded-lg bg-slate-50 p-3 text-sm md:grid-cols-8" onSubmit={async (e) => { e.preventDefault(); if (!nw.name.trim()) return; await run("createCampaign", { ...nw, planned_start: nw.planned_start ? `${nw.planned_start}T09:00:00` : undefined, planned_end: nw.planned_end ? `${nw.planned_end}T20:00:00` : undefined }).catch(() => {}); }}>
        <input className="inp md:col-span-2" placeholder="New campaign name" value={nw.name} onChange={(e) => setNw({ ...nw, name: e.target.value })} />
        <input className="inp" placeholder="channel" value={nw.channel} onChange={(e) => setNw({ ...nw, channel: e.target.value })} />
        <CustomSelect ariaLabel="New campaign owner" className="campaign-select" value={nw.owner_id} onChange={(owner_id) => setNw({ ...nw, owner_id })} options={Object.entries(owners).map(([value, label]) => ({ value, label }))} />
        <input className="inp" type="number" step={1000} placeholder="budget" value={nw.budget || ""} onChange={(e) => setNw({ ...nw, budget: Number(e.target.value) })} />
        <input className="inp" type="date" value={nw.planned_start} onChange={(e) => setNw({ ...nw, planned_start: e.target.value })} />
        <input className="inp" type="date" value={nw.planned_end} onChange={(e) => setNw({ ...nw, planned_end: e.target.value })} />
        <button className="btn" disabled={busy || !nw.name.trim()}>Add campaign</button>
      </form>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </section>
  );
}
