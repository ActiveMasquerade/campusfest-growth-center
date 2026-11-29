import { pageCtx, type SP } from "@/lib/page";
import { planProjection, scoreBets } from "@/lib/metrics";
import { Simulator } from "@/components/Simulator";
import { BetsEditor, RulesEditor, TargetsEditor } from "@/components/PlanEditors";
import { PageHeader, Section } from "@/components/ui";

export const metadata = { title: "Plan & allocate" };

export default async function Plan({ searchParams }: { searchParams: SP }) {
  const { ds, d } = await pageCtx(searchParams);
  const initial = await planProjection(d);
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={`Plan & allocate · ${ds === "plan2026" ? "2026 plan · simulated demo" : "2025 source data"}`}
        title={ds === "plan2026" ? "2026 budget plan" : "Next-edition what-if"}
        sub={ds === "plan2026" ? "Budgets, bets, decision rules and targets for CampusFest 2026 on ₹3.0L" : "Re-run 2025 with different budgets. Baseline = 2025 actuals; campaign budgets start at actual spend."}
      />
      <Simulator key={`${ds}-${d.version}`} dataset={ds} campaigns={d.campaigns.map((c) => ({ campaign_id: c.campaign_id, name: c.name, budget: c.budget, owner_id: c.owner_id }))} assumptions={d.assumptions as unknown as { base: Record<string, number>; stretch: Record<string, number> }} initial={initial as never} />
      <Section title="Bets & prioritisation" sub="Score = extra base attendees × confidence ÷ cost in ₹k. Edit inputs; the ranking updates.">
        {d.bets.length ? <BetsEditor key={d.version} bets={scoreBets(d.bets)} /> : <p className="muted">The five strategy bets live in the “CampusFest 2026 plan” dataset (switch at the top).</p>}
      </Section>
      <Section title="Scale / Change / Stop rules" sub="Thresholds from the strategy deck, applied to metrics that exist in the data. Campaign health flags and the copilot use these live.">
        <RulesEditor key={d.version} rules={d.rules} />
      </Section>
      <Section title="Targets (versioned)" sub="The version in effect on a date is the latest effective_at ≤ end of that day.">
        <TargetsEditor key={d.version} targets={d.targets} />
      </Section>
    </div>
  );
}
