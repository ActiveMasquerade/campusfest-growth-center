import { pageCtx, type SP } from "@/lib/page";
import { getBottlenecks, getDailyAttendance, getEngagementCohorts, getKpis, getPace, getWeeklyDrivers } from "@/lib/metrics";
import { inr, num, pct } from "@/lib/format";
import Link from "next/link";
import { Note, PageHeader, Section } from "@/components/ui";
import { Bars } from "@/components/charts";

export const metadata = { title: "Diagnose" };

export default async function Diagnose({ searchParams }: { searchParams: SP }) {
  const { d, asOf, sp } = await pageCtx(searchParams);
  const qs = new URLSearchParams(Object.entries(sp).filter(([, v]) => typeof v === "string") as [string, string][]).toString();
  const b = getBottlenecks(d, asOf);
  const k = getKpis(d, asOf);
  const pace = getPace(d, asOf).filter((p) => p.date <= asOf).at(-1);
  const wk = getWeeklyDrivers(d, asOf);
  const coh = getEngagementCohorts(d, asOf);
  const att = getDailyAttendance(d, asOf);
  const pre = k.event_phase === "pre_event";
  const variance = k.targets ? [
    { kpi: "Identified people", actual: k.identified_external_people, target: k.targets.identified, curve: pace?.target_identified },
    { kpi: "Registered", actual: k.registered_external_people, target: k.targets.registrations, curve: pace?.target_registrations },
    { kpi: "Unique verified visitors", actual: k.unique_verified_visitors, target: k.targets.visitors, curve: null },
    { kpi: "Net spend ₹", actual: k.net_spend_inr, target: k.targets.budget_inr, curve: pace?.target_spend },
  ] : [];
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={`Diagnose · ${d.dataset === "plan2026" ? "2026 plan · simulated demo" : "2025 source data"}`}
        title="Where growth is leaking"
        sub={<>As of {asOf} (end of day IST) · targets: {k.target_version ?? "none in effect"}</>}
        actions={<Link className="btn" href={`/plan?${qs}`}>Plan a fix →</Link>}
      />

      <Section title="Bottleneck finder" sub={b.note}>
        {b.overall_biggest_drop && (
          <Note tone="warn">Biggest overall drop: <b>{b.overall_biggest_drop.from} → {b.overall_biggest_drop.to}</b>: {num(b.overall_biggest_drop.lost)} people lost (conversion {pct(b.overall_biggest_drop.rate)}).</Note>
        )}
        <div className="mt-3 grid gap-4 lg:grid-cols-2">
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Campaign</th><th>Biggest drop</th><th className="num">Lost</th><th className="num">Conv.</th></tr></thead>
              <tbody>{b.per_campaign.map((r) => <tr key={r.campaign_id}><td className="nowrap">{r.campaign_id} {r.name}</td><td>{r.biggest_drop ? `${r.biggest_drop.from} → ${r.biggest_drop.to}` : "—"}</td><td className="num">{num(r.biggest_drop?.lost)}</td><td className="num">{pct(r.biggest_drop?.rate)}</td></tr>)}</tbody>
            </table>
          </div>
          {!pre && b.registered_to_attended_loss_by_campaign.length > 0 && (
            <div>
              <h3 className="h3">Where the registered → attended loss sits (registrants who didn&apos;t attend)</h3>
              <Bars data={b.registered_to_attended_loss_by_campaign.map((x) => ({ ...x, label: x.campaign_id }))} xKey="label" yKey="lost" label="No-shows" highlight={{ key: "rate", op: "<=", value: 0.6 }} height={200} />
              <p className="fine mt-2">Yellow = show rate ≤ 60%. {b.registered_to_attended_loss_by_campaign.slice(0, 2).map((x) => `${x.name}: ${num(x.lost)} (${pct(x.share_of_loss)} of loss, show ${pct(x.rate)})`).join(" · ")}</p>
            </div>
          )}
        </div>
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Variance vs target" sub={`Target version: ${k.target_version ?? "none"}. Curve = linear path to event start.`}>
          <table className="tbl">
            <thead><tr><th>KPI</th><th className="num">Actual</th><th className="num">Final target</th><th className="num">% of target</th><th className="num">Expected by now</th><th className="num">vs curve</th></tr></thead>
            <tbody>{variance.map((v) => (
              <tr key={v.kpi}><td>{v.kpi}</td><td className="num">{num(v.actual)}</td><td className="num">{num(v.target)}</td><td className="num">{pct(v.target ? v.actual / v.target : null)}</td><td className="num">{v.curve !== null && v.curve !== undefined && pre ? num(v.curve) : "—"}</td>
                <td className={`num ${v.curve && pre && v.actual < 0.85 * v.curve ? "font-semibold text-red-700" : ""}`}>{v.curve && pre ? pct(v.actual / v.curve) : "—"}</td></tr>
            ))}</tbody>
          </table>
        </Section>
        <Section title="What drove change this week" sub={`${wk.window.this_week} vs ${wk.window.prev_week}`}>
          <p className="muted mb-3">Registrations {num(wk.totals.registrations_this_week)} vs {num(wk.totals.registrations_prev_week)} · identified {num(wk.totals.identified_this_week)} vs {num(wk.totals.identified_prev_week)} · spend {inr(wk.totals.spend_this_week)} vs {inr(wk.totals.spend_prev_week)}</p>
          <table className="tbl">
            <thead><tr><th>Campaign</th><th className="num">Regs</th><th className="num">Prev</th><th className="num">Δ</th><th className="num">Spend</th><th className="num">₹/reg</th><th className="num">prev ₹/reg</th></tr></thead>
            <tbody>{wk.by_campaign.map((r) => <tr key={r.campaign_id}><td className="nowrap">{r.campaign_id} {r.name}</td><td className="num">{r.registrations_this_week}</td><td className="num">{r.registrations_prev_week}</td><td className={`num ${r.delta_registrations < 0 ? "text-red-700" : "text-emerald-700"}`}>{r.delta_registrations > 0 ? "+" : ""}{r.delta_registrations}</td><td className="num">{inr(r.spend_this_week)}</td><td className="num">{inr(r.cost_per_reg_this_week)}</td><td className="num">{inr(r.cost_per_reg_prev_week)}</td></tr>)}</tbody>
          </table>
        </Section>
      </div>

      <Section title="Engagement vs show rate (correlational)" sub={coh.caveat}>
        {!coh.available ? <Note>Show rates exist only after the event starts. Pick an as-of date on/after the event.</Note> : (
          <div className="grid gap-4 lg:grid-cols-2">
            <table className="tbl">
              <thead><tr><th>Cohort (registrants)</th><th className="num">With: n</th><th className="num">show</th><th className="num">Without: n</th><th className="num">show</th><th className="num">Δ pts</th></tr></thead>
              <tbody>{coh.cohorts.map((c) => <tr key={c.cohort}><td className="nowrap capitalize">{c.cohort.replaceAll("_", " ")}{c.small_sample && <span className="tag tag-neutral ml-2 normal-case">small n</span>}</td><td className="num">{num(c.with.registrants)}</td><td className="num">{pct(c.with.show_rate)}</td><td className="num">{num(c.without.registrants)}</td><td className="num">{pct(c.without.show_rate)}</td><td className="num">{c.difference_pts ?? "—"}</td></tr>)}</tbody>
            </table>
            <table className="tbl">
              <thead><tr><th>Registered … before event</th><th className="num">Registrants</th><th className="num">Show rate</th></tr></thead>
              <tbody>{coh.lead_time.map((l) => <tr key={l.bucket}><td>{l.bucket}</td><td className="num">{num(l.registrants)}</td><td className="num">{pct(l.show_rate)}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </Section>

      {att.days.length > 0 && (
        <Section title="Event-day attendance" sub="Unique verified external visitors per day">
          <table className="tbl">
            <thead><tr><th>Day</th><th className="num">Unique visitors</th></tr></thead>
            <tbody>
              {att.days.map((x) => <tr key={x.date}><td>{x.date}</td><td className="num">{num(x.unique_visitors)}</td></tr>)}
              <tr><td>Came on more than one day</td><td className="num">{num(att.came_multiple_days)}</td></tr>
              <tr><td>Visit-days per visitor</td><td className="num">{att.visit_days_per_visitor?.toFixed(2)}</td></tr>
              <tr><td className="font-medium">Unique visitors overall</td><td className="num font-medium">{num(att.unique_visitors)}</td></tr>
            </tbody>
          </table>
        </Section>
      )}
    </div>
  );
}
