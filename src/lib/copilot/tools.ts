import type Anthropic from "@anthropic-ai/sdk";
import { q, isDataset, type DatasetId } from "../db";
import {
  clampAsOf, evaluateRules, getAlerts, getBottlenecks, getCampaignMetrics, getDailyAttendance, getData, getEngagementCohorts,
  getFunnel, getKpis, getPace, getSeries, getStatusBreakdown, getWeeklyDrivers, planProjection, scoreBets, type CampaignRow,
} from "../metrics";
import { listAudit, listTasks, CAMPAIGN_STATUSES, PRIORITIES } from "../repo";
import { calculate } from "./calc";

export interface ToolCtx { dataset: DatasetId; asOf: string; actor: string }
export interface Proposal {
  id: string;
  kind: "create_task" | "update_campaign";
  summary: string;
  payload: Record<string, unknown>;
  rationale: string;
  before?: Record<string, unknown>;
}

const asOfProp = { type: "string", description: "Snapshot date YYYY-MM-DD (end of day IST). Omit to use the user's selected as-of date." };
const datasetProp = { type: "string", enum: ["orig2025", "plan2026"], description: "Omit to use the active dataset. orig2025 = CampusFest 2025 original data; plan2026 = 2026 plan (budgets, bets, simulated early actuals)." };
const cidsProp = { type: "array", items: { type: "string" }, description: "Campaign IDs like C02. Omit for all." };

