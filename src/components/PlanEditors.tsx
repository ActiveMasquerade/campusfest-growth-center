"use client";
import { useState } from "react";
import { useMutate } from "./client-api";
import { CustomSelect } from "./CustomSelect";

type Bet = { bet_id: string; name: string; description: string; delta_base: number; delta_stretch: number; cost: number; weeks: string; confidence: number; score: number | null; campaign_ids: string[] };
export function BetsEditor({ bets }: { bets: Bet[] }) {
  const { run, busy, error } = useMutate();
  const [rows, setRows] = useState(bets);
  const score = (b: Bet) => (b.cost ? Math.round(((b.delta_base * b.confidence) / (b.cost / 1000)) * 10) / 10 : 0);
  const ranked = [...rows].sort((a, b) => score(b) - score(a));
  const set = (id: string, k: keyof Bet, v: number) => setRows(rows.map((r) => (r.bet_id === id ? { ...r, [k]: v } : r)));
  async function save(b: Bet) { await run("updateBet", { bet_id: b.bet_id, patch: { delta_base: b.delta_base, delta_stretch: b.delta_stretch, cost: b.cost, confidence: b.confidence } }); }
  return (
    <div className="tbl-scroll">
      <table className="tbl tbl-fixed tbl-edit min-w-[980px]">
        <colgroup><col style={{ width: 44 }} /><col /><col style={{ width: 100 }} /><col style={{ width: 110 }} /><col style={{ width: 110 }} /><col style={{ width: 120 }} /><col style={{ width: 70 }} /><col style={{ width: 100 }} /><col style={{ width: 70 }} /><col style={{ width: 76 }} /></colgroup>
        <thead><tr><th className="num">#</th><th>Bet</th><th>Campaigns</th><th className="num">+Attendees base</th><th className="num">+Stretch</th><th className="num">Cost ₹</th><th>Weeks</th><th className="num">Confidence</th><th className="num">Score</th><th className="actions" /></tr></thead>
        <tbody>{ranked.map((b, i) => (
          <tr key={b.bet_id}>
            <td className="num">{i + 1}</td><td><span className="font-medium">{b.name}</span><span className="cell-sub">{b.description}</span></td><td>{b.campaign_ids.join(", ")}</td>
            {(["delta_base", "delta_stretch", "cost"] as const).map((k) => (
              <td key={k}><input type="number" step={k === "cost" ? 1000 : 1} className="inp ctl-sm w-full" value={b[k]} onChange={(e) => set(b.bet_id, k, Number(e.target.value))} /></td>
            ))}
            <td className="nowrap">{b.weeks}</td>
            <td><input type="number" step={0.05} min={0} max={1} className="inp ctl-sm w-full" value={b.confidence} onChange={(e) => set(b.bet_id, "confidence", Number(e.target.value))} /></td>
            <td className="num text-base font-semibold">{score(b)}</td>
            <td className="actions"><button className="btn-secondary btn-sm" disabled={busy} onClick={() => save(b)}>Save</button></td>
          </tr>
        ))}</tbody>
      </table>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}

type Rule = { id: string; name: string; campaigns: string[] | "all"; conditions: { metric: string; op: string; value: number }[]; flag: string; action: string; source: string };
export function RulesEditor({ rules }: { rules: Rule[] }) {
  const { run, busy, error } = useMutate();
  const [rs, setRs] = useState(rules);
  const [saved, setSaved] = useState(false);
  const setCond = (ri: number, ci: number, v: number) => setRs(rs.map((r, i) => (i !== ri ? r : { ...r, conditions: r.conditions.map((c, j) => (j !== ci ? c : { ...c, value: v })) })));
  return (
    <div>
      <div className="tbl-scroll">
        <table className="tbl tbl-fixed tbl-edit min-w-[980px]">
          <colgroup><col style={{ width: 124 }} /><col /><col style={{ width: 120 }} /><col style={{ width: 290 }} /><col style={{ width: 260 }} /></colgroup>
          <thead><tr><th>Flag</th><th>Rule</th><th>Applies to</th><th>Condition(s): edit thresholds</th><th>Action</th></tr></thead>
          <tbody>{rs.map((r, ri) => (
            <tr key={r.id}>
              <td><CustomSelect ariaLabel={`Decision for ${r.name}`} className="w-full ctl-sm" value={r.flag} onChange={(flag) => setRs(rs.map((x, i) => (i === ri ? { ...x, flag: flag as typeof x.flag } : x)))} options={["Stop", "Change", "Scale", "Watch"].map((flag) => ({ value: flag, label: flag }))} /></td>
              <td><span className="font-medium">{r.name}</span><span className="cell-sub">{r.source}</span></td>
              <td>{r.campaigns === "all" ? "All campaigns" : r.campaigns.join(", ")}</td>
              <td>{r.conditions.map((c, ci) => <div key={ci} className="flex items-center gap-2 py-0.5"><code className="fine min-w-0 flex-1 truncate">{c.metric}</code><span className="fine w-5 text-center">{c.op}</span><input type="number" step="any" className="inp ctl-sm w-24" value={c.value} onChange={(e) => setCond(ri, ci, Number(e.target.value))} /></div>)}</td>
              <td className="wrap text-slate-600">{r.action}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button className="btn" disabled={busy} onClick={async () => { await run("updateSetting", { key: "rules", value: rs }); setSaved(true); setTimeout(() => setSaved(false), 2000); }}>Save rules</button>
        <span className="fine">Rates are fractions (0.1 = 10%); costs in ₹.</span>
        {saved && <span className="text-sm text-emerald-700">Saved · flags recomputed</span>}
        {error && <span className="text-sm text-red-700">{error}</span>}
      </div>
    </div>
  );
}

type Target = { version: string; effective_at: string; identified_goal: number; registration_goal: number; visitor_goal: number; budget: number };
export function TargetsEditor({ targets }: { targets: Target[] }) {
  const { run, busy, error } = useMutate();
  const [ts, setTs] = useState(targets);
  const set = (v: string, k: keyof Target, val: number) => setTs(ts.map((t) => (t.version === v ? { ...t, [k]: val } : t)));
  return (
    <div className="tbl-scroll">
      <table className="tbl tbl-fixed tbl-edit min-w-[900px]">
        <colgroup><col /><col style={{ width: 170 }} /><col style={{ width: 130 }} /><col style={{ width: 130 }} /><col style={{ width: 130 }} /><col style={{ width: 140 }} /><col style={{ width: 76 }} /></colgroup>
        <thead><tr><th>Version</th><th>Effective at</th><th className="num">Identified</th><th className="num">Registrations</th><th className="num">Unique visitors</th><th className="num">Budget ₹</th><th className="actions" /></tr></thead>
        <tbody>{ts.map((t) => (
          <tr key={t.version}>
            <td className="font-medium">{t.version}</td><td className="nowrap">{t.effective_at.replace("T", " ")}</td>
            {(["identified_goal", "registration_goal", "visitor_goal", "budget"] as const).map((k) => <td key={k}><input type="number" className="inp ctl-sm w-full" value={t[k]} onChange={(e) => set(t.version, k, Number(e.target.value))} /></td>)}
            <td className="actions"><button className="btn-secondary btn-sm" disabled={busy} onClick={() => run("updateTarget", { version: t.version, patch: { identified_goal: t.identified_goal, registration_goal: t.registration_goal, visitor_goal: t.visitor_goal, budget: t.budget } })}>Save</button></td>
          </tr>
        ))}</tbody>
      </table>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
