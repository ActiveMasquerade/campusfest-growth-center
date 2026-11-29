/**
 * THE metrics layer. Every number shown in the dashboard and every number the copilot
 * quotes comes from these functions, so they cannot disagree.
 *
 * Rules applied everywhere (see README §3):
 *  - dedup by stable ID (done at load; DB primary keys enforce it)
 *  - external people only for people/registration/attendance metrics
 *  - verified attendance = result 'admitted' AND verification 'verified'; unique by person_id
 *  - "as of D" = end of D in IST; nothing later than that leaks into a snapshot
 *  - registration status at D = latest history row with effective_at <= end of D
 *  - anonymous counts (impressions, clicks, sessions, form starts) are never added to people
 */
import { gzipSync, gunzipSync } from "node:zlib";
import { batch, q, getVersion, lastWriteAt, type DatasetId } from "./db";
import { ensureSeeded } from "./seed";
import { DEFAULT_ASSUMPTIONS, DEFAULT_PROJECTION, DEFAULT_RULES, type Flag, type ModelAssumptions, type ProjectionSettings, type Rule, type RuleMetric } from "./defaults";

/* ------------------------------------------------------------------ types */

export interface EventInfo { name: string; history_start: string; history_end: string; starts_at: string; ends_at: string; notes: string | null }
export interface Target { version: string; effective_at: string; identified_goal: number; registration_goal: number; visitor_goal: number; budget: number }
export interface Campaign { campaign_id: string; name: string; channel: string; owner_id: string; owner_name: string; budget: number; status: string; planned_start: string; planned_end: string; objective: string; kind: string }
interface Daily { activity_id: string; campaign_id: string; activity_date: string; impressions: number; clicks: number; reach: number; sessions: number; reg_starts: number; spend: number }
interface Person { person_id: string; person_type: string; first_seen_at: string; first_touch_source: string; first_campaign_id: string | null }
interface Interaction { person_id: string; campaign_id: string | null; occurred_at: string; event_type: string }
interface Registration { registration_id: string; person_id: string; campaign_id: string | null; registered_at: string }
interface History { registration_id: string; effective_at: string; status: string }
interface Checkin { event_id: string; person_id: string; registration_id: string | null; campaign_id: string | null; occurred_at: string; result: string; verification: string; source: string }
interface Manual { campaign_id: string; entry_date: string; metric: string; value: number }
export interface Bet { bet_id: string; name: string; description: string; campaign_ids: string[]; delta_base: number; delta_stretch: number; cost: number; weeks: string; confidence: number; status: string }

export interface Data {
  dataset: DatasetId;
  version: number;
  event: EventInfo;
  targets: Target[];
  owners: Record<string, string>;
  campaigns: Campaign[];
  daily: Daily[];
  people: Map<string, Person>;
  interactions: Interaction[];
  registrations: Registration[];
  historyByReg: Map<string, History[]>;
  checkins: Checkin[];
  manual: Manual[];
  bets: Bet[];
  assumptions: { base: ModelAssumptions; stretch: ModelAssumptions };
  rules: Rule[];
  projection: ProjectionSettings;
  stretchTargets: Omit<Target, "version" | "effective_at"> | null;
  importReport: Record<string, { raw: number; kept: number; duplicates: number }> | null;
}

/* ------------------------------------------------------------------ loading */

const cache = new Map<DatasetId, { data: Data; checkedAt: number }>();
/** How long a version check is trusted. Writes made by this instance invalidate immediately;
 *  writes from another serverless instance are picked up within this window. */
const VERSION_TTL_MS = 3000;

export async function getData(dataset: DatasetId): Promise<Data> {
  const hit = cache.get(dataset);
  const now = Date.now();
  if (hit && now - hit.checkedAt < VERSION_TTL_MS && lastWriteAt(dataset) < hit.checkedAt) return hit.data;
  let v = await getVersion(dataset);
  if (v === null) {
    await ensureSeeded();
    v = (await getVersion(dataset)) ?? 0;
  }
  if (hit && hit.data.version === v) {
    hit.checkedAt = Date.now();
    return hit.data;
  }
  const d = await load(dataset, v);
  cache.set(dataset, { data: d, checkedAt: Date.now() });
  return d;
}

const n = (x: unknown) => Number(x ?? 0);
const s = (x: unknown) => (x === null || x === undefined ? null : String(x));

type Rows = Record<string, unknown>[];
type RawTables = [Rows, Rows, Rows, Rows, Rows, Rows, Rows, Rows, Rows, Rows, Rows, Rows, { key: string; value: string }[], { import_report: string | null }[]];

async function readSnapshot(ds: DatasetId, version: number): Promise<RawTables | null> {
  try {
    const r = await q<{ payload: ArrayBuffer | Uint8Array }>(`SELECT payload FROM snapshots WHERE dataset=? AND version=?`, [ds, version]);
    if (!r.length || !r[0].payload) return null;
    const buf = Buffer.from(r[0].payload instanceof Uint8Array ? r[0].payload : new Uint8Array(r[0].payload));
    return JSON.parse(gunzipSync(buf).toString("utf8")) as RawTables;
  } catch {
    return null;
  }
}

async function writeSnapshot(ds: DatasetId, version: number, tables: RawTables) {
  try {
    const payload = gzipSync(Buffer.from(JSON.stringify(tables)), { level: 6 });
    await batch([
      { sql: `INSERT OR REPLACE INTO snapshots (dataset, version, payload, created_at) VALUES (?,?,?,?)`, args: [ds, version, new Uint8Array(payload), new Date().toISOString()] },
      { sql: `DELETE FROM snapshots WHERE dataset=? AND version<>?`, args: [ds, version] },
    ]);
  } catch {
    /* a snapshot is only an optimisation */
  }
}

async function readTables(ds: DatasetId): Promise<RawTables> {
  return Promise.all([
    q(`SELECT * FROM event WHERE dataset=?`, [ds]),
    q(`SELECT * FROM targets WHERE dataset=? ORDER BY effective_at`, [ds]),
    q(`SELECT * FROM owners WHERE dataset=?`, [ds]),
    q(`SELECT * FROM campaigns WHERE dataset=? ORDER BY campaign_id`, [ds]),
    q(`SELECT * FROM daily_marketing WHERE dataset=?`, [ds]),
    q(`SELECT * FROM people WHERE dataset=?`, [ds]),
    q(`SELECT person_id, campaign_id, occurred_at, event_type FROM interactions WHERE dataset=?`, [ds]),
    q(`SELECT * FROM registrations WHERE dataset=?`, [ds]),
    q(`SELECT registration_id, effective_at, status, history_id FROM reg_history WHERE dataset=? ORDER BY registration_id, effective_at, (history_id LIKE 'MAN-%'), history_id`, [ds]),
    q(`SELECT * FROM checkins WHERE dataset=?`, [ds]),
    q(`SELECT * FROM manual_entries WHERE dataset=?`, [ds]),
    q(`SELECT * FROM bets WHERE dataset=? ORDER BY bet_id`, [ds]),
    q<{ key: string; value: string }>(`SELECT key, value FROM settings WHERE dataset=?`, [ds]),
    q<{ import_report: string | null }>(`SELECT import_report FROM meta WHERE dataset=?`, [ds]),
  ]) as Promise<RawTables>;
}

