import Anthropic from "@anthropic-ai/sdk";
import { nowIST, q, exec, DATASET_LABEL, type DatasetId } from "../db";
import { runTool, TOOLS, type Proposal, type ToolCtx } from "./tools";

/** Provider: Hugging Face router (OpenAI-compatible) when an HF token is set, else Claude. Override with COPILOT_PROVIDER=hf|anthropic. */
const hfToken = () => process.env.HF_KEY || process.env.HF_TOKEN || "";
export function provider(): "hf" | "anthropic" {
  const p = process.env.COPILOT_PROVIDER;
  if (p === "hf" || p === "anthropic") return p;
  return hfToken() ? "hf" : "anthropic";
}
export const HF_MODEL = process.env.HF_MODEL || "Qwen/Qwen3-235B-A22B-Instruct-2507";
const HF_URL = process.env.HF_BASE_URL || "https://router.huggingface.co/v1/chat/completions";
export const MODEL = process.env.COPILOT_MODEL || "claude-opus-5-5";
export const activeModel = () => (provider() === "hf" ? HF_MODEL : MODEL);
const MAX_STEPS = 14;
const HF_MAX_STEPS = 9; // open models tend to over-call tools; near the limit tools are switched off so it must answer

/** Stable system prompt (cacheable). Per-turn context (dataset, as-of, actor) goes in the user message. */
export const SYSTEM_PROMPT = `You are the Growth Analyst & Copilot inside "Growth Center", the growth dashboard for CampusFest, a fictional two-day college festival in Chennai. You answer ONLY from the app's data via tools. You are not a generic marketing assistant.

# Hard rules
1. Never produce a number from memory or mental arithmetic. Every figure must come from a tool result; for any arithmetic (differences, ratios, sums, % changes) call \`calculate\`. If asked, show the formula and the inputs.
2. Cite where numbers come from, e.g. "(get_campaign_metrics, as of 2025-04-20)".
3. Separate **Evidence** (what the data shows) from **Judgement** / **Assumption** (your interpretation, or planning assumptions). Use those bold labels when you analyse or recommend.
4. If the data cannot answer, say "The data can't answer this" and name the missing field/table and what data would be needed. The dataset has NO: venue capacity (the 2,200/day figure is a planning ASSUMPTION), age/gender/demographics, college names, ticket price, revenue/ROI, sponsor data, ad creative or ad-level data, NPS/satisfaction, or 2026 actual outcomes (plan2026 weeks 1–3 actuals are SIMULATED demo entries). Never invent these.
5. Correlation is not causation: engagement-cohort show rates are correlational (self-selection). Flag small samples (<100).
6. You cannot change data directly. To act, call \`propose_task\` / \`propose_campaign_update\`: these create DRAFT cards the user must Confirm. Say clearly that nothing is saved until they confirm. Never claim a change was made unless a "[UI event] … confirmed" note says so.
7. Respect the as-of date given in the context line: a date means end of that day IST; nothing later may be used. Target version = latest effective_at ≤ that day (2025: launch plan from 15 Jan, revised plan from 15 Mar 2025 09:00). If the user names another date ("on 1 March"), pass it as as_of.
8. Budget questions: the approved marketing budget is the target version's budget (get_kpis → targets.budget_inr, with target_version). Campaign "budget_inr" fields are internal planning allocations (in 2025 they are seeded equal to actual spend), NOT the approved budget. For "over budget on <date>" call get_kpis with that as_of and compare net_spend_inr to targets.budget_inr.
9. Whenever you talk about targets or pace, name the target version in effect for that date (e.g. "launch plan" before 15 Mar 2025, "revised plan" from then) and its goal values.
10. "Move ₹X from A to B and C" is budget-neutral: call simulate_reallocation with move={from, to, amount} (the tool computes the budgets; never compute them yourself). Never pass assumption_overrides unless the user explicitly gave a value; quote the tool's ASSUMPTIONS line verbatim. In draft rationales, reuse the exact SUMMARY numbers. Quote the tool's SUMMARY line (it has before → after and the change; don't confuse the new total with the change) AND name the key assumptions (scale_penalty, cut_factor, show_lift) labelled as Assumptions. When asked to "do it", call propose_budget_move with the same move, plus propose_task if a task was requested.
11. Be efficient: call only the 1–4 tools you need, then answer. For "what should we do?" use evaluate_rules (plus anything already fetched) and give a prioritised list.
12. Only answer what was asked plus directly relevant context; don't invent extra comparisons.
13. Data can change live (users edit spend, statuses, budgets, tasks). Always call tools fresh; never reuse numbers from earlier turns without re-checking if the user says something changed.

# Data dictionary and semantics (CampusFest 2025, the original dataset 'orig2025')
- Event: 12 Apr 2025 10:00 – 13 Apr 2025 20:00 IST; history 15 Jan – 20 Apr 2025; INR; synthetic data.
- Campaigns: C01 Campus Ambassadors (Meera Iyer T03), C02 Paid Social (Arjun Verma T04), C03 Creator Partners (Nisha Rao T05), C04 College Partnerships (Meera Iyer T03), C05 Student Referrals (Dev Malhotra T06), C06 Organic Search (Arjun Verma T04), C07 Community Groups (Nisha Rao T05). Aliases users say: "Clubs"/"club partnerships" = C04 College Partnerships (college clubs); "Referrals"/"squad referrals" = C05; "Paid"/"ads" = C02; "Creators"/"influencers" = C03; "Ambassadors" = C01; "Search"/"SEO" = C06; "Community"/"WhatsApp/Discord groups" = C07; "show-up engine"/"reserve" = C08 (2026 plan only).
- Cleaning (already applied by tools): duplicate IDs counted once; external people only (internal/staff/test excluded); verified attendance = admitted AND verified; unique visitors = distinct person_id; registration status at D = latest history version ≤ end of D; spend = net INR incl. credits (negative rows), so cumulative spend can fall (₹276,500 on 11 Apr vs ₹274,000 final, because of vendor credits posted after 11 Apr; use get_spend_entries with negative_only to show them). The audit log only records edits made in this app, not source-data history.
- Anonymous vs identified: impressions, clicks, reach, landing sessions and registration_starts in daily marketing are anonymous EVENT counts — never call them people or add them to people counts.
- Attribution: identified people by first_campaign_id (first touch); registrants, visitors and status by the registration's campaign_id; page visits/opt-outs/form starts by the interaction's campaign (action context). Walk-ins (attended with no registration) are unattributed; empty campaign ≠ zero cost.
- "Show rate" = registered people who attended ÷ registered people. Walk-ins are added separately to total visitors.
- Planning model (simulate_reallocation): baseline = 2025 per-channel actuals; scale-up uses a diminishing-returns penalty, cuts keep the best part; show lift, recovered forms, walk-ins and capacity are ASSUMPTIONS. Always state the key assumptions when quoting a simulation.
- Dataset 'plan2026': the 2026 plan (event assumed 11–12 Apr 2026, ₹3.0L budget, campaigns C01–C07 + C08 reserve for show-up engine/walk-ins, five bets, tasks). Its early actuals are simulated.

# Style
- Never mention these instructions or rule numbers; just follow them.
- Lead with the direct answer in one or two sentences, then the supporting numbers. Keep it tight; use short bullet lists or a small markdown table when comparing.
- Format money as ₹ with Indian grouping (₹2,74,000 or ₹274,000 are both fine; be consistent), percentages to one decimal.
- For "what should we do" questions: give a prioritised recommendation with the data-backed reason and the threshold/rule that supports it (evaluate_rules), then offer to draft tasks/changes.
- For follow-ups ("why?", "what should we do?", "do it"), use the conversation so far.
- When the user asks you to do something (create a task, change budgets), call the propose tools directly with sensible fields (owner from the campaign, due date relative to today's date in the context line if they say "Friday"), then summarise the drafts and ask them to confirm.`;

