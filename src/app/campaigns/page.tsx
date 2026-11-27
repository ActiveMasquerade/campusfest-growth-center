import { pageCtx, type SP } from "@/lib/page";
import { evaluateRules, getCampaignMetrics } from "@/lib/metrics";
import { CampaignTable } from "@/components/CampaignTable";
import { Note, Section } from "@/components/ui";
import { FlagBadge } from "@/components/ui";

export default async function Campaigns({ searchParams }: { searchParams: SP }) {
  const { d, asOf, sp } = await pageCtx(searchParams);
  const from = typeof sp.from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : undefined;
  const cc = sp.cc;
  const sel = Array.isArray(cc) ? cc : typeof cc === "string" ? [cc] : undefined;
  const m = getCampaignMetrics(d, asOf, { from, campaignIds: sel });
  const flags = evaluateRules(d, asOf).results;
  const rows = m.campaigns.map((c) => { const fl = flags.find((x) => x.campaign_id === c.campaign_id)!; return { ...c, flag: fl.flag, reason: fl.reason }; });
  const keep = Object.entries(sp).filter(([k, v]) => !["from", "cc"].includes(k) && typeof v === "string") as [string, string][];
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Campaigns · as of {asOf}{from ? ` · activity from ${from}` : ""}</h1>
      <form className="card flex flex-wrap items-end gap-3 text-sm">
        {keep.map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <label className="text-slate-500">Window from (optional)<br /><input className="inp" type="date" name="from" defaultValue={from} min={d.event.history_start} max={asOf} /></label>
        <fieldset className="flex flex-wrap gap-2"><legend className="text-slate-500">Campaigns</legend>
          {d.campaigns.map((c) => <label key={c.campaign_id} className="flex items-center gap-1"><input type="checkbox" name="cc" value={c.campaign_id} defaultChecked={!sel || sel.includes(c.campaign_id)} />{c.campaign_id}</label>)}
        </fieldset>
        <button className="btn">Apply</button>
      </form>
      <Section title="Campaign KPIs" sub="Click a header to sort; click a campaign to drill down. Hover a health flag for the reason.">
        <CampaignTable rows={rows as never} unattributed={m.unattributed} />
        <p className="mt-2 text-xs text-slate-500">{m.attribution} Show rate and ₹/visitor appear once the event has started. ₹/reg 30d = spend in the last 30 days ÷ registrations in the last 30 days.</p>
      </Section>
      <Section title="Decision flags explained" sub="Most severe matching rule wins (Stop > Change > Scale > Watch). Thresholds are editable on Plan & allocate.">
        <table className="tbl"><tbody>
          {flags.map((r) => (
            <tr key={r.campaign_id}><td className="w-24"><FlagBadge flag={r.flag} /></td><td className="font-medium">{r.campaign_id} {r.name}</td>
              <td className="whitespace-normal text-sm">{r.matched_rules.length ? r.matched_rules.map((x) => <div key={x.rule_id}><b>{x.flag}</b> · {x.name}: {x.evidence} → <i>{x.action}</i> <span className="text-xs text-slate-500">({x.source})</span></div>) : <span className="text-slate-500">No rule triggered: keep monitoring.</span>}</td></tr>
          ))}
        </tbody></table>
      </Section>
      {d.dataset === "plan2026" && <Note tone="warn">2026 actuals are simulated weekly entries for demonstration; add real entries on the Execution page.</Note>}
    </div>
  );
}