async function load(ds: DatasetId, version: number): Promise<Data> {
  let tables = await readSnapshot(ds, version);
  if (!tables) {
    tables = await readTables(ds);
    await writeSnapshot(ds, version, tables);
  }
  const [ev, targets, owners, camps, daily, people, inter, regs, hist, chk, manual, bets, settings, meta] = tables;
  const ownerMap: Record<string, string> = {};
  for (const o of owners) ownerMap[String(o.owner_id)] = String(o.name);
  const st: Record<string, unknown> = {};
  for (const r of settings) st[r.key] = JSON.parse(r.value);
  const historyByReg = new Map<string, History[]>();
  for (const h of hist) {
    const id = String(h.registration_id);
    if (!historyByReg.has(id)) historyByReg.set(id, []);
    historyByReg.get(id)!.push({ registration_id: id, effective_at: String(h.effective_at), status: String(h.status) });
  }
  const e = ev[0] ?? {};
  return {
    dataset: ds,
    version,
    event: { name: String(e.name), history_start: String(e.history_start), history_end: String(e.history_end), starts_at: String(e.starts_at), ends_at: String(e.ends_at), notes: s(e.notes) },
    targets: targets.map((t) => ({ version: String(t.version), effective_at: String(t.effective_at), identified_goal: n(t.identified_goal), registration_goal: n(t.registration_goal), visitor_goal: n(t.visitor_goal), budget: n(t.budget) })),
    owners: ownerMap,
    campaigns: camps.map((c) => ({ campaign_id: String(c.campaign_id), name: String(c.name), channel: String(c.channel), owner_id: String(c.owner_id), owner_name: ownerMap[String(c.owner_id)] ?? String(c.owner_id), budget: n(c.budget), status: String(c.status), planned_start: String(c.planned_start ?? ""), planned_end: String(c.planned_end ?? ""), objective: String(c.objective ?? ""), kind: String(c.kind ?? "campaign") })),
    daily: daily.map((d) => ({ activity_id: String(d.activity_id), campaign_id: String(d.campaign_id), activity_date: String(d.activity_date), impressions: n(d.impressions), clicks: n(d.clicks), reach: n(d.reach), sessions: n(d.sessions), reg_starts: n(d.reg_starts), spend: n(d.spend) })),
    people: new Map(people.map((p) => [String(p.person_id), { person_id: String(p.person_id), person_type: String(p.person_type), first_seen_at: String(p.first_seen_at), first_touch_source: String(p.first_touch_source), first_campaign_id: s(p.first_campaign_id) }])),
    interactions: inter.map((i) => ({ person_id: String(i.person_id), campaign_id: s(i.campaign_id), occurred_at: String(i.occurred_at), event_type: String(i.event_type) })),
    registrations: regs.map((r) => ({ registration_id: String(r.registration_id), person_id: String(r.person_id), campaign_id: s(r.campaign_id), registered_at: String(r.registered_at) })),
    historyByReg,
    checkins: chk.map((c) => ({ event_id: String(c.event_id), person_id: String(c.person_id), registration_id: s(c.registration_id), campaign_id: s(c.campaign_id), occurred_at: String(c.occurred_at), result: String(c.result), verification: String(c.verification), source: String(c.source) })),
    manual: manual.map((m) => ({ campaign_id: String(m.campaign_id), entry_date: String(m.entry_date), metric: String(m.metric), value: n(m.value) })),
    bets: bets.map((b) => ({ bet_id: String(b.bet_id), name: String(b.name), description: String(b.description ?? ""), campaign_ids: JSON.parse(String(b.campaign_ids ?? "[]")), delta_base: n(b.delta_base), delta_stretch: n(b.delta_stretch), cost: n(b.cost), weeks: String(b.weeks ?? ""), confidence: n(b.confidence), status: String(b.status ?? "planned") })),
    assumptions: (st.assumptions as Data["assumptions"]) ?? DEFAULT_ASSUMPTIONS,
    rules: (st.rules as Rule[]) ?? DEFAULT_RULES,
    projection: (st.projection as ProjectionSettings) ?? DEFAULT_PROJECTION[ds],
    stretchTargets: (st.stretch_targets as Data["stretchTargets"]) ?? null,
    importReport: meta[0]?.import_report ? JSON.parse(meta[0].import_report) : null,
  };
}

/* ------------------------------------------------------------------ helpers */

export const eod = (d: string) => `${d}T23:59:59`;
export const addDays = (d: string, k: number) => {
  const t = new Date(d.slice(0, 10) + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + k);
  return t.toISOString().slice(0, 10);
};
export const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(b.slice(0, 10) + "T00:00:00Z") - Date.parse(a.slice(0, 10) + "T00:00:00Z")) / 86400000);
const div = (a: number, b: number) => (b ? a / b : null);
const r1 = (x: number | null) => (x === null ? null : Math.round(x * 10) / 10);
const r4 = (x: number | null) => (x === null ? null : Math.round(x * 10000) / 10000);

/** Date ranges for the header, from one small query (the layout must not load whole datasets). */
let rangeCache: { at: number; value: Record<DatasetId, { min: string; max: string; def: string }> } | null = null;
export async function getRanges(): Promise<Record<DatasetId, { min: string; max: string; def: string }>> {
  if (rangeCache && Date.now() - rangeCache.at < VERSION_TTL_MS && lastWriteAt("orig2025") < rangeCache.at && lastWriteAt("plan2026") < rangeCache.at) return rangeCache.value;
  const rows = await q<{ dataset: DatasetId; history_start: string; history_end: string; last_daily: string | null; last_manual: string | null }>(
    `SELECT e.dataset, e.history_start, e.history_end,
       (SELECT MAX(activity_date) FROM daily_marketing d WHERE d.dataset = e.dataset) AS last_daily,
       (SELECT MAX(entry_date) FROM manual_entries m WHERE m.dataset = e.dataset) AS last_manual
     FROM event e`,
  );
  const fallback = { orig2025: { min: "2025-01-15", max: "2025-04-20", def: "2025-04-20" }, plan2026: { min: "2026-01-12", max: "2026-04-19", def: "2026-02-01" } };
  const value = { ...fallback };
  for (const r of rows) {
    const def = r.dataset === "plan2026" ? [r.last_daily, r.last_manual].filter(Boolean).sort().at(-1) ?? r.history_start : r.history_end;
    value[r.dataset] = { min: r.history_start, max: r.history_end, def: def as string };
  }
  rangeCache = { at: Date.now(), value };
  return value;
}

