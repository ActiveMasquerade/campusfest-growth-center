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

  const campOpts = campaigns.map((c) => ({ value: c.campaign_id, label: `${c.campaign_id} ${c.name}` }));
  return (
    <section className="card space-y-6">
      <div className="section-head mb-0"><div><h2 className="h2">Data entry &amp; corrections</h2><p className="muted">Edits are written to the database, audited, and reversible with “Reset data”. Every chart, KPI and copilot answer recomputes after a change.</p></div></div>
      {msg && <Notice tone="good">{msg}</Notice>}
      {error && <Notice tone="bad">{error}</Notice>}

      <div className="grid gap-4 xl:grid-cols-2">
        <div className="subpanel">
          <h3 className="h3 mb-1">Add spend / activity entry</h3>
          <p className="fine mb-3">Net INR on the posting date; negative = vendor credit. Impressions and clicks are anonymous counts.</p>
          <form className="form-grid grid-cols-2 sm:grid-cols-3" onSubmit={async (e) => { e.preventDefault(); await run("addSpend", { campaign_id: s.campaign_id, date: s.date, spend: Number(s.spend), impressions: Number(s.impressions) || 0, clicks: Number(s.clicks) || 0, note: s.note || undefined }).then(() => ok("Spend entry saved")).catch(() => {}); }}>
            <label className="field col-span-2 sm:col-span-1">Campaign<CustomSelect ariaLabel="Campaign for spend entry" value={s.campaign_id} onChange={(campaign_id) => setS({ ...s, campaign_id })} options={campOpts} /></label>
            <label className="field">Date<input className="inp" type="date" required value={s.date} onChange={(e) => setS({ ...s, date: e.target.value })} /></label>
            <label className="field">Net spend ₹<input className="inp" type="number" required placeholder="0" value={s.spend} onChange={(e) => setS({ ...s, spend: e.target.value })} /></label>
            <label className="field">Impressions<input className="inp" type="number" placeholder="0" value={s.impressions} onChange={(e) => setS({ ...s, impressions: e.target.value })} /></label>
            <label className="field">Clicks<input className="inp" type="number" placeholder="0" value={s.clicks} onChange={(e) => setS({ ...s, clicks: e.target.value })} /></label>
            <button className="btn" disabled={busy}>Add spend</button>
          </form>
        </div>
        <div className="subpanel">
          <h3 className="h3 mb-1">Add aggregate metric entry</h3>
          <p className="fine mb-3">For counts without person-level records (e.g. 2026 weekly actuals). Added on top of person-level counts, so use carefully on 2025 data.</p>
          <form className="form-grid grid-cols-2 sm:grid-cols-3" onSubmit={async (e) => { e.preventDefault(); await run("addManual", { campaign_id: m.campaign_id, date: m.date, metric: m.metric, value: Number(m.value), note: m.note || undefined }).then(() => ok("Metric entry saved")).catch(() => {}); }}>
            <label className="field col-span-2 sm:col-span-1">Campaign<CustomSelect ariaLabel="Campaign for aggregate entry" value={m.campaign_id} onChange={(campaign_id) => setM({ ...m, campaign_id })} options={campOpts} /></label>
            <label className="field">Date<input className="inp" type="date" required value={m.date} onChange={(e) => setM({ ...m, date: e.target.value })} /></label>
            <label className="field">Metric<CustomSelect ariaLabel="Metric type" value={m.metric} onChange={(metric) => setM({ ...m, metric })} options={["identified", "registrations", "confirmed", "visitors"].map((x) => ({ value: x, label: x }))} /></label>
            <label className="field">Value<input className="inp" type="number" required placeholder="0" value={m.value} onChange={(e) => setM({ ...m, value: e.target.value })} /></label>
            <label className="field">Note<input className="inp" placeholder="optional" value={m.note} onChange={(e) => setM({ ...m, note: e.target.value })} /></label>
            <button className="btn" disabled={busy}>Add entry</button>
          </form>
        </div>
      </div>

      {manual.length > 0 && (
        <div>
          <h3 className="h3">Aggregate metric entries</h3>
          <div className="tbl-scroll-y" style={{ maxHeight: 260 }}>
            <table className="tbl">
              <thead><tr><th>Date</th><th>Campaign</th><th>Metric</th><th className="num">Value</th><th>Note</th><th className="actions" /></tr></thead>
              <tbody>{manual.map((x) => <tr key={x.id}><td className="nowrap">{x.entry_date}</td><td>{x.campaign_id}</td><td>{x.metric}</td><td className="num">{x.value}</td><td className="fine">{x.note}</td><td className="actions"><button className="btn-danger btn-sm" onClick={() => run("deleteManual", { id: x.id }).catch(() => {})}>Delete</button></td></tr>)}</tbody>
            </table>
          </div>
        </div>
      )}

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div><h3 className="h3 mb-0">Spend ledger</h3><p className="fine">Edit a row&apos;s net spend, then Save.</p></div>
          <CustomSelect ariaLabel="Filter spend ledger by campaign" className="w-64" value={spendc} onChange={filterSpend} options={[{ value: "", label: "Latest 40 rows (all campaigns)" }, ...campOpts]} />
        </div>
        <div className="tbl-scroll-y" style={{ maxHeight: 320 }}>
          <table className="tbl tbl-fixed tbl-edit min-w-[760px]">
            <colgroup><col style={{ width: 120 }} /><col style={{ width: 100 }} /><col /><col style={{ width: 110 }} /><col style={{ width: 90 }} /><col style={{ width: 140 }} /><col style={{ width: 148 }} /></colgroup>
            <thead><tr><th>Date</th><th>Campaign</th><th>Activity ID</th><th className="num">Impr.</th><th className="num">Clicks</th><th className="num">Net spend ₹</th><th className="actions" /></tr></thead>
            <tbody>{spend.map((r) => {
              const changed = edits[r.activity_id] !== undefined && Number(edits[r.activity_id]) !== r.spend;
              return (
                <tr key={r.activity_id} className={changed ? "is-dirty" : ""}>
                  <td>{r.activity_date}</td><td>{r.campaign_id}</td><td className="fine truncate">{r.activity_id}</td><td className="num">{r.impressions.toLocaleString("en-IN")}</td><td className="num">{r.clicks.toLocaleString("en-IN")}</td>
                  <td><input type="number" className="inp ctl-sm w-full" value={edits[r.activity_id] ?? String(r.spend)} onChange={(e) => setEdits({ ...edits, [r.activity_id]: e.target.value })} /></td>
                  <td className="actions">
                    <button className={changed ? "btn btn-sm" : "btn-secondary btn-sm"} disabled={busy || !changed} onClick={() => run("updateSpend", { activity_id: r.activity_id, spend: Number(edits[r.activity_id]) }).then(() => ok(`Spend updated: ₹${r.spend} → ₹${edits[r.activity_id]}`)).catch(() => {})}>Save</button>
                    <button className="btn-danger btn-sm" onClick={() => confirm("Delete this ledger row?") && run("deleteSpend", { activity_id: r.activity_id }).catch(() => {})}>Delete</button>
                  </td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      </div>

      {dataset === "orig2025" && (
        <div>
          <h3 className="h3 mb-1">Change a registration status</h3>
          <p className="fine mb-3">Appends a new status version effective on the chosen date (history is never overwritten), so earlier snapshots stay correct.</p>
          <form className="form-row" onSubmit={async (e) => { e.preventDefault(); try { setRegs(await callMutate(dataset, "findRegistrations", { search: rq, limit: 20 })); } catch (err) { setMsg((err as Error).message); } }}>
            <label className="field">Registration or person ID<input className="inp w-72" placeholder="e.g. R0002 or E0002" value={rq} onChange={(e) => setRq(e.target.value)} /></label>
            <button className="btn-secondary">Search</button>
          </form>
          {regs.length > 0 && (
            <div className="tbl-scroll mt-3">
              <table className="tbl tbl-fixed tbl-edit min-w-[1000px]">
                <colgroup><col style={{ width: 110 }} /><col style={{ width: 90 }} /><col style={{ width: 90 }} /><col style={{ width: 90 }} /><col /><col style={{ width: 110 }} /><col style={{ width: 140 }} /><col style={{ width: 140 }} /><col style={{ width: 84 }} /></colgroup>
                <thead><tr><th>Registration</th><th>Person</th><th>Type</th><th>Campaign</th><th>Registered</th><th>Latest</th><th>New status</th><th>Effective</th><th className="actions" /></tr></thead>
                <tbody>{regs.map((r) => {
                  const v = rs[r.registration_id] ?? { status: r.latest_status, date: "" };
                  return (
                    <tr key={r.registration_id}>
                      <td className="font-medium">{r.registration_id}</td><td>{r.person_id}</td><td>{r.person_type}</td><td>{r.campaign_id}</td><td className="nowrap">{r.registered_at.replace("T", " ")}</td><td>{r.latest_status}</td>
                      <td><CustomSelect ariaLabel={`New status for ${r.registration_id}`} className="w-full ctl-sm" value={v.status} onChange={(status) => setRs({ ...rs, [r.registration_id]: { ...v, status } })} options={["interested", "confirmed", "cancelled", "waitlisted"].map((x) => ({ value: x, label: x }))} /></td>
                      <td><input className="inp ctl-sm w-full" type="date" value={v.date} onChange={(e) => setRs({ ...rs, [r.registration_id]: { ...v, date: e.target.value } })} /></td>
                      <td className="actions"><button className="btn btn-sm" disabled={busy || !v.date} onClick={() => run("setRegStatus", { registration_id: r.registration_id, status: v.status, effective_at: v.date }).then(async () => { ok(`${r.registration_id} → ${v.status} from ${v.date}`); setRegs(await callMutate(dataset, "findRegistrations", { search: rq, limit: 20 })); }).catch(() => {})}>Apply</button></td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Notice({ tone, children }: { tone: "good" | "bad"; children: React.ReactNode }) {
  return <p className={`note ${tone === "good" ? "text-emerald-700" : "text-red-700"}`}>{children}</p>;
}
