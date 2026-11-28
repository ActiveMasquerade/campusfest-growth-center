/**
 * All writes go through here: every change is (1) applied, (2) written to the audit log with
 * before/after, and (3) bumps the dataset version so analytics recompute from the DB.
 */
import type { InStatement } from "@libsql/client";
import { batch, markWrite, nowIST, q, type DatasetId } from "./db";
import { resetDataset } from "./seed";

export const TASK_STATUSES = ["todo", "in_progress", "blocked", "done"] as const;
export const PRIORITIES = ["low", "medium", "high"] as const;
export const CAMPAIGN_STATUSES = ["planned", "active", "paused", "stopped", "completed"] as const;
export const REG_STATUSES = ["interested", "confirmed", "cancelled", "waitlisted"] as const;

export interface Task {
  id: number; dataset: string; title: string; description: string | null; campaign_id: string | null; bet_id: string | null;
  owner_id: string | null; due_date: string | null; status: string; priority: string; source: string; rationale: string | null;
  created_at: string; updated_at: string;
}

const audit = (ds: DatasetId, actor: string, entity: string, id: string, action: string, before: unknown, after: unknown, via: string): InStatement => ({
  sql: `INSERT INTO audit_log (dataset, actor, entity, entity_id, action, before, after, at, via) VALUES (?,?,?,?,?,?,?,?,?)`,
  args: [ds, actor, entity, id, action, before === undefined ? null : JSON.stringify(before), after === undefined ? null : JSON.stringify(after), nowIST(), via],
});
const bump = (ds: DatasetId): InStatement => {
  markWrite(ds);
  return { sql: `UPDATE meta SET version = version + 1 WHERE dataset = ?`, args: [ds] };
};

export interface Ctx { dataset: DatasetId; actor: string; via?: "ui" | "copilot" }

function pick<T extends Record<string, unknown>>(obj: T, keys: readonly string[]) {
  const out: Record<string, unknown> = {};
  for (const k of keys) if (k in obj && obj[k] !== undefined) out[k] = obj[k];
  return out;
}
const isDate = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

/* ------------------------------------------------------------------ campaigns */

const CAMPAIGN_FIELDS = ["name", "channel", "owner_id", "budget", "status", "planned_start", "planned_end", "objective"] as const;

export async function updateCampaign(ctx: Ctx, campaignId: string, patch: Record<string, unknown>) {
  const rows = await q(`SELECT * FROM campaigns WHERE dataset=? AND campaign_id=?`, [ctx.dataset, campaignId]);
  if (!rows.length) throw new Error(`Campaign ${campaignId} not found`);
  const before = rows[0];
  const p = pick(patch, CAMPAIGN_FIELDS);
  if ("budget" in p) {
    const b = Number(p.budget);
    if (!Number.isFinite(b) || b < 0) throw new Error("budget must be a non-negative number");
    p.budget = Math.round(b);
  }
  if ("status" in p && !(CAMPAIGN_STATUSES as readonly string[]).includes(String(p.status))) throw new Error(`status must be one of ${CAMPAIGN_STATUSES.join(", ")}`);
  if (!Object.keys(p).length) throw new Error("Nothing to update");
  const sets = Object.keys(p).map((k) => `${k} = ?`).join(", ");
  const b4 = pick(before, Object.keys(p));
  await batch([
    { sql: `UPDATE campaigns SET ${sets} WHERE dataset=? AND campaign_id=?`, args: [...Object.values(p), ctx.dataset, campaignId] as never },
    audit(ctx.dataset, ctx.actor, "campaign", campaignId, "update", b4, p, ctx.via ?? "ui"),
    bump(ctx.dataset),
  ]);
  return { campaign_id: campaignId, before: b4, after: p };
}