export function defaultAsOf(d: Data): string {
  if (d.dataset === "plan2026") {
    const dates = [...d.daily.map((x) => x.activity_date), ...d.manual.map((m) => m.entry_date)];
    return dates.length ? dates.sort().at(-1)! : d.event.history_start;
  }
  return d.event.history_end;
}

export function clampAsOf(d: Data, asOf?: string | null): string {
  if (!asOf || !/^\d{4}-\d{2}-\d{2}$/.test(asOf)) return defaultAsOf(d);
  return asOf;
}

const isExternal = (d: Data, pid: string) => d.people.get(pid)?.person_type === "external";

export function targetAt(d: Data, asOf: string): Target | null {
  const c = eod(asOf);
  const eligible = d.targets.filter((t) => t.effective_at <= c);
  return eligible.at(-1) ?? null;
}

function statusAt(d: Data, regId: string, cutoff: string): string | null {
  const h = d.historyByReg.get(regId);
  if (!h) return null;
  let cur: string | null = null;
  for (const row of h) {
    if (row.effective_at <= cutoff) cur = row.status;
    else break;
  }
  return cur;
}

/** Person-level snapshot at end of asOf. External only. */
function snapshot(d: Data, asOf: string) {
  const c = eod(asOf);
  const identified = new Map<string, Person>();
  for (const p of d.people.values()) if (p.person_type === "external" && p.first_seen_at <= c) identified.set(p.person_id, p);

  const regByPerson = new Map<string, Registration>();
  for (const r of d.registrations) {
    if (r.registered_at > c || !isExternal(d, r.person_id)) continue;
    const prev = regByPerson.get(r.person_id);
    if (!prev || r.registered_at < prev.registered_at) regByPerson.set(r.person_id, r);
  }
  const statusByPerson = new Map<string, string>();
  for (const [pid, r] of regByPerson) statusByPerson.set(pid, statusAt(d, r.registration_id, c) ?? "interested");

  const admissionsByPerson = new Map<string, Checkin[]>();
  for (const k of d.checkins) {
    if (k.occurred_at > c || k.result !== "admitted" || k.verification !== "verified" || !isExternal(d, k.person_id)) continue;
    if (!admissionsByPerson.has(k.person_id)) admissionsByPerson.set(k.person_id, []);
    admissionsByPerson.get(k.person_id)!.push(k);
  }
  return { cutoff: c, identified, regByPerson, statusByPerson, admissionsByPerson };
}

function manualSum(d: Data, asOf: string, metric: string, campaignId?: string, from?: string) {
  let t = 0;
  for (const m of d.manual) {
    if (m.metric !== metric || m.entry_date > asOf) continue;
    if (from && m.entry_date < from) continue;
    if (campaignId && m.campaign_id !== campaignId) continue;
    t += m.value;
  }
  return t;
}

function spendBetween(d: Data, from: string | null, to: string, campaignId?: string) {
  let t = 0;
  for (const x of d.daily) {
    if (x.activity_date > to || (from && x.activity_date < from)) continue;
    if (campaignId && x.campaign_id !== campaignId) continue;
    t += x.spend;
  }
  return t;
}

/* ------------------------------------------------------------------ KPIs */

export function eventPhase(d: Data, asOf: string): "pre_event" | "during_event" | "post_event" {
  const c = eod(asOf);
  if (c < d.event.starts_at) return "pre_event";
  if (asOf <= d.event.ends_at.slice(0, 10)) return "during_event";
  return "post_event";
}

export function getKpis(d: Data, asOf: string) {
  const snap = snapshot(d, asOf);
  const status: Record<string, number> = { confirmed: 0, cancelled: 0, waitlisted: 0, interested: 0 };
  for (const st of snap.statusByPerson.values()) status[st] = (status[st] ?? 0) + 1;
  const identified = snap.identified.size + manualSum(d, asOf, "identified");
  const registered = snap.regByPerson.size + manualSum(d, asOf, "registrations");
  const confirmed = status.confirmed + manualSum(d, asOf, "confirmed");
  let regVisitors = 0, walkins = 0;
  for (const pid of snap.admissionsByPerson.keys()) {
    if (snap.regByPerson.has(pid)) regVisitors++;
    else walkins++;
  }
  const manualVisitors = manualSum(d, asOf, "visitors");
  const visitors = snap.admissionsByPerson.size + manualVisitors;
  let confirmedAttended = 0;
  for (const [pid, st] of snap.statusByPerson) if (st === "confirmed" && snap.admissionsByPerson.has(pid)) confirmedAttended++;
  const spend = spendBetween(d, null, asOf);
  const target = targetAt(d, asOf);
  const phase = eventPhase(d, asOf);
  const projection = project(d, asOf, { identified, registered, spend, visitors }, phase);
  const pct = (a: number, t?: number) => (t ? r4(a / t) : null);
  return {
    dataset: d.dataset,
    as_of: asOf,
    snapshot_cutoff: snap.cutoff + " IST",
    event_phase: phase,
    target_version: target?.version ?? null,
    target_effective_at: target?.effective_at ?? null,
    identified_external_people: identified,
    registered_external_people: registered,
    status_breakdown: status,
    confirmed,
    unique_verified_visitors: visitors,
    registered_visitors: regVisitors,
    walk_in_visitors: walkins,
    manual_visitor_entries: manualVisitors || undefined,
    show_rate_registered_to_attended: phase === "pre_event" ? null : r4(div(regVisitors, snap.regByPerson.size)),
    confirmed_to_attended: phase === "pre_event" ? null : r4(div(confirmedAttended, status.confirmed)),
    net_spend_inr: spend,
    cost_per_visitor_inr: r1(div(spend, visitors)),
    cost_per_registration_inr: r1(div(spend, registered)),
    targets: target ? { identified: target.identified_goal, registrations: target.registration_goal, visitors: target.visitor_goal, budget_inr: target.budget } : null,
    pct_to_target: target ? { identified: pct(identified, target.identified_goal), registrations: pct(registered, target.registration_goal), visitors: pct(visitors, target.visitor_goal), budget_used: pct(spend, target.budget) } : null,
    over_budget: target ? spend > target.budget : null,
    projection,
  };
}

/** Projected end-of-campaign outcome from the recent pace. Labelled as a projection (assumption-based). */
function project(d: Data, asOf: string, cur: { identified: number; registered: number; spend: number; visitors: number }, phase: string) {
  if (phase !== "pre_event") {
    return { method: "Event has started or finished: projection = actual to date.", identified: cur.identified, registrations: cur.registered, visitors: cur.visitors, spend_inr: cur.spend, assumptions: [] as string[] };
  }
  const w = d.projection.pace_window_days;
  const from = addDays(asOf, -(w - 1));
  const before = addDays(from, -1);
  const prev = getCountsAt(d, before);
  const daysLeft = Math.max(0, daysBetween(asOf, d.event.starts_at.slice(0, 10)) - 1);
  const pace = (now: number, then: number) => (now - then) / w;
  const regs = Math.round(cur.registered + pace(cur.registered, prev.registered) * daysLeft);
  const ident = Math.round(cur.identified + pace(cur.identified, prev.identified) * daysLeft);
  const spend = Math.round(cur.spend + pace(cur.spend, prev.spend) * daysLeft);
  const visitors = Math.round(regs * d.projection.pre_event_show_rate + d.projection.pre_event_walkins);
  return {
    method: `Linear: current + average daily gain over the last ${w} days × ${daysLeft} days left before the event. Visitors = projected registrations × assumed show rate + assumed walk-ins.`,
    identified: ident,
    registrations: regs,
    visitors,
    spend_inr: spend,
    assumptions: [`show rate ${(d.projection.pre_event_show_rate * 100).toFixed(1)}% (assumption)`, `walk-ins ${d.projection.pre_event_walkins} (assumption)`],
  };
}