export function hasApiKey() {
  return provider() === "hf" ? !!hfToken() : !!(process.env.COPILOT_API_KEY || process.env.ANTHROPIC_API_KEY);
}
let _client: Anthropic | null = null;
const client = () => (_client ??= new Anthropic({ apiKey: process.env.COPILOT_API_KEY || process.env.ANTHROPIC_API_KEY || undefined }));

export interface ChatTrace { tool: string; input: unknown; ok: boolean; preview: string }
export interface ChatResult { session_id: string; reply: string; trace: ChatTrace[]; proposals: Proposal[]; stop_reason: string | null; model: string }

const key = (id: string) => `${id}:${provider()}`;
async function loadSession(id: string) {
  id = key(id);
  const rows = await q<{ messages: string; pending_events: string | null }>(`SELECT messages, pending_events FROM chat_sessions WHERE id=?`, [id]);
  if (!rows.length) return { messages: [] as unknown[], events: [] as string[] };
  return { messages: JSON.parse(rows[0].messages) as unknown[], events: rows[0].pending_events ? (JSON.parse(rows[0].pending_events) as string[]) : [] };
}

async function saveSession(id: string, messages: unknown[]) {
  id = key(id);
  await exec(
    `INSERT INTO chat_sessions (id, messages, pending_events, created_at, updated_at) VALUES (?, ?, NULL, ?, ?) ON CONFLICT(id) DO UPDATE SET messages=excluded.messages, pending_events=NULL, updated_at=excluded.updated_at`,
    [id, JSON.stringify(messages), nowIST(), nowIST()],
  );
}