export async function createCampaign(ctx: Ctx, c: { campaign_id?: string; name: string; channel: string; owner_id: string; budget: number; status?: string; planned_start?: string; planned_end?: string; objective?: string }) {
  if (!c.name?.trim()) throw new Error("name required");
  let id = c.campaign_id?.trim();
  if (!id) {
    const r = await q<{ campaign_id: string }>(`SELECT campaign_id FROM campaigns WHERE dataset=?`, [ctx.dataset]);
    const max = Math.max(0, ...r.map((x) => Number(x.campaign_id.replace(/\D/g, "")) || 0));
    id = `C${String(max + 1).padStart(2, "0")}`;
  }
  const row = { campaign_id: id, name: c.name.trim(), channel: c.channel || "other", owner_id: c.owner_id, budget: Math.round(Number(c.budget) || 0), status: c.status || "planned", planned_start: c.planned_start || null, planned_end: c.planned_end || null, objective: c.objective || "" };
  await batch([
    { sql: `INSERT INTO campaigns (dataset, campaign_id, name, channel, owner_id, budget, status, planned_start, planned_end, objective, audience, kind) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, args: [ctx.dataset, row.campaign_id, row.name, row.channel, row.owner_id, row.budget, row.status, row.planned_start, row.planned_end, row.objective, "", "campaign"] },
    audit(ctx.dataset, ctx.actor, "campaign", id, "create", null, row, ctx.via ?? "ui"),
    bump(ctx.dataset),
  ]);
  return row;
}

export async function deleteCampaign(ctx: Ctx, campaignId: string) {
  if (ctx.dataset === "orig2025") throw new Error("Source campaigns in the 2025 dataset can't be deleted (they have person-level records). Set status instead.");
  const rows = await q(`SELECT * FROM campaigns WHERE dataset=? AND campaign_id=?`, [ctx.dataset, campaignId]);
  if (!rows.length) throw new Error("not found");
  await batch([
    { sql: `DELETE FROM campaigns WHERE dataset=? AND campaign_id=?`, args: [ctx.dataset, campaignId] },
    audit(ctx.dataset, ctx.actor, "campaign", campaignId, "delete", rows[0], null, ctx.via ?? "ui"),
    bump(ctx.dataset),
  ]);
}

/* ------------------------------------------------------------------ spend & metric entries */

/** Add a spend/activity row (net INR; negative = credit). */
export async function addSpendEntry(ctx: Ctx, e: { campaign_id: string; date: string; spend: number; impressions?: number; clicks?: number; sessions?: number; note?: string }) {
  if (!isDate(e.date)) throw new Error("date must be YYYY-MM-DD");
  const spend = Math.round(Number(e.spend));
  if (!Number.isFinite(spend)) throw new Error("spend must be a number");
  const c = await q(`SELECT 1 FROM campaigns WHERE dataset=? AND campaign_id=?`, [ctx.dataset, e.campaign_id]);
  if (!c.length) throw new Error(`Campaign ${e.campaign_id} not found`);
  const id = `MAN-${e.campaign_id}-${e.date.replaceAll("-", "")}-${Date.now().toString(36)}`;
  const row = { activity_id: id, campaign_id: e.campaign_id, activity_date: e.date, spend, impressions: e.impressions ?? 0, clicks: e.clicks ?? 0, sessions: e.sessions ?? 0, note: e.note ?? "manual entry" };
  await batch([
    { sql: `INSERT INTO daily_marketing (dataset, activity_id, campaign_id, activity_date, impressions, clicks, reach, sessions, reg_starts, spend, platform) VALUES (?,?,?,?,?,?,?,?,?,?,?)`, args: [ctx.dataset, id, e.campaign_id, e.date, row.impressions, row.clicks, 0, row.sessions, 0, spend, `manual: ${row.note}`] },
    audit(ctx.dataset, ctx.actor, "spend", id, "create", null, row, ctx.via ?? "ui"),
    bump(ctx.dataset),
  ]);
  return row;
}

export async function updateSpendRow(ctx: Ctx, activityId: string, spend: number) {
  const rows = await q(`SELECT * FROM daily_marketing WHERE dataset=? AND activity_id=?`, [ctx.dataset, activityId]);
  if (!rows.length) throw new Error("activity row not found");
  const v = Math.round(Number(spend));
  if (!Number.isFinite(v)) throw new Error("spend must be a number");
  await batch([
    { sql: `UPDATE daily_marketing SET spend=? WHERE dataset=? AND activity_id=?`, args: [v, ctx.dataset, activityId] },
    audit(ctx.dataset, ctx.actor, "spend", activityId, "update", { spend: rows[0].spend, campaign_id: rows[0].campaign_id, date: rows[0].activity_date }, { spend: v }, ctx.via ?? "ui"),
    bump(ctx.dataset),
  ]);
}

export async function deleteSpendRow(ctx: Ctx, activityId: string) {
  const rows = await q(`SELECT * FROM daily_marketing WHERE dataset=? AND activity_id=?`, [ctx.dataset, activityId]);
  if (!rows.length) throw new Error("activity row not found");
  await batch([
    { sql: `DELETE FROM daily_marketing WHERE dataset=? AND activity_id=?`, args: [ctx.dataset, activityId] },
    audit(ctx.dataset, ctx.actor, "spend", activityId, "delete", rows[0], null, ctx.via ?? "ui"),
    bump(ctx.dataset),
  ]);
}

export const MANUAL_METRICS = ["identified", "registrations", "confirmed", "visitors"] as const;
export async function addManualEntry(ctx: Ctx, e: { campaign_id: string; date: string; metric: string; value: number; note?: string }) {
  if (!isDate(e.date)) throw new Error("date must be YYYY-MM-DD");
  if (!(MANUAL_METRICS as readonly string[]).includes(e.metric)) throw new Error(`metric must be one of ${MANUAL_METRICS.join(", ")}`);
  const v = Math.round(Number(e.value));
  if (!Number.isFinite(v)) throw new Error("value must be a number");
  const r = await batch([
    { sql: `INSERT INTO manual_entries (dataset, campaign_id, entry_date, metric, value, note) VALUES (?,?,?,?,?,?)`, args: [ctx.dataset, e.campaign_id, e.date, e.metric, v, e.note ?? "manual"] },
    audit(ctx.dataset, ctx.actor, "metric_entry", `${e.campaign_id}:${e.metric}:${e.date}`, "create", null, { ...e, value: v }, ctx.via ?? "ui"),
    bump(ctx.dataset),
  ]);
  return { id: Number(r[0].lastInsertRowid), ...e, value: v };
}

export async function deleteManualEntry(ctx: Ctx, id: number) {
  const rows = await q(`SELECT * FROM manual_entries WHERE dataset=? AND id=?`, [ctx.dataset, id]);
  if (!rows.length) throw new Error("entry not found");
  await batch([
    { sql: `DELETE FROM manual_entries WHERE dataset=? AND id=?`, args: [ctx.dataset, id] },
    audit(ctx.dataset, ctx.actor, "metric_entry", String(id), "delete", rows[0], null, ctx.via ?? "ui"),
    bump(ctx.dataset),
  ]);
}

/* ------------------------------------------------------------------ registrations */

/** Status changes are appended as a new history version (never overwrite history). */
export async function setRegistrationStatus(ctx: Ctx, registrationId: string, status: string, effectiveAt: string) {
  if (!(REG_STATUSES as readonly string[]).includes(status)) throw new Error(`status must be one of ${REG_STATUSES.join(", ")}`);
  const eff = isDate(effectiveAt) ? `${effectiveAt}T12:00:00` : effectiveAt;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(eff)) throw new Error("effective_at must be YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS");
  const reg = await q(`SELECT * FROM registrations WHERE dataset=? AND registration_id=?`, [ctx.dataset, registrationId]);
  if (!reg.length) throw new Error(`Registration ${registrationId} not found`);
  const prev = await q(`SELECT status, effective_at FROM reg_history WHERE dataset=? AND registration_id=? AND effective_at <= ? ORDER BY effective_at DESC, (history_id LIKE 'MAN-%') DESC, history_id DESC LIMIT 1`, [ctx.dataset, registrationId, eff]);
  const hid = `MAN-RH-${Date.now().toString(36)}`;
  await batch([
    { sql: `INSERT INTO reg_history (dataset, history_id, registration_id, person_id, campaign_id, effective_at, status) VALUES (?,?,?,?,?,?,?)`, args: [ctx.dataset, hid, registrationId, reg[0].person_id as string, reg[0].campaign_id as string, eff, status] },
    audit(ctx.dataset, ctx.actor, "registration", registrationId, "status_change", prev[0] ?? null, { status, effective_at: eff }, ctx.via ?? "ui"),
    bump(ctx.dataset),
  ]);
  return { registration_id: registrationId, previous: prev[0] ?? null, status, effective_at: eff };
}

export async function findRegistrations(ctx: Ctx, opts: { search?: string; campaign_id?: string; limit?: number }) {
  const args: unknown[] = [ctx.dataset];
  let where = `r.dataset = ?`;
  if (opts.search) { where += ` AND (r.registration_id LIKE ? OR r.person_id LIKE ?)`; args.push(`%${opts.search}%`, `%${opts.search}%`); }
  if (opts.campaign_id) { where += ` AND r.campaign_id = ?`; args.push(opts.campaign_id); }
  return q(
    `SELECT r.registration_id, r.person_id, r.campaign_id, r.registered_at, p.person_type,
       (SELECT status FROM reg_history h WHERE h.dataset=r.dataset AND h.registration_id=r.registration_id ORDER BY effective_at DESC, (history_id LIKE 'MAN-%') DESC, history_id DESC LIMIT 1) AS latest_status
     FROM registrations r LEFT JOIN people p ON p.dataset=r.dataset AND p.person_id=r.person_id WHERE ${where} ORDER BY r.registration_id LIMIT ?`,
    [...args, Math.min(opts.limit ?? 25, 100)],
  );
}

/* ------------------------------------------------------------------ tasks */

const TASK_FIELDS = ["title", "description", "campaign_id", "bet_id", "owner_id", "due_date", "status", "priority", "rationale"] as const;

function validateTask(p: Record<string, unknown>) {
  if ("status" in p && !(TASK_STATUSES as readonly string[]).includes(String(p.status))) throw new Error(`status must be one of ${TASK_STATUSES.join(", ")}`);
  if ("priority" in p && !(PRIORITIES as readonly string[]).includes(String(p.priority))) throw new Error(`priority must be one of ${PRIORITIES.join(", ")}`);
  if ("due_date" in p && p.due_date && !isDate(p.due_date)) throw new Error("due_date must be YYYY-MM-DD");
  for (const k of ["campaign_id", "bet_id", "owner_id", "description", "rationale", "due_date"]) if (k in p && p[k] === "") p[k] = null;
}

export async function listTasks(dataset: DatasetId, f: { status?: string; owner_id?: string; campaign_id?: string; source?: string } = {}) {
  const args: unknown[] = [dataset];
  let where = "dataset = ?";
  for (const k of ["status", "owner_id", "campaign_id", "source"] as const) if (f[k]) { where += ` AND ${k} = ?`; args.push(f[k]); }
  return q<Task>(`SELECT * FROM tasks WHERE ${where} ORDER BY CASE status WHEN 'done' THEN 1 ELSE 0 END, due_date IS NULL, due_date, id`, args);
}

export async function createTask(ctx: Ctx, t: Record<string, unknown> & { title: string }) {
  if (!t.title || !String(t.title).trim()) throw new Error("title required");
  const p = pick(t, TASK_FIELDS);
  validateTask(p);
  const now = nowIST();
  const row = { status: "todo", priority: "medium", ...p, source: t.source === "ai" ? "ai" : "manual" };
  const cols = Object.keys(row);
  const r = await batch([
    { sql: `INSERT INTO tasks (dataset, ${cols.join(",")}, created_at, updated_at) VALUES (?, ${cols.map(() => "?").join(",")}, ?, ?)`, args: [ctx.dataset, ...Object.values(row), now, now] as never },
    audit(ctx.dataset, ctx.actor, "task", "new", "create", null, row, ctx.via ?? "ui"),
    bump(ctx.dataset),
  ]);
  const id = Number(r[0].lastInsertRowid);
  await batch([{ sql: `UPDATE audit_log SET entity_id=? WHERE id=(SELECT MAX(id) FROM audit_log WHERE dataset=? AND entity='task' AND entity_id='new')`, args: [String(id), ctx.dataset] }]);
  return { id, ...row };
}

export async function updateTask(ctx: Ctx, id: number, patch: Record<string, unknown>) {
  const rows = await q<Task>(`SELECT * FROM tasks WHERE dataset=? AND id=?`, [ctx.dataset, id]);
  if (!rows.length) throw new Error(`Task ${id} not found`);
  const p = pick(patch, TASK_FIELDS);
  validateTask(p);
  if (!Object.keys(p).length) throw new Error("Nothing to update");
  const b4 = pick(rows[0] as never, Object.keys(p));
  await batch([
    { sql: `UPDATE tasks SET ${Object.keys(p).map((k) => `${k}=?`).join(",")}, updated_at=? WHERE dataset=? AND id=?`, args: [...Object.values(p), nowIST(), ctx.dataset, id] as never },
    audit(ctx.dataset, ctx.actor, "task", String(id), "update", b4, p, ctx.via ?? "ui"),
    bump(ctx.dataset),
  ]);
  return { id, before: b4, after: p };
}

export async function deleteTask(ctx: Ctx, id: number) {
  const rows = await q(`SELECT * FROM tasks WHERE dataset=? AND id=?`, [ctx.dataset, id]);
  if (!rows.length) throw new Error("not found");
  await batch([
    { sql: `DELETE FROM tasks WHERE dataset=? AND id=?`, args: [ctx.dataset, id] },
    audit(ctx.dataset, ctx.actor, "task", String(id), "delete", rows[0], null, ctx.via ?? "ui"),
    bump(ctx.dataset),
  ]);
}

/* ------------------------------------------------------------------ settings, bets, targets */

export async function updateSetting(ctx: Ctx, key: "assumptions" | "rules" | "projection", value: unknown) {
  const rows = await q<{ value: string }>(`SELECT value FROM settings WHERE dataset=? AND key=?`, [ctx.dataset, key]);
  await batch([
    { sql: `INSERT INTO settings (dataset, key, value) VALUES (?,?,?) ON CONFLICT(dataset, key) DO UPDATE SET value=excluded.value`, args: [ctx.dataset, key, JSON.stringify(value)] },
    audit(ctx.dataset, ctx.actor, "setting", key, "update", rows[0] ? JSON.parse(rows[0].value) : null, value, ctx.via ?? "ui"),
    bump(ctx.dataset),
  ]);
}

export async function updateBet(ctx: Ctx, betId: string, patch: Record<string, unknown>) {
  const rows = await q(`SELECT * FROM bets WHERE dataset=? AND bet_id=?`, [ctx.dataset, betId]);
  if (!rows.length) throw new Error("bet not found");
  const p = pick(patch, ["name", "delta_base", "delta_stretch", "cost", "confidence", "status", "weeks"]);
  for (const k of ["delta_base", "delta_stretch", "cost", "confidence"]) if (k in p) { p[k] = Number(p[k]); if (!Number.isFinite(p[k] as number)) throw new Error(`${k} must be a number`); }
  if (!Object.keys(p).length) throw new Error("Nothing to update");
  const b4 = pick(rows[0], Object.keys(p));
  await batch([
    { sql: `UPDATE bets SET ${Object.keys(p).map((k) => `${k}=?`).join(",")} WHERE dataset=? AND bet_id=?`, args: [...Object.values(p), ctx.dataset, betId] as never },
    audit(ctx.dataset, ctx.actor, "bet", betId, "update", b4, p, ctx.via ?? "ui"),
    bump(ctx.dataset),
  ]);
}

export async function updateTarget(ctx: Ctx, version: string, patch: Record<string, unknown>) {
  const rows = await q(`SELECT * FROM targets WHERE dataset=? AND version=?`, [ctx.dataset, version]);
  if (!rows.length) throw new Error("target version not found");
  const p = pick(patch, ["identified_goal", "registration_goal", "visitor_goal", "budget"]);
  for (const k of Object.keys(p)) { p[k] = Math.round(Number(p[k])); if (!Number.isFinite(p[k] as number)) throw new Error(`${k} must be a number`); }
  if (!Object.keys(p).length) throw new Error("Nothing to update");
  const b4 = pick(rows[0], Object.keys(p));
  await batch([
    { sql: `UPDATE targets SET ${Object.keys(p).map((k) => `${k}=?`).join(",")} WHERE dataset=? AND version=?`, args: [...Object.values(p), ctx.dataset, version] as never },
    audit(ctx.dataset, ctx.actor, "target", version, "update", b4, p, ctx.via ?? "ui"),
    bump(ctx.dataset),
  ]);
}

/* ------------------------------------------------------------------ audit + reset */

export async function listAudit(dataset: DatasetId, limit = 100) {
  return q(`SELECT * FROM audit_log WHERE dataset=? ORDER BY id DESC LIMIT ?`, [dataset, limit]);
}

export async function reset(ctx: Ctx, resetTasks: boolean) {
  return resetDataset(ctx.dataset, { resetTasks, actor: ctx.actor });
}

export async function listSpendRows(dataset: DatasetId, opts: { campaign_id?: string; manualOnly?: boolean; limit?: number } = {}) {
  const args: unknown[] = [dataset];
  let where = "dataset=?";
  if (opts.campaign_id) { where += " AND campaign_id=?"; args.push(opts.campaign_id); }
  if (opts.manualOnly) where += " AND (activity_id LIKE 'MAN-%' OR activity_id LIKE 'SIM-%')";
  return q(`SELECT activity_id, campaign_id, activity_date, spend, impressions, clicks, sessions, platform FROM daily_marketing WHERE ${where} ORDER BY activity_date DESC, activity_id LIMIT ?`, [...args, opts.limit ?? 50]);
}

export async function listManualEntries(dataset: DatasetId) {
  return q(`SELECT * FROM manual_entries WHERE dataset=? ORDER BY entry_date DESC, id DESC LIMIT 200`, [dataset]);
}