function getCountsAt(d: Data, asOf: string) {
  const c = eod(asOf);
  let identified = 0;
  for (const p of d.people.values()) if (p.person_type === "external" && p.first_seen_at <= c) identified++;
  const regPeople = new Set<string>();
  for (const r of d.registrations) if (r.registered_at <= c && isExternal(d, r.person_id)) regPeople.add(r.person_id);
  return {
    identified: identified + manualSum(d, asOf, "identified"),
    registered: regPeople.size + manualSum(d, asOf, "registrations"),
    spend: spendBetween(d, null, asOf),
  };
}

/* ------------------------------------------------------------------ campaigns */

export function getCampaignMetrics(d: Data, asOf: string, opts: { campaignIds?: string[]; from?: string } = {}) {
  const snap = snapshot(d, asOf);
  const from = opts.from;
  const fromTs = from ? `${from}T00:00:00` : null;
  const c30 = addDays(asOf, -29);
  const allRows = d.campaigns
    .map((c) => {
      const id = c.campaign_id;
      let impressions = 0, clicks = 0, sessions = 0, regStartsAnon = 0, spend = 0, reach = 0;
      for (const x of d.daily) {
        if (x.campaign_id !== id || x.activity_date > asOf || (from && x.activity_date < from)) continue;
        impressions += x.impressions; clicks += x.clicks; sessions += x.sessions; regStartsAnon += x.reg_starts; spend += x.spend; reach += x.reach;
      }
      let identified = 0;
      for (const p of snap.identified.values()) if (p.first_campaign_id === id && (!fromTs || p.first_seen_at >= fromTs)) identified++;
      identified += manualSum(d, asOf, "identified", id, from);
      let registrants = 0, visitors = 0, confirmed = 0, regs30 = 0;
      const statuses: Record<string, number> = { confirmed: 0, cancelled: 0, waitlisted: 0, interested: 0 };
      const regPersons = new Set<string>();
      for (const [pid, r] of snap.regByPerson) {
        if (r.campaign_id !== id || (fromTs && r.registered_at < fromTs)) continue;
        registrants++;
        regPersons.add(pid);
        const st = snap.statusByPerson.get(pid)!;
        statuses[st] = (statuses[st] ?? 0) + 1;
        if (st === "confirmed") confirmed++;
        if (snap.admissionsByPerson.has(pid)) visitors++;
        if (r.registered_at.slice(0, 10) >= c30) regs30++;
      }
      registrants += manualSum(d, asOf, "registrations", id, from);
      confirmed += manualSum(d, asOf, "confirmed", id, from);
      visitors += manualSum(d, asOf, "visitors", id, from);
      regs30 += manualSum(d, asOf, "registrations", id, c30);
      // identified interactions, by action context (interaction campaign_id)
      let pageVisits = 0, optOuts = 0;
      const starters = new Set<string>();
      for (const i of d.interactions) {
        if (i.campaign_id !== id || i.occurred_at > snap.cutoff || (fromTs && i.occurred_at < fromTs) || !isExternal(d, i.person_id)) continue;
        if (i.event_type === "page_visit") pageVisits++;
        else if (i.event_type === "opted_out") optOuts++;
        else if (i.event_type === "registration_start") starters.add(i.person_id);
      }
      let completed = 0;
      for (const pid of starters) if (snap.regByPerson.has(pid)) completed++;
      const spend30 = spendBetween(d, c30, asOf, id);
      const phase = eventPhase(d, asOf);
      return {
        campaign_id: id,
        name: c.name,
        channel: c.channel,
        owner: c.owner_name,
        owner_id: c.owner_id,
        status: c.status,
        kind: c.kind,
        budget_inr: c.budget,
        spend_inr: spend,
        budget_used: r4(div(spend, c.budget)),
        impressions, clicks, reported_reach_sum: reach, landing_sessions: sessions, anonymous_registration_starts: regStartsAnon,
        ctr: r4(div(clicks, impressions)),
        identified,
        registrants,
        confirmed,
        status_breakdown: statuses,
        confirm_rate: r4(div(confirmed, registrants)),
        visitors,
        show_rate: phase === "pre_event" ? null : r4(div(visitors, registrants)),
        cost_per_reg: r1(div(spend, registrants)),
        cost_per_visitor: phase === "pre_event" ? null : r1(div(spend, visitors)),
        cost_per_reg_30d: r1(div(spend30, regs30)),
        spend_30d: spend30,
        registrations_30d: regs30,
        page_visits: pageVisits,
        opt_outs: optOuts,
        opt_out_rate: r4(div(optOuts, pageVisits)),
        identified_form_starters: starters.size,
        form_completed: completed,
        form_completion: r4(div(completed, starters.size)),
        share_of_spend: null as number | null,
        share_of_registered_visitors: null as number | null,
      };
    });
  // shares are always relative to ALL campaigns, then the optional filter applies
  const totSpend = allRows.reduce((a, r) => a + r.spend_inr, 0);
  const totVis = allRows.reduce((a, r) => a + r.visitors, 0);
  const rows = allRows.filter((r) => !opts.campaignIds?.length || opts.campaignIds.includes(r.campaign_id));
  for (const r of allRows) {
    r.share_of_spend = r4(div(r.spend_inr, totSpend));
    r.share_of_registered_visitors = r4(div(r.visitors, totVis));
  }
  // Unattributed: walk-ins (verified visitors with no registration) and identified people with no first campaign
  let walkins = 0;
  for (const pid of snap.admissionsByPerson.keys()) if (!snap.regByPerson.has(pid)) walkins++;
  let unattribIdentified = 0;
  for (const p of snap.identified.values()) if (!p.first_campaign_id) unattribIdentified++;
  return {
    as_of: asOf,
    from: from ?? null,
    attribution: "identified = People.first_campaign_id (first touch); registrants/visitors/status = Registrations.campaign_id (recorded acquisition source); page visits/opt-outs/form starts = interaction campaign_id (action context). Spend, impressions, clicks, sessions are anonymous daily counts.",
    campaigns: rows,
    unattributed: { identified: unattribIdentified, walk_in_visitors: walkins, note: "Walk-ins attended without a registration; empty campaign ≠ zero acquisition cost." },
  };
}

export type CampaignRow = ReturnType<typeof getCampaignMetrics>["campaigns"][number];