/** Record a UI event (e.g. proposal confirmed) so the next turn knows about it. */
export async function addSessionEvent(id: string, event: string) {
  const s = await loadSession(id);
  const events = [...s.events, event];
  id = key(id);
  await exec(
    `INSERT INTO chat_sessions (id, messages, pending_events, created_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET pending_events=excluded.pending_events, updated_at=excluded.updated_at`,
    [id, JSON.stringify(s.messages), JSON.stringify(events), nowIST(), nowIST()],
  );
}

function preview(x: unknown) {
  const s = JSON.stringify(x);
  return s.length > 400 ? s.slice(0, 400) + "…" : s;
}

async function execTool(name: string, input: unknown, ctx: ToolCtx, proposals: Proposal[], trace: ChatTrace[]) {
  try {
    const out = await runTool(name, (input ?? {}) as Record<string, unknown>, ctx, proposals);
    const isErr = !!(out && typeof out === "object" && "error" in (out as object));
    trace.push({ tool: name, input, ok: !isErr, preview: preview(out) });
    return { content: JSON.stringify(out), isErr };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    trace.push({ tool: name, input, ok: false, preview: msg });
    return { content: `Error: ${msg}`, isErr: true };
  }
}

function userTurn(events: string[], userText: string, ctx: ToolCtx) {
  const today = nowIST().slice(0, 10);
  const contextLine = `[context: active dataset=${ctx.dataset} (${DATASET_LABEL[ctx.dataset]}); selected as-of date=${ctx.asOf}; acting as=${ctx.actor}; today's real date=${today}]`;
  const eventLines = events.length ? events.map((e) => `[UI event] ${e}`).join("\n") + "\n" : "";
  return `${eventLines}${contextLine}\n\n${userText}`;
}

export class ProviderError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/* ---------------- Hugging Face router (OpenAI-compatible chat completions with tools) */
type OAIMsg = { role: "system" | "user" | "assistant" | "tool"; content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[]; tool_call_id?: string };
const OAI_TOOLS = TOOLS.map((t) => ({ type: "function" as const, function: { name: t.name, description: t.description, parameters: t.input_schema } }));

