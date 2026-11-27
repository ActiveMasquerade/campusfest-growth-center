import Link from "next/link";
import { notFound } from "next/navigation";
import { pageCtx, type SP } from "@/lib/page";
import { evaluateRules, getCampaignMetrics, getFunnel, getSeries } from "@/lib/metrics";
import { listTasks } from "@/lib/repo";
import { inr, num, pct, OWNERS } from "@/lib/format";
import { FlagBadge, KpiCard, Section } from "@/components/ui";
import { Bars, HBar } from "@/components/charts";
import { CampaignQuickEdit } from "@/components/CampaignQuickEdit";

export default async function CampaignDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const { ds, d, asOf, sp } = await pageCtx(searchParams);
  const camp = d.campaigns.find((c) => c.campaign_id === id);
  if (!camp) notFound();
  const m = getCampaignMetrics(d, asOf, { campaignIds: [id] }).campaigns[0];
  const flag = evaluateRules(d, asOf).results.find((r) => r.campaign_id === id)!;
  const weekly = getSeries(d, asOf, "week", id);
  const monthly = getSeries(d, asOf, "month", id);
  const f = getFunnel(d, asOf, id);
  const tasks = await listTasks(ds, { campaign_id: id });
  const qs = new URLSearchParams(sp as Record<string, string>).toString();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/campaigns?${qs}`} className="text-sm text-blue-700 hover:underline">← Campaigns</Link>
        <h1 className="text-xl font-semibold">{camp.campaign_id} {camp.name}</h1>
        <FlagBadge flag={flag.flag} />
        <span className="muted">{camp.channel} · owner {camp.owner_name} · status {camp.status} · as of {asOf}</span>
      </div>
      <p className="text-sm text-slate-600"><b>Health:</b> {flag.reason}. <i>{flag.recommended_action}</i></p>
      <CampaignQuickEdit campaign={{ campaign_id: camp.campaign_id, budget: camp.budget, status: camp.status, owner_id: camp.owner_id }} owners={Object.keys(d.owners).length ? d.owners : OWNERS} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard label="Net spend" value={inr(m.spend_inr)} sub={`budget ${inr(m.budget_inr)} (${pct(m.budget_used)})`} />
        <KpiCard label="Registrants" value={num(m.registrants)} sub={`identified (first touch) ${num(m.identified)} · confirm ${pct(m.confirm_rate)}`} />
        <KpiCard label="Visitors (registered)" value={num(m.visitors)} sub={`show rate ${pct(m.show_rate)}`} />
        <KpiCard label="₹/reg · ₹/visitor" value={`${inr(m.cost_per_reg)} · ${inr(m.cost_per_visitor)}`} sub={`last 30d ₹/reg ${inr(m.cost_per_reg_30d)}`} />
        <KpiCard label="Opt-out rate" value={pct(m.opt_out_rate)} sub={`${num(m.opt_outs)} opt-outs / ${num(m.page_visits)} page visits`} />
        <KpiCard label="Form completion" value={pct(m.form_completion)} sub={`${num(m.form_completed)} of ${num(m.identified_form_starters)} identified starters`} />
        <KpiCard label="CTR" value={pct(m.ctr, 2)} sub={`${num(m.clicks)} clicks / ${num(m.impressions)} impressions (anonymous)`} />
        <KpiCard label="Share of spend vs visitors" value={`${pct(m.share_of_spend)} vs ${pct(m.share_of_registered_visitors)}`} sub="share of all campaign spend vs share of registered visitors" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Section title="Weekly net spend (₹)"><Bars data={weekly} xKey="period" yKey="spend" label="Spend" money /></Section>
        <Section title="Weekly new registrations"><Bars data={weekly} xKey="period" yKey="registrations" label="Registrations" /></Section>
        <Section title="Monthly ₹ per registration" sub="spend in month ÷ registrations in month"><Bars data={monthly.filter((x) => x.cost_per_reg !== null)} xKey="period" yKey="cost_per_reg" label="₹/reg" money highlight={{ key: "cost_per_reg", op: ">", value: 200 }} /></Section>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Campaign funnel (people)">
          <HBar data={f.identified_stages.map((s) => ({ label: s.label, value: s.value }))} height={200} />
          <p className="mt-1 text-xs text-slate-500">Identified by first-touch campaign; registered/confirmed/attended by registration campaign; form starters by interaction campaign.</p>
        </Section>
        <Section title="Registration status mix">
          <table className="tbl"><tbody>{Object.entries(m.status_breakdown).map(([k, v]) => <tr key={k}><td className="capitalize">{k}</td><td className="num">{num(v)}</td><td className="num">{pct(m.registrants ? v / m.registrants : null)}</td></tr>)}</tbody></table>
          <h3 className="mt-4 text-sm font-semibold">Rules matched</h3>
          {flag.matched_rules.length ? <ul className="list-disc pl-5 text-sm">{flag.matched_rules.map((r) => <li key={r.rule_id}><b>{r.flag}</b> {r.name}: {r.evidence}</li>)}</ul> : <p className="muted">None.</p>}
        </Section>
      </div>
      <Section title="Tasks for this campaign" right={<Link className="btn-ghost" href={`/execution?${qs}`}>Manage tasks →</Link>}>
        {tasks.length ? <table className="tbl"><thead><tr><th>Title</th><th>Owner</th><th>Due</th><th>Status</th><th>Source</th></tr></thead><tbody>{tasks.map((t) => <tr key={t.id}><td className="whitespace-normal">{t.title}</td><td>{d.owners[t.owner_id ?? ""] ?? "—"}</td><td>{t.due_date ?? "—"}</td><td>{t.status}</td><td>{t.source}</td></tr>)}</tbody></table> : <p className="muted">No tasks yet.</p>}
      </Section>
    </div>
  );
}