/** Time series by day / week (Mon–Sun) / month. */
export function getSeries(d: Data, asOf: string, group: "day" | "week" | "month", campaignId?: string) {
  const key = (date: string) => {
    if (group === "day") return date;
    if (group === "month") return date.slice(0, 7);
    const dt = new Date(date + "T00:00:00Z");
    const dow = (dt.getUTCDay() + 6) % 7;
    return addDays(date, -dow); // week starting Monday
  };
  const c = eod(asOf);
  const m = new Map<string, { period: string; spend: number; impressions: number; clicks: number; sessions: number; identified: number; registrations: number; visitors: number }>();
  const get = (k: string) => {
    if (!m.has(k)) m.set(k, { period: k, spend: 0, impressions: 0, clicks: 0, sessions: 0, identified: 0, registrations: 0, visitors: 0 });
    return m.get(k)!;
  };
  for (const x of d.daily) {
    if (x.activity_date > asOf || (campaignId && x.campaign_id !== campaignId)) continue;
    const g = get(key(x.activity_date));
    g.spend += x.spend; g.impressions += x.impressions; g.clicks += x.clicks; g.sessions += x.sessions;
  }
  for (const p of d.people.values()) {
    if (p.person_type !== "external" || p.first_seen_at > c || (campaignId && p.first_campaign_id !== campaignId)) continue;
    get(key(p.first_seen_at.slice(0, 10))).identified++;
  }
  const seen = new Set<string>();
  for (const r of d.registrations) {
    if (r.registered_at > c || !isExternal(d, r.person_id) || (campaignId && r.campaign_id !== campaignId) || seen.has(r.person_id)) continue;
    seen.add(r.person_id);
    get(key(r.registered_at.slice(0, 10))).registrations++;
  }
  const firstAdmit = new Map<string, string>();
  for (const k of d.checkins) {
    if (k.occurred_at > c || k.result !== "admitted" || k.verification !== "verified" || !isExternal(d, k.person_id)) continue;
    const prev = firstAdmit.get(k.person_id);
    if (!prev || k.occurred_at < prev) firstAdmit.set(k.person_id, k.occurred_at);
  }
  if (campaignId) {
    const regCamp = new Map(d.registrations.map((r) => [r.person_id, r.campaign_id]));
    for (const [pid, t] of firstAdmit) if (regCamp.get(pid) === campaignId) get(key(t.slice(0, 10))).visitors++;
  } else for (const t of firstAdmit.values()) get(key(t.slice(0, 10))).visitors++;
  for (const e of d.manual) {
    if (e.entry_date > asOf || (campaignId && e.campaign_id !== campaignId)) continue;
    const g = get(key(e.entry_date));
    if (e.metric === "identified") g.identified += e.value;
    if (e.metric === "registrations") g.registrations += e.value;
    if (e.metric === "visitors") g.visitors += e.value;
  }
  return [...m.values()].sort((a, b) => a.period.localeCompare(b.period)).map((g) => ({ ...g, cost_per_reg: r1(div(g.spend, g.registrations)), ctr: r4(div(g.clicks, g.impressions)) }));
}

/** Cumulative actual vs linear target curve, per day. */
export function getPace(d: Data, asOf: string) {
  const start = d.event.history_start;
  const evStart = d.event.starts_at.slice(0, 10);
  const end = asOf < d.event.history_end ? asOf : d.event.history_end;
  const totalDays = Math.max(1, daysBetween(start, evStart));
  const daily = getSeries(d, end, "day");
  const byDay = new Map(daily.map((x) => [x.period, x]));
  let ci = 0, cr = 0, cs = 0, cv = 0;
  const out: { date: string; identified: number; registrations: number; spend: number; visitors: number; target_identified: number | null; target_registrations: number | null; target_spend: number | null; target_version: string | null }[] = [];
  for (let day = start; day <= end; day = addDays(day, 1)) {
    const x = byDay.get(day);
    if (x) { ci += x.identified; cr += x.registrations; cs += x.spend; cv += x.visitors; }
    const t = targetAt(d, day);
    const frac = Math.min(1, daysBetween(start, day) / totalDays);
    out.push({ date: day, identified: ci, registrations: cr, spend: cs, visitors: cv, target_identified: t ? Math.round(t.identified_goal * frac) : null, target_registrations: t ? Math.round(t.registration_goal * frac) : null, target_spend: t ? Math.round(t.budget * frac) : null, target_version: t?.version ?? null });
  }
  return out;
}

/** KPI more than 15% behind its target curve for 3 days running (pre-event). */
export function getAlerts(d: Data, asOf: string) {
  const pace = getPace(d, asOf).filter((p) => p.date <= asOf);
  const alerts: { kpi: string; severity: "warning"; message: string; evidence: Record<string, unknown> }[] = [];
  const last3 = pace.slice(-3);
  if (last3.length === 3 && eventPhase(d, asOf) === "pre_event") {
    for (const k of ["identified", "registrations"] as const) {
      const tk = k === "identified" ? "target_identified" : "target_registrations";
      const behind = last3.every((p) => p[tk] && p[k] < 0.85 * (p[tk] as number));
      if (behind) {
        const p = last3[2];
        alerts.push({ kpi: k, severity: "warning", message: `${k} is more than 15% behind the linear target curve for 3 days running (${p[k]} vs ${p[tk]} expected by ${p.date}).`, evidence: { actual: p[k], expected: p[tk], pct_of_curve: r4(p[k] / (p[tk] as number)), target_version: p.target_version } });
      }
    }
  }
  const k = getKpis(d, asOf);
  if (k.over_budget) alerts.push({ kpi: "spend", severity: "warning", message: `Net spend ₹${k.net_spend_inr.toLocaleString("en-IN")} exceeds the ₹${k.targets?.budget_inr.toLocaleString("en-IN")} budget.`, evidence: { spend: k.net_spend_inr, budget: k.targets?.budget_inr } });
  return alerts;
}

/* ------------------------------------------------------------------ funnel and diagnosis */

