import { createClient, type Client, type InStatement } from "@libsql/client";
import path from "node:path";
import fs from "node:fs";

/**
 * Database access. Uses libSQL: a local SQLite file in development
 * (`file:./data/growth.db`) or a hosted Turso database in production
 * (set DATABASE_URL=libsql://... and DATABASE_AUTH_TOKEN).
 */

let client: Client | null = null;

export function db(): Client {
  if (client) return client;
  // DATABASE_URL, or the names Vercel's Turso integration creates
  let url = process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL;
  const authToken = process.env.DATABASE_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN;
  if (!url && process.env.VERCEL) {
    throw new Error("No database configured: set TURSO_DATABASE_URL/TURSO_AUTH_TOKEN (or DATABASE_URL/DATABASE_AUTH_TOKEN). A local SQLite file cannot persist on Vercel.");
  }
  if (!url) {
    const dir = path.join(process.cwd(), "data");
    fs.mkdirSync(dir, { recursive: true });
    url = `file:${path.join(dir, "growth.db")}`;
  }
  client = createClient({ url, authToken });
  return client;
}

export function setTestClient(c: Client) {
  client = c;
  schemaReady = null;
}

export const DATASETS = ["orig2025", "plan2026"] as const;
export type DatasetId = (typeof DATASETS)[number];
export const DATASET_LABEL: Record<DatasetId, string> = {
  orig2025: "CampusFest 2025 (original)",
  plan2026: "CampusFest 2026 plan",
};
export function isDataset(x: unknown): x is DatasetId {
  return typeof x === "string" && (DATASETS as readonly string[]).includes(x);
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS meta (dataset TEXT PRIMARY KEY, version INTEGER NOT NULL DEFAULT 0, seeded_at TEXT, import_report TEXT)`,
  `CREATE TABLE IF NOT EXISTS event (dataset TEXT PRIMARY KEY, name TEXT, history_start TEXT, history_end TEXT, starts_at TEXT, ends_at TEXT, timezone TEXT, currency TEXT, notes TEXT)`,
  `CREATE TABLE IF NOT EXISTS targets (dataset TEXT, version TEXT, effective_at TEXT, identified_goal INTEGER, registration_goal INTEGER, visitor_goal INTEGER, budget INTEGER, PRIMARY KEY (dataset, version))`,
  `CREATE TABLE IF NOT EXISTS owners (dataset TEXT, owner_id TEXT, name TEXT, PRIMARY KEY (dataset, owner_id))`,
  `CREATE TABLE IF NOT EXISTS campaigns (dataset TEXT, campaign_id TEXT, name TEXT, channel TEXT, owner_id TEXT, budget INTEGER, status TEXT, planned_start TEXT, planned_end TEXT, objective TEXT, audience TEXT, kind TEXT DEFAULT 'campaign', PRIMARY KEY (dataset, campaign_id))`,
  `CREATE TABLE IF NOT EXISTS daily_marketing (dataset TEXT, activity_id TEXT, campaign_id TEXT, activity_date TEXT, impressions INTEGER, clicks INTEGER, reach INTEGER, sessions INTEGER, reg_starts INTEGER, spend INTEGER, platform TEXT, PRIMARY KEY (dataset, activity_id))`,
  `CREATE TABLE IF NOT EXISTS people (dataset TEXT, person_id TEXT, person_type TEXT, first_seen_at TEXT, first_touch_source TEXT, first_campaign_id TEXT, PRIMARY KEY (dataset, person_id))`,
  `CREATE TABLE IF NOT EXISTS interactions (dataset TEXT, interaction_id TEXT, person_id TEXT, campaign_id TEXT, occurred_at TEXT, event_type TEXT, PRIMARY KEY (dataset, interaction_id))`,
  `CREATE TABLE IF NOT EXISTS registrations (dataset TEXT, registration_id TEXT, person_id TEXT, campaign_id TEXT, registered_at TEXT, PRIMARY KEY (dataset, registration_id))`,
  `CREATE TABLE IF NOT EXISTS reg_history (dataset TEXT, history_id TEXT, registration_id TEXT, person_id TEXT, campaign_id TEXT, effective_at TEXT, status TEXT, PRIMARY KEY (dataset, history_id))`,
  `CREATE TABLE IF NOT EXISTS checkins (dataset TEXT, event_id TEXT, person_id TEXT, registration_id TEXT, campaign_id TEXT, occurred_at TEXT, result TEXT, verification TEXT, source TEXT, PRIMARY KEY (dataset, event_id))`,
  // Aggregate manual metric entries (used for 2026 plan actuals, which have no person-level records yet)
  `CREATE TABLE IF NOT EXISTS manual_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, dataset TEXT, campaign_id TEXT, entry_date TEXT, metric TEXT, value INTEGER, note TEXT)`,
  `CREATE TABLE IF NOT EXISTS bets (dataset TEXT, bet_id TEXT, name TEXT, description TEXT, campaign_ids TEXT, delta_base REAL, delta_stretch REAL, cost INTEGER, weeks TEXT, confidence REAL, status TEXT, PRIMARY KEY (dataset, bet_id))`,
  `CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, dataset TEXT, title TEXT NOT NULL, description TEXT, campaign_id TEXT, bet_id TEXT, owner_id TEXT, due_date TEXT, status TEXT DEFAULT 'todo', priority TEXT DEFAULT 'medium', source TEXT DEFAULT 'manual', rationale TEXT, created_at TEXT, updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS settings (dataset TEXT, key TEXT, value TEXT, PRIMARY KEY (dataset, key))`,
  `CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, dataset TEXT, actor TEXT, entity TEXT, entity_id TEXT, action TEXT, before TEXT, after TEXT, at TEXT, via TEXT)`,
  // gzipped JSON snapshot of a dataset's rows at a version: one small read instead of 14 large ones on cold start
  `CREATE TABLE IF NOT EXISTS snapshots (dataset TEXT, version INTEGER, payload BLOB, created_at TEXT, PRIMARY KEY (dataset, version))`,
  // cross-instance lock so only one serverless instance seeds an empty database
  `CREATE TABLE IF NOT EXISTS seed_lock (dataset TEXT PRIMARY KEY, taken_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS chat_sessions (id TEXT PRIMARY KEY, messages TEXT NOT NULL, pending_events TEXT, created_at TEXT, updated_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS ix_tasks_ds ON tasks(dataset)`,
  `CREATE INDEX IF NOT EXISTS ix_audit_ds ON audit_log(dataset, id)`,
];

let schemaReady: Promise<void> | null = null;
export function ensureSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = db()
      .batch(SCHEMA, "write")
      .then(() => undefined)
      .catch((e) => {
        schemaReady = null;
        throw e;
      });
  }
  return schemaReady;
}

export async function q<T = Record<string, unknown>>(sql: string, args: unknown[] = []): Promise<T[]> {
  await ensureSchema();
  const r = await db().execute({ sql, args: args as never });
  return r.rows.map((row) => ({ ...row })) as T[];
}

export async function exec(sql: string, args: unknown[] = []) {
  await ensureSchema();
  const r = await db().execute({ sql, args: args as never });
  if (!/^\s*select/i.test(sql)) lastAnyWrite = Date.now();
  return r;
}

export async function batch(stmts: InStatement[]) {
  await ensureSchema();
  try {
    if (stmts.length <= 60) return await db().batch(stmts, "write");
    // large loads (seeding) go in chunks so remote (HTTP) databases don't hit request-size limits
    const out = [];
    for (let i = 0; i < stmts.length; i += 40) out.push(...(await db().batch(stmts.slice(i, i + 40), "write")));
    return out;
  } finally {
    lastAnyWrite = Date.now();
  }
}

/** Local write tracking: lets the metrics cache skip the version round trip briefly, except right after a write. */
const lastLocalWrite: Partial<Record<DatasetId, number>> = {};
let lastAnyWrite = 0;
export function markWrite(dataset: DatasetId) {
  lastLocalWrite[dataset] = Date.now();
}
/** Most recent write by this instance that could affect `dataset` (marked both before and after commit). */
export function lastWriteAt(dataset: DatasetId) {
  return Math.max(lastLocalWrite[dataset] ?? 0, lastAnyWrite);
}

/** Bump the dataset version so the in-memory metrics cache is invalidated everywhere. */
export async function bumpVersion(dataset: DatasetId) {
  markWrite(dataset);
  await exec(
    `INSERT INTO meta (dataset, version) VALUES (?, 1) ON CONFLICT(dataset) DO UPDATE SET version = version + 1`,
    [dataset],
  );
}

export async function getVersion(dataset: DatasetId): Promise<number | null> {
  const rows = await q<{ version: number }>(`SELECT version FROM meta WHERE dataset = ?`, [dataset]);
  return rows.length ? Number(rows[0].version) : null;
}

export function nowIST(): string {
  // Wall-clock IST timestamp, ISO without offset (matches the dataset convention)
  const d = new Date(Date.now() + 5.5 * 3600 * 1000);
  return d.toISOString().slice(0, 19);
}
