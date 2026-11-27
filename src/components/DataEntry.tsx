"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { callMutate, useMutate } from "./client-api";
import { CustomSelect } from "./CustomSelect";

type Spend = { activity_id: string; campaign_id: string; activity_date: string; spend: number; impressions: number; clicks: number; platform: string | null };
type Manual = { id: number; campaign_id: string; entry_date: string; metric: string; value: number; note: string | null };
type Reg = { registration_id: string; person_id: string; campaign_id: string; registered_at: string; person_type: string; latest_status: string };

export function DataEntry({ dataset, campaigns, spend, manual, spendc }: { dataset: string; campaigns: { campaign_id: string; name: string }[]; spend: Spend[]; manual: Manual[]; spendc: string }) {
  const { run, busy, error } = useMutate();
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const first = campaigns[0]?.campaign_id ?? "";
  const [s, setS] = useState({ campaign_id: first, date: "", spend: "", impressions: "", clicks: "", note: "" });
  const [m, setM] = useState({ campaign_id: first, date: "", metric: "registrations", value: "", note: "" });
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [rq, setRq] = useState("");
  const [regs, setRegs] = useState<Reg[]>([]);
  const [rs, setRs] = useState<Record<string, { status: string; date: string }>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const ok = (t: string) => { setMsg(t); setTimeout(() => setMsg(null), 2500); };

  const filterSpend = (c: string) => { const p = new URLSearchParams(sp.toString()); if (c) p.set("spendc", c); else p.delete("spendc"); router.push(`${path}?${p.toString()}`); };

  return (
    <section className="card space-y-5">
      <div><h2 className="h2">Data entry &amp; corrections</h2><p className="muted">All edits are written to the database, audited and reversible with “Reset to original”. Every chart, KPI and copilot answer recomputes from the database after a change.</p></div>
      {msg && <p className="text-sm text-emerald-700">{msg}</p>}
      {error && <p className="text-sm text-red-700">{error}</p>}

      <div className="grid gap-5 xl:grid-cols-2">
        <div className="entry-panel">
          <h3 className="entry-form-title">Add spend / activity entry</h3>
          <p className="entry-form-description text-xs text-slate-500">Net INR on the posting date; negative = vendor credit. Impressions/clicks are anonymous counts.</p>
          <form className="entry-grid text-sm" onSubmit={async (e) => { e.preventDefault(); await run("addSpend", { campaign_id: s.campaign_id, date: s.date, spend: Number(s.spend), impressions: Number(s.impressions) || 0, clicks: Number(s.clicks) || 0, note: s.note || undefined }).then(() => ok("Spend entry saved")).catch(() => {}); }}>
            <CustomSelect ariaLabel="Campaign for spend entry" className="entry-select" value={s.campaign_id} onChange={(campaign_id) => setS({ ...s, campaign_id })} options={campaigns.map((c) => ({ value: c.campaign_id, label: `${c.campaign_id} ${c.name}` }))} />
            <input className="inp" type="date" required value={s.date} onChange={(e) => setS({ ...s, date: e.target.value })} />
            <input className="inp" type="number" required placeholder="₹ net spend" value={s.spend} onChange={(e) => setS({ ...s, spend: e.target.value })} />
            <input className="inp" type="number" placeholder="impressions" value={s.impressions} onChange={(e) => setS({ ...s, impressions: e.target.value })} />
            <input className="inp" type="number" placeholder="clicks" value={s.clicks} onChange={(e) => setS({ ...s, clicks: e.target.value })} />
            <button className="btn" disabled={busy}>Add spend</button>
          </form>
        </div>
        <div className="entry-panel">
          <h3 className="entry-form-title">Add aggregate metric entry</h3>
          <p className="entry-form-description text-xs text-slate-500">For counts without person-level records (e.g. 2026 weekly actuals). Added on top of person-level counts — use carefully on 2025 data.</p>
          <form className="entry-grid text-sm" onSubmit={async (e) => { e.preventDefault(); await run("addManual", { campaign_id: m.campaign_id, date: m.date, metric: m.metric, value: Number(m.value), note: m.note || undefined }).then(() => ok("Metric entry saved")).catch(() => {}); }}>
            <CustomSelect ariaLabel="Campaign for aggregate entry" className="entry-select" value={m.campaign_id} onChange={(campaign_id) => setM({ ...m, campaign_id })} options={campaigns.map((c) => ({ value: c.campaign_id, label: `${c.campaign_id} ${c.name}` }))} />
            <input className="inp" type="date" required value={m.date} onChange={(e) => setM({ ...m, date: e.target.value })} />
            <CustomSelect ariaLabel="Metric type" className="entry-select" value={m.metric} onChange={(metric) => setM({ ...m, metric })} options={["identified", "registrations", "confirmed", "visitors"].map((x) => ({ value: x, label: x }))} />
            <input className="inp" type="number" required placeholder="value" value={m.value} onChange={(e) => setM({ ...m, value: e.target.value })} />
            <input className="inp" placeholder="note" value={m.note} onChange={(e) => setM({ ...m, note: e.target.value })} />
            <button className="btn" disabled={busy}>Add entry</button>
          </form>
          {manual.length > 0 && (
            <div className="mt-2 max-h-40 overflow-auto">
              <table className="tbl"><tbody>{manual.map((x) => <tr key={x.id}><td>{x.entry_date}</td><td>{x.campaign_id}</td><td>{x.metric}</td><td className="num">{x.value}</td><td className="text-xs text-slate-500">{x.note}</td><td><button className="text-xs text-red-700 hover:underline" onClick={() => run("deleteManual", { id: x.id }).catch(() => {})}>delete</button></td></tr>)}</tbody></table>
            </div>
          )}
        </div>
      </div>

      <div>
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">Spend ledger rows</h3>
          <CustomSelect ariaLabel="Filter spend ledger by campaign" className="spend-filter-select" value={spendc} onChange={filterSpend} options={[{ value: "", label: "Latest 40 (all campaigns)" }, ...campaigns.map((c) => ({ value: c.campaign_id, label: `${c.campaign_id} ${c.name}` }))]} />
          <span className="text-xs text-slate-500">Edit a row&apos;s net spend and press Save.</span>
        </div>
        <div className="max-h-72 overflow-auto">
          <table className="tbl">
            <thead><tr><th>Date</th><th>Campaign</th><th>Activity ID</th><th className="num">Impr.</th><th className="num">Clicks</th><th className="num">Net spend ₹</th><th /></tr></thead>
            <tbody>{spend.map((r) => (
              <tr key={r.activity_id}>
                <td>{r.activity_date}</td><td>{r.campaign_id}</td><td className="text-xs text-slate-500">{r.activity_id}</td><td className="num">{r.impressions}</td><td className="num">{r.clicks}</td>
                <td className="num"><input type="number" className="inp w-28 text-right" value={edits[r.activity_id] ?? String(r.spend)} onChange={(e) => setEdits({ ...edits, [r.activity_id]: e.target.value })} /></td>
                <td className="space-x-2">
                  <button className="btn-ghost" disabled={busy || edits[r.activity_id] === undefined || Number(edits[r.activity_id]) === r.spend} onClick={() => run("updateSpend", { activity_id: r.activity_id, spend: Number(edits[r.activity_id]) }).then(() => ok(`Spend updated: ₹${r.spend} → ₹${edits[r.activity_id]}`)).catch(() => {})}>Save</button>
                  <button className="text-xs text-red-700 hover:underline" onClick={() => confirm("Delete this ledger row?") && run("deleteSpend", { activity_id: r.activity_id }).catch(() => {})}>delete</button>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>

      {dataset === "orig2025" && (
        <div>
          <h3 className="mb-1 text-sm font-semibold">Change a registration status</h3>
          <p className="mb-2 text-xs text-slate-500">Appends a new status version effective on the chosen date (history is never overwritten), so earlier snapshots stay correct.</p>
          <form className="flex flex-wrap gap-2 text-sm" onSubmit={async (e) => { e.preventDefault(); try { setRegs(await callMutate(dataset, "findRegistrations", { search: rq, limit: 20 })); } catch (err) { setMsg((err as Error).message); } }}>
            <input className="inp w-64" placeholder="Registration or person ID (e.g. R0002, E0002)" value={rq} onChange={(e) => setRq(e.target.value)} />
            <button className="btn-ghost">Search</button>
          </form>
          {regs.length > 0 && (
            <table className="tbl mt-2">
              <thead><tr><th>Registration</th><th>Person</th><th>Type</th><th>Campaign</th><th>Registered</th><th>Latest status</th><th>New status</th><th>Effective</th><th /></tr></thead>
              <tbody>{regs.map((r) => {
                const v = rs[r.registration_id] ?? { status: r.latest_status, date: "" };
                return (
                  <tr key={r.registration_id}>
                    <td>{r.registration_id}</td><td>{r.person_id}</td><td>{r.person_type}</td><td>{r.campaign_id}</td><td>{r.registered_at.replace("T", " ")}</td><td>{r.latest_status}</td>
                    <td><CustomSelect ariaLabel={`New status for ${r.registration_id}`} className="registration-select" value={v.status} onChange={(status) => setRs({ ...rs, [r.registration_id]: { ...v, status } })} options={["interested", "confirmed", "cancelled", "waitlisted"].map((x) => ({ value: x, label: x }))} /></td>
                    <td><input className="inp" type="date" value={v.date} onChange={(e) => setRs({ ...rs, [r.registration_id]: { ...v, date: e.target.value } })} /></td>
                    <td><button className="btn-ghost" disabled={busy || !v.date} onClick={() => run("setRegStatus", { registration_id: r.registration_id, status: v.status, effective_at: v.date }).then(async () => { ok(`${r.registration_id} → ${v.status} from ${v.date}`); setRegs(await callMutate(dataset, "findRegistrations", { search: rq, limit: 20 })); }).catch(() => {})}>Apply</button></td>
                  </tr>
                );
              })}</tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}