export function getFunnel(d: Data, asOf: string, campaignId?: string) {
  const snap = snapshot(d, asOf);
  let impressions = 0, clicks = 0, sessions = 0, regStarts = 0;
  for (const x of d.daily) {
    if (x.activity_date > asOf || (campaignId && x.campaign_id !== campaignId)) continue;
    impressions += x.impressions; clicks += x.clicks; sessions += x.sessions; regStarts += x.reg_starts;
  }
  const identified = [...snap.identified.values()].filter((p) => !campaignId || p.first_campaign_id === campaignId).length + manualSum(d, asOf, "identified", campaignId);
  const starters = new Set<string>();
  for (const i of d.interactions) {
    if (i.event_type !== "registration_start" || i.occurred_at > snap.cutoff || !isExternal(d, i.person_id)) continue;
    if (campaignId && i.campaign_id !== campaignId) continue;
    starters.add(i.person_id);
  }
  let registered = 0, confirmed = 0, attendedReg = 0, startersRegistered = 0;
  for (const [pid, r] of snap.regByPerson) {
    if (campaignId && r.campaign_id !== campaignId) continue;
    registered++;
    if (snap.statusByPerson.get(pid) === "confirmed") confirmed++;
    if (snap.admissionsByPerson.has(pid)) attendedReg++;
  }
  for (const pid of starters) if (snap.regByPerson.has(pid) && (!campaignId || snap.regByPerson.get(pid)!.campaign_id === campaignId)) startersRegistered++;
  registered += manualSum(d, asOf, "registrations", campaignId);
  confirmed += manualSum(d, asOf, "confirmed", campaignId);
  attendedReg += manualSum(d, asOf, "visitors", campaignId);
  let walkins = 0;
  if (!campaignId) for (const pid of snap.admissionsByPerson.keys()) if (!snap.regByPerson.has(pid)) walkins++;
  const phase = eventPhase(d, asOf);
  const stages = [
    { stage: "identified", label: "Identified external people", value: identified },
    { stage: "form_started", label: "Started registration form (identified)", value: starters.size },
    { stage: "registered", label: "Registered", value: registered },
    { stage: "confirmed", label: "Confirmed (current status)", value: confirmed },
    { stage: "attended", label: "Attended (verified, registered)", value: attendedReg },
  ];
  const conversions = [
    { from: "identified", to: "registered", rate: r4(div(registered, identified)), lost: identified - registered },
    { from: "form_started", to: "registered", rate: r4(div(startersRegistered, starters.size)), lost: starters.size - startersRegistered, note: "identified people who started the form and did not finish" },
    { from: "registered", to: "confirmed", rate: r4(div(confirmed, registered)), lost: registered - confirmed },
    { from: "registered", to: "attended", rate: phase === "pre_event" ? null : r4(div(attendedReg, registered)), lost: phase === "pre_event" ? null : registered - attendedReg },
  ];
  return {
    as_of: asOf,
    campaign_id: campaignId ?? "all",
    anonymous: { note: "Anonymous session/event counts. NOT people; never add to person counts.", impressions, clicks, landing_sessions: sessions, registration_starts: regStarts, ctr: r4(div(clicks, impressions)), session_to_start: r4(div(regStarts, sessions)) },
    identified_stages: stages,
    walk_in_visitors: campaignId ? undefined : walkins,
    total_unique_visitors: campaignId ? undefined : attendedReg + walkins,
    conversions,
    event_phase: phase,
  };
}

export function getBottlenecks(d: Data, asOf: string) {
  const overall = getFunnel(d, asOf);
  const pick = (f: ReturnType<typeof getFunnel>) => {
    const c = f.conversions.filter((x) => x.lost !== null && x.from !== "form_started");
    return c.sort((a, b) => (b.lost ?? 0) - (a.lost ?? 0))[0] ?? null;
  };
  const per = d.campaigns.map((c) => {
    const f = getFunnel(d, asOf, c.campaign_id);
    return { campaign_id: c.campaign_id, name: c.name, biggest_drop: pick(f), conversions: f.conversions };
  });
  const regToAtt = per.map((p) => ({ campaign_id: p.campaign_id, name: p.name, lost: p.conversions.find((x) => x.to === "attended")?.lost ?? null, rate: p.conversions.find((x) => x.to === "attended")?.rate ?? null })).filter((x) => x.lost !== null);
  const totalLost = regToAtt.reduce((a, x) => a + (x.lost ?? 0), 0);
  return {
    as_of: asOf,
    overall_biggest_drop: pick(overall),
    overall_conversions: overall.conversions,
    per_campaign: per.map((p) => ({ campaign_id: p.campaign_id, name: p.name, biggest_drop: p.biggest_drop })),
    registered_to_attended_loss_by_campaign: regToAtt.map((x) => ({ ...x, share_of_loss: r4(div(x.lost ?? 0, totalLost)) })).sort((a, b) => (b.lost ?? 0) - (a.lost ?? 0)),
    note: "Biggest drop = largest absolute number of people lost between consecutive identified stages. Identified→registered includes people still deciding before the event.",
  };
}

export function getStatusBreakdown(d: Data, asOf: string, campaignId?: string) {
  const snap = snapshot(d, asOf);
  const out: Record<string, number> = { confirmed: 0, cancelled: 0, waitlisted: 0, interested: 0 };
  let total = 0;
  for (const [pid, r] of snap.regByPerson) {
    if (campaignId && r.campaign_id !== campaignId) continue;
    total++;
    const st = snap.statusByPerson.get(pid)!;
    out[st] = (out[st] ?? 0) + 1;
  }
  return { as_of: asOf, campaign_id: campaignId ?? "all", registered_external_people: total, statuses: out, rule: "Latest registration-history version with effective_at <= end of day (IST)." };
}

/** Show rate by engagement cohort. Correlational, not causal. */
export function getEngagementCohorts(d: Data, asOf: string) {
  const snap = snapshot(d, asOf);
  const phase = eventPhase(d, asOf);
  const evDate = d.event.starts_at.slice(0, 10);
  const flags = new Map<string, Set<string>>();
  for (const i of d.interactions) {
    if (i.occurred_at > snap.cutoff) continue;
    if (!flags.has(i.person_id)) flags.set(i.person_id, new Set());
    flags.get(i.person_id)!.add(i.event_type);
  }
  const regs = [...snap.regByPerson.entries()];
  const cohort = (label: string, pred: (pid: string, r: Registration) => boolean) => {
    let yes = 0, yesAtt = 0, no = 0, noAtt = 0;
    for (const [pid, r] of regs) {
      const att = snap.admissionsByPerson.has(pid);
      if (pred(pid, r)) { yes++; if (att) yesAtt++; } else { no++; if (att) noAtt++; }
    }
    return { cohort: label, with: { registrants: yes, attended: yesAtt, show_rate: r4(div(yesAtt, yes)) }, without: { registrants: no, attended: noAtt, show_rate: r4(div(noAtt, no)) }, difference_pts: yes && no ? r1(((yesAtt / yes) - (noAtt / no)) * 100) : null, small_sample: yes < 100 || no < 100 };
  };
  const has = (t: string) => (pid: string) => flags.get(pid)?.has(t) ?? false;
  const lead = (lo: number, hi: number, label: string) => {
    let nn = 0, a = 0;
    for (const [pid, r] of regs) {
      const days = daysBetween(r.registered_at, evDate);
      if (days >= lo && days <= hi) { nn++; if (snap.admissionsByPerson.has(pid)) a++; }
    }
    return { bucket: label, registrants: nn, attended: a, show_rate: r4(div(a, nn)), small_sample: nn < 100 };
  };
  return {
    as_of: asOf,
    available: phase !== "pre_event",
    caveat: "Correlational only: people who engage more may already be more motivated (self-selection). This does not prove the engagement caused attendance. Engagement is counted up to the as-of date.",
    cohorts: [
      cohort("brochure_download", has("brochure_download")),
      cohort("event_question_submitted", has("event_question_submitted")),
      cohort("nurture_email_sent", has("nurture_email_sent")),
      cohort("nurture_email_opened", has("nurture_email_opened")),
      cohort("nurture_email_clicked", has("nurture_email_clicked")),
      cohort("opted_out", has("opted_out")),
    ],
    lead_time: [lead(0, 14, "0–14 days before event"), lead(15, 28, "15–28 days"), lead(29, 45, "29–45 days"), lead(46, 9999, "more than 45 days")],
  };
}

