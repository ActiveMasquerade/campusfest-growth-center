"use client";
import { useMemo, useState } from "react";
import { useMutate } from "./client-api";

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
        <div className="ml-auto flex flex-wrap gap-2 text-sm">
          <select className="inp" value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}><option value="">All statuses</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
          <select className="inp" value={filter.owner} onChange={(e) => setFilter({ ...filter, owner: e.target.value })}><option value="">All owners</option>{Object.entries(owners).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select className="inp" value={filter.source} onChange={(e) => setFilter({ ...filter, source: e.target.value })}><option value="">Any source</option><option value="manual">manual</option><option value="ai">ai</option></select>
        </div>
      </div>
      <form className="mb-3 grid gap-2 rounded-lg bg-slate-50 p-3 text-sm md:grid-cols-7" onSubmit={async (e) => { e.preventDefault(); if (!draft.title.trim()) return; await run("createTask", draft).then(() => setDraft({ ...draft, title: "", description: "" })).catch(() => {}); }}>
        <input className="inp md:col-span-2" placeholder="New task title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        <select className="inp" value={draft.owner_id} onChange={(e) => setDraft({ ...draft, owner_id: e.target.value })}><option value="">Owner…</option>{Object.entries(owners).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <input className="inp" type="date" value={draft.due_date} onChange={(e) => setDraft({ ...draft, due_date: e.target.value })} />
        <select className="inp" value={draft.campaign_id} onChange={(e) => setDraft({ ...draft, campaign_id: e.target.value })}><option value="">Campaign…</option>{campaigns.map((c) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_id} {c.name}</option>)}</select>
        <select className="inp" value={draft.priority} onChange={(e) => setDraft({ ...draft, priority: e.target.value })}>{PRI.map((p) => <option key={p}>{p}</option>)}</select>
        <button className="btn" disabled={busy || !draft.title.trim()}>Add task</button>
      </form>
      {error && <p className="mb-2 text-sm text-red-700">{error}</p>}
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>#</th><th>Title</th><th>Owner</th><th>Due</th><th>Status</th><th>Priority</th><th>Campaign / bet</th><th>Source</th><th /></tr></thead>
          <tbody>{shown.map((t) => {
            const overdue = t.due_date && t.status !== "done" && t.due_date < today;
            return (
              <tr key={t.id} className={t.status === "done" ? "text-slate-400" : ""}>
                <td>{t.id}</td>
                <td className="min-w-[22rem] whitespace-normal"><EditableText value={t.title} onSave={(v) => upd(t.id, { title: v })} />{t.rationale && <div className="text-xs text-slate-500">{t.rationale}</div>}</td>
                <td><select className="inp" value={t.owner_id ?? ""} onChange={(e) => upd(t.id, { owner_id: e.target.value })}><option value="">—</option>{Object.entries(owners).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
                <td><input type="date" className={`inp ${overdue ? "border-red-400 text-red-700" : ""}`} value={t.due_date ?? ""} onChange={(e) => upd(t.id, { due_date: e.target.value })} /></td>
                <td><select className="inp" value={t.status} onChange={(e) => upd(t.id, { status: e.target.value })}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></td>
                <td><select className="inp" value={t.priority} onChange={(e) => upd(t.id, { priority: e.target.value })}>{PRI.map((s) => <option key={s}>{s}</option>)}</select></td>
                <td><select className="inp" value={t.campaign_id ?? ""} onChange={(e) => upd(t.id, { campaign_id: e.target.value })}><option value="">—</option>{campaigns.map((c) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_id}</option>)}</select>{t.bet_id && <span className="ml-1 text-xs text-slate-500">{bets.find((b) => b.bet_id === t.bet_id)?.name ?? t.bet_id}</span>}</td>
                <td>{t.source === "ai" ? <span className="tag bg-violet-50 text-violet-800 ring-1 ring-violet-300">ai</span> : "manual"}</td>
                <td><button className="text-xs text-red-700 hover:underline" onClick={() => confirm(`Delete task #${t.id}?`) && run("deleteTask", { id: t.id }).catch(() => {})}>delete</button></td>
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
  return <input className="w-full rounded border border-transparent px-1 py-0.5 hover:border-slate-300 focus:border-slate-400 focus:outline-none" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() && v !== value && onSave(v)} />;
}
