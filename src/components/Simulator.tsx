"use client";
import { useEffect, useMemo, useState } from "react";
import { useMutate } from "./client-api";

type A = Record<string, number>;
interface Proj { current_plan: Plan; proposed_plan?: Plan; delta?: { visitors: number; registrations: number; total_budget: number; cost_per_attendee: number }; budget_limit: number | null; over_budget: boolean | null; method: string; baseline_2025: { unfinished_forms: number; peak_share: number } }
interface Plan { channels: { campaign_id: string; name: string; budget: number; regs_2025: number; regs: number; show_rate: number; visitors: number; formula: string }[]; registrations: number; identified: number; visitors: number; show_rate: number; total_budget: number; cost_per_attendee: number | null; peak_day: number; capacity_per_day: number; capacity_utilisation: number; recovered_forms: number; walkins: number; reach: number }

const LABELS: Record<string, string> = { scale_penalty: "Scale-up ₹/reg penalty ×", cut_factor: "Cut ₹/reg factor ×", show_lift: "Show-rate lift (0.04 = 4 pts)", show_cap: "Show-rate cap", recover_rate: "Unfinished forms recovered", walkins: "Walk-ins", reg_per_identified: "Registrations ÷ identified", capacity_per_day: "Capacity / day (assumed)" };
const n0 = (v: number | null | undefined) => (v === null || v === undefined ? "—" : Math.round(v).toLocaleString("en-IN"));
const p1 = (v: number | null | undefined) => (v === null || v === undefined ? "—" : (v * 100).toFixed(1) + "%");