export function getDailyAttendance(d: Data, asOf: string) {
  const snap = snapshot(d, asOf);
  const byDay = new Map<string, Set<string>>();
  for (const [pid, ks] of snap.admissionsByPerson) for (const k of ks) {
    const day = k.occurred_at.slice(0, 10);
    if (!byDay.has(day)) byDay.set(day, new Set());
    byDay.get(day)!.add(pid);
  }
  const days = [...byDay.entries()].sort().map(([day, set]) => ({ date: day, unique_visitors: set.size }));
  let multi = 0;
  for (const ks of snap.admissionsByPerson.values()) if (new Set(ks.map((k) => k.occurred_at.slice(0, 10))).size > 1) multi++;
  let multiAdmissions = 0;
  for (const ks of snap.admissionsByPerson.values()) if (ks.length > 1) multiAdmissions++;
  const total = snap.admissionsByPerson.size;
  const visitDays = days.reduce((a, x) => a + x.unique_visitors, 0);
  return { as_of: asOf, days, unique_visitors: total, came_multiple_days: multi, people_with_more_than_one_admission_record: multiAdmissions, visit_days_per_visitor: r4(div(visitDays, total)), peak_day: days.reduce((m, x) => (x.unique_visitors > (m?.unique_visitors ?? -1) ? x : m), null as null | { date: string; unique_visitors: number }) };
}

/** What drove change: last 7 days vs prior 7 days, by campaign. */
export function getWeeklyDrivers(d: Data, asOf: string) {
  const w1 = addDays(asOf, -6), w0e = addDays(asOf, -7), w0 = addDays(asOf, -13);
  const cur = getCampaignMetrics(d, asOf, { from: w1 }).campaigns;
  const prevAll = getCampaignMetrics(d, w0e, { from: w0 }).campaigns;
  const rows = cur.map((c) => {
    const p = prevAll.find((x) => x.campaign_id === c.campaign_id)!;
    return { campaign_id: c.campaign_id, name: c.name, registrations_this_week: c.registrants, registrations_prev_week: p.registrants, delta_registrations: c.registrants - p.registrants, identified_this_week: c.identified, identified_prev_week: p.identified, spend_this_week: c.spend_inr, spend_prev_week: p.spend_inr, cost_per_reg_this_week: c.cost_per_reg, cost_per_reg_prev_week: p.cost_per_reg };
  });
  const tot = (k: keyof (typeof rows)[number]) => rows.reduce((a, r) => a + Number(r[k] ?? 0), 0);
  return {
    window: { this_week: `${w1}..${asOf}`, prev_week: `${w0}..${w0e}` },
    totals: { registrations_this_week: tot("registrations_this_week"), registrations_prev_week: tot("registrations_prev_week"), identified_this_week: tot("identified_this_week"), identified_prev_week: tot("identified_prev_week"), spend_this_week: tot("spend_this_week"), spend_prev_week: tot("spend_prev_week") },
    by_campaign: rows.sort((a, b) => Math.abs(b.delta_registrations) - Math.abs(a.delta_registrations)),
    note: "Cohorts are by date of registration / first-seen within each 7-day window.",
  };
}

/* ------------------------------------------------------------------ decision engine */

const SEVERITY: Record<Flag, number> = { Stop: 3, Change: 2, Scale: 1, Watch: 0 };

export function evaluateRules(d: Data, asOf: string) {
  const cm = getCampaignMetrics(d, asOf).campaigns;
  const val = (c: CampaignRow, m: RuleMetric): number | null => {
    switch (m) {
      case "cost_per_reg": return c.cost_per_reg;
      case "cost_per_reg_30d": return c.registrations_30d >= 10 ? c.cost_per_reg_30d : null;
      case "cost_per_visitor": return c.cost_per_visitor;
      case "show_rate": return c.show_rate;
      case "opt_out_rate": return c.page_visits >= 50 ? c.opt_out_rate : null;
      case "confirm_rate": return c.confirm_rate;
      case "form_completion": return c.identified_form_starters >= 30 ? c.form_completion : null;
      case "registrations": return c.registrants;
      case "spend": return c.spend_inr;
    }
  };
  const test = (v: number, op: string, t: number) => (op === ">" ? v > t : op === ">=" ? v >= t : op === "<" ? v < t : v <= t);
  const results = cm.map((c) => {
    const matched: { rule_id: string; name: string; flag: Flag; action: string; evidence: string; source: string }[] = [];
    for (const r of d.rules) {
      if (r.campaigns !== "all" && !r.campaigns.includes(c.campaign_id)) continue;
      const vals = r.conditions.map((k) => ({ k, v: val(c, k.metric) }));
      if (vals.some((x) => x.v === null)) continue;
      if (vals.every((x) => test(x.v as number, x.k.op, x.k.value))) {
        matched.push({ rule_id: r.id, name: r.name, flag: r.flag, action: r.action, source: r.source, evidence: vals.map((x) => `${METRIC_LABEL[x.k.metric]} ${fmtMetric(x.k.metric, x.v as number)} ${OP_LABEL[x.k.op] ?? x.k.op} ${fmtMetric(x.k.metric, x.k.value)}`).join(" and ") });
      }
    }
    matched.sort((a, b) => SEVERITY[b.flag] - SEVERITY[a.flag]);
    const flag: Flag = matched[0]?.flag ?? "Watch";
    return { campaign_id: c.campaign_id, name: c.name, owner: c.owner, flag, reason: matched[0] ? `${matched[0].evidence[0].toUpperCase()}${matched[0].evidence.slice(1)} (${matched[0].name})` : "No rule triggered", recommended_action: matched[0]?.action ?? "Keep monitoring", matched_rules: matched };
  });
  return { as_of: asOf, precedence: "Stop > Change > Scale > Watch (most severe matching rule wins)", results };
}

const METRIC_LABEL: Record<RuleMetric, string> = {
  cost_per_reg: "₹/registration", cost_per_reg_30d: "₹/registration (last 30 days)", cost_per_visitor: "₹/visitor",
  show_rate: "show rate", opt_out_rate: "opt-out rate", confirm_rate: "confirm rate", form_completion: "form completion",
  registrations: "registrations", spend: "spend",
};
const OP_LABEL: Record<string, string> = { ">": ">", ">=": "≥", "<": "<", "<=": "≤" };

