import { pageCtx, type SP } from "@/lib/page";
import { evaluateRules, getCampaignMetrics } from "@/lib/metrics";
import { CampaignTable } from "@/components/CampaignTable";
import Link from "next/link";
import { FlagBadge, Note, PageHeader, Section } from "@/components/ui";

export const metadata = { title: "Campaigns" };

export default async function Campaigns({ searchParams }: { searchParams: SP }) {
  const { d, asOf, sp } = await pageCtx(searchParams);
  const from = typeof sp.from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : undefined;
  const cc = sp.cc;
  const sel = Array.isArray(cc) ? cc : typeof cc === "string" ? [cc] : undefined;
  const m = getCampaignMetrics(d, asOf, { from, campaignIds: sel });
  const flags = evaluateRules(d, asOf).results;
  const rows = m.campaigns.map((c) => { const fl = flags.find((x) => x.campaign_id === c.campaign_id)!; return { ...c, flag: fl.flag, reason: fl.reason }; });
  const keep = Object.entries(sp).filter(([k, v]) => !["from", "cc"].includes(k) && typeof v === "string") as [string, string][];
  const qs = new URLSearchParams(keep).toString();
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={`Campaigns · ${d.dataset === "plan2026" ? "2026 plan · simulated demo" : "2025 source data"}`}
        title="Campaign performance"
        sub={<>As of {asOf} (end of day IST){from ? ` · activity from ${from}` : ""} · {m.campaigns.length} of {d.campaigns.length} campaigns</>}
        actions={<Link className="btn-secondary" href={`/execution?${qs}`}>Edit campaigns</Link>}
      />
      {d.dataset === "plan2026" && <Note tone="warn">2026 actuals are simulated weekly entries for demonstration; add real entries on the Execute page.</Note>}
      <form className="card form-row">
        {keep.map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <label className="field">Window from (optional)<input className="inp" type="date" name="from" defaultValue={from} min={d.event.history_start} max={asOf} /></label>
        <fieldset className="field"><legend className="mb-1">Campaigns</legend>
          <div className="flex flex-wrap gap-1.5">{d.campaigns.map((c) => <label key={c.campaign_id} className="check-chip" title={c.name}><input type="checkbox" name="cc" value={c.campaign_id} defaultChecked={!sel || sel.includes(c.campaign_id)} />{c.campaign_id}</label>)}</div>
        </fieldset>
        <button className="btn">Apply</button>
        {(from || sel) && <Link className="btn-secondary" href={`/campaigns?${qs}`}>Clear</Link>}
      </form>
      <Section title="Campaign KPIs" sub="Click a column to sort, a campaign to drill down. Hover a flag for its reason.">
        <CampaignTable rows={rows as never} unattributed={m.unattributed} />
        <p className="fine mt-3">{m.attribution} Show rate and ₹/visitor appear once the event has started. ₹/reg 30d = spend ÷ registrations over the last 30 days.</p>
      </Section>
      <Section title="Decision flags explained" sub="Most severe matching rule wins (Stop > Change > Scale > Watch). Thresholds are editable on the Plan page.">
        <table className="tbl">
          <thead><tr><th>Flag</th><th>Campaign</th><th>Rules matched → action</th></tr></thead>
          <tbody>
          {flags.map((r) => (
            <tr key={r.campaign_id}><td className="w-24"><FlagBadge flag={r.flag} /></td><td className="nowrap font-medium">{r.campaign_id} {r.name}</td>
              <td className="wrap">{r.matched_rules.length ? r.matched_rules.map((x) => <div key={x.rule_id} className="py-0.5"><b>{x.flag}</b> · {x.name}: {x.evidence} → <i>{x.action}</i> <span className="fine">({x.source})</span></div>) : <span className="text-slate-500">No rule triggered: keep monitoring.</span>}</td></tr>
          ))}
          </tbody>
        </table>
      </Section>
    </div>
  );
}
