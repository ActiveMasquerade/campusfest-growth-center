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
  const ownerOpts = Object.entries(owners).map(([value, label]) => ({ value, label }));
  return (
    <section className="card">
      <div className="section-head"><div><h2 className="h2">Campaigns</h2><p className="muted">Edit a row, then Save it. Budget and status changes feed the plan projection and health flags immediately.</p></div></div>
      <div className="tbl-scroll">
        <table className="tbl tbl-fixed tbl-edit min-w-[1040px]">
          <colgroup><col style={{ width: 48 }} /><col /><col style={{ width: 112 }} /><col style={{ width: 136 }} /><col style={{ width: 100 }} /><col style={{ width: 108 }} /><col style={{ width: 140 }} /><col style={{ width: 140 }} /><col style={{ width: canDelete ? 136 : 72 }} /></colgroup>
          <thead><tr><th>ID</th><th>Name</th><th>Channel</th><th>Owner</th><th className="num">Budget ₹</th><th>Status</th><th>Start</th><th>End</th><th className="actions" /></tr></thead>
          <tbody>{rows.map((r) => {
            const d = dirty(r).length > 0;
            return (
              <tr key={r.campaign_id} className={d ? "is-dirty" : ""}>
                <td className="font-medium">{r.campaign_id}</td>
                <td><input className="inp ctl-sm w-full" value={r.name} onChange={(e) => set(r.campaign_id, "name", e.target.value)} /></td>
                <td><input className="inp ctl-sm w-full" value={r.channel} onChange={(e) => set(r.campaign_id, "channel", e.target.value)} /></td>
                <td><CustomSelect ariaLabel={`Owner for ${r.campaign_id}`} className="w-full ctl-sm" value={r.owner_id} onChange={(value) => set(r.campaign_id, "owner_id", value)} options={ownerOpts} /></td>
                <td><input type="number" step={1000} className="inp ctl-sm w-full" value={r.budget} onChange={(e) => set(r.campaign_id, "budget", Number(e.target.value))} /></td>
                <td><CustomSelect ariaLabel={`Status for ${r.campaign_id}`} className="w-full ctl-sm" value={r.status} onChange={(value) => set(r.campaign_id, "status", value)} options={STATUSES.map((s) => ({ value: s, label: s }))} /></td>
                <td><input type="date" className="inp ctl-sm w-full" value={r.planned_start} onChange={(e) => set(r.campaign_id, "planned_start", e.target.value)} /></td>
                <td><input type="date" className="inp ctl-sm w-full" value={r.planned_end} onChange={(e) => set(r.campaign_id, "planned_end", e.target.value)} /></td>
                <td className="actions"><button className={d ? "btn btn-sm" : "btn-secondary btn-sm"} disabled={!d || busy} onClick={() => save(r)}>Save</button>
                  {canDelete && <button className="btn-danger btn-sm" onClick={() => confirm(`Delete ${r.campaign_id}?`) && run("deleteCampaign", { campaign_id: r.campaign_id }).catch(() => {})}>Delete</button>}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      <form className="subpanel form-grid mt-4 md:grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr_auto]" onSubmit={async (e) => { e.preventDefault(); if (!nw.name.trim()) return; await run("createCampaign", { ...nw, planned_start: nw.planned_start ? `${nw.planned_start}T09:00:00` : undefined, planned_end: nw.planned_end ? `${nw.planned_end}T20:00:00` : undefined }).catch(() => {}); }}>
        <label className="field">New campaign<input className="inp" placeholder="Name" value={nw.name} onChange={(e) => setNw({ ...nw, name: e.target.value })} /></label>
        <label className="field">Channel<input className="inp" placeholder="e.g. referrals" value={nw.channel} onChange={(e) => setNw({ ...nw, channel: e.target.value })} /></label>
        <label className="field">Owner<CustomSelect ariaLabel="New campaign owner" value={nw.owner_id} onChange={(owner_id) => setNw({ ...nw, owner_id })} options={ownerOpts} /></label>
        <label className="field">Budget ₹<input className="inp" type="number" step={1000} placeholder="0" value={nw.budget || ""} onChange={(e) => setNw({ ...nw, budget: Number(e.target.value) })} /></label>
        <label className="field">Start<input className="inp" type="date" value={nw.planned_start} onChange={(e) => setNw({ ...nw, planned_start: e.target.value })} /></label>
        <label className="field">End<input className="inp" type="date" value={nw.planned_end} onChange={(e) => setNw({ ...nw, planned_end: e.target.value })} /></label>
        <button className="btn" disabled={busy || !nw.name.trim()}>Add campaign</button>
      </form>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </section>
  );
}
