/** Editable defaults. Every value is an ASSUMPTION unless marked as sourced. */

export interface ModelAssumptions {
  scale_penalty: number; // cost/reg multiplier when a channel scales up (diminishing returns)
  cut_factor: number; // cost/reg multiplier when a channel is cut (we keep its best part)
  show_lift: number; // added to each channel's 2025 show rate (show-up engine)
  show_cap: number;
  recover_rate: number; // share of unfinished 2025 forms recovered
  walkins: number;
  reg_per_identified: number; // registrations ÷ identified
  capacity_per_day: number; // ASSUMED venue capacity; not in the dataset
}

export const DEFAULT_ASSUMPTIONS: { base: ModelAssumptions; stretch: ModelAssumptions } = {
  base: { scale_penalty: 1.5, cut_factor: 0.85, show_lift: 0.04, show_cap: 0.92, recover_rate: 0.3, walkins: 150, reg_per_identified: 0.8, capacity_per_day: 2200 },
  stretch: { scale_penalty: 1.25, cut_factor: 0.75, show_lift: 0.08, show_cap: 0.92, recover_rate: 0.45, walkins: 300, reg_per_identified: 0.82, capacity_per_day: 2200 },
};

export type Flag = "Scale" | "Watch" | "Change" | "Stop";
export type RuleMetric =
  | "cost_per_reg" | "cost_per_reg_30d" | "cost_per_visitor" | "show_rate" | "opt_out_rate"
  | "confirm_rate" | "form_completion" | "registrations" | "spend";
export interface RuleCondition { metric: RuleMetric; op: ">" | ">=" | "<" | "<="; value: number }
export interface Rule {
  id: string;
  name: string;
  campaigns: string[] | "all";
  conditions: RuleCondition[]; // all must hold
  flag: Flag;
  action: string;
  source: string; // where the threshold comes from
}

/** Thresholds from the strategy deck (§5), expressed against metrics that exist in the data. */
export const DEFAULT_RULES: Rule[] = [
  { id: "G1", name: "Paid guardrail: cost per registration", campaigns: "all", conditions: [{ metric: "cost_per_reg_30d", op: ">", value: 200 }], flag: "Stop", action: "Pause spend; ₹/reg over the last 30 days is above ₹200", source: "Deck guardrail" },
  { id: "G2", name: "Guardrail: opt-out rate", campaigns: "all", conditions: [{ metric: "opt_out_rate", op: ">", value: 0.1 }], flag: "Stop", action: "Pause/trim; opt-out rate is above 10% of page visits", source: "Deck guardrail" },
  { id: "R-C04-stop", name: "Clubs: freeze if expensive", campaigns: ["C04"], conditions: [{ metric: "cost_per_reg", op: ">", value: 110 }], flag: "Stop", action: "Freeze new club signings", source: "Deck clubs stop rule (₹/reg > ₹110)" },
  { id: "R-C01-revert", name: "Ambassadors: revert pay model", campaigns: ["C01"], conditions: [{ metric: "cost_per_reg", op: ">", value: 120 }], flag: "Change", action: "Revert ambassador pay model", source: "Deck ambassador rule (₹/reg > ₹120)" },
  { id: "R-show", name: "Weak show-up", campaigns: "all", conditions: [{ metric: "show_rate", op: "<", value: 0.6 }], flag: "Change", action: "Fix show-up: re-confirm sequence, cut low-intent audiences", source: "Judgement: 2025 blended show rate is 68.8%" },
  { id: "R-form", name: "Form completion below 85%", campaigns: ["C06", "C07"], conditions: [{ metric: "form_completion", op: "<", value: 0.85 }], flag: "Change", action: "Fix the registration form (2025 blended: 91%)", source: "Deck search/community change rule" },
  { id: "R-C04-scale", name: "Clubs: scale", campaigns: ["C04"], conditions: [{ metric: "confirm_rate", op: ">=", value: 0.85 }, { metric: "cost_per_reg", op: "<=", value: 110 }], flag: "Scale", action: "Sign 15 more clubs", source: "Deck clubs scale rule (confirm ≥ 85%)" },
  { id: "R-cheap", name: "Cheap registrations", campaigns: ["C05", "C06", "C07"], conditions: [{ metric: "cost_per_reg", op: "<=", value: 60 }], flag: "Scale", action: "Add budget (e.g. +₹10k)", source: "Deck referral/search scale rule (≤ ₹60/reg)" },
  { id: "R-visitor", name: "Efficient attendance", campaigns: "all", conditions: [{ metric: "cost_per_visitor", op: "<=", value: 100 }], flag: "Scale", action: "Candidate for more budget", source: "Judgement: 2025 blended ₹134/visitor" },
];

export interface ProjectionSettings {
  pre_event_show_rate: number; // used to project visitors before the event happens
  pre_event_walkins: number;
  pace_window_days: number;
}
export const DEFAULT_PROJECTION: Record<"orig2025" | "plan2026", ProjectionSettings> = {
  orig2025: { pre_event_show_rate: 0.7, pre_event_walkins: 100, pace_window_days: 14 },
  plan2026: { pre_event_show_rate: 0.787, pre_event_walkins: 150, pace_window_days: 14 },
};
