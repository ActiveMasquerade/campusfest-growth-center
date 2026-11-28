import type { InStatement } from "@libsql/client";
import { batch, bumpVersion, exec, markWrite, nowIST, type DatasetId } from "./db";
import { readSource } from "./etl";
import { DEFAULT_ASSUMPTIONS, DEFAULT_RULES, DEFAULT_PROJECTION } from "./defaults";

const DATA_TABLES = [
  "event", "targets", "owners", "campaigns", "daily_marketing", "people", "interactions",
  "registrations", "reg_history", "checkins", "manual_entries", "bets", "settings",
];

function inserts(table: string, cols: string[], rows: unknown[][], chunk = 150): InStatement[] {
  const out: InStatement[] = [];
  for (let i = 0; i < rows.length; i += chunk) {
    const part = rows.slice(i, i + chunk);
    const ph = part.map(() => `(${cols.map(() => "?").join(",")})`).join(",");
    out.push({ sql: `INSERT OR IGNORE INTO ${table} (${cols.join(",")}) VALUES ${ph}`, args: part.flat() as never });
  }
  return out;
}

async function wipe(dataset: DatasetId, includeTasks: boolean) {
  markWrite(dataset);
  const stmts: InStatement[] = [...DATA_TABLES, "snapshots"].map((t) => ({ sql: `DELETE FROM ${t} WHERE dataset = ?`, args: [dataset] }));
  if (includeTasks) stmts.push({ sql: `DELETE FROM tasks WHERE dataset = ?`, args: [dataset] });
  await batch(stmts);
}

function settingsRows(dataset: DatasetId, extra: Record<string, unknown> = {}) {
  const s: Record<string, unknown> = {
    assumptions: DEFAULT_ASSUMPTIONS,
    rules: DEFAULT_RULES,
    projection: DEFAULT_PROJECTION[dataset],
    ...extra,
  };
  return Object.entries(s).map(([k, v]) => [dataset, k, JSON.stringify(v)]);
}

/** Load (or reload) the original 2025 dataset from the xlsx. Tasks are kept unless resetTasks. */
export async function loadOriginal2025({ resetTasks = false, actor = "system" } = {}) {
  const ds: DatasetId = "orig2025";
  const src = readSource();
  await wipe(ds, resetTasks);
  const spendByCampaign = new Map<string, number>();
  for (const d of src.daily) spendByCampaign.set(d.campaign_id, (spendByCampaign.get(d.campaign_id) ?? 0) + d.spend);

  const stmts: InStatement[] = [
    {
      sql: `INSERT OR REPLACE INTO event (dataset,name,history_start,history_end,starts_at,ends_at,timezone,currency,notes) VALUES (?,?,?,?,?,?,?,?,?)`,
      args: [ds, src.event.name, src.event.history_start, src.event.history_end, src.event.starts_at, src.event.ends_at, src.event.timezone, src.event.currency, "Fictional, synthetic source data"],
    },
    ...inserts("targets", ["dataset", "version", "effective_at", "identified_goal", "registration_goal", "visitor_goal", "budget"],
      src.targets.map((t) => [ds, t.version, t.effective_at, t.identified_goal, t.registration_goal, t.visitor_goal, t.budget])),
    ...inserts("owners", ["dataset", "owner_id", "name"], src.owners.map((o) => [ds, o.owner_id, o.name])),
    // 2025 has no per-campaign budget in the source. Planning budget is seeded = actual net spend (labelled assumption).
    ...inserts("campaigns", ["dataset", "campaign_id", "name", "channel", "owner_id", "budget", "status", "planned_start", "planned_end", "objective", "audience", "kind"],
      src.campaigns.map((c) => [ds, c.campaign_id, c.name, c.channel, c.owner_id, spendByCampaign.get(c.campaign_id) ?? 0, "completed", c.planned_start, c.planned_end, c.objective, c.audience, "campaign"])),
    ...inserts("daily_marketing", ["dataset", "activity_id", "campaign_id", "activity_date", "impressions", "clicks", "reach", "sessions", "reg_starts", "spend", "platform"],
      src.daily.map((d) => [ds, d.activity_id, d.campaign_id, d.activity_date, d.impressions, d.clicks, d.reach, d.sessions, d.reg_starts, d.spend, d.platform])),
    ...inserts("people", ["dataset", "person_id", "person_type", "first_seen_at", "first_touch_source", "first_campaign_id"],
      src.people.map((p) => [ds, p.person_id, p.person_type, p.first_seen_at, p.first_touch_source, p.first_campaign_id])),
    ...inserts("interactions", ["dataset", "interaction_id", "person_id", "campaign_id", "occurred_at", "event_type"],
      src.interactions.map((i) => [ds, i.interaction_id, i.person_id, i.campaign_id, i.occurred_at, i.event_type])),
    ...inserts("registrations", ["dataset", "registration_id", "person_id", "campaign_id", "registered_at"],
      src.registrations.map((r) => [ds, r.registration_id, r.person_id, r.campaign_id, r.registered_at])),
    ...inserts("reg_history", ["dataset", "history_id", "registration_id", "person_id", "campaign_id", "effective_at", "status"],
      src.history.map((h) => [ds, h.history_id, h.registration_id, h.person_id, h.campaign_id, h.effective_at, h.status])),
    ...inserts("checkins", ["dataset", "event_id", "person_id", "registration_id", "campaign_id", "occurred_at", "result", "verification", "source"],
      src.checkins.map((c) => [ds, c.event_id, c.person_id, c.registration_id, c.campaign_id, c.occurred_at, c.result, c.verification, c.source])),
    ...inserts("settings", ["dataset", "key", "value"], settingsRows(ds)),
    {
      sql: `INSERT INTO meta (dataset, version, seeded_at, import_report) VALUES (?, 1, ?, ?) ON CONFLICT(dataset) DO UPDATE SET version = version + 1, seeded_at = excluded.seeded_at, import_report = excluded.import_report`,
      args: [ds, nowIST(), JSON.stringify(src.report)],
    },
    {
      sql: `INSERT INTO audit_log (dataset, actor, entity, entity_id, action, before, after, at, via) VALUES (?,?,?,?,?,?,?,?,?)`,
      args: [ds, actor, "dataset", ds, "reset", null, JSON.stringify(src.report), nowIST(), "reset"],
    },
  ];
  await batch(stmts);
  return src.report;
}

