"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { OWNERS } from "@/lib/format";
import { CustomSelect } from "./CustomSelect";

interface Trace { tool: string; input: unknown; ok: boolean; preview: string }
interface Proposal { id: string; kind: "create_task" | "update_campaign"; summary: string; payload: Record<string, unknown>; rationale: string; before?: Record<string, unknown> }
interface Msg { role: "user" | "assistant" | "error"; text: string; trace?: Trace[]; proposals?: (Proposal & { state?: "pending" | "confirmed" | "cancelled"; error?: string })[] }

const SUGGEST = [
  "Which campaign is our biggest problem?",
  "Where is the biggest drop-off in the funnel?",
  "How were we tracking against target on 1 March?",
  "Did nurture emails help attendance?",
  "What if we move ₹30k from Paid Social to Referrals and Clubs?",
  "What's the age split of attendees?",
];

export function Copilot({ defaultAsOf }: { defaultAsOf: Record<string, string> }) {
  const sp = useSearchParams();
  const router = useRouter();
  const ds = sp.get("ds") === "plan2026" ? "plan2026" : "orig2025";
  const asOf = sp.get("asOf") ?? defaultAsOf[ds];
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [sid, setSid] = useState<string>("");
  const end = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    try {
      const s = localStorage.getItem("gc-copilot-sid");
      const m = localStorage.getItem("gc-copilot-msgs");
      const o = localStorage.getItem("gc-copilot-open");
      if (s) setSid(s);
      if (m) setMsgs(JSON.parse(m));
      if (o === "1") setOpen(true);
    } catch {}
  }, []);
  useEffect(() => { try { localStorage.setItem("gc-copilot-msgs", JSON.stringify(msgs.slice(-60))); } catch {} end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);
  useEffect(() => { try { localStorage.setItem("gc-copilot-open", open ? "1" : "0"); } catch {} }, [open]);
  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      const target = event.target;
      if (panel.current?.contains(target as Node)) return;
      if (target instanceof Element && target.closest(".custom-select-menu")) return;
      setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  async function send(text: string) {
    if (!text.trim() || busy) return;
    setMsgs((m) => [...m, { role: "user", text }]);
    setInput("");
    setBusy(true);
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ session_id: sid, message: text, dataset: ds, asOf }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Copilot error");
      if (j.session_id !== sid) { setSid(j.session_id); try { localStorage.setItem("gc-copilot-sid", j.session_id); } catch {} }
      setMsgs((m) => [...m, { role: "assistant", text: j.reply || "_(no text reply)_", trace: j.trace, proposals: (j.proposals ?? []).map((p: Proposal) => ({ ...p, state: "pending" })) }]);
    } catch (e) {
      setMsgs((m) => [...m, { role: "error", text: (e as Error).message }]);
    } finally { setBusy(false); }
  }

  async function decide(mi: number, pi: number, decision: "confirm" | "cancel", edited?: Proposal) {
    const p = edited ?? msgs[mi].proposals![pi];
    const r = await fetch("/api/chat/confirm", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ session_id: sid, dataset: ds, proposal: p, decision, edited: !!edited }) });
    const j = await r.json();
    setMsgs((m) => m.map((msg, i) => i !== mi ? msg : { ...msg, proposals: msg.proposals!.map((x, k) => k !== pi ? x : { ...p, state: r.ok ? (decision === "confirm" ? "confirmed" : "cancelled") : "pending", error: r.ok ? undefined : j.error }) }));
    if (r.ok && decision === "confirm") { router.refresh(); window.dispatchEvent(new Event("gc:data-changed")); }
  }

  async function newChat() {
    if (sid) await fetch("/api/chat/reset", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ session_id: sid }) });
    setSid(""); setMsgs([]);
    try { localStorage.removeItem("gc-copilot-sid"); } catch {}
  }

  if (!open) return (
    <button onClick={() => setOpen(true)} className="copilot-launcher" aria-label="Open Growth Copilot">
      <span className="copilot-launcher-mark" aria-hidden="true">✦</span>
      <span>Ask Growth Copilot</span>
      <svg aria-hidden="true" viewBox="0 0 20 20"><path d="M4 10h11m-4-4 4 4-4 4" /></svg>
    </button>
  );

  return (
    <aside ref={panel} className="copilot-panel">
      <div className="copilot-header">
        <div className="copilot-avatar" aria-hidden="true">✦</div>
        <div className="min-w-0">
          <div className="copilot-title">Growth Copilot</div>
          <div className="copilot-context">{ds === "orig2025" ? "2025 source data" : "2026 plan · simulated"} <span>·</span> as of {asOf}</div>
        </div>
        <button onClick={newChat} className="copilot-action copilot-new-chat ml-auto">New chat</button>
        <button onClick={() => setOpen(false)} className="copilot-close" aria-label="Close copilot">✕</button>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm">
        {!msgs.length && (
          <div className="copilot-empty">
            <p className="copilot-eyebrow">Growth analysis</p>
            <h2>What would you like to understand?</h2>
            <p className="copilot-intro">Ask about performance, diagnosis, or what to scale. Answers use the selected dataset and date; actions are only saved after you confirm them.</p>
            <div className="copilot-suggestions">
              <p>TRY ASKING</p>
              {SUGGEST.map((s) => <button key={s} onClick={() => send(s)} className="copilot-suggestion"><span>{s}</span><svg aria-hidden="true" viewBox="0 0 20 20"><path d="M4 10h11m-4-4 4 4-4 4" /></svg></button>)}
            </div>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={m.role === "user" ? "copilot-user-message" : m.role === "error" ? "copilot-error" : "copilot-assistant-message"}>
            {m.role === "assistant" ? (
              <div className="space-y-2">
                <div className="prose-chat"><ReactMarkdown remarkPlugins={[remarkGfm]}>{m.text}</ReactMarkdown></div>
                {!!m.trace?.length && (
                  <details className="copilot-trace">
                    <summary className="cursor-pointer">Data used: {m.trace.map((t) => t.tool).join(", ")}</summary>
                    <ul className="mt-1 space-y-1">
                      {m.trace.map((t, k) => <li key={k} className="break-all"><span className={t.ok ? "font-medium text-slate-800" : "font-medium text-red-700"}>{t.tool}</span> {JSON.stringify(t.input)}<div className="text-slate-500">→ {t.preview}</div></li>)}
                    </ul>
                  </details>
                )}
                {m.proposals?.map((p, k) => <ProposalCard key={p.id} p={p} onDecide={(d, ed) => decide(i, k, d, ed)} />)}
              </div>
            ) : m.text}
          </div>
        ))}
        {busy && <div className="animate-pulse text-slate-500">Analysing with tools…</div>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="copilot-composer">
        <div className="flex gap-2">
          <textarea value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }} rows={2} placeholder="Ask about growth performance…" className="copilot-input" />
          <button disabled={busy || !input.trim()} className="copilot-send">Send <span aria-hidden="true">↑</span></button>
        </div>
      </form>
    </aside>
  );
}

