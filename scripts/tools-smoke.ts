import { runTool, TOOLS, type Proposal } from "../src/lib/copilot/tools";
(async () => {
  const ctx = { dataset: "orig2025" as const, asOf: "2025-04-20", actor: "test" };
  const props: Proposal[] = [];
  const calls: [string, Record<string, unknown>][] = [
    ["get_kpis", {}], ["get_kpis", { as_of: "2025-03-01" }], ["get_funnel", { campaign_id: "C02" }],
    ["get_campaign_metrics", { campaign_ids: ["C02", "C04"] }], ["get_time_series", { group_by: "month", campaign_id: "C02" }],
    ["compare_campaigns", { metric: "cost_per_visitor" }], ["get_status_breakdown", { as_of: "2025-03-14" }],
    ["get_engagement_cohorts", {}], ["get_daily_attendance", {}], ["get_bottlenecks", {}], ["get_weekly_drivers", { as_of: "2025-03-20" }],
    ["get_pace_and_alerts", { as_of: "2025-02-15" }], ["evaluate_rules", {}],
    ["simulate_reallocation", { changes: [{ campaign_id: "C02", new_budget: 63000 }, { campaign_id: "C05", new_budget: 34000 }, { campaign_id: "C04", new_budget: 46000 }] }],
    ["get_targets", {}], ["list_campaigns", {}], ["list_bets", {}], ["list_tasks", {}], ["get_audit_log", {}],
    ["calculate", { expression: "(93000+59000)/274000*100" }],
    ["run_readonly_query", { sql: "SELECT COUNT(DISTINCT person_id) n FROM checkins WHERE dataset='orig2025' AND result='admitted' AND verification='verified'" }],
    ["run_readonly_query", { sql: "DELETE FROM tasks" }],
    ["propose_task", { title: "Cut paid social by ₹30k", owner_id: "T04", due_date: "2026-12-04", campaign_id: "C02", rationale: "x" }],
    ["propose_campaign_update", { campaign_id: "C02", budget: 63000, rationale: "x" }],
  ];
  for (const [n, i] of calls) {
    try {
      const r = await runTool(n, i, ctx, props);
      const s = JSON.stringify(r);
      console.log(`OK ${n} ${JSON.stringify(i)} -> ${s.length}b ${s.slice(0, 260)}`);
    } catch (e) { console.log(`ERR ${n}: ${(e as Error).message}`); }
  }
  console.log("tools defined:", TOOLS.length);
})();
