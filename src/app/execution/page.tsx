import { pageCtx, type SP } from "@/lib/page";
import { listAudit, listManualEntries, listSpendRows, listTasks } from "@/lib/repo";
import { TaskManager } from "@/components/TaskManager";
import { CampaignManager } from "@/components/CampaignManager";
import { DataEntry } from "@/components/DataEntry";
import { PageHeader, Section } from "@/components/ui";

export const metadata = { title: "Execute" };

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
    <div className="space-y-5">
      <PageHeader
        eyebrow={`Execute · ${ds === "plan2026" ? "2026 plan · simulated demo" : "2025 source data"}`}
        title="Tasks, campaigns & data"
        sub="Every change is saved to the database, written to the audit log and reflected in all analytics and copilot answers."
      />
      <TaskManager key={`t-${d.version}`} asOf={asOf} tasks={tasks as never} owners={d.owners} campaigns={campaigns} bets={d.bets.map((b) => ({ bet_id: b.bet_id, name: b.name }))} />
      <CampaignManager key={`c-${d.version}`} campaigns={campaigns} owners={d.owners} canDelete={ds === "plan2026"} />
      <DataEntry key={`e-${d.version}`} dataset={ds} campaigns={campaigns} spend={spend as never} manual={manual as never} spendc={spendc ?? ""} />
      <Section title="Audit log" sub="Every change: who, what, before → after, when (IST), and whether it came from the UI or a confirmed copilot proposal.">
        <div className="tbl-scroll-y">
          <table className="tbl">
            <thead><tr><th>When (IST)</th><th>Who</th><th>Via</th><th>Entity</th><th>Action</th><th>Before</th><th>After</th></tr></thead>
            <tbody>{audit.map((a) => (
              <tr key={String(a.id)}>
                <td className="nowrap">{String(a.at).replace("T", " ")}</td><td className="nowrap">{String(a.actor)}</td>
                <td>{a.via === "copilot" ? <span className="tag tag-accent">copilot</span> : <span className="tag tag-neutral">{String(a.via ?? "ui")}</span>}</td>
                <td className="nowrap">{String(a.entity)} {String(a.entity_id)}</td><td>{String(a.action)}</td>
                <td className="wrap max-w-xs break-all fine">{a.before ? String(a.before).slice(0, 240) : "—"}</td>
                <td className="wrap max-w-xs break-all text-xs">{a.after ? String(a.after).slice(0, 240) : "—"}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}
