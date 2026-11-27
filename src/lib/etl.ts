import * as XLSX from "xlsx";
import fs from "node:fs";
import path from "node:path";

/**
 * ETL for Attendee_Dataset.xlsx.
 * - Timestamps are stored as IST wall-clock ISO strings "YYYY-MM-DDTHH:MM:SS" (the source is IST).
 * - Rows repeated with the same stable ID (import retries) are kept once (rule 1).
 * - Nothing else is filtered here: person_type, result and verification are kept so the
 *   metrics layer applies the external-only / verified-attendance rules explicitly.
 */

export const SOURCE_XLSX = path.join(process.cwd(), "data", "Attendee_Dataset.xlsx");

type Raw = Record<string, unknown>;

function ts(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") {
    const ms = Math.round((v - 25569) * 86400) * 1000;
    return new Date(ms).toISOString().slice(0, 19);
  }
  const s = String(v).trim();
  // ISO text, possibly with +05:30 offset: keep wall clock
  const m = s.match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}(?::\d{2})?))?/);
  if (!m) return s;
  const time = m[2] ? (m[2].length === 5 ? m[2] + ":00" : m[2]) : "00:00:00";
  return `${m[1]}T${time}`;
}
const date = (v: unknown) => ts(v)?.slice(0, 10) ?? null;
const str = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v).trim());
const int = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Math.round(Number(v)));

export interface SourceData {
  event: { name: string; history_start: string; history_end: string; starts_at: string; ends_at: string; timezone: string; currency: string };
  targets: { version: string; effective_at: string; identified_goal: number; registration_goal: number; visitor_goal: number; budget: number }[];
  owners: { owner_id: string; name: string }[];
  campaigns: { campaign_id: string; name: string; channel: string; owner_id: string; planned_start: string; planned_end: string; objective: string; audience: string }[];
  daily: { activity_id: string; campaign_id: string; activity_date: string; impressions: number; clicks: number; reach: number; sessions: number; reg_starts: number; spend: number; platform: string | null }[];
  people: { person_id: string; person_type: string; first_seen_at: string; first_touch_source: string; first_campaign_id: string | null }[];
  interactions: { interaction_id: string; person_id: string; campaign_id: string | null; occurred_at: string; event_type: string }[];
  registrations: { registration_id: string; person_id: string; campaign_id: string | null; registered_at: string }[];
  history: { history_id: string; registration_id: string; person_id: string; campaign_id: string | null; effective_at: string; status: string }[];
  checkins: { event_id: string; person_id: string; registration_id: string | null; campaign_id: string | null; occurred_at: string; result: string; verification: string; source: string }[];
  report: Record<string, { raw: number; kept: number; duplicates: number }>;
}

function dedup<T>(rows: T[], key: (r: T) => string, name: string, report: SourceData["report"]): T[] {
  const seen = new Map<string, T>();
  for (const r of rows) {
    const k = key(r);
    if (!seen.has(k)) seen.set(k, r);
  }
  report[name] = { raw: rows.length, kept: seen.size, duplicates: rows.length - seen.size };
  return [...seen.values()];
}

export function readSource(file = SOURCE_XLSX): SourceData {
  const wb = XLSX.read(fs.readFileSync(file), { type: "buffer", cellDates: false });
  const sheet = (name: string): Raw[] => {
    const ws = wb.Sheets[name];
    if (!ws) throw new Error(`Sheet "${name}" missing from ${file}`);
    return XLSX.utils.sheet_to_json<Raw>(ws, { raw: true, defval: null });
  };
  const report: SourceData["report"] = {};

  const ev = sheet("Event")[0];
  const event = {
    name: String(ev.event_name),
    history_start: date(ev.history_start)!,
    history_end: date(ev.history_end)!,
    starts_at: ts(ev.event_starts_at)!,
    ends_at: ts(ev.event_ends_at)!,
    timezone: String(ev.timezone),
    currency: String(ev.currency),
  };

  const targets = sheet("Targets").map((r) => ({
    version: String(r.target_version),
    effective_at: ts(r.effective_at)!,
    identified_goal: int(r.identified_external_people_goal),
    registration_goal: int(r.registration_goal),
    visitor_goal: int(r.unique_external_visitors_goal),
    budget: int(r.marketing_budget_inr),
  }));

  const campRaw = sheet("Campaigns");
  const owners = new Map<string, string>();
  for (const r of campRaw) owners.set(String(r.owner_id), String(r.owner_name));
  const campaigns = campRaw.map((r) => ({
    campaign_id: String(r.campaign_id),
    name: String(r.campaign_name),
    channel: String(r.channel),
    owner_id: String(r.owner_id),
    planned_start: ts(r.planned_start_at)!,
    planned_end: ts(r.planned_end_at)!,
    objective: String(r.objective ?? ""),
    audience: String(r.target_audience ?? ""),
  }));

  const daily = dedup(
    sheet("Daily Marketing").map((r) => ({
      activity_id: String(r.activity_id),
      campaign_id: String(r.campaign_id),
      activity_date: date(r.activity_date)!,
      impressions: int(r.impressions),
      clicks: int(r.clicks),
      reach: int(r.reported_reach),
      sessions: int(r.landing_page_sessions),
      reg_starts: int(r.registration_starts),
      spend: int(r.marketing_spend_inr),
      platform: str(r.platform),
    })),
    (r) => r.activity_id,
    "daily_marketing",
    report,
  );

  const peopleRaw = sheet("People");
  for (const r of peopleRaw) if (r.owner_id && r.owner_name) owners.set(String(r.owner_id), String(r.owner_name));
  const people = dedup(
    peopleRaw.map((r) => ({
      person_id: String(r.person_id),
      person_type: String(r.person_type),
      first_seen_at: ts(r.first_seen_at)!,
      first_touch_source: String(r.first_touch_source),
      first_campaign_id: str(r.first_campaign_id),
    })),
    (r) => r.person_id,
    "people",
    report,
  );

  const interactions = dedup(
    sheet("Interest and Engagement").map((r) => ({
      interaction_id: String(r.interaction_id),
      person_id: String(r.person_id),
      campaign_id: str(r.campaign_id),
      occurred_at: ts(r.occurred_at)!,
      event_type: String(r.event_type),
    })),
    (r) => r.interaction_id,
    "interactions",
    report,
  );

  const registrations = dedup(
    sheet("Registrations").map((r) => ({
      registration_id: String(r.registration_id),
      person_id: String(r.person_id),
      campaign_id: str(r.campaign_id),
      registered_at: ts(r.registered_at)!,
    })),
    (r) => r.registration_id,
    "registrations",
    report,
  );

  const history = dedup(
    sheet("Registration History").map((r) => ({
      history_id: String(r.history_id),
      registration_id: String(r.registration_id),
      person_id: String(r.person_id),
      campaign_id: str(r.campaign_id),
      effective_at: ts(r.effective_at)!,
      status: String(r.status),
    })),
    (r) => r.history_id,
    "registration_history",
    report,
  );

  const checkins = dedup(
    sheet("Check-ins").map((r) => ({
      event_id: String(r.event_id),
      person_id: String(r.person_id),
      registration_id: str(r.registration_id),
      campaign_id: str(r.campaign_id),
      occurred_at: ts(r.occurred_at)!,
      result: String(r.result),
      verification: String(r.verification),
      source: String(r.source),
    })),
    (r) => r.event_id,
    "checkins",
    report,
  );

  return {
    event,
    targets,
    owners: [...owners.entries()].map(([owner_id, name]) => ({ owner_id, name })),
    campaigns,
    daily,
    people,
    interactions,
    registrations,
    history,
    checkins,
    report,
  };
}