export function Simulator({ dataset, campaigns, assumptions, initial }: { dataset: string; campaigns: { campaign_id: string; name: string; budget: number; owner_id: string }[]; assumptions: { base: A; stretch: A }; initial: Proj }) {
  const [scenario, setScenario] = useState<"base" | "stretch">("base");
  const [budgets, setBudgets] = useState<Record<string, number>>(Object.fromEntries(campaigns.map((c) => [c.campaign_id, c.budget])));
  const [ass, setAss] = useState<{ base: A; stretch: A }>(assumptions);
  const [res, setRes] = useState<Proj>(initial);
  const [err, setErr] = useState<string | null>(null);
  const { run, busy } = useMutate();
  const changes = useMemo(() => campaigns.filter((c) => budgets[c.campaign_id] !== c.budget).map((c) => ({ campaign_id: c.campaign_id, new_budget: budgets[c.campaign_id] })), [budgets, campaigns]);

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        const r = await fetch("/api/simulate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dataset, changes, assumptions: ass[scenario], scenario }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        setRes(j); setErr(null);
      } catch (e) { setErr((e as Error).message); }
    }, 250);
    return () => clearTimeout(t);
  }, [dataset, changes, ass, scenario]);

  const P = res.proposed_plan ?? res.current_plan;
  const C = res.current_plan;
  const total = Object.values(budgets).reduce((a, b) => a + b, 0);

  async function applyBudgets() {
    if (!changes.length) return;
    if (!confirm(`Apply ${changes.length} budget change(s) to campaigns? This is saved and audited.`)) return;
    for (const c of changes) await run("updateCampaign", { campaign_id: c.campaign_id, patch: { budget: c.new_budget } });
  }
  async function saveAssumptions() { await run("updateSetting", { key: "assumptions", value: ass }); }

  return (
    <section className="card">
      <div className="section-head">
        <div><h2 className="h2">Budget reallocation simulator</h2><p className="muted">Edit budgets or assumptions; projections update live. Nothing is saved until you apply.</p></div>
        <div className="segmented-control" role="group" aria-label="Projection scenario">
          {(["base", "stretch"] as const).map((sc) => <button key={sc} type="button" aria-pressed={scenario === sc} onClick={() => setScenario(sc)} className={scenario === sc ? "is-active" : ""}>{sc[0].toUpperCase() + sc.slice(1)}</button>)}
        </div>
      </div>
      {err && <p className="note mb-3 text-red-700">{err}</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Out label="Projected attendees" cur={C.visitors} next={P.visitors} />
        <Out label="Registrations" cur={C.registrations} next={P.registrations} />
        <Out label="Identified" cur={C.identified} next={P.identified} />
        <Out label="Cost per attendee ₹" cur={C.cost_per_attendee ?? 0} next={P.cost_per_attendee ?? 0} lowerBetter digits={1} />
        <Out label="Total budget ₹" cur={C.total_budget} next={P.total_budget} warn={res.budget_limit !== null && P.total_budget > res.budget_limit} sub={res.budget_limit ? `Limit ₹${n0(res.budget_limit)}` : undefined} />
        <Out label="Peak day" cur={C.peak_day} next={P.peak_day} sub={`${p1(P.capacity_utilisation)} of ${n0(P.capacity_per_day)}/day (assumed)`} warn={P.capacity_utilisation > 1} />
      </div>
      <div className="mt-5 grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(260px,1fr)]">
        <div>
          <div className="tbl-scroll">
            <table className="tbl tbl-fixed tbl-edit min-w-[720px]">
              <colgroup><col /><col style={{ width: 130 }} /><col style={{ width: 96 }} /><col style={{ width: 96 }} /><col style={{ width: 80 }} /><col style={{ width: 96 }} /></colgroup>
              <thead><tr><th>Campaign</th><th className="num">Budget ₹</th><th className="num">2025 regs</th><th className="num">Proj. regs</th><th className="num">Show</th><th className="num">Visitors</th></tr></thead>
              <tbody>
                {campaigns.map((c) => {
                  const ch = P.channels.find((x) => x.campaign_id === c.campaign_id);
                  const changed = budgets[c.campaign_id] !== c.budget;
                  return (
                    <tr key={c.campaign_id} className={changed ? "is-dirty" : ""}>
                      <td><span className="font-medium">{c.campaign_id} {c.name}</span><span className="cell-sub">{ch?.formula ?? "Reserve line: adds cost; its effect is in show-rate lift, form recovery and walk-ins."}</span></td>
                      <td><input type="number" step={1000} className={`inp ctl-sm w-full ${changed ? "is-changed" : ""}`} value={budgets[c.campaign_id]} onChange={(e) => setBudgets({ ...budgets, [c.campaign_id]: Math.max(0, Number(e.target.value)) })} /></td>
                      <td className="num">{ch ? n0(ch.regs_2025) : "—"}</td><td className="num">{ch ? n0(ch.regs) : "—"}</td><td className="num">{ch ? p1(ch.show_rate) : "—"}</td><td className="num">{ch ? n0(ch.visitors) : "—"}</td>
                    </tr>
                  );
                })}
                <tr><td className="font-medium">Total <span className="cell-sub">+ recovered forms {n0(P.recovered_forms)} (of {res.baseline_2025.unfinished_forms} unfinished in 2025) + walk-ins {n0(P.walkins)}</span></td><td className="num font-medium">₹{n0(total)}</td><td colSpan={4} /></tr>
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex gap-2">
            <button className="btn" disabled={!changes.length || busy} onClick={applyBudgets}>Apply {changes.length ? `${changes.length} ` : ""}budget change{changes.length === 1 ? "" : "s"}</button>
            <button className="btn-secondary" disabled={!changes.length} onClick={() => setBudgets(Object.fromEntries(campaigns.map((c) => [c.campaign_id, c.budget])))}>Revert</button>
          </div>
        </div>
        <div className="subpanel">
          <h3 className="h3">Assumptions ({scenario}): not data</h3>
          <div className="form-grid grid-cols-2">
            {Object.keys(LABELS).map((k) => (
              <label key={k} className="field">{LABELS[k]}
                <input type="number" step="any" className="inp" value={ass[scenario][k]} onChange={(e) => setAss({ ...ass, [scenario]: { ...ass[scenario], [k]: Number(e.target.value) } })} />
              </label>
            ))}
          </div>
          <button className="btn-secondary mt-3 w-full" disabled={busy} onClick={saveAssumptions}>Save assumptions</button>
        </div>
      </div>
      <p className="fine mt-4">{res.method}</p>
    </section>
  );
}

function Out({ label, cur, next, lowerBetter, warn, sub, digits = 0 }: { label: string; cur: number; next: number; lowerBetter?: boolean; warn?: boolean; sub?: string; digits?: number }) {
  const d = next - cur;
  const good = lowerBetter ? d < 0 : d > 0;
  const f = (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: digits });
  return (
    <div className="kpi">
      <div className="kpi-label">{label}</div>
      <div className={`kpi-value ${warn ? "text-red-700" : ""}`}>{f(next)}</div>
      {Math.abs(d) > 0.001 ? <div className={`kpi-meta ${good ? "text-emerald-700" : "text-red-700"}`}>{d > 0 ? "+" : ""}{f(d)} vs current {f(cur)}</div> : <div className="kpi-meta">No change</div>}
      {sub && <div className="kpi-meta">{sub}</div>}
    </div>
  );
}
