import Link from "next/link";
import { pageCtx, type SP } from "@/lib/page";
import { evaluateRules, getAlerts, getFunnel, getKpis, getPace, planProjection } from "@/lib/metrics";
import { inr, num, pct } from "@/lib/format";
import { FlagBadge, KpiCard, Note, Section } from "@/components/ui";
import { HBar, PaceChart } from "@/components/charts";

export default async function Overview({ searchParams }: { searchParams: SP }) {
  const { ds, d, asOf, sp } = await pageCtx(searchParams);
  const k = getKpis(d, asOf);
  const f = getFunnel(d, asOf);
  const pace = getPace(d, asOf);
  const alerts = getAlerts(d, asOf);
  const flags = evaluateRules(d, asOf).results;
  const plan = await planProjection(d);
  const t = k.targets;
  const pr = k.projection;
  const pre = k.event_phase === "pre_event";
  const qs = new URLSearchParams(sp as Record<string, string>).toString();
  const behind = (p: number | null | undefined) => !pre && p !== null && p !== undefined && p < 0.95;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-xl font-semibold">{d.event.name} · Overview</h1>
          <p className="muted">
            Snapshot at end of {asOf} IST · {k.event_phase.replace("_", "-")} · targets: <b>{k.target_version ?? "none in effect"}</b>
            {k.target_effective_at && <> (effective {k.target_effective_at.replace("T", " ")})</>} · external people only, verified &amp; deduplicated
          </p>
        </div>
      </div>
      {d.event.notes && ds === "plan2026" && <Note tone="warn">{d.event.notes}</Note>}
      {alerts.map((a, i) => <Note key={i} tone="warn">⚠ <b>Off-pace alert:</b> {a.message}</Note>)}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard label="Identified people" value={num(k.identified_external_people)} target={t && num(t.identified)} pctToTarget={k.pct_to_target?.identified} projection={pre ? num(pr.identified) : null} />
        <KpiCard label="Registered" value={num(k.registered_external_people)} target={t && num(t.registrations)} pctToTarget={k.pct_to_target?.registrations} projection={pre ? num(pr.registrations) : null} warn={behind(k.pct_to_target?.registrations)} />
        <KpiCard label="Confirmed" value={num(k.confirmed)} sub={<>cancelled {num(k.status_breakdown.cancelled)} · waitlisted {num(k.status_breakdown.waitlisted)} · interested {num(k.status_breakdown.interested)}</>} />
        <KpiCard label="Unique verified visitors" value={num(k.unique_verified_visitors)} target={t && num(t.visitors)} pctToTarget={k.pct_to_target?.visitors} projection={pre ? `${num(pr.visitors)} (assumes ${pr.assumptions.join(", ")})` : null} warn={behind(k.pct_to_target?.visitors)} sub={!pre ? <>{num(k.registered_visitors)} registered + {num(k.walk_in_visitors)} walk-ins · show rate {pct(k.show_rate_registered_to_attended)}</> : "Event not started yet"} />
        <KpiCard label="Net spend vs budget" value={inr(k.net_spend_inr)} target={t && inr(t.budget_inr)} pctToTarget={k.pct_to_target?.budget_used} projection={pre ? inr(pr.spend_inr) : null} warn={!!k.over_budget} />
        <KpiCard label="Cost per visitor" value={pre ? "—" : inr(k.cost_per_visitor_inr, 2)} sub={<>₹/registration {inr(k.cost_per_registration_inr, 1)}{!pre && <> · confirmed→attended {pct(k.confirmed_to_attended)}</>}</>} />
      </div>
      {pre && <p className="text-xs text-slate-500">Projection method: {pr.method}</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Identified people funnel" sub="People-level, external, deduplicated. Status = latest version at the as-of date.">
          <HBar data={[
            ...f.identified_stages.map((s) => ({ label: s.label, value: s.value })),
            ...(f.walk_in_visitors !== undefined && !pre ? [{ label: "+ Walk-ins (no registration)", value: f.walk_in_visitors }, { label: "= Unique verified visitors", value: f.total_unique_visitors ?? 0 }] : []),
          ]} height={260} />
          <table className="tbl mt-2">
            <thead><tr><th>Step</th><th className="num">Conversion</th><th className="num">People lost</th></tr></thead>
            <tbody>{f.conversions.map((c) => <tr key={c.from + c.to}><td>{c.from.replace("_", " ")} → {c.to}</td><td className="num">{pct(c.rate)}</td><td className="num">{num(c.lost)}</td></tr>)}</tbody>
          </table>
        </Section>
        <Section title="Anonymous reach (not people)" sub="Daily platform/session event counts. Never added to people counts and they do not prove attendance.">
          <HBar color="#8a8a8a" valueLabel="Events" data={[
            { label: "Impressions", value: f.anonymous.impressions },
            { label: "Clicks", value: f.anonymous.clicks },
            { label: "Landing-page sessions", value: f.anonymous.landing_sessions },
            { label: "Registration-form starts (events)", value: f.anonymous.registration_starts },
          ]} height={180} />
          <p className="mt-2 text-sm text-slate-600">CTR {pct(f.anonymous.ctr, 2)} · sessions → form-start events {pct(f.anonymous.session_to_start)}. The identified funnel on the left is the one that counts people.</p>
        </Section>
      </div>

      <Section title="Pace vs target" sub="Cumulative actual vs a linear path to the target version in effect each day (target switches on its effective date).">
        <PaceChart data={pace} eventDate={d.event.starts_at.slice(0, 10)} />
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Campaign health" sub="Scale / Watch / Change / Stop from the editable rules" right={<Link className="btn-ghost" href={`/campaigns?${qs}`}>Campaigns →</Link>}>
          <table className="tbl">
            <tbody>{flags.map((r) => <tr key={r.campaign_id}><td className="w-24"><FlagBadge flag={r.flag} /></td><td className="font-medium">{r.campaign_id} {r.name}</td><td className="whitespace-normal text-xs text-slate-600">{r.reason}</td></tr>)}</tbody>
          </table>
        </Section>
        <Section title={ds === "plan2026" ? "2026 plan projection" : "Next-edition projection from current budgets"} sub="Planning model on campaign budgets (baseline = 2025 actuals; assumptions editable on Plan & allocate)" right={<Link className="btn-ghost" href={`/plan?${qs}`}>Plan →</Link>}>
          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <Stat label="Projected attendees" value={num(plan.current_plan.visitors)} />
            <Stat label="Registrations" value={num(plan.current_plan.registrations)} />
            <Stat label="Show rate" value={pct(plan.current_plan.show_rate)} />
            <Stat label="Total budget" value={inr(plan.current_plan.total_budget)} warn={!!plan.over_budget} />
            <Stat label="Cost per attendee" value={inr(plan.current_plan.cost_per_attendee, 1)} />
            <Stat label="Peak day vs capacity*" value={`${num(plan.current_plan.peak_day)} / ${num(plan.current_plan.capacity_per_day)}`} />
          </div>
          <p className="mt-2 text-xs text-slate-500">*Capacity 2,200/day is an assumption; the dataset has no venue capacity. {ds === "orig2025" && "2025 campaign budgets are seeded equal to actual 2025 net spend (the source has no per-campaign budgets)."}</p>
        </Section>
      </div>
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return <div><div className="text-xs text-slate-500">{label}</div><div className={`text-lg font-semibold tabular-nums ${warn ? "text-red-700" : ""}`}>{value}</div></div>;
}
