import { pageCtx, type SP } from "@/lib/page";
import { listAudit, listManualEntries, listSpendRows, listTasks } from "@/lib/repo";
import { TaskManager } from "@/components/TaskManager";
import { CampaignManager } from "@/components/CampaignManager";
import { DataEntry } from "@/components/DataEntry";
import { Section } from "@/components/ui";

export default async function Execution({ searchParams }: { searchParams: SP }) {
  const { ds, d, sp, asOf } = await pageCtx(searchParams);
  const spendc = typeof sp.spendc === "string" ? sp.spendc : undefined;
  const [tasks, audit, spend, manual] = await Promise.all([
    listTasks(ds),
    listAudit(ds, 150),
    listSpendRows(ds, spendc ? { campaign_id: spendc, limit: 120 } : { limit: 40 }),
    listManualEntries(ds),
  ]);
  const campaigns = d.campaigns.map((c) => ({ campaign_id: c.campaign_id, name: c.name, channel: c.channel, owner_id: c.owner_id, budget: c.budget, status: c.status, planned_start: c.planned_start?.slice(0, 10) ?? "", planned_end: c.planned_end?.slice(0, 10) ?? "", objective: c.objective }));
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Execution · {ds === "plan2026" ? "2026 plan" : "2025 original data"}</h1>
      <TaskManager key={`t-${d.version}`} asOf={asOf} tasks={tasks as never} owners={d.owners} campaigns={campaigns} bets={d.bets.map((b) => ({ bet_id: b.bet_id, name: b.name }))} />
      <CampaignManager key={`c-${d.version}`} campaigns={campaigns} owners={d.owners} canDelete={ds === "plan2026"} />
      <DataEntry key={`e-${d.version}`} dataset={ds} campaigns={campaigns} spend={spend as never} manual={manual as never} spendc={spendc ?? ""} />
      <Section title="Audit log" sub="Every change: who, what, before → after, when (IST), and whether it came from the UI or a confirmed copilot proposal.">
        <div className="max-h-[420px] overflow-auto">
          <table className="tbl">
            <thead><tr><th>When</th><th>Who</th><th>Via</th><th>Entity</th><th>Action</th><th>Before</th><th>After</th></tr></thead>
            <tbody>{audit.map((a) => (
              <tr key={String(a.id)} className="align-top">
                <td>{String(a.at).replace("T", " ")}</td><td>{String(a.actor)}</td><td>{a.via === "copilot" ? <span className="tag bg-violet-50 text-violet-800 ring-1 ring-violet-300">copilot</span> : String(a.via ?? "")}</td>
                <td>{String(a.entity)} {String(a.entity_id)}</td><td>{String(a.action)}</td>
                <td className="max-w-xs whitespace-normal break-all text-xs text-slate-500">{a.before ? String(a.before).slice(0, 240) : "—"}</td>
                <td className="max-w-xs whitespace-normal break-all text-xs">{a.after ? String(a.after).slice(0, 240) : "—"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}