export const TOOLS: Anthropic.Tool[] = [
  { name: "get_kpis", description: "Headline KPIs at an as-of date: identified external people, registered people, status mix, confirmed, unique verified visitors (registered + walk-ins), show rate, net spend, cost per visitor/registration, the target version in effect and % to target, over-budget flag, and a pace projection with its method.", input_schema: { type: "object", properties: { as_of: asOfProp, dataset: datasetProp } } },
  { name: "get_funnel", description: "Funnel at an as-of date, optionally for one campaign. Anonymous counts (impressions, clicks, sessions, form-start events) are returned separately from identified people stages (identified → form started → registered → confirmed → attended) with conversion rates and people lost.", input_schema: { type: "object", properties: { as_of: asOfProp, campaign_id: { type: "string" }, dataset: datasetProp } } },
  { name: "get_campaign_metrics", description: "Per-campaign KPIs: spend, budget_inr (internal planning allocation, not the approved budget; see get_kpis targets), budget used, impressions, clicks, CTR, identified (first touch), registrants, confirmed, visitors, show rate, ₹/reg, ₹/visitor, ₹/reg last 30 days, opt-outs/page visits/opt-out rate, form completion, share of spend and of registered visitors; plus unattributed walk-ins. Optional 'from' date restricts to activity on/after that date (cohort window).", input_schema: { type: "object", properties: { as_of: asOfProp, campaign_ids: cidsProp, from: { type: "string", description: "YYYY-MM-DD window start (optional)" }, dataset: datasetProp } } },
  { name: "get_time_series", description: "Per day/week/month: spend, impressions, clicks, sessions, newly identified, new registrations, first-time visitors, cost per registration (spend ÷ registrations in that period), CTR. Optionally for one campaign.", input_schema: { type: "object", properties: { group_by: { type: "string", enum: ["day", "week", "month"] }, campaign_id: { type: "string" }, as_of: asOfProp, dataset: datasetProp }, required: ["group_by"] } },
  { name: "compare_campaigns", description: "Rank campaigns on one metric (e.g. cost_per_visitor, show_rate, cost_per_reg, opt_out_rate, ctr, registrants, visitors, spend_inr, form_completion, confirm_rate, cost_per_reg_30d). Returns all campaigns' values for that metric plus key context columns.", input_schema: { type: "object", properties: { metric: { type: "string" }, campaign_ids: cidsProp, as_of: asOfProp, dataset: datasetProp }, required: ["metric"] } },
  { name: "get_status_breakdown", description: "Registration status mix (confirmed/cancelled/waitlisted/interested) at an as-of date, optionally per campaign.", input_schema: { type: "object", properties: { as_of: asOfProp, campaign_id: { type: "string" }, dataset: datasetProp } } },
  { name: "get_engagement_cohorts", description: "Show rate of registrants with vs without each engagement (brochure download, question submitted, nurture email sent/opened/clicked, opted out) and by registration lead time. Correlational only.", input_schema: { type: "object", properties: { as_of: asOfProp, dataset: datasetProp } } },
  { name: "get_daily_attendance", description: "Unique verified external visitors per event day, people who came on multiple days, visit-days per visitor, peak day.", input_schema: { type: "object", properties: { as_of: asOfProp, dataset: datasetProp } } },
  { name: "get_bottlenecks", description: "Biggest drop-off stage overall and per campaign, and where registered→attended losses are concentrated.", input_schema: { type: "object", properties: { as_of: asOfProp, dataset: datasetProp } } },
  { name: "get_weekly_drivers", description: "What drove change: the 7 days ending as_of vs the prior 7 days, by campaign (registrations, identified, spend, ₹/reg).", input_schema: { type: "object", properties: { as_of: asOfProp, dataset: datasetProp } } },
  { name: "get_pace_and_alerts", description: "Cumulative actuals vs the linear target curve (weekly points) and off-pace alerts (KPI >15% behind curve for 3 days running; over budget).", input_schema: { type: "object", properties: { as_of: asOfProp, dataset: datasetProp } } },
  { name: "evaluate_rules", description: "Decision engine: Scale / Watch / Change / Stop flag per campaign from the editable threshold rules, with the evidence that triggered each rule.", input_schema: { type: "object", properties: { as_of: asOfProp, dataset: datasetProp } } },
  { name: "simulate_reallocation", description: "Run the planning model on the active dataset's campaign budgets, with optional budget changes, and return current vs proposed registrations, visitors, cost per attendee, capacity use and the delta. Assumption overrides optional (scale_penalty, cut_factor, show_lift, show_cap, recover_rate, walkins, reg_per_identified, capacity_per_day). Does NOT change any data. For moving money between campaigns use 'move' (the tool computes budget-neutral new budgets); use 'changes' only for explicit absolute budgets.", input_schema: { type: "object", properties: { move: { type: "object", description: "PREFERRED for 'move ₹X from A to B (and C)': the tool computes the new budgets (budget-neutral). split defaults to equal.", properties: { from: { type: "string" }, to: { type: "array", items: { type: "string" } }, amount: { type: "number" }, split: { type: "array", items: { type: "number" }, description: "optional amounts per 'to' campaign, summing to amount" } }, required: ["from", "to", "amount"] }, changes: { type: "array", items: { type: "object", properties: { campaign_id: { type: "string" }, new_budget: { type: "number" } }, required: ["campaign_id", "new_budget"] } }, assumption_overrides: { type: "object", description: "ONLY if the user explicitly gives an assumption value in this conversation (e.g. 'assume show lift of 6 points'). Otherwise OMIT: the saved planning assumptions are used. Allowed keys/ranges: scale_penalty 1–3, cut_factor 0.5–1, show_lift 0–0.15, show_cap 0.5–1, recover_rate 0–1, walkins 0–1000, reg_per_identified 0.5–1, capacity_per_day 500–10000." }, scenario: { type: "string", enum: ["base", "stretch"] } } } },
  { name: "get_spend_entries", description: "Spend ledger rows (net INR per campaign per posting date; negative = vendor credit). Filter by date range, campaign, or negatives only. Use to explain why cumulative spend changed between dates.", input_schema: { type: "object", properties: { from: { type: "string" }, to: { type: "string" }, campaign_id: { type: "string" }, negative_only: { type: "boolean" }, dataset: datasetProp } } },
  { name: "get_targets", description: "All target versions (with effective dates) for the dataset, and stretch targets if any.", input_schema: { type: "object", properties: { dataset: datasetProp } } },
  { name: "list_campaigns", description: "Campaigns with owner, budget, status, planned dates and objective (plans, not outcomes).", input_schema: { type: "object", properties: { dataset: datasetProp } } },
  { name: "list_bets", description: "Strategic bets/initiatives with expected attendee delta, cost, confidence and the priority score (Δ × confidence ÷ ₹k).", input_schema: { type: "object", properties: { scenario: { type: "string", enum: ["base", "stretch"] } } } },
  { name: "list_tasks", description: "Tasks in the management tool, optionally filtered.", input_schema: { type: "object", properties: { status: { type: "string" }, owner_id: { type: "string" }, campaign_id: { type: "string" }, source: { type: "string", enum: ["manual", "ai"] } } } },
  { name: "get_audit_log", description: "Recent changes to the data (who, what, before/after, when). Use to explain why numbers changed.", input_schema: { type: "object", properties: { limit: { type: "number" } } } },
  { name: "calculate", description: "Exact arithmetic on numbers you got from tools. Use this for ANY arithmetic (differences, ratios, percentages, sums). Supports + - * / ( ) and decimals. Returns the result.", input_schema: { type: "object", properties: { expression: { type: "string", description: "e.g. (93000+59000)/274000*100" } }, required: ["expression"] } },
  { name: "run_readonly_query", description: "Read-only SQL (SQLite) for questions other tools can't answer. SELECT/WITH only; max 200 rows. Tables: people(person_id, person_type, first_seen_at, first_touch_source, first_campaign_id), registrations(registration_id, person_id, campaign_id, registered_at), reg_history(history_id, registration_id, person_id, campaign_id, effective_at, status), checkins(event_id, person_id, registration_id, campaign_id, occurred_at, result, verification, source), interactions(interaction_id, person_id, campaign_id, occurred_at, event_type), daily_marketing(activity_id, campaign_id, activity_date, impressions, clicks, reach, sessions, reg_starts, spend, platform), campaigns, targets, tasks, manual_entries. EVERY table has a 'dataset' column: always filter dataset = the active dataset. Rows are already deduplicated by ID but NOT filtered: apply person_type='external', result='admitted' AND verification='verified', latest status rules yourself. Timestamps are IST text 'YYYY-MM-DDTHH:MM:SS'.", input_schema: { type: "object", properties: { sql: { type: "string" } }, required: ["sql"] } },
  { name: "propose_task", description: "Draft a task for the management tool. This does NOT write anything: the user sees a Confirm / Edit / Cancel card and only their confirmation creates the task. Use owner IDs (T03 Meera Iyer, T04 Arjun Verma, T05 Nisha Rao, T06 Dev Malhotra).", input_schema: { type: "object", properties: { title: { type: "string" }, owner_id: { type: "string" }, due_date: { type: "string", description: "YYYY-MM-DD" }, campaign_id: { type: "string" }, bet_id: { type: "string" }, priority: { type: "string", enum: [...PRIORITIES] }, description: { type: "string" }, rationale: { type: "string", description: "Data-backed reason, citing the numbers" } }, required: ["title", "rationale"] } },
  { name: "propose_budget_move", description: "Draft a budget-neutral move of ₹amount from one campaign to others (equal split unless split given). Creates one draft card per affected campaign; nothing is written until the user confirms.", input_schema: { type: "object", properties: { from: { type: "string" }, to: { type: "array", items: { type: "string" } }, amount: { type: "number" }, split: { type: "array", items: { type: "number" } }, rationale: { type: "string" } }, required: ["from", "to", "amount", "rationale"] } },
  { name: "propose_campaign_update", description: "Draft a change to a campaign (budget, status, owner, dates). Does NOT write: the user must confirm the card. One call per campaign.", input_schema: { type: "object", properties: { campaign_id: { type: "string" }, budget: { type: "number" }, status: { type: "string", enum: [...CAMPAIGN_STATUSES] }, owner_id: { type: "string" }, planned_start: { type: "string" }, planned_end: { type: "string" }, rationale: { type: "string" } }, required: ["campaign_id", "rationale"] } },
];

