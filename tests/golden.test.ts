import { beforeAll, describe, expect, it } from "vitest";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gc-test-"));
process.env.DATABASE_URL = `file:${path.join(tmp, "test.db")}`;

import { getData, getKpis, getCampaignMetrics, getFunnel, getSeries, getEngagementCohorts, getDailyAttendance, targetAt, planProjection, evaluateRules, getBottlenecks, type Data } from "@/lib/metrics";
import { loadOriginal2025, seedPlan2026 } from "@/lib/seed";

let d: Data;
beforeAll(async () => {
  const report = await loadOriginal2025();
  expect(report.daily_marketing.duplicates).toBe(2);
  expect(report.registration_history.duplicates).toBe(4);
  expect(report.checkins.duplicates).toBe(20);
  await seedPlan2026();
  d = await getData("orig2025");
});

describe("final numbers (2025-04-20)", () => {
  it("headline KPIs", () => {
    const k = getKpis(d, "2025-04-20");
    expect(k.identified_external_people).toBe(3625);
    expect(k.registered_external_people).toBe(2800);
    expect(k.status_breakdown).toEqual({ confirmed: 2500, cancelled: 183, waitlisted: 88, interested: 29 });
    expect(k.unique_verified_visitors).toBe(2050);
    expect(k.registered_visitors).toBe(1925);
    expect(k.walk_in_visitors).toBe(125);
    expect(k.show_rate_registered_to_attended).toBe(0.6875);
    expect(k.confirmed_to_attended).toBeCloseTo(0.77, 2);
    expect(k.net_spend_inr).toBe(274000);
    expect(k.cost_per_visitor_inr).toBe(133.7);
    expect(k.target_version).toBe("Attendee revised plan");
    expect(k.pct_to_target!.visitors).toBeCloseTo(0.9318, 3);
    expect(k.pct_to_target!.identified).toBeCloseTo(1.007, 3);
  });
  it("daily attendance", () => {
    const a = getDailyAttendance(d, "2025-04-20");
    expect(a.days).toEqual([{ date: "2025-04-12", unique_visitors: 1430 }, { date: "2025-04-13", unique_visitors: 1345 }]);
    expect(a.came_multiple_days).toBe(725);
  });
  it("funnel incl. anonymous", () => {
    const f = getFunnel(d, "2025-04-20");
    expect(f.anonymous).toMatchObject({ impressions: 1029015, clicks: 32070, landing_sessions: 24645, registration_starts: 5548 });
    expect(f.identified_stages.find((s) => s.stage === "form_started")!.value).toBe(3075);
    expect(f.conversions.find((c) => c.from === "form_started")!.lost).toBe(275);
    const b = getBottlenecks(d, "2025-04-20");
    expect(b.overall_biggest_drop!.to).toBe("attended");
    expect(b.overall_biggest_drop!.lost).toBe(875);
  });
  it("per-campaign table", () => {
    const rows = getCampaignMetrics(d, "2025-04-20").campaigns;
    const exp: Record<string, [number, number, number, number, number, number, number, number]> = {
      // spend, impr, clicks, identified, registrants, visitors, cpr, cpv
      C01: [42000, 136929, 4862, 600, 520, 390, 81, 108],
      C02: [93000, 325693, 6867, 960, 680, 340, 137, 274],
      C03: [59000, 209666, 5274, 490, 350, 175, 169, 337],
      C04: [31000, 150205, 6736, 500, 450, 385, 69, 81],
      C05: [19000, 72438, 3453, 410, 350, 275, 54, 69],
      C06: [14000, 68402, 2404, 290, 250, 195, 56, 72],
      C07: [16000, 65682, 2474, 250, 200, 165, 80, 97],
    };
    for (const r of rows) {
      const e = exp[r.campaign_id];
      expect([r.spend_inr, r.impressions, r.clicks, r.identified, r.registrants, r.visitors, Math.round(r.cost_per_reg!), Math.round(r.cost_per_visitor!)]).toEqual(e);
    }
    const c02 = rows.find((r) => r.campaign_id === "C02")!;
    expect(c02.opt_outs).toBe(117);
    expect(c02.page_visits).toBe(960);
    expect(c02.show_rate).toBe(0.5);
    const c04 = rows.find((r) => r.campaign_id === "C04")!;
    expect(c04.show_rate).toBeCloseTo(0.8556, 3);
  });
  it("monthly cost per registration", () => {
    const m = (cid: string) => Object.fromEntries(getSeries(d, "2025-04-20", "month", cid).map((x) => [x.period, Math.round(x.cost_per_reg ?? 0)]));
    expect(m("C02")).toMatchObject({ "2025-02": 113, "2025-03": 199, "2025-04": 150 });
    expect(m("C05")).toMatchObject({ "2025-02": 177, "2025-03": 46, "2025-04": 15 });
    expect(m("C04")).toMatchObject({ "2025-03": 53, "2025-04": 48 });
  });
  it("engagement cohorts", () => {
    const c = getEngagementCohorts(d, "2025-04-20");
    const get = (k: string) => c.cohorts.find((x) => x.cohort === k)!;
    expect(get("brochure_download").with.show_rate).toBeCloseTo(0.747, 3);
    expect(get("brochure_download").without.show_rate).toBeCloseTo(0.619, 3);
    expect(get("event_question_submitted").with.show_rate).toBeCloseTo(0.794, 3);
    expect(get("nurture_email_sent").with.show_rate).toBeCloseTo(0.69, 3);
    expect(get("nurture_email_sent").without.show_rate).toBeCloseTo(0.687, 3);
  });
});