function fmtMetric(m: RuleMetric, v: number) {
  if (["show_rate", "opt_out_rate", "confirm_rate", "form_completion"].includes(m)) return `${(v * 100).toFixed(1)}%`;
  if (m.startsWith("cost") || m === "spend") return `₹${Math.round(v)}`;
  return String(v);
}

/* ------------------------------------------------------------------ planning model */

export interface Baseline {
  channels: { campaign_id: string; name: string; spend: number; regs: number; visitors: number; show_rate: number; cost_per_reg: number | null; impressions: number }[];
  unfinished_forms: number;
  peak_share: number;
  totals: { spend: number; regs: number; visitors: number };
}

/** 2025 baseline used by the planning model (always computed from the 2025 dataset, final date). */
export function getBaseline(d2025: Data): Baseline {
  const asOf = d2025.event.history_end;
  const cm = getCampaignMetrics(d2025, asOf).campaigns;
  const f = getFunnel(d2025, asOf);
  const att = getDailyAttendance(d2025, asOf);
  const done = f.conversions.find((x) => x.from === "form_started")!;
  return {
    channels: cm.map((c) => ({ campaign_id: c.campaign_id, name: c.name, spend: c.spend_inr, regs: c.registrants, visitors: c.visitors, show_rate: c.show_rate ?? 0, cost_per_reg: c.cost_per_reg, impressions: c.impressions })),
    unfinished_forms: done.lost ?? 0,
    peak_share: att.peak_day && att.unique_visitors ? att.peak_day.unique_visitors / att.unique_visitors : 0.7,
    totals: { spend: cm.reduce((a, c) => a + c.spend_inr, 0), regs: cm.reduce((a, c) => a + c.registrants, 0), visitors: att.unique_visitors },
  };
}

export function simulate(base: Baseline, budgets: Record<string, number>, a: ModelAssumptions, extraBudget = 0) {
  const channels = base.channels.map((ch) => {
    const b = budgets[ch.campaign_id] ?? ch.spend;
    let regs = 0;
    let formula = "";
    const cpr = ch.cost_per_reg;
    if (!cpr || ch.spend <= 0) {
      regs = 0;
      formula = "no 2025 cost/reg baseline → 0 (evidence insufficient)";
    } else if (b >= ch.spend) {
      regs = ch.regs + (b - ch.spend) / (cpr * a.scale_penalty);
      formula = `${ch.regs} + (${b} − ${ch.spend}) / (${cpr} × ${a.scale_penalty})`;
    } else {
      regs = Math.min(ch.regs, b / (cpr * a.cut_factor));
      formula = `min(${ch.regs}, ${b} / (${cpr} × ${a.cut_factor}))`;
    }
    const show = Math.min(a.show_cap, ch.show_rate + a.show_lift);
    return { campaign_id: ch.campaign_id, name: ch.name, budget: b, spend_2025: ch.spend, regs_2025: ch.regs, regs: r1(regs)!, show_rate: r4(show)!, visitors: r1(regs * show)!, reach: Math.round(ch.spend ? (ch.impressions / ch.spend) * b : 0), formula };
  });
  const chRegs = channels.reduce((s2, c) => s2 + c.regs, 0);
  const chVis = channels.reduce((s2, c) => s2 + c.visitors, 0);
  const blended = chRegs ? chVis / chRegs : 0;
  const recovered = a.recover_rate * base.unfinished_forms;
  const regs = chRegs + recovered;
  const visitors = chVis + recovered * blended + a.walkins;
  const totalBudget = channels.reduce((s2, c) => s2 + c.budget, 0) + extraBudget;
  const peak = visitors * base.peak_share;
  return {
    channels,
    recovered_forms: r1(recovered),
    registrations: Math.round(regs),
    identified: Math.round(regs / a.reg_per_identified),
    show_rate: r4(regs ? (chVis + recovered * blended) / regs : 0),
    walkins: a.walkins,
    visitors: Math.round(visitors),
    total_budget: totalBudget,
    cost_per_attendee: r1(div(totalBudget, visitors)),
    reach: channels.reduce((s2, c) => s2 + c.reach, 0),
    peak_day: Math.round(peak),
    capacity_per_day: a.capacity_per_day,
    capacity_utilisation: r4(peak / a.capacity_per_day),
    assumptions: a,
  };
}

/** Run the plan model for a dataset's current campaign budgets (and an optional set of changes). */
export async function planProjection(d: Data, changes: { campaign_id: string; new_budget: number }[] = [], overrides?: Partial<ModelAssumptions>, scenario: "base" | "stretch" = "base") {
  const d25 = d.dataset === "orig2025" ? d : await getData("orig2025");
  const base = getBaseline(d25);
  const a = { ...d.assumptions[scenario], ...(overrides ?? {}) };
  const current: Record<string, number> = {};
  for (const c of d.campaigns) current[c.campaign_id] = c.budget;
  const proposed = { ...current };
  for (const ch of changes) proposed[ch.campaign_id] = ch.new_budget;
  const nonChannel = (b: Record<string, number>) => Object.entries(b).filter(([id]) => !base.channels.some((c) => c.campaign_id === id)).reduce((s2, [, v]) => s2 + v, 0);
  const before = simulate(base, current, a, nonChannel(current));
  const after = simulate(base, proposed, a, nonChannel(proposed));
  const target = d.targets.at(-1);
  return {
    dataset: d.dataset,
    scenario,
    method: "Per channel: scaling up → reg = reg25 + Δspend / (₹/reg25 × scale_penalty); cutting → reg = min(reg25, spend / (₹/reg25 × cut_factor)). Show rate = 2025 channel show rate + show_lift (cap). Plus recovered unfinished forms × blended show rate, plus walk-ins. Non-channel lines (e.g. the reserve) add cost only. Baseline = 2025 dataset actuals.",
    baseline_2025: { channels: base.channels.map(({ campaign_id, spend, regs, show_rate, cost_per_reg }) => ({ campaign_id, spend, regs, show_rate, cost_per_reg })), unfinished_forms: base.unfinished_forms, peak_share: r4(base.peak_share) },
    current_plan: before,
    proposed_plan: changes.length ? after : undefined,
    delta: changes.length ? { visitors: after.visitors - before.visitors, registrations: after.registrations - before.registrations, total_budget: after.total_budget - before.total_budget, cost_per_attendee: r1((after.cost_per_attendee ?? 0) - (before.cost_per_attendee ?? 0)) } : undefined,
    budget_limit: target?.budget ?? null,
    over_budget: target ? (changes.length ? after.total_budget : before.total_budget) > target.budget : null,
    labels: { evidence: "2025 per-channel spend, registrations, show rates (from data)", assumptions: "scale_penalty, cut_factor, show_lift, recover_rate, walk-ins, capacity are planning assumptions, not data" },
  };
}

export function scoreBets(bets: Bet[], scenario: "base" | "stretch" = "base") {
  return bets
    .map((b) => {
      const delta = scenario === "base" ? b.delta_base : b.delta_stretch;
      return { ...b, score: r1((delta * b.confidence) / (b.cost / 1000)) };
    })
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
}