function ProposalCard({ p, onDecide }: { p: Proposal & { state?: string; error?: string }; onDecide: (d: "confirm" | "cancel", edited?: Proposal) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, unknown>>(p.kind === "create_task" ? { ...p.payload } : { ...(p.payload.patch as Record<string, unknown>) });
  const [busy, setBusy] = useState(false);
  const done = p.state === "confirmed" || p.state === "cancelled";
  const build = (): Proposal => p.kind === "create_task" ? { ...p, payload: draft } : { ...p, payload: { ...p.payload, patch: draft } };
  const field = (k: string, label: string, type = "text") => (
    <label key={k} className="block text-xs text-slate-500">{label}
      {k === "owner_id" ? (
        <CustomSelect ariaLabel="Task owner" className="mt-0.5 w-full" value={String(draft[k] ?? "")} onChange={(owner_id) => setDraft({ ...draft, [k]: owner_id })} options={[{ value: "", label: "—" }, ...Object.entries(OWNERS).map(([value, label]) => ({ value, label }))]} />
      ) : (
        <input type={type} value={String(draft[k] ?? "")} onChange={(e) => setDraft({ ...draft, [k]: type === "number" ? Number(e.target.value) : e.target.value })} className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-sm text-slate-900" />
      )}
    </label>
  );
  return (
    <div className={`rounded-lg border px-3 py-2 ${p.state === "confirmed" ? "border-emerald-300 bg-emerald-50" : p.state === "cancelled" ? "border-slate-200 bg-slate-50 opacity-70" : "border-amber-300 bg-amber-50"}`}>
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{p.state === "confirmed" ? "✓ Confirmed & saved" : p.state === "cancelled" ? "Cancelled — nothing saved" : "Draft — needs your confirmation"}</div>
      <div className="mt-0.5 font-medium text-slate-900">{p.summary}</div>
      {p.rationale && <div className="mt-1 text-xs text-slate-600">Why: {p.rationale}</div>}
      {editing && !done && (
        <div className="mt-2 grid grid-cols-2 gap-2">
          {p.kind === "create_task"
            ? [field("title", "Title"), field("owner_id", "Owner"), field("due_date", "Due", "date"), field("priority", "Priority"), field("campaign_id", "Campaign")]
            : Object.keys(draft).map((k) => field(k, k, k === "budget" ? "number" : "text"))}
        </div>
      )}
      {p.error && <div className="mt-1 text-xs text-red-700">{p.error}</div>}
      {!done && (
        <div className="mt-2 flex gap-2">
          <button disabled={busy} onClick={async () => { setBusy(true); await onDecide("confirm", editing ? build() : undefined); setBusy(false); }} className="rounded-md bg-emerald-700 px-3 py-1 text-xs font-medium text-white disabled:opacity-50">Confirm</button>
          <button onClick={() => setEditing(!editing)} className="rounded-md border border-slate-300 bg-white px-3 py-1 text-xs">{editing ? "Hide edit" : "Edit"}</button>
          <button disabled={busy} onClick={() => onDecide("cancel")} className="rounded-md border border-slate-300 bg-white px-3 py-1 text-xs">Cancel</button>
        </div>
      )}
    </div>
  );
}