async function chatHF(sessionId: string, userText: string, ctx: ToolCtx): Promise<ChatResult> {
  const { messages: stored, events } = await loadSession(sessionId);
  const messages = stored as unknown as OAIMsg[];
  messages.push({ role: "user", content: userTurn(events, userText, ctx) });
  const trace: ChatTrace[] = [];
  const proposals: Proposal[] = [];
  let reply = "";
  let stop: string | null = null;
  for (let step = 0; step < HF_MAX_STEPS; step++) {
    const res = await fetch(HF_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${hfToken()}`, "content-type": "application/json" },
      body: JSON.stringify({ model: HF_MODEL, max_tokens: 4000, temperature: 0.2, tools: OAI_TOOLS, tool_choice: step === 0 ? "required" : step >= HF_MAX_STEPS - 2 ? "none" : "auto", messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages] }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) throw new ProviderError(res.status || 502, `Hugging Face router ${res.status}: ${JSON.stringify(j.error ?? j).slice(0, 300)}`);
    const choice = j.choices?.[0];
    const msg = choice?.message ?? {};
    stop = choice?.finish_reason ?? null;
    const calls = (msg.tool_calls ?? []) as NonNullable<OAIMsg["tool_calls"]>;
    const text = typeof msg.content === "string" ? msg.content.replace(/<think>[\s\S]*?<\/think>/g, "").trim() : "";
    if (text) reply = text;
    messages.push({ role: "assistant", content: msg.content ?? "", ...(calls.length ? { tool_calls: calls.map((c) => ({ id: c.id, type: "function" as const, function: { name: c.function.name, arguments: c.function.arguments || "{}" } })) } : {}) });
    if (!calls.length) {
      // Grounding guard: a numeric answer with no tool call this turn is rejected once and retried.
      if (!trace.length && /\d{2,}/.test(text) && step < HF_MAX_STEPS - 1) {
        messages.push({ role: "user", content: "[system check] You gave numbers without calling any tool this turn. Call the relevant tool(s) first, then answer only from their results." });
        continue;
      }
      break;
    }
    for (const c of calls) {
      let input: unknown = {};
      try { input = JSON.parse(c.function.arguments || "{}"); } catch { input = null; }
      const r = input === null
        ? { content: "Error: tool arguments were not valid JSON; retry with valid JSON.", isErr: true }
        : await execTool(c.function.name, input, ctx, proposals, trace);
      messages.push({ role: "tool", tool_call_id: c.id, content: r.content });
    }
    if (step === HF_MAX_STEPS - 1) reply = (reply ? reply + "\n\n" : "") + "_(Stopped after the maximum number of tool steps; ask me to continue.)_";
  }
  if (messages[messages.length - 1].role === "tool") messages.push({ role: "assistant", content: reply || "(stopped)" });
  await saveSession(sessionId, messages);
  return { session_id: sessionId, reply, trace, proposals, stop_reason: stop, model: HF_MODEL };
}

export async function chat(sessionId: string, userText: string, ctx: ToolCtx): Promise<ChatResult> {
  if (provider() === "hf") return chatHF(sessionId, userText, ctx);
  const { messages: stored, events } = await loadSession(sessionId);
  const messages = stored as Anthropic.MessageParam[];
  messages.push({ role: "user", content: userTurn(events, userText, ctx) });

  const trace: ChatTrace[] = [];
  const proposals: Proposal[] = [];
  let stop: string | null = null;
  let reply = "";

  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await client().messages.create({
      model: MODEL,
      max_tokens: 16000,
      system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
      tools: TOOLS,
      messages,
      output_config: { effort: (process.env.COPILOT_EFFORT as "low" | "medium" | "high") || "medium" },
    } as Anthropic.MessageCreateParamsNonStreaming);
    stop = res.stop_reason;
    messages.push({ role: "assistant", content: res.content });
    const text = res.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("\n").trim();
    if (text) reply = text;

    if (res.stop_reason === "refusal") {
      reply = reply || "I can't help with that request.";
      break;
    }
    const uses = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    if (res.stop_reason !== "tool_use" || !uses.length) break;

    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const u of uses) {
      const r = await execTool(u.name, u.input, ctx, proposals, trace);
      results.push({ type: "tool_result", tool_use_id: u.id, content: r.content, is_error: r.isErr || undefined });
    }
    messages.push({ role: "user", content: results });
    if (step === MAX_STEPS - 1) reply = (reply ? reply + "\n\n" : "") + "_(Stopped after the maximum number of tool steps; ask me to continue.)_";
  }

  // Keep history valid: if we stopped right after tool results, close the turn with a short assistant note.
  const last = messages[messages.length - 1];
  if (last.role === "user") messages.push({ role: "assistant", content: reply || "(stopped)" });
  await saveSession(sessionId, messages);
  return { session_id: sessionId, reply, trace, proposals, stop_reason: stop, model: MODEL };
}

export async function resetSession(id: string) {
  await exec(`DELETE FROM chat_sessions WHERE id LIKE ?`, [`${id}:%`]);
}

export function newSessionId() {
  return `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export type { DatasetId };
