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

  const ownerOpts = Object.entries(owners).map(([value, label]) => ({ value, label }));
  return (
    <section className="card">
      <div className="section-head">
        <div><h2 className="h2">Tasks &amp; action items</h2><p className="muted">{counts}. Due dates in red are overdue as of {asOf}. Tasks tagged <span className="tag tag-accent">ai</span> were created only after a user confirmed a copilot draft.</p></div>
        <div className="flex flex-wrap gap-2">
          <CustomSelect ariaLabel="Filter by status" className="w-36" value={filter.status} onChange={(value) => setFilter({ ...filter, status: value })} options={[{ value: "", label: "All statuses" }, ...STATUSES.map((s) => ({ value: s, label: s.replace("_", " ") }))]} />
          <CustomSelect ariaLabel="Filter by owner" className="w-36" value={filter.owner} onChange={(value) => setFilter({ ...filter, owner: value })} options={[{ value: "", label: "All owners" }, ...ownerOpts]} />
          <CustomSelect ariaLabel="Filter by source" className="w-32" value={filter.source} onChange={(value) => setFilter({ ...filter, source: value })} options={[{ value: "", label: "Any source" }, { value: "manual", label: "Manual" }, { value: "ai", label: "AI" }]} />
        </div>
      </div>
      <form className="subpanel form-grid mb-4 md:grid-cols-[2fr_1fr_1fr_1.3fr_0.8fr_auto]" onSubmit={async (e) => { e.preventDefault(); if (!draft.title.trim()) return; await run("createTask", draft).then(() => setDraft({ ...draft, title: "", description: "" })).catch(() => {}); }}>
        <label className="field">New task<input className="inp" placeholder="What needs to happen?" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
        <label className="field">Owner<CustomSelect ariaLabel="New task owner" value={draft.owner_id} onChange={(owner_id) => setDraft({ ...draft, owner_id })} options={[{ value: "", label: "Unassigned" }, ...ownerOpts]} /></label>
        <label className="field">Due<input className="inp" type="date" value={draft.due_date} onChange={(e) => setDraft({ ...draft, due_date: e.target.value })} /></label>
        <label className="field">Campaign<CustomSelect ariaLabel="New task campaign" value={draft.campaign_id} onChange={(campaign_id) => setDraft({ ...draft, campaign_id })} options={[{ value: "", label: "None" }, ...campaigns.map((c) => ({ value: c.campaign_id, label: `${c.campaign_id} ${c.name}` }))]} /></label>
        <label className="field">Priority<CustomSelect ariaLabel="New task priority" value={draft.priority} onChange={(priority) => setDraft({ ...draft, priority })} options={PRI.map((p) => ({ value: p, label: p }))} /></label>
        <button className="btn" disabled={busy || !draft.title.trim()}>Add task</button>
      </form>
      {error && <p className="mb-2 text-sm text-red-700">{error}</p>}
      <div className="tbl-scroll">
        <table className="tbl tbl-fixed tbl-edit min-w-[1040px]">
          <colgroup><col style={{ width: 40 }} /><col /><col style={{ width: 136 }} /><col style={{ width: 142 }} /><col style={{ width: 126 }} /><col style={{ width: 108 }} /><col style={{ width: 96 }} /><col style={{ width: 74 }} /><col style={{ width: 76 }} /></colgroup>
          <thead><tr><th className="num">#</th><th>Task</th><th>Owner</th><th>Due</th><th>Status</th><th>Priority</th><th>Campaign</th><th>Source</th><th className="actions" /></tr></thead>
          <tbody>{shown.map((t) => {
            const overdue = t.due_date && t.status !== "done" && t.due_date < today;
            const bet = t.bet_id ? bets.find((b) => b.bet_id === t.bet_id)?.name ?? t.bet_id : null;
            return (
              <tr key={t.id} className={t.status === "done" ? "dim" : ""}>
                <td className="num">{t.id}</td>
                <td><EditableText value={t.title} onSave={(v) => upd(t.id, { title: v })} />{(t.rationale || bet) && <span className="cell-sub truncate" title={[bet, t.rationale].filter(Boolean).join(" · ")}>{[bet, t.rationale].filter(Boolean).join(" · ")}</span>}</td>
                <td><CustomSelect ariaLabel={`Owner for task ${t.id}`} className="w-full ctl-sm" value={t.owner_id ?? ""} onChange={(owner_id) => upd(t.id, { owner_id })} options={[{ value: "", label: "Unassigned" }, ...ownerOpts]} /></td>
                <td><input type="date" className={`inp ctl-sm w-full ${overdue ? "is-error" : ""}`} value={t.due_date ?? ""} onChange={(e) => upd(t.id, { due_date: e.target.value })} /></td>
                <td><CustomSelect ariaLabel={`Status for task ${t.id}`} className="w-full ctl-sm" value={t.status} onChange={(status) => upd(t.id, { status })} options={STATUSES.map((s) => ({ value: s, label: s.replace("_", " ") }))} /></td>
                <td><CustomSelect ariaLabel={`Priority for task ${t.id}`} className="w-full ctl-sm" value={t.priority} onChange={(priority) => upd(t.id, { priority })} options={PRI.map((s) => ({ value: s, label: s }))} /></td>
                <td><CustomSelect ariaLabel={`Campaign for task ${t.id}`} className="w-full ctl-sm" value={t.campaign_id ?? ""} onChange={(campaign_id) => upd(t.id, { campaign_id })} options={[{ value: "", label: "None" }, ...campaigns.map((c) => ({ value: c.campaign_id, label: c.campaign_id }))]} /></td>
                <td><span className={`tag ${t.source === "ai" ? "tag-accent" : "tag-neutral"}`}>{t.source}</span></td>
                <td className="actions"><button className="btn-danger btn-sm" onClick={() => confirm(`Delete task #${t.id}?`) && run("deleteTask", { id: t.id }).catch(() => {})}>Delete</button></td>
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
  return <input className="inp ctl-sm w-full inp-inline" title={value} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() && v !== value && onSave(v)} />;
}