describe("snapshots", () => {
  const rows: [string, number, number, number, number, number, number, number, number, string][] = [
    ["2025-02-15", 1055, 587, 426, 30, 115, 16, 73475, 0, "Attendee launch plan"],
    ["2025-03-14", 2329, 1506, 1255, 106, 97, 48, 189575, 0, "Attendee launch plan"],
    ["2025-03-31", 3320, 2337, 1962, 154, 150, 71, 248150, 0, "Attendee revised plan"],
    ["2025-04-11", 3500, 2800, 2500, 183, 29, 88, 276500, 0, "Attendee revised plan"],
    ["2025-04-20", 3625, 2800, 2500, 183, 29, 88, 274000, 2050, "Attendee revised plan"],
  ];
  it.each(rows)("as of %s", (date, ident, reg, conf, canc, int, wait, spend, vis, version) => {
    const k = getKpis(d, date);
    expect([k.identified_external_people, k.registered_external_people, k.status_breakdown.confirmed, k.status_breakdown.cancelled, k.status_breakdown.interested, k.status_breakdown.waitlisted, k.net_spend_inr, k.unique_verified_visitors, k.target_version]).toEqual([ident, reg, conf, canc, int, wait, spend, vis, version]);
  });
  it("target versions switch on 15 Mar", () => {
    expect(targetAt(d, "2025-03-01")!.version).toBe("Attendee launch plan");
    expect(targetAt(d, "2025-03-20")!.version).toBe("Attendee revised plan");
  });
});

describe("planning model and rules", () => {
  it("2026 base plan reproduces the deck (≈2,630 visitors)", async () => {
    const p = await planProjection(await getData("plan2026"));
    expect(p.current_plan.visitors).toBeGreaterThanOrEqual(2620);
    expect(p.current_plan.visitors).toBeLessThanOrEqual(2640);
    expect(p.current_plan.registrations).toBeCloseTo(3150, -1);
    expect(p.current_plan.total_budget).toBe(300000);
    const st = await planProjection(await getData("plan2026"), [], undefined, "stretch");
    console.log("stretch", st.current_plan.visitors, st.current_plan.registrations, st.current_plan.cost_per_attendee);
  });
  it("health flags", () => {
    const r = Object.fromEntries(evaluateRules(d, "2025-04-20").results.map((x) => [x.campaign_id, x.flag]));
    console.log(r);
    expect(r.C02).toBe("Stop");
    expect(r.C05).toBe("Scale");
  });
});

describe("shares", () => {
  it("are relative to all campaigns even when filtered", () => {
    const r = getCampaignMetrics(d, "2025-04-20", { campaignIds: ["C02"] }).campaigns[0];
    expect(r.share_of_spend).toBeCloseTo(93000 / 274000, 3);
    expect(r.share_of_registered_visitors).toBeCloseTo(340 / 1925, 3);
  });
});
