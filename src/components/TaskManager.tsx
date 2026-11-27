"use client";
import { useMemo, useState } from "react";
import { useMutate } from "./client-api";
import { CustomSelect } from "./CustomSelect";

type Task = { id: number; title: string; description: string | null; campaign_id: string | null; bet_id: string | null; owner_id: string | null; due_date: string | null; status: string; priority: string; source: string; rationale: string | null; updated_at: string };
const STATUSES = ["todo", "in_progress", "blocked", "done"];
const PRI = ["low", "medium", "high"];

export function TaskManager({ tasks, owners, campaigns, bets, asOf }: { asOf: string; tasks: Task[]; owners: Record<string, string>; campaigns: { campaign_id: string; name: string }[]; bets: { bet_id: string; name: string }[] }) {
  const { run, busy, error } = useMutate();
  const [filter, setFilter] = useState({ status: "", owner: "", source: "" });
  const [draft, setDraft] = useState({ title: "", owner_id: "", due_date: "", campaign_id: "", bet_id: "", priority: "medium", description: "" });
  const shown = useMemo(() => tasks.filter((t) => (!filter.status || t.status === filter.status) && (!filter.owner || t.owner_id === filter.owner) && (!filter.source || t.source === filter.source)), [tasks, filter]);
  const today = asOf; // overdue is judged against the selected as-of date
  const upd = (id: number, patch: Record<string, unknown>) => run("updateTask", { id, patch }).catch(() => {});
  const counts = STATUSES.map((s) => `${s.replace("_", " ")} ${tasks.filter((t) => t.status === s).length}`).join(" · ");

  return (
    <section className="card">
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <div><h2 className="h2">Tasks &amp; action items</h2><p className="muted">{counts} · overdue (red) = past due as of {asOf} · AI-sourced tasks were created only after a user confirmed a copilot draft.</p></div>
        <div className="task-filters ml-auto flex flex-wrap gap-2 text-sm">
          <CustomSelect ariaLabel="Filter by status" className="task-filter-status" value={filter.status} onChange={(value) => setFilter({ ...filter, status: value })} options={[{ value: "", label: "All statuses" }, ...STATUSES.map((s) => ({ value: s, label: s.replace("_", " ") }))]} />
          <CustomSelect ariaLabel="Filter by owner" className="task-filter-owner" value={filter.owner} onChange={(value) => setFilter({ ...filter, owner: value })} options={[{ value: "", label: "All owners" }, ...Object.entries(owners).map(([value, label]) => ({ value, label }))]} />
          <CustomSelect ariaLabel="Filter by source" className="task-filter-source" value={filter.source} onChange={(value) => setFilter({ ...filter, source: value })} options={[{ value: "", label: "Any source" }, { value: "manual", label: "Manual" }, { value: "ai", label: "AI" }]} />
        </div>
      </div>
      <form className="mb-3 grid gap-2 rounded-lg bg-slate-50 p-3 text-sm md:grid-cols-7" onSubmit={async (e) => { e.preventDefault(); if (!draft.title.trim()) return; await run("createTask", draft).then(() => setDraft({ ...draft, title: "", description: "" })).catch(() => {}); }}>
        <input className="inp md:col-span-2" placeholder="New task title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        <CustomSelect ariaLabel="New task owner" value={draft.owner_id} onChange={(owner_id) => setDraft({ ...draft, owner_id })} options={[{ value: "", label: "Owner…" }, ...Object.entries(owners).map(([value, label]) => ({ value, label }))]} />
        <input className="inp" type="date" value={draft.due_date} onChange={(e) => setDraft({ ...draft, due_date: e.target.value })} />
        <CustomSelect ariaLabel="New task campaign" value={draft.campaign_id} onChange={(campaign_id) => setDraft({ ...draft, campaign_id })} options={[{ value: "", label: "Campaign…" }, ...campaigns.map((c) => ({ value: c.campaign_id, label: `${c.campaign_id} ${c.name}` }))]} />
        <CustomSelect ariaLabel="New task priority" value={draft.priority} onChange={(priority) => setDraft({ ...draft, priority })} options={PRI.map((p) => ({ value: p, label: p }))} />
        <button className="btn" disabled={busy || !draft.title.trim()}>Add task</button>
      </form>
      {error && <p className="mb-2 text-sm text-red-700">{error}</p>}
      <div className="overflow-x-auto">
        <table className="tbl task-table">
          <colgroup><col style={{ width: "3%" }} /><col style={{ width: "27%" }} /><col style={{ width: "12%" }} /><col style={{ width: "11%" }} /><col style={{ width: "11%" }} /><col style={{ width: "8%" }} /><col style={{ width: "14%" }} /><col style={{ width: "7%" }} /><col style={{ width: "7%" }} /></colgroup>
          <thead><tr><th>#</th><th>Task</th><th>Owner</th><th>Due</th><th>Status</th><th>Priority</th><th>Campaign / bet</th><th>Source</th><th /></tr></thead>
          <tbody>{shown.map((t) => {
            const overdue = t.due_date && t.status !== "done" && t.due_date < today;
            return (
              <tr key={t.id} className={t.status === "done" ? "text-slate-400" : ""}>
                <td className="task-id">{t.id}</td>
                <td className="task-title-cell"><EditableText value={t.title} onSave={(v) => upd(t.id, { title: v })} />{t.rationale && <div className="task-rationale">{t.rationale}</div>}</td>
                <td><CustomSelect ariaLabel={`Owner for task ${t.id}`} className="task-control" value={t.owner_id ?? ""} onChange={(owner_id) => upd(t.id, { owner_id })} options={[{ value: "", label: "—" }, ...Object.entries(owners).map(([value, label]) => ({ value, label }))]} /></td>
                <td><input type="date" className={`inp task-control ${overdue ? "border-red-400 text-red-700" : ""}`} value={t.due_date ?? ""} onChange={(e) => upd(t.id, { due_date: e.target.value })} /></td>
                <td><CustomSelect ariaLabel={`Status for task ${t.id}`} className="task-control" value={t.status} onChange={(status) => upd(t.id, { status })} options={STATUSES.map((s) => ({ value: s, label: s.replace("_", " ") }))} /></td>
                <td><CustomSelect ariaLabel={`Priority for task ${t.id}`} className="task-control" value={t.priority} onChange={(priority) => upd(t.id, { priority })} options={PRI.map((s) => ({ value: s, label: s }))} /></td>
                <td><div className="task-campaign-cell"><CustomSelect ariaLabel={`Campaign for task ${t.id}`} className="task-control" value={t.campaign_id ?? ""} onChange={(campaign_id) => upd(t.id, { campaign_id })} options={[{ value: "", label: "—" }, ...campaigns.map((c) => ({ value: c.campaign_id, label: c.campaign_id }))]} />{t.bet_id && <span className="task-bet-label" title={bets.find((b) => b.bet_id === t.bet_id)?.name ?? t.bet_id}>{bets.find((b) => b.bet_id === t.bet_id)?.name ?? t.bet_id}</span>}</div></td>
                <td className="task-source">{t.source === "ai" ? <span className="tag bg-violet-50 text-violet-800 ring-1 ring-violet-300">ai</span> : "manual"}</td>
                <td><button className="task-delete" onClick={() => confirm(`Delete task #${t.id}?`) && run("deleteTask", { id: t.id }).catch(() => {})}>Delete</button></td>
              </tr>
            );
          })}</tbody>
        </table>
        {!shown.length && <p className="muted py-3">No tasks match.</p>}
      </div>
    </section>
  );
}

function EditableText({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  return <input className="task-title-input" title={value} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() && v !== value && onSave(v)} />;
}
