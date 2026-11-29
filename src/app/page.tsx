import Link from "next/link";
import { pageCtx, type SP } from "@/lib/page";
import { evaluateRules, getAlerts, getCampaignMetrics, getFunnel, getKpis, getPace, getSeries, planProjection } from "@/lib/metrics";
import { inr, num, pct } from "@/lib/format";
import { CardLink, Delta, FlagBadge, Funnel, GoalTiles, Insight, KpiCell, KpiStrip, Note, PageHeader, Section, Sparkline, Stat } from "@/components/ui";
import { PaceChart } from "@/components/charts";

export const metadata = { title: "Overview" };

export default async function Overview({ searchParams }: { searchParams: SP }) {
  const { ds, d, asOf, sp } = await pageCtx(searchParams);
  const k = getKpis(d, asOf);
  const f = getFunnel(d, asOf);
  const pace = getPace(d, asOf);
  const alerts = getAlerts(d, asOf);
  const flags = evaluateRules(d, asOf).results;
  const cm = getCampaignMetrics(d, asOf).campaigns;
  const plan = await planProjection(d);
  const t = k.targets;
  const pr = k.projection;
  const pre = k.event_phase === "pre_event";
  const qs = new URLSearchParams(Object.entries(sp).filter(([, v]) => typeof v === "string") as [string, string][]).toString();
  const trend = Object.fromEntries(d.campaigns.map((c) => [c.campaign_id, getSeries(d, asOf, "week", c.campaign_id).map((x) => x.registrations)]));
  const rows = [...cm].sort((a, b) => b.spend_inr - a.spend_inr);
  const flagOf = (id: string) => flags.find((r) => r.campaign_id === id)!;
  const stage = (s: string) => f.identified_stages.find((x) => x.stage === s)?.value ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={`${d.event.name} · ${pre ? "pre-event" : k.event_phase === "during_event" ? "event live" : "post-event"}`}
        title="Attendee performance"
        sub={<>Snapshot at end of {asOf} IST · targets: <b>{k.target_version ?? "none in effect"}</b>{k.target_effective_at && ` (from ${k.target_effective_at.slice(0, 10)})`} · external people only, verified &amp; deduplicated</>}
        actions={<><Link className="btn-secondary" href={`/diagnose?${qs}`}>Diagnose</Link><Link className="btn" href={`/plan?${qs}`}>Plan next move</Link></>}
      />
      {(alerts.length > 0 || (d.event.notes && ds === "plan2026")) && (
        <Note tone="warn">
          {d.event.notes && ds === "plan2026" && <div><b>Plan dataset:</b> event dates 11–12 Apr 2026 are assumed; weeks 1–3 actuals are simulated for demonstration.</div>}
          {alerts.map((a, i) => <div key={i}><b>Off-pace:</b> {a.message}</div>)}
        </Note>
      )}

      <KpiStrip>
        <KpiCell label="Identified people" value={num(k.identified_external_people)} target={t && num(t.identified)} pctToTarget={k.pct_to_target?.identified} sub={pre ? <>Projected <b>{num(pr.identified)}</b></> : undefined} />
        <KpiCell label="Registered" value={num(k.registered_external_people)} target={t && num(t.registrations)} pctToTarget={k.pct_to_target?.registrations} sub={pre ? <>Projected <b>{num(pr.registrations)}</b></> : undefined} />
        <KpiCell label="Confirmed" value={num(k.confirmed)} sub={<>{num(k.status_breakdown.cancelled)} cancelled · {num(k.status_breakdown.waitlisted)} waitlisted</>} />
        <KpiCell label="Attended (unique)" value={num(k.unique_verified_visitors)} target={t && num(t.visitors)} pctToTarget={k.pct_to_target?.visitors} sub={pre ? <>Projected <b>{num(pr.visitors)}</b></> : <>{num(k.registered_visitors)} registered + {num(k.walk_in_visitors)} walk-ins</>} />
        <KpiCell label="Net spend" value={inr(k.net_spend_inr)} target={t && inr(t.budget_inr)} pctToTarget={k.pct_to_target?.budget_used} invert />
        <KpiCell label="Cost per visitor" value={pre ? "—" : inr(k.cost_per_visitor_inr, 1)} sub={<>{inr(k.cost_per_registration_inr, 1)} per registration{!pre && <> · show rate <b>{pct(k.show_rate_registered_to_attended)}</b></>}</>} />
      </KpiStrip>
      {pre && <p className="fine">Projection: {pr.method} Assumes {pr.assumptions.join(", ")}.</p>}

      <div className="grid gap-5 xl:grid-cols-12">
        <Section className="xl:col-span-7" title="People funnel" sub="External, deduplicated people; status is the latest version at the as-of date." right={<CardLink href={`/diagnose?${qs}`} label="Open diagnosis" />}>
          <Funnel steps={[
            { label: "Identified", value: stage("identified") },
            ...(stage("form_started") > 0 ? [{ label: "Started form", value: stage("form_started") }] : []),
            { label: "Registered", value: stage("registered") },
            { label: "Confirmed", value: stage("confirmed") },
            ...(!pre ? [{ label: "Attended (registered)", value: stage("attended") }] : []),
            ...(!pre && f.walk_in_visitors !== undefined ? [{ label: "+ Walk-ins", value: f.walk_in_visitors, extra: true }] : []),
          ]} />
          {pre && <p className="fine mt-3">Attendance stages appear once the event starts ({d.event.starts_at.slice(0, 10)}).</p>}
          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {f.conversions.filter((c) => c.rate !== null && !(c.from === "form_started" && stage("form_started") === 0)).map((c) => <Stat key={c.from + c.to} label={`${c.from.replace("_", " ")} → ${c.to}`} value={pct(c.rate)} />)}
          </div>
        </Section>
        <Section className="xl:col-span-5" title="Goal tracking" sub={t ? `Against the ${k.target_version}` : "No target version in effect at this date"} right={<CardLink href={`/plan?${qs}`} label="Edit targets" />}>
          <GoalTiles goals={[
            pre
              ? { name: "Visitors (projected)", pct: t ? pr.visitors / t.visitors : null, detail: t ? `${num(pr.visitors)} projected of ${num(t.visitors)}` : "" }
              : { name: "Unique visitors", pct: k.pct_to_target?.visitors ?? null, detail: t ? `${num(k.unique_verified_visitors)} of ${num(t.visitors)}` : "" },
            { name: "Registrations", pct: k.pct_to_target?.registrations ?? null, detail: t ? `${num(k.registered_external_people)} of ${num(t.registrations)}` : "" },
            { name: "Identified people", pct: k.pct_to_target?.identified ?? null, detail: t ? `${num(k.identified_external_people)} of ${num(t.identified)}` : "" },
          ]} />
          <div className="mt-5 space-y-4">
            <Progress label="Budget used" value={k.net_spend_inr} target={t?.budget_inr ?? null} fmt={(v) => inr(v)} invert />
            {pre
              ? <p className="fine">Show rate (registered → attended) is measured from {d.event.starts_at.slice(0, 10)}; projections assume {(d.projection.pre_event_show_rate * 100).toFixed(1)}%.</p>
              : <Progress label="Show rate (registered → attended)" value={k.show_rate_registered_to_attended ?? 0} target={1} fmt={(v) => pct(v)} hideTarget />}
          </div>
        </Section>
      </div>

      <Section title="Campaign insights" sub="Sorted by spend. Trend = weekly new registrations. Flags come from the editable Scale / Change / Stop rules." right={<CardLink href={`/campaigns?${qs}`} label="All campaign metrics" />}>
        <div className="tbl-scroll">
          <table className="tbl min-w-[960px]">
            <thead><tr><th>Campaign</th><th>Owner</th><th className="num">Spend</th><th className="num">Registrants</th><th className="num">Visitors</th><th className="num">Show rate</th><th className="num">₹ / visitor</th><th>Trend</th><th>Health</th></tr></thead>
            <tbody>
              {rows.map((c) => {
                const fl = flagOf(c.campaign_id);
                const show = fl.flag === "Stop" || fl.flag === "Change";
                return [
                  <tr key={c.campaign_id}>
                    <td className="nowrap"><Link className="font-medium text-[var(--ink)] hover:underline" href={`/campaigns/${c.campaign_id}?${qs}`}>{c.name}</Link><span className="cell-sub">{c.campaign_id} · {c.channel.replace("_", " ")}</span></td>
                    <td className="nowrap">{c.owner}</td>
                    <td className="num">{inr(c.spend_inr)}</td>
                    <td className="num">{num(c.registrants)}</td>
                    <td className="num">{num(c.visitors)}</td>
                    <td className="num">{c.show_rate === null ? "—" : <Delta tone={c.show_rate >= 0.75 ? "good" : c.show_rate >= 0.6 ? "warn" : "bad"}>{pct(c.show_rate)}</Delta>}</td>
                    <td className="num">{inr(c.cost_per_visitor)}</td>
                    <td><Sparkline values={trend[c.campaign_id] ?? []} color={fl.flag === "Stop" ? "var(--critical)" : fl.flag === "Scale" ? "var(--good)" : "var(--accent)"} /></td>
                    <td><FlagBadge flag={fl.flag} title={fl.reason} /></td>
                  </tr>,
                  show ? <tr key={c.campaign_id + "-i"} className="insight-row"><td colSpan={9}><Insight><b>{fl.flag}:</b> {fl.reason}. Suggested: {fl.recommended_action.toLowerCase()}.</Insight></td></tr> : null,
                ];
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <div className="grid gap-5 xl:grid-cols-12">
        <Section className="xl:col-span-8" title="Pace vs target" sub="Cumulative actual against a linear path to the target in effect each day.">
          <PaceChart data={pace} eventDate={d.event.starts_at.slice(0, 10)} />
        </Section>
        <div className="space-y-5 xl:col-span-4">
          <Section title={ds === "plan2026" ? "2026 plan projection" : "Next-edition projection"} sub="Planning model on current campaign budgets" right={<CardLink href={`/plan?${qs}`} label="Open planner" />}>
            <div className="grid grid-cols-2 gap-4">
              <Stat label="Projected attendees" value={num(plan.current_plan.visitors)} />
              <Stat label="Cost per attendee" value={inr(plan.current_plan.cost_per_attendee, 1)} />
              <Stat label="Registrations" value={num(plan.current_plan.registrations)} />
              <Stat label="Peak day / capacity*" value={`${num(plan.current_plan.peak_day)} / ${num(plan.current_plan.capacity_per_day)}`} />
            </div>
            <p className="fine mt-3">*2,200/day capacity is an assumption, not data.</p>
          </Section>
          <Section title="Anonymous reach" sub="Platform event counts, never people">
            <div className="grid grid-cols-2 gap-4">
              <Stat label="Impressions" value={num(f.anonymous.impressions)} />
              <Stat label="Clicks" value={num(f.anonymous.clicks)} />
              <Stat label="Landing sessions" value={num(f.anonymous.landing_sessions)} />
              <Stat label="CTR" value={pct(f.anonymous.ctr, 2)} />
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}

function Progress({ label, value, target, fmt, invert, hideTarget }: { label: string; value: number; target: number | null; fmt: (v: number) => string; invert?: boolean; hideTarget?: boolean }) {
  const p = target ? value / target : null;
  const warn = p !== null && (invert ? p > 1 : p < 0.9);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[13px]"><span className="text-[var(--ink-2)]">{label}</span><span className="tabular-nums text-[var(--muted)]"><b className="font-medium text-[var(--ink)]">{fmt(value)}</b>{target !== null && !hideTarget && <> / {fmt(target)}</>}</span></div>
      <div className={`meter ${warn ? "is-warn" : ""}`}><span style={{ width: `${Math.min(100, (p ?? 0) * 100)}%` }} /></div>
    </div>
  );
}