const COMPARE_METRICS = new Set(["spend_inr", "budget_inr", "budget_used", "impressions", "clicks", "ctr", "landing_sessions", "identified", "registrants", "confirmed", "confirm_rate", "visitors", "show_rate", "cost_per_reg", "cost_per_visitor", "cost_per_reg_30d", "opt_outs", "opt_out_rate", "page_visits", "form_completion", "share_of_spend", "share_of_registered_visitors"]);

const READ_TABLES = new Set(["people", "registrations", "reg_history", "checkins", "interactions", "daily_marketing", "campaigns", "targets", "tasks", "manual_entries", "owners", "bets", "event"]);

async function readonlyQuery(sql: string, ds: DatasetId) {
  const s = sql.trim().replace(/;+\s*$/, "");
  if (!/^(select|with)\b/i.test(s)) throw new Error("Only SELECT/WITH queries are allowed.");
  if (/;/.test(s)) throw new Error("One statement only.");
  if (/\b(insert|update|delete|drop|alter|create|attach|detach|pragma|replace|vacuum|reindex|trigger)\b/i.test(s)) throw new Error("Write/DDL keywords are not allowed.");
  const refs = [...s.matchAll(/\b(?:from|join)\s+([a-zA-Z_][\w]*)/gi)].map((m) => m[1].toLowerCase());
  const ctes = new Set([...s.matchAll(/\b([a-zA-Z_]\w*)\s+as\s*\(/gi)].map((m) => m[1].toLowerCase()));
  const bad = refs.filter((t) => !READ_TABLES.has(t) && !ctes.has(t));
  if (bad.length) throw new Error(`Table(s) not allowed: ${bad.join(", ")}`);
  if (!new RegExp(`dataset\\s*=\\s*'${ds}'`).test(s)) {
    return { warning: `Query rejected: filter every table on dataset = '${ds}'.` };
  }
  const rows = await q(`SELECT * FROM (${s}) LIMIT 200`);
  return { row_count: rows.length, truncated_at_200: rows.length === 200, rows };
}

function pickRow(r: CampaignRow, metric: string) {
  return { campaign_id: r.campaign_id, name: r.name, [metric]: (r as Record<string, unknown>)[metric], spend_inr: r.spend_inr, registrants: r.registrants, visitors: r.visitors, show_rate: r.show_rate, cost_per_visitor: r.cost_per_visitor };
}

export async function runTool(name: string, input: Record<string, unknown>, ctx: ToolCtx, proposals: Proposal[]): Promise<unknown> {
  const ds = isDataset(input.dataset) ? input.dataset : ctx.dataset;
  const d = await getData(ds);
  const asOf = clampAsOf(d, (input.as_of as string) || (ds === ctx.dataset ? ctx.asOf : undefined));
  const meta = { dataset: ds, as_of: asOf };
  switch (name) {
    case "get_kpis": return getKpis(d, asOf);
    case "get_funnel": return getFunnel(d, asOf, (input.campaign_id as string) || undefined);
    case "get_campaign_metrics": return { ...meta, ...getCampaignMetrics(d, asOf, { campaignIds: input.campaign_ids as string[] | undefined, from: (input.from as string) || undefined }) };
    case "get_time_series": {
      const g = (["day", "week", "month"].includes(String(input.group_by)) ? input.group_by : "week") as "day" | "week" | "month";
      const rows = getSeries(d, asOf, g, (input.campaign_id as string) || undefined);
      return { ...meta, group_by: g, campaign_id: input.campaign_id ?? "all", rows: g === "day" ? rows.slice(-60) : rows, note: g === "day" && rows.length > 60 ? "last 60 days only" : undefined };
    }
    case "compare_campaigns": {
      const metric = String(input.metric);
      if (!COMPARE_METRICS.has(metric)) return { error: `Unknown metric. Choose one of: ${[...COMPARE_METRICS].join(", ")}` };
      const rows = getCampaignMetrics(d, asOf, { campaignIds: input.campaign_ids as string[] | undefined }).campaigns;
      const sorted = [...rows].sort((a, b) => Number((b as Record<string, unknown>)[metric] ?? -Infinity) - Number((a as Record<string, unknown>)[metric] ?? -Infinity));
      return { ...meta, metric, sorted_desc: sorted.map((r) => pickRow(r, metric)) };
    }
    case "get_status_breakdown": return { dataset: ds, ...getStatusBreakdown(d, asOf, (input.campaign_id as string) || undefined) };
    case "get_engagement_cohorts": return { dataset: ds, ...getEngagementCohorts(d, asOf) };
    case "get_daily_attendance": return { dataset: ds, ...getDailyAttendance(d, asOf) };
    case "get_bottlenecks": return { dataset: ds, ...getBottlenecks(d, asOf) };
    case "get_weekly_drivers": return { ...meta, ...getWeeklyDrivers(d, asOf) };
    case "get_pace_and_alerts": {
      const pace = getPace(d, asOf);
      const weekly = pace.filter((_, i) => i % 7 === 0 || i === pace.length - 1);
      return { ...meta, curve: "linear from history start to event start at the target version in effect each day", points: weekly, alerts: getAlerts(d, asOf) };
    }
    case "evaluate_rules": return { dataset: ds, ...evaluateRules(d, asOf), rules: d.rules };
    case "simulate_reallocation": {
      const cur = await getData(ctx.dataset);
      let changes = Array.isArray(input.changes) ? (input.changes as { campaign_id: string; new_budget: number }[]) : [];
      if (input.move) {
        const m = moveToChanges(cur, input.move as MoveSpec);
        if ("error" in m) return m;
        changes = m.changes;
      }
      for (const c of changes) if (!cur.campaigns.some((x) => x.campaign_id === c.campaign_id)) return { error: `Unknown campaign ${c.campaign_id}` };
      const ov = (input.assumption_overrides ?? input.assumptions) as Record<string, unknown> | undefined;
      const RANGES: Record<string, [number, number]> = { scale_penalty: [1, 3], cut_factor: [0.5, 1], show_lift: [0, 0.15], show_cap: [0.5, 1], recover_rate: [0, 1], walkins: [0, 1000], reg_per_identified: [0.5, 1], capacity_per_day: [500, 10000] };
      const overrides: Record<string, number> = {};
      for (const [k, v] of Object.entries(ov ?? {})) {
        const r = RANGES[k];
        const n = Number(v);
        if (!r) return { error: `Unknown assumption ${k}. Omit assumption_overrides unless the user stated a value.` };
        if (!Number.isFinite(n) || n < r[0] || n > r[1]) return { error: `${k}=${v} is outside the allowed range ${r[0]}–${r[1]}. Omit overrides unless the user explicitly stated a value.` };
        overrides[k] = n;
      }
      const out = await planProjection(cur, changes, Object.keys(overrides).length ? overrides : undefined, input.scenario === "stretch" ? "stretch" : "base");
      const applied = changes.map((c) => { const b = cur.campaigns.find((x) => x.campaign_id === c.campaign_id)!.budget; return { campaign_id: c.campaign_id, from: b, to: c.new_budget, change: c.new_budget - b }; });
      const net = applied.reduce((a, x) => a + x.change, 0);
      const cp = out.current_plan, pp = out.proposed_plan;
      const summary = pp
        ? `Projected attendees ${cp.visitors} → ${pp.visitors} (change ${pp.visitors - cp.visitors >= 0 ? "+" : ""}${pp.visitors - cp.visitors}); registrations ${cp.registrations} → ${pp.registrations}; cost per attendee ₹${cp.cost_per_attendee} → ₹${pp.cost_per_attendee}; total budget ₹${cp.total_budget} → ₹${pp.total_budget} (net change ₹${net}).`
        : `Projected attendees ${cp.visitors}; registrations ${cp.registrations}; cost per attendee ₹${cp.cost_per_attendee}; total budget ₹${cp.total_budget}.`;
      const a = out.current_plan.assumptions;
      const assumptionLine = `Assumptions used (${input.scenario === "stretch" ? "stretch" : "base"}${Object.keys(overrides).length ? `, user overrides: ${JSON.stringify(overrides)}` : ", saved defaults"}): scale_penalty ${a.scale_penalty}, cut_factor ${a.cut_factor}, show_lift ${a.show_lift} (= +${Math.round(a.show_lift * 100)} pts), recover_rate ${a.recover_rate}, walk-ins ${a.walkins}, capacity ${a.capacity_per_day}/day (assumed).`;
      return { SUMMARY: summary, ASSUMPTIONS: assumptionLine, changes_applied: applied, net_budget_change: net, budget_neutral: net === 0, ...out, reminder: "State the attendee delta and label the planning assumptions (scale_penalty, cut_factor, show_lift, recover_rate, walkins) as assumptions." };
    }
    case "get_spend_entries": {
      const rows = d.daily.filter((x) => (!input.from || x.activity_date >= String(input.from)) && x.activity_date <= String(input.to || asOf) && (!input.campaign_id || x.campaign_id === input.campaign_id) && (!input.negative_only || x.spend < 0) && x.spend !== 0);
      const total = rows.reduce((a, x) => a + x.spend, 0);
      return { dataset: ds, from: input.from ?? null, to: input.to || asOf, row_count: rows.length, net_total: total, credits: rows.filter((x) => x.spend < 0).map((x) => ({ date: x.activity_date, campaign_id: x.campaign_id, spend: x.spend, activity_id: x.activity_id })), rows: rows.length > 80 ? "too many rows; narrow the filter" : rows.map((x) => ({ date: x.activity_date, campaign_id: x.campaign_id, spend: x.spend, activity_id: x.activity_id })) };
    }
    case "get_targets": return { dataset: ds, versions: d.targets, stretch_targets: d.stretchTargets, rule: "The version in effect at a date is the latest effective_at <= end of that day." };
    case "list_campaigns": return { dataset: ds, note: "Planned dates/objectives are plans, not outcomes.", campaigns: d.campaigns };
    case "list_bets": {
      const cur = await getData(ctx.dataset);
      if (!cur.bets.length) return { dataset: ctx.dataset, bets: [], note: "No bets stored in this dataset; the 2026 plan dataset holds the five strategy bets." };
      return { dataset: ctx.dataset, formula: "score = attendee delta × confidence ÷ (cost in ₹k)", bets: scoreBets(cur.bets, input.scenario === "stretch" ? "stretch" : "base") };
    }
    case "list_tasks": return { dataset: ctx.dataset, tasks: await listTasks(ctx.dataset, input as never) };
    case "get_audit_log": return { dataset: ctx.dataset, entries: (await listAudit(ctx.dataset, Math.min(Number(input.limit) || 20, 50))).map((e) => ({ ...e, before: e.before ? JSON.parse(String(e.before)) : null, after: e.after ? JSON.parse(String(e.after)) : null })) };
    case "calculate": return { expression: input.expression, result: calculate(String(input.expression)) };
    case "run_readonly_query": return readonlyQuery(String(input.sql), ctx.dataset);
    case "propose_task": {
      const cur = await getData(ctx.dataset);
      const owner = input.owner_id ? String(input.owner_id) : null;
      if (owner && !cur.owners[owner]) return { error: `Unknown owner_id ${owner}. Valid: ${Object.entries(cur.owners).map(([k, v]) => `${k} ${v}`).join(", ")}` };
      if (input.campaign_id && !cur.campaigns.some((c) => c.campaign_id === input.campaign_id)) return { error: `Unknown campaign ${input.campaign_id}` };
      if (input.due_date && !/^\d{4}-\d{2}-\d{2}$/.test(String(input.due_date))) return { error: "due_date must be YYYY-MM-DD" };
      const p: Proposal = {
        id: `P${proposals.length + 1}-${Date.now().toString(36)}`,
        kind: "create_task",
        summary: `Create task “${input.title}”${owner ? ` for ${cur.owners[owner]}` : ""}${input.due_date ? ` due ${input.due_date}` : ""}`,
        payload: { title: input.title, owner_id: owner, due_date: input.due_date ?? null, campaign_id: input.campaign_id ?? null, bet_id: input.bet_id ?? null, priority: input.priority ?? "medium", description: input.description ?? null, rationale: input.rationale, source: "ai" },
        rationale: String(input.rationale ?? ""),
      };
      proposals.push(p);
      return { status: "draft_pending_user_confirmation", proposal_id: p.id, draft: p.payload, note: "Nothing has been written. Tell the user to confirm the card." };
    }
    case "propose_budget_move": {
      const cur = await getData(ctx.dataset);
      const m = moveToChanges(cur, input as unknown as MoveSpec);
      if ("error" in m) return m;
      const ids: string[] = [];
      for (const ch of m.changes) {
        const r = (await runTool("propose_campaign_update", { campaign_id: ch.campaign_id, budget: ch.new_budget, rationale: input.rationale }, ctx, proposals)) as { proposal_id?: string };
        if (r.proposal_id) ids.push(r.proposal_id);
      }
      return { status: "drafts_pending_user_confirmation", proposal_ids: ids, changes: m.changes, net_budget_change: 0, note: "Nothing written; the user must confirm each card." };
    }
    case "propose_campaign_update": {
      const cur = await getData(ctx.dataset);
      const c = cur.campaigns.find((x) => x.campaign_id === input.campaign_id);
      if (!c) return { error: `Unknown campaign ${input.campaign_id}` };
      const patch: Record<string, unknown> = {};
      for (const k of ["budget", "status", "owner_id", "planned_start", "planned_end"]) if (input[k] !== undefined && input[k] !== null) patch[k] = input[k];
      if (!Object.keys(patch).length) return { error: "No fields to change" };
      if (patch.owner_id && !cur.owners[String(patch.owner_id)]) return { error: `Unknown owner ${patch.owner_id}` };
      const before: Record<string, unknown> = {};
      for (const k of Object.keys(patch)) before[k] = (c as unknown as Record<string, unknown>)[k];
      const p: Proposal = {
        id: `P${proposals.length + 1}-${Date.now().toString(36)}`,
        kind: "update_campaign",
        summary: `Update ${c.campaign_id} ${c.name}: ${Object.keys(patch).map((k) => `${k} ${before[k]} → ${patch[k]}`).join(", ")}`,
        payload: { campaign_id: c.campaign_id, patch },
        before,
        rationale: String(input.rationale ?? ""),
      };
      proposals.push(p);
      return { status: "draft_pending_user_confirmation", proposal_id: p.id, before, after: patch, note: "Nothing has been written. The user must confirm." };
    }
    default:
      return { error: `Unknown tool ${name}` };
  }
}

interface MoveSpec { from: string; to: string[]; amount: number; split?: number[] }
function moveToChanges(d: { campaigns: { campaign_id: string; budget: number }[] }, m: MoveSpec): { changes: { campaign_id: string; new_budget: number }[] } | { error: string } {
  const amt = Math.round(Number(m?.amount));
  if (!m || !m.from || !Array.isArray(m.to) || !m.to.length || !Number.isFinite(amt) || amt <= 0) return { error: "move needs from, to[], amount > 0" };
  const get = (id: string) => d.campaigns.find((c) => c.campaign_id === id);
  const src = get(m.from);
  if (!src) return { error: `Unknown campaign ${m.from}` };
  for (const t of m.to) if (!get(t)) return { error: `Unknown campaign ${t}` };
  if (amt > src.budget) return { error: `${m.from} budget is only ₹${src.budget}` };
  let parts = Array.isArray(m.split) && m.split.length === m.to.length ? m.split.map((x) => Math.round(Number(x))) : null;
  if (parts && parts.reduce((a, b) => a + b, 0) !== amt) return { error: "split must sum to amount" };
  if (!parts) { const base = Math.floor(amt / m.to.length); parts = m.to.map((_, i) => base + (i === 0 ? amt - base * m.to.length : 0)); }
  return { changes: [{ campaign_id: m.from, new_budget: src.budget - amt }, ...m.to.map((t, i) => ({ campaign_id: t, new_budget: get(t)!.budget + parts![i] }))] };
}
