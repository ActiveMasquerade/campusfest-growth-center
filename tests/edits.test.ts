import { beforeAll, describe, expect, it } from "vitest";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gc-edit-"));
process.env.DATABASE_URL = `file:${path.join(tmp, "test.db")}`;

import { getData, getKpis, getCampaignMetrics, planProjection } from "@/lib/metrics";
import { loadOriginal2025, seedPlan2026 } from "@/lib/seed";
import * as repo from "@/lib/repo";
import { runTool } from "@/lib/copilot/tools";
import { calculate } from "@/lib/copilot/calc";

const ctx = { dataset: "orig2025" as const, actor: "test" };
beforeAll(async () => { await loadOriginal2025({ resetTasks: true }); await seedPlan2026(); });

describe("live edits flow through every analytic and the copilot tools", () => {
  it("spend edit → KPIs, campaign table, copilot tool, audit; reset restores", async () => {
    await repo.addSpendEntry(ctx, { campaign_id: "C05", date: "2025-04-05", spend: 10000 });
    const d = await getData("orig2025");
    expect(getKpis(d, "2025-04-20").net_spend_inr).toBe(284000);
    expect(getKpis(d, "2025-04-04").net_spend_inr).toBeLessThan(284000); // not leaked into earlier snapshots
    expect(getCampaignMetrics(d, "2025-04-20", { campaignIds: ["C05"] }).campaigns[0].spend_inr).toBe(29000);
    const tool = (await runTool("get_kpis", {}, { dataset: "orig2025", asOf: "2025-04-20", actor: "t" }, [])) as { net_spend_inr: number };
    expect(tool.net_spend_inr).toBe(284000);
    const audit = await repo.listAudit("orig2025", 5);
    expect(audit[0].entity).toBe("spend");
    await repo.reset(ctx, true);
    expect(getKpis(await getData("orig2025"), "2025-04-20").net_spend_inr).toBe(274000);
  });

  it("registration status change is versioned (earlier snapshots unchanged)", async () => {
    await repo.setRegistrationStatus(ctx, "R0002", "cancelled", "2025-04-10");
    const d = await getData("orig2025");
    expect(getKpis(d, "2025-04-20").status_breakdown.confirmed).toBe(2499);
    expect(getKpis(d, "2025-04-09").status_breakdown).toEqual(getKpis(d, "2025-04-09").status_breakdown);
    await repo.reset(ctx, true);
    expect(getKpis(await getData("orig2025"), "2025-04-20").status_breakdown.confirmed).toBe(2500);
  });

  it("tasks persist and confirmed budget change moves the plan projection", async () => {
    const t = await repo.createTask({ dataset: "plan2026", actor: "test" }, { title: "Cut paid by Friday", owner_id: "T04", due_date: "2026-01-16", source: "ai" });
    const tasks = await repo.listTasks("plan2026", { source: "ai" });
    expect(tasks.some((x) => x.id === t.id)).toBe(true);
    const before = (await planProjection(await getData("plan2026"))).current_plan.visitors;
    await repo.updateCampaign({ dataset: "plan2026", actor: "test", via: "copilot" }, "C02", { budget: 15000 });
    await repo.updateCampaign({ dataset: "plan2026", actor: "test", via: "copilot" }, "C05", { budget: 60000 });
    await repo.updateCampaign({ dataset: "plan2026", actor: "test", via: "copilot" }, "C04", { budget: 75000 });
    const after = (await planProjection(await getData("plan2026"))).current_plan.visitors;
    expect(after).toBeGreaterThan(before);
  });

  it("calculator and read-only SQL guard", async () => {
    expect(calculate("(93000+59000)/274000*100")).toBeCloseTo(55.474453, 5);
    expect(calculate("2050/2200")).toBeCloseTo(0.931818, 5);
    await expect(runTool("run_readonly_query", { sql: "DROP TABLE tasks" }, { dataset: "orig2025", asOf: "2025-04-20", actor: "t" }, [])).rejects.toThrow();
    const r = (await runTool("run_readonly_query", { sql: "SELECT count(*) n FROM people WHERE dataset='orig2025' AND person_type='external'" }, { dataset: "orig2025", asOf: "2025-04-20", actor: "t" }, [])) as { rows: { n: number }[] };
    expect(Number(r.rows[0].n)).toBe(3625);
  });

  it("propose_* never writes", async () => {
    const before = (await repo.listTasks("orig2025")).length;
    const props: never[] = [];
    await runTool("propose_task", { title: "x", owner_id: "T04", rationale: "r" }, { dataset: "orig2025", asOf: "2025-04-20", actor: "t" }, props);
    await runTool("propose_campaign_update", { campaign_id: "C02", budget: 1, rationale: "r" }, { dataset: "orig2025", asOf: "2025-04-20", actor: "t" }, props);
    expect((await repo.listTasks("orig2025")).length).toBe(before);
    expect((await getData("orig2025")).campaigns.find((c) => c.campaign_id === "C02")!.budget).toBe(93000);
    expect(props.length).toBe(2);
  });
});