/* ------------------------------------------------------------------ 2026 plan */

const PLAN_START = "2026-01-12"; // Monday, ~13 weeks before the assumed 11-12 Apr 2026 event
const addDays = (d: string, n: number) => {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

export const PLAN_2026 = {
  event: { name: "CampusFest 2026 (plan)", history_start: PLAN_START, history_end: "2026-04-19", starts_at: "2026-04-11T10:00:00", ends_at: "2026-04-12T20:00:00" },
  targets: [
    { version: "2026 base plan", effective_at: `${PLAN_START}T09:00:00`, identified_goal: 3940, registration_goal: 3150, visitor_goal: 2630, budget: 300000 },
  ],
  stretch: { identified_goal: 4170, registration_goal: 3420, visitor_goal: 3100, budget: 300000 },
  campaigns: [
    ["C01", "Campus Ambassadors", "ambassadors", "T03", 50000, "Ambassadors paid per verified attendee (bet 5)"],
    ["C02", "Paid Social", "paid_social", "T04", 45000, "Cut to best-performing audiences; guardrail ₹/reg ≤ 200, opt-out ≤ 10%"],
    ["C03", "Creator Partners", "creators", "T05", 20000, "Cut to top creators only"],
    ["C04", "College Partnerships", "college_partners", "T03", 60000, "Club partnerships with group passes (bet 2)"],
    ["C05", "Student Referrals", "referrals", "T06", 45000, "Squad referral links (bet 1)"],
    ["C06", "Organic Search", "organic", "T04", 20000, "Listings, Maps/SEO capture (bet 3)"],
    ["C07", "Community Groups", "community", "T05", 20000, "WhatsApp/Discord community capture (bet 3)"],
    ["C08", "Show-up engine & walk-in activation", "reserve", "T06", 40000, "Re-confirm T-7/T-1, QR pass, recover unfinished forms, day-of kiosks (bets 4 and 5)"],
  ] as const,
  bets: [
    ["B1", "Squad referral links", "3 friends checked in = fast-lane + merch", ["C05"], 251, 301, 26000, "1–10", 0.8],
    ["B2", "College club partnerships, group passes", "Sign clubs with group passes; regs/club and confirm % as leading indicators", ["C04"], 240, 288, 29000, "1–8", 0.8],
    ["B3", "Search + community capture", "Listings, Maps/SEO, WhatsApp/Discord", ["C06", "C07"], 83, 100, 10000, "0–10", 0.7],
    ["B4", "Show-up & completion engine", "WhatsApp re-confirm T-7/T-1, QR pass, recover the 275 unfinished forms", ["C08"], 182, 347, 25000, "4–11", 0.5],
    ["B5", "Ambassadors paid per verified attendee + day-of kiosks", "Pay ambassadors per verified check-in; kiosks for walk-ins", ["C01", "C08"], 75, 234, 23000, "2–12", 0.5],
  ] as const,
  tasks: [
    ["Launch squad referral links and reward rules", "C05", "B1", "T06", 1, "high"],
    ["Referral day-14 readout: invite→reg % vs 15% / 8% thresholds", "C05", "B1", "T06", 2, "high"],
    ["Sign first 20 college clubs on group-pass tier", "C04", "B2", "T03", 3, "high"],
    ["Club readout: regs/club and confirm % (scale if ≥15 regs & ≥85%)", "C04", "B2", "T03", 4, "medium"],
    ["Publish festival listings + Google Maps/SEO pages", "C06", "B3", "T04", 1, "medium"],
    ["Set up WhatsApp/Discord community capture flows", "C07", "B3", "T05", 2, "medium"],
    ["Build re-confirm sequence (T-7/T-1) with 10% holdout", "C08", "B4", "T06", 8, "high"],
    ["Recover unfinished registration forms (275 in 2025)", "C08", "B4", "T06", 5, "medium"],
    ["Move ambassadors to pay-per-verified-attendee", "C01", "B5", "T03", 2, "medium"],
    ["Trim paid social to best audiences; enforce ₹200/reg and 10% opt-out guardrail", "C02", null, "T04", 1, "high"],
    ["Cut creators to top performers (≤ ₹20k)", "C03", null, "T05", 1, "medium"],
    ["Day-30 reallocation gate review", null, null, "T03", 4, "high"],
    ["T-14: shift remaining spend to show-up engine", "C08", "B4", "T06", 11, "high"],
  ] as const,
};

/** Simulated early 2026 actuals (3 weeks), clearly labelled; lets the dashboard show pace and alerts. */
function simulatedActuals() {
  // weekly [spend, impressions, clicks, sessions, regStarts, identified, registrations] per campaign (weeks 1..3)
  const w: Record<string, number[][]> = {
    C01: [[3200, 9000, 330, 250, 60, 40, 34], [3600, 9800, 350, 270, 66, 44, 38], [3800, 10100, 360, 280, 70, 46, 40]],
    C02: [[4200, 15000, 310, 240, 55, 38, 24], [4600, 16500, 330, 255, 52, 36, 21], [5200, 17800, 335, 250, 48, 33, 19]],
    C03: [[1500, 5500, 130, 100, 20, 12, 8], [1600, 5800, 140, 105, 22, 12, 9], [1500, 5600, 135, 100, 21, 11, 8]],
    C04: [[2500, 11000, 480, 360, 70, 40, 33], [4500, 16000, 690, 520, 110, 70, 62], [5000, 17500, 760, 560, 125, 80, 72]],
    C05: [[1500, 4000, 190, 150, 40, 26, 22], [2800, 6000, 300, 240, 70, 52, 46], [3200, 7200, 360, 290, 92, 70, 63]],
    C06: [[1200, 4800, 170, 140, 30, 20, 17], [1400, 5200, 185, 150, 33, 22, 19], [1500, 5600, 195, 160, 36, 24, 21]],
    C07: [[900, 3200, 120, 95, 20, 13, 11], [1300, 3900, 145, 115, 24, 16, 13], [1500, 4300, 160, 125, 27, 18, 15]],
    C08: [[0, 0, 0, 0, 0, 0, 0], [500, 0, 0, 0, 0, 0, 0], [800, 0, 0, 0, 0, 0, 0]],
  };
  const daily: unknown[][] = [];
  const manual: unknown[][] = [];
  for (const [cid, weeks] of Object.entries(w)) {
    weeks.forEach((v, i) => {
      const d = addDays(PLAN_START, 7 * i + 6); // Sunday of each week
      daily.push(["plan2026", `SIM-${cid}-W${i + 1}`, cid, d, v[1], v[2], Math.round(v[1] * 0.55), v[3], v[4], v[0], "simulated 2026 weekly entry"]);
      if (v[5]) manual.push(["plan2026", cid, d, "identified", v[5], "simulated weekly entry"]);
      if (v[6]) manual.push(["plan2026", cid, d, "registrations", v[6], "simulated weekly entry"]);
      if (v[6]) manual.push(["plan2026", cid, d, "confirmed", Math.round(v[6] * 0.85), "simulated weekly entry"]);
    });
  }
  return { daily, manual };
}

export async function seedPlan2026({ resetTasks = true, actor = "system" } = {}) {
  const ds: DatasetId = "plan2026";
  await wipe(ds, resetTasks);
  const P = PLAN_2026;
  const sim = simulatedActuals();
  const stmts: InStatement[] = [
    {
      sql: `INSERT OR REPLACE INTO event (dataset,name,history_start,history_end,starts_at,ends_at,timezone,currency,notes) VALUES (?,?,?,?,?,?,?,?,?)`,
      args: [ds, P.event.name, P.event.history_start, P.event.history_end, P.event.starts_at, P.event.ends_at, "Asia/Kolkata", "INR", "Plan dataset. Event dates 11–12 Apr 2026 are an assumption. Weeks 1–3 actuals are SIMULATED for demonstration."],
    },
    ...inserts("targets", ["dataset", "version", "effective_at", "identified_goal", "registration_goal", "visitor_goal", "budget"],
      P.targets.map((t) => [ds, t.version, t.effective_at, t.identified_goal, t.registration_goal, t.visitor_goal, t.budget])),
    ...inserts("owners", ["dataset", "owner_id", "name"], [["T03", "Meera Iyer"], ["T04", "Arjun Verma"], ["T05", "Nisha Rao"], ["T06", "Dev Malhotra"]].map((o) => [ds, ...o])),
    ...inserts("campaigns", ["dataset", "campaign_id", "name", "channel", "owner_id", "budget", "status", "planned_start", "planned_end", "objective", "audience", "kind"],
      P.campaigns.map((c) => [ds, c[0], c[1], c[2], c[3], c[4], "active", `${PLAN_START}T09:00:00`, "2026-04-12T20:00:00", c[5], "", c[2] === "reserve" ? "initiative" : "campaign"])),
    ...inserts("bets", ["dataset", "bet_id", "name", "description", "campaign_ids", "delta_base", "delta_stretch", "cost", "weeks", "confidence", "status"],
      P.bets.map((b) => [ds, b[0], b[1], b[2], JSON.stringify(b[3]), b[4], b[5], b[6], b[7], b[8], "planned"])),
    ...inserts("daily_marketing", ["dataset", "activity_id", "campaign_id", "activity_date", "impressions", "clicks", "reach", "sessions", "reg_starts", "spend", "platform"], sim.daily),
    ...inserts("manual_entries", ["dataset", "campaign_id", "entry_date", "metric", "value", "note"], sim.manual),
    ...inserts("settings", ["dataset", "key", "value"], settingsRows(ds, { stretch_targets: P.stretch })),
    {
      sql: `INSERT INTO meta (dataset, version, seeded_at, import_report) VALUES (?, 1, ?, ?) ON CONFLICT(dataset) DO UPDATE SET version = version + 1, seeded_at = excluded.seeded_at`,
      args: [ds, nowIST(), null],
    },
    {
      sql: `INSERT INTO audit_log (dataset, actor, entity, entity_id, action, before, after, at, via) VALUES (?,?,?,?,?,?,?,?,?)`,
      args: [ds, actor, "dataset", ds, "reset", null, null, nowIST(), "reset"],
    },
  ];
  if (resetTasks) {
    const now = nowIST();
    stmts.push(
      ...inserts("tasks", ["dataset", "title", "campaign_id", "bet_id", "owner_id", "due_date", "status", "priority", "source", "rationale", "created_at", "updated_at"],
        P.tasks.map((t) => [ds, t[0], t[1], t[2], t[3], addDays(PLAN_START, 7 * t[4] - 3), t[4] <= 2 ? "done" : t[4] <= 3 ? "in_progress" : "todo", t[5], "manual", "Seeded from the 2026 strategy deck", now, now])),
    );
  }
  await batch(stmts);
}

export async function resetDataset(dataset: DatasetId, opts: { resetTasks?: boolean; actor?: string } = {}) {
  if (dataset === "orig2025") return loadOriginal2025(opts);
  await seedPlan2026({ resetTasks: opts.resetTasks ?? true, actor: opts.actor });
  return null;
}

let seeding: Promise<void> | null = null;
/** Seed on first use (e.g. a fresh Turso database on Vercel). One seed at a time per instance. */
export function ensureSeeded() {
  seeding ??= doEnsureSeeded().finally(() => { seeding = null; });
  return seeding;
}
async function doEnsureSeeded() {
  const { q, exec } = await import("./db");
  for (const ds of ["orig2025", "plan2026"] as const) {
    const have = await q(`SELECT 1 FROM meta WHERE dataset=?`, [ds]);
    if (have.length) continue;
    // Take a database-level lock; other instances wait for the winner instead of seeding concurrently.
    await exec(`DELETE FROM seed_lock WHERE dataset=? AND taken_at < ?`, [ds, Date.now() - 180_000]); // stale lock
    const got = await exec(`INSERT OR IGNORE INTO seed_lock (dataset, taken_at) VALUES (?, ?)`, [ds, Date.now()]);
    if (got.rowsAffected === 1) {
      try {
        if (!(await q(`SELECT 1 FROM meta WHERE dataset=?`, [ds])).length) {
          if (ds === "orig2025") await loadOriginal2025();
          else await seedPlan2026();
        }
      } finally {
        await exec(`DELETE FROM seed_lock WHERE dataset=?`, [ds]);
      }
    } else {
      for (let i = 0; i < 120; i++) {
        if ((await q(`SELECT 1 FROM meta WHERE dataset=?`, [ds])).length) break;
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
  }
}

export { bumpVersion, exec };
