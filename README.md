# Growth Center: CampusFest attendee growth

RISA Labs Growth APM assignment · **Challenge A: Attendee Growth** · **Chennai**

Growth Center is a working growth analytics dashboard, a campaign and task manager, and an embedded AI Growth Analyst & Copilot. It's built on the supplied `Attendee_Dataset.xlsx`, and every number it shows is computed live from a database you can edit.

| | |
|---|---|
| Live app | https://campusfest-growth-center-cyan.vercel.app |
| Code | https://github.com/ActiveMasquerade/campusfest-growth-center |
| Demo video | [docs/demo/growth-center-demo.mp4](docs/demo/growth-center-demo.mp4) (4 min, captioned: dashboard tour + the full copilot workflow) |
| Strategy deck (Part 1) | Submitted as a separate three-slide PDF |

![Growth Center overview](docs/screens/overview.png)

**See it in action**

| Dashboard tour | Copilot: insight → recommendation → confirmed change |
|---|---|
| ![Dashboard tour: time travel, drill-down and live budget simulation](docs/gifs/tour.gif) | ![Copilot workflow](docs/gifs/copilot.gif) |

**Contents**
1. [Summary](#1-summary)
2. [Usage guide](#2-usage-guide)
3. [How it works](#3-how-it-works)
4. [Spec](#4-spec)
5. [Data handling and verified baseline](#5-data-handling-and-verified-baseline)
6. [Strategy: targets, model, prioritisation, experiments](#6-strategy)
7. [Setup and deployment](#7-setup-and-deployment)
8. [Testing and evaluation](#8-testing-and-evaluation)
9. [Tools, plans and AI assistance](#9-tools-plans-and-ai-assistance)
10. [Known limitations](#10-known-limitations)

---

## 1. Summary

- **Goal:** maximise the number of people who *actually attend*.
  - 2025 baseline: **2,050 unique verified external visitors**, 93.2% of the 2,200 target, on ₹2,74,000 net spend (₹133.7 per visitor).
- **Diagnosis:** Paid Social and Creator Partners took 55% of spend but delivered 27% of registered visitors, at 50% show rates.
  - Referrals, College Partnerships, Search and Community converted at 78–86% for ₹69–₹97 per visitor.
- **2026 plan on the same ₹3.0L budget:**
  - Base: **2,635 attendees** at ₹113.9 each. Stretch: **3,110** at ₹96.5.
  - The extra attendees come from moving money into the efficient channels and funding a show-up engine.
![Where the money went vs where attendees came from](docs/charts/spend-vs-visitors.svg)

![2025 vs 2026 plan](docs/charts/plan-2026.svg)

- **Product:** one metrics layer feeds the dashboard, the decision rules, the planning model and every copilot tool, so the UI and the chatbot cannot disagree.
  - Every edit is saved, audited and reflected everywhere on the next render.
  - "Reset data" reloads the original xlsx.

---

## 2. Usage guide

### 2.1 The top bar (on every page)

| Control | What it does |
|---|---|
| **Overview · Campaigns · Diagnose · Plan & allocate · Execute** | The five sections of the app. |
| **Ask Copilot** | Opens the AI Growth Analyst panel (§2.7). It always answers for the dataset and date selected below. |
| **Dataset** | **CampusFest 2025 · source data** is the provided xlsx; graders test the chatbot here. **CampusFest 2026 · plan (simulated)** is the 2026 plan from the deck: budgets, five bets and tasks, plus three weeks of clearly labelled simulated actuals. |
| **As of** | Every number is a snapshot at the *end of this day, IST*. Later outcomes never leak into earlier dates, and the target version in effect on that date is used. Try 15 Feb, 1 Mar (launch plan) and 20 Mar (revised plan) 2025. |
| **Acting as** | Which owner you are (Meera Iyer, Arjun Verma, Nisha Rao, Dev Malhotra). Every change records this in the audit log. |
| **Reset data** | Reloads the current dataset from source (the xlsx for 2025, the deck seed for 2026), discarding edits. For 2025 you can choose to keep tasks. |

### 2.2 Overview: "how are we doing?"

![Overview page](docs/screens/overview-full.png)

- **KPI strip:**
  - Identified people, Registered, Confirmed, Attended (unique), Net spend and Cost per visitor.
  - Each target-bearing KPI shows a tinted **% of target** pill (green ≥ 100%, amber 90–100%, red < 90%) and a progress line.
  - Before the event, cells also show a **projected** final value; the method and assumptions appear under the strip.
- **People funnel:**
  - Identified → started form → registered → confirmed → attended, plus walk-ins.
  - Each bar sits in a hatched track scaled to the first stage. The red badge is the drop-off from the previous step.
  - The four conversion rates appear underneath.
- **Goal tracking:**
  - Folder tiles for visitors, registrations and identified people: *On track*, *At risk* or *Off track* against the target version in effect.
  - Also shows budget used and the show rate.
- **Campaign insights:** every campaign sorted by spend, with show rate, ₹/visitor, a weekly-registrations sparkline and its health flag.
  - Campaigns flagged *Stop* or *Change* get an **Insight** line with the rule that fired and the suggested action.
- **Pace vs target:** cumulative actual against a linear path to the target in effect each day. Switch between registrations, identified and spend.
- **Next-edition projection** and **Anonymous reach:** the planning model on current budgets, and the anonymous platform counts (impressions, clicks, sessions), which are deliberately kept apart from people.

### 2.3 Campaigns: "which campaigns work?"

![Campaigns table](docs/screens/campaigns.png)

- The full KPI table, sortable by any column:
  - spend, budget used, impressions, clicks and CTR;
  - identified people, registrants, confirm %, visitors, show rate;
  - ₹/reg, ₹/visitor and ₹/reg over the last 30 days;
  - opt-out rate and form completion.
- An unattributed row for walk-ins.
- **Filters:** a "window from" date (cohort view) and campaign checkboxes.
- **Decision flags explained** lists every rule each campaign matched.
- **Click a campaign** to open its drill-down:
  - an inline editor for budget, status and owner;
  - eight KPIs;
  - charts of weekly spend, weekly registrations and monthly ₹/registration (bars over the ₹200 guardrail are highlighted);
  - the campaign's own funnel, its status mix, the rules it matched, and its tasks.

![Campaign drill-down: Paid Social](docs/screens/campaign-detail.png)

### 2.4 Diagnose: "where is growth leaking, and why?"

![Diagnose page](docs/screens/diagnose.png)

- **Bottleneck finder:** the biggest drop overall, the biggest drop per campaign, and a chart of where the registered → attended loss sits (low show-rate campaigns highlighted).
- **Variance vs target:**
  - actual vs final target vs where the linear path says you should be by now;
  - off-pace KPIs (more than 15% behind) are highlighted.
- **What drove change this week:** the last 7 days vs the previous 7, by campaign (registrations, spend, ₹/reg).
- **Engagement vs show rate:** show rate with and without each engagement (brochure, question, email sent/opened/clicked, opted out), and by registration lead time. It's labelled **correlational**, with small-sample warnings.
- **Event-day attendance:** unique visitors per day, people who came on both days, and visit-days per visitor.

### 2.5 Plan & allocate: "what should we fund?"

![Plan & allocate: budget simulator](docs/screens/plan.png)

- **Budget reallocation simulator:**
  - Edit any campaign's budget, or the assumptions (scale-up penalty, cut factor, show-rate lift, recovered forms, walk-ins, capacity).
  - Projected attendees, registrations, cost per attendee, total budget vs limit, and peak day vs capacity update live, showing the change against the current plan.
  - Each row shows the formula used.
  - **Apply** saves the budgets (audited). **Save assumptions** persists the assumptions.
  - Base and Stretch scenarios are one click apart.
- **Bets & prioritisation:**
  - the five strategy bets (2026 dataset) with their editable inputs;
  - score = Δ attendees × confidence ÷ ₹k, re-ranked live.
- **Scale / Change / Stop rules:** every threshold is editable. Saving re-flags campaigns everywhere, including in the copilot.
- **Targets:** the versioned targets with their effective dates, editable.

### 2.6 Execute: "make it happen"

![Execute: tasks, campaigns, data entry and audit log](docs/screens/execute.png)

- **Tasks & action items:**
  - Create, edit inline (title, owner, due date, status, priority, campaign) and delete.
  - Filter by status, owner and source.
  - Overdue dates turn red relative to the as-of date.
  - Tasks created through the copilot are tagged **ai**.
- **Campaigns:** edit name, channel, owner, budget, status and dates, then Save the row. Add new campaigns. In the 2026 plan you can also delete them.
- **Data entry & corrections:**
  - add spend or activity rows (negative = vendor credit);
  - add aggregate metric entries (for 2026 weekly actuals);
  - edit or delete spend ledger rows;
  - on the 2025 data, change a registration's status as of a date. This is appended as a new history version, so earlier snapshots stay correct.
- **Audit log:** who changed what, before and after, when (IST), and whether it came from the UI, a reset, or a confirmed copilot proposal.

### 2.7 Ask Copilot

![Copilot answer with evidence, judgement and the tools used](docs/screens/copilot-answer.png)

The copilot answers from the app's data through tools; it does no mental arithmetic and has no outside knowledge of the event.

- **Ask anything about the selected dataset and date.** For example:
  - "Which campaign is our biggest problem?"
  - "Where is the biggest drop-off?"
  - "How were we tracking on 1 March?"
  - "Did nurture emails help?"
  - "Compare Paid Social and College Partnerships"
  - "Why is spend on 11 April higher than the final total?"
- **Answers label Evidence vs Judgement/Assumption** and cite the tools used.
  - Expand **Data used** under any answer to see every tool call with its inputs and output.
- **Ask follow-ups** ("Why?", "What should we do?"). The conversation is kept.
- **Ask for what-ifs:** "What if we move ₹30k from Paid Social to Referrals and Clubs?" runs the planning model and states the assumptions.
- **Ask it to act:** "Do it and make a task for Arjun to cut paid by Friday."
  - It creates **draft cards**; nothing is saved until you press **Confirm** (you can Edit or Cancel first).
  - Confirmed changes are written to the database and the audit log, and every page reflects them immediately.
- **It says when the data can't answer**, and what data would be needed. Examples: age split, ROI, venue capacity, NPS, college names, ad creative, 2026 actuals.

### 2.8 The end-to-end workflow (as in the demo)

![Copilot workflow: insight, what-if, confirmed drafts, updated projection](docs/gifs/copilot.gif)

1. *"Which campaign is our biggest problem?"* → Paid Social.
   - Evidence: 34% of spend, 50% show rate, ₹274 per visitor, 12.2% opt-out (Stop rule).
   - ₹/reg rose from ₹113 (Feb) to ₹199 (Mar).
2. *"What if we move ₹30k from Paid Social to Referrals and Clubs?"* → C02 ₹93k → ₹63k, C05 +₹15k, C04 +₹15k: **+209 projected attendees (2,247 → 2,456)** at the same total, cost per attendee ₹121.9 → ₹111.5.
   - It lists the scale penalty, cut factor and show lift as assumptions.
3. *"Do it and make a task for Arjun to cut paid by Friday."* → four draft cards → **Confirm**.
   - The Overview projection moves to 2,456.
   - The task appears in Execute tagged **ai**.
   - The audit log shows `via copilot`.
4. *"Will this improve NPS?"* → the data can't answer: there is no NPS or satisfaction data. It names what would be needed (a post-event survey keyed to `person_id`).

---

## 3. How it works

### 3.1 Architecture

```
Attendee_Dataset.xlsx ──ETL (dedup by stable ID)──► Turso / libSQL (SQLite locally)
                                                      │
          ┌───────────────────────────────────────────┤ tables per dataset (orig2025 | plan2026):
          │                                           │ event, targets, owners, campaigns, daily_marketing,
          │                                           │ people, interactions, registrations, reg_history,
          │                                           │ checkins, manual_entries, bets, settings, tasks,
          │                                           │ audit_log, snapshots, chat_sessions, meta(version)
          ▼
  src/lib/metrics.ts ── the ONE metrics layer (in-memory per dataset version)
          │
   ┌──────┴────────────────────┬──────────────────────────────┐
   ▼                           ▼                              ▼
 Dashboard pages          Decision rules +              Copilot tools (24)
 (React Server            planning model                src/lib/copilot/tools.ts
  Components)             (evaluateRules, simulate)            │
   │                                                          ▼
   │  writes                                          LLM tool-use loop (agent.ts)
   ▼                                                          │ drafts only
 /api/mutate ──► repo.ts: write + audit_log + version bump ◄── /api/chat/confirm (user pressed Confirm)
```

- **Stack:** Next.js 15 (App Router, server components) · TypeScript · Tailwind 4 · Recharts · `@libsql/client` · Vitest.
- **Hosting:** Vercel (region `bom1`, Mumbai) with Turso in `aws-ap-south-1`, so the function and the database are co-located.

### 3.2 Request lifecycle

1. **Page request.** The page reads `?ds=` and `?asOf=` from the URL and calls `getData(dataset)`.
2. **Cache check.** `getData` keeps the dataset in memory, keyed by `meta.version`.
   - It re-checks the version at most every 3 s.
   - A write on the same instance invalidates it immediately.
3. **Cold load.** A cold instance reads one **gzipped JSON snapshot** of the dataset (~213 KB) instead of 14 table queries.
   - If no snapshot exists for the current version, it reads the tables once and writes the snapshot.
4. **Compute.** The metrics functions compute everything for that date in memory (about 60–100 ms per page), and the server renders the HTML.

### 3.3 How changes propagate

- **Every write goes through `repo.ts`**, which in one batch:
  1. applies the change;
  2. writes an `audit_log` row (actor, entity, before, after, time, via);
  3. bumps `meta.version`.
- **The next render or copilot tool call** sees the new version and recomputes from the database, on any serverless instance.
- **Nothing is stored in the browser** except UI conveniences (e.g. whether the copilot panel is open).

### 3.4 The metrics layer (`src/lib/metrics.ts`)

These functions are used by both the pages and the copilot:

- **Headline and funnel:** `getKpis`, `getFunnel`, `getStatusBreakdown`, `getDailyAttendance`.
- **Campaigns and trends:** `getCampaignMetrics` (with an optional cohort window), `getSeries` (day/week/month), `getPace` and `getAlerts`.
- **Diagnosis:** `getBottlenecks`, `getWeeklyDrivers`, `getEngagementCohorts`.
- **Decisions and planning:** `evaluateRules`, `planProjection` / `simulate`, `scoreBets`.

The rules that define each number are in §4.3 and §5.1.

### 3.5 Decision engine

`evaluateRules` applies the editable rules (stored in `settings`) to each campaign's metrics.
- A rule matches when all its conditions hold.
- The most severe matching flag wins: **Stop > Change > Scale > Watch**.
- Metrics with too little data are skipped instead of guessed:
  - opt-out rate needs 50+ page visits;
  - 30-day ₹/reg needs 10+ registrations;
  - form completion needs 30+ form starters.

### 3.6 Planning model

`simulate()` projects next-edition outcomes from 2025 per-channel actuals and the campaign budgets. The formulas are in §6.2.
- `planProjection` returns the current plan, the proposed plan and the delta, plus the method and assumptions.
- The Plan page and the copilot both use it.

### 3.7 Copilot

- **Model:** Qwen3-235B-A22B-Instruct-2507 via the **Hugging Face Inference router**, using OpenAI-compatible tool calling.
  - Claude is a drop-in alternative (`COPILOT_PROVIDER=anthropic`) with the same tools and prompt.
- **Loop** (`src/lib/copilot/agent.ts`): the model calls tools, gets JSON results, and answers. Conversation history is stored in `chat_sessions`, so follow-ups keep context.
- **24 tools.**
  - **Read the metrics layer:** `get_kpis`, `get_funnel`, `get_campaign_metrics`, `get_time_series`, `compare_campaigns`, `get_status_breakdown`, `get_engagement_cohorts`, `get_daily_attendance`, `get_bottlenecks`, `get_weekly_drivers`, `get_pace_and_alerts`.
  - **Decisions and planning:** `evaluate_rules`, `simulate_reallocation` (with a budget-neutral `move` input), `get_spend_entries`.
  - **Reference data:** `get_targets`, `list_campaigns`, `list_bets`, `list_tasks`, `get_audit_log`.
  - **Reliable calculation:** `calculate`, a safe arithmetic parser, so the model never does mental math.
  - **Unfamiliar questions:** `run_readonly_query` (SELECT/WITH only, whitelisted tables, must filter by dataset, 200-row cap).
  - **Execution, drafts only:** `propose_task`, `propose_campaign_update`, `propose_budget_move`.
- **Grounding guards** (added after evaluation found real failures):
  - The first step of every turn *requires* a tool call.
  - A numeric answer with no tool call that turn is rejected and retried.
  - Tools are switched off near the step cap so the model must answer.
  - Budget moves are computed by the tool, never the model.
  - Assumption overrides are accepted only when the user stated a value, and are range-checked.
  - The simulator returns ready-to-quote `SUMMARY` and `ASSUMPTIONS` lines.
- **Confirmation flow:** propose tools return draft cards. Only `/api/chat/confirm` writes, and only after the user presses **Confirm**. The confirmation (or cancellation) is fed back to the model on the next turn.
- **System prompt:**
  - the data dictionary and cleaning rules;
  - channel aliases ("Clubs" = C04);
  - the list of things the data does not contain;
  - instructions to cite tools, separate Evidence from Judgement, say "the data can't answer this", and treat cohorts as correlation.
  - A per-turn context line carries the dataset, as-of date and acting owner.

### 3.8 Performance

- **Measured cause of the original slowness:** the function ran in Washington while the database is in Mumbai, so every query cost ~190 ms. Pinning the function to `bom1` brought database round trips to **4–12 ms**.
- **Compressed snapshots** cut a cold load to one ~213 KB read.
- **Short-TTL version checks** remove a round trip per request.
- **The layout reads only date ranges.**
- **A loading skeleton** makes navigation feel instant.
- `/api/health` reports the function region and database round-trip time.

---

## 4. Spec

### 4.1 Brief requirements → implementation → verification

| Brief requirement | Where it's implemented | How it's verified |
|---|---|---|
| Complete growth funnel | Overview funnel, campaign funnels, `getFunnel` | Golden tests: 3,625 → 3,075 → 2,800 → 2,500 → 1,925 (+125) |
| Campaign-level KPIs | Campaigns table and drill-down, `getCampaignMetrics` | Per-campaign golden table (§5.3) |
| Targets vs actuals | KPI strip, goal tiles, Variance table, versioned `targets` | Target switch on 15 Mar tested |
| Conversion rates | Funnel conversions, show rate, confirm %, form completion | Golden tests (68.75%, 91%) |
| Budgets | Spend vs budget, campaign budgets, simulator limit | Spend snapshots ₹276,500 / ₹274,000 tested |
| Projected outcomes | Pace projection (pre-event), next-edition projection | Deck numbers (2,635 / 3,110) tested |
| Diagnose good/bad campaigns, bottlenecks, drivers | Health flags, Insight lines, Bottleneck finder, weekly drivers | Rule outcomes tested (C02 Stop, C05 Scale) |
| Prioritise, allocate, scale/change/stop | Simulator, bets scoring, editable rules | Simulator delta and budget-neutral move tested |
| Manage campaigns, tasks, owners, deadlines | Execute page, campaign drill-down editor | Task persistence test |
| Changes update analytics | `repo.ts` version bump + `getData` cache | Edit → KPI → copilot → reset tests |
| Persistent changes | Turso database, not browser storage | Verified across reloads and instances |
| AI copilot grounded in current data | 24 tools over the metrics layer | Eval 20/21 (§8) |
| Reliable calculations | `calculate` tool, tool-computed moves | Eval cases; calculator unit test |
| Insight → task with confirmation | Draft cards + `/api/chat/confirm` | `propose_*` never writes (test); HTTP walkthrough |
| Honest uncertainty | System prompt, cannot-answer list, cohort caveats | Eval: age, ROI, capacity, NPS cases |
| Keep the original dataset for testing | `orig2025` dataset + Reset data | Reset test |

### 4.2 API

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/mutate` | POST `{dataset, op, args}` | All UI writes. `op` is one of: `createTask`, `updateTask`, `deleteTask`, `createCampaign`, `updateCampaign`, `deleteCampaign`, `addSpend`, `updateSpend`, `deleteSpend`, `addManual`, `deleteManual`, `setRegStatus`, `findRegistrations`, `updateSetting`, `updateBet`, `updateTarget`, `reset`. Each write is audited and bumps the version. |
| `/api/chat` | POST `{session_id?, message, dataset, asOf}` | One copilot turn. Returns `reply`, `trace` (tool calls), `proposals` (drafts). |
| `/api/chat/confirm` | POST `{session_id, dataset, proposal, decision}` | The only path by which a copilot proposal is written (`decision: "confirm"`) or dropped (`"cancel"`). |
| `/api/chat/reset` | POST `{session_id}` | Clears a conversation. |
| `/api/simulate` | POST `{dataset, changes, assumptions?, scenario}` | Planning model for the simulator. Read-only. |
| `/api/health` | GET | Function region, database region and round-trip time. |

### 4.3 Metric definitions

| Metric | Definition |
|---|---|
| Identified people | External people with `first_seen_at` ≤ end of the as-of date |
| Registered | External people with a registration `registered_at` ≤ as-of |
| Status (confirmed / cancelled / waitlisted / interested) | Latest `reg_history` version per registration with `effective_at` ≤ as-of |
| Unique verified visitors | Distinct external `person_id` with a check-in that is `admitted` **and** `verified`, ≤ as-of |
| Walk-ins | Verified visitors with no registration |
| Show rate | Registered people who attended ÷ registered people (walk-ins excluded) |
| Net spend | Sum of daily marketing spend ≤ as-of, including negative vendor credits |
| Cost per visitor / per registration | Net spend ÷ unique visitors / ÷ registered |
| ₹/reg (30-day) | Spend in the last 30 days ÷ registrations in the last 30 days |
| Opt-out rate | `opted_out` ÷ `page_visit` interactions, by interaction campaign |
| Form completion | Identified form starters who registered ÷ identified form starters |
| Attribution | Identified people by first-touch campaign; registrations, visitors and status by the registration's campaign; interactions by their own campaign |

---

## 5. Data handling and verified baseline

### 5.1 Cleaning rules and where they are implemented

| # | Rule | Implementation |
|---|---|---|
| 1 | Deduplicate by stable ID | `etl.ts` `dedup()` keeps the first row per `activity_id` / `history_id` / `event_id`, and DB primary keys enforce it. Import report: Daily Marketing 483 → 481, Registration History 5,911 → 5,907, Check-ins 3,390 → 3,370. |
| 2 | External people only | `snapshot()` filters `person_type='external'`. Excludes 40 internal, 10 staff and 10 test people. |
| 3 | Verified attendance, unique by person | `result='admitted' AND verification='verified'`, distinct `person_id`. Excludes 50 denied and 30 pending/unverified; 725 people have multiple admissions. |
| 4 | Status at D = latest version ≤ end of D | `statusAt()`. UI status changes are appended as new versions and win timestamp ties. |
| 5 | End-of-day IST snapshots; no leakage | All filters use `≤ 'D T23:59:59'` on IST wall-clock timestamps. Tested. |
| 6 | Net spend including credits | Negative rows included, hence ₹276,500 on 11 Apr vs ₹274,000 final. |
| 7 | Anonymous counts are not people | Shown only under "Anonymous reach"; never added to people. Enforced in the copilot prompt. |
| 8 | Attribution | See §4.3. Walk-ins are unattributed: no campaign doesn't mean zero acquisition cost. |
| 9 | `L…` IDs = interested, unregistered; names aren't keys | Everything keys on IDs. |
| 10 | 125 walk-ins attended without registering | Added to visitors, excluded from the show rate. |
| 11 | Plan dates are plans | Labelled as plans in the UI and the prompt. |

### 5.2 Final numbers (as of 2025-04-20; all reproduced by `tests/golden.test.ts`)

![People funnel 2025](docs/charts/funnel.svg)

| Metric | Value |
|---|---|
| Identified external people | 3,625 (100.7% of 3,600) |
| Registered external people | 2,800 (87.5% of 3,200) |
| Final status | confirmed 2,500 · cancelled 183 · waitlisted 88 · interested 29 |
| Unique verified visitors | **2,050** (93.2% of 2,200) = 1,925 registered + 125 walk-ins |
| Show rate | 68.75%; confirmed → attended 77% |
| Net spend | ₹274,000 of ₹300,000; ₹133.66 per visitor |
| Daily unique visitors | 12 Apr 1,430 · 13 Apr 1,345 · 725 came both days |
| Form starters | 3,075 → 2,800 completed (91%); 275 unfinished |

| As of | Identified | Registered | Confirmed | Cancelled | Interested | Waitlisted | Spend ₹ | Visitors | Targets |
|---|---|---|---|---|---|---|---|---|---|
| 2025-02-15 | 1,055 | 587 | 426 | 30 | 115 | 16 | 73,475 | 0 | launch |
| 2025-03-14 | 2,329 | 1,506 | 1,255 | 106 | 97 | 48 | 189,575 | 0 | launch |
| 2025-03-31 | 3,320 | 2,337 | 1,962 | 154 | 150 | 71 | 248,150 | 0 | revised |
| 2025-04-11 | 3,500 | 2,800 | 2,500 | 183 | 29 | 88 | 276,500 | 0 | revised |
| 2025-04-20 | 3,625 | 2,800 | 2,500 | 183 | 29 | 88 | 274,000 | 2,050 | revised |

![Registrations vs target path](docs/charts/pace.svg)

### 5.3 Per campaign (final)

![Cost per verified visitor by campaign](docs/charts/cost-per-visitor.svg)

| Campaign | Spend ₹ | Registrants | Visitors | Show rate | ₹/reg | ₹/visitor |
|---|---|---|---|---|---|---|
| C01 Campus Ambassadors | 42,000 | 520 | 390 | 75.0% | 81 | 108 |
| C02 Paid Social | 93,000 | 680 | 340 | 50.0% | 137 | 274 |
| C03 Creator Partners | 59,000 | 350 | 175 | 50.0% | 169 | 337 |
| C04 College Partnerships | 31,000 | 450 | 385 | 85.6% | 69 | 81 |
| C05 Student Referrals | 19,000 | 350 | 275 | 78.6% | 54 | 69 |
| C06 Organic Search | 14,000 | 250 | 195 | 78.0% | 56 | 72 |
| C07 Community Groups | 16,000 | 200 | 165 | 82.5% | 80 | 97 |

Also tested:
- monthly ₹/reg: C02 113 → 199 → 150, C05 177 → 46 → 15;
- C02 opt-outs: 117 of 960 page visits;
- cohorts: brochure downloaders 74.7% vs 61.9%; nurture email sent 69.0% vs not sent 68.7%.

---

## 6. Strategy

### 6.1 Challenge and city

- **Why Challenge A:** attendance is the outcome that pays for everything else (sponsors, footfall, brand). The dataset has verified, person-level attendance, so it can be measured honestly instead of through reach proxies.
- **Why Chennai:**
  - 443 colleges and universities in Chennai district (AISHE HEI directory, https://aishe.gov.in).
  - Large fests already draw big crowds (IIT Madras press releases put Saarang at about 80k footfall).
  - That density makes **club partnerships and peer referrals**, the best 2025 channels, scalable.
  - Sources: AISHE higher-education directory (https://aishe.gov.in) and IIT Madras / Saarang public communications (https://saarang.org), as cited in the deck.

### 6.2 Target model (2026)

Inputs are **2025 per-channel actuals** (evidence). Every multiplier is an **assumption** and can be edited on Plan & allocate.

```
Scaling a channel up:  reg26 = reg25 + (spend26 − spend25) / (₹/reg25 × scale_penalty)   base 1.5 · stretch 1.25
Cutting a channel:     reg26 = min(reg25, spend26 / (₹/reg25 × cut_factor))             base 0.85 · stretch 0.75
Show rate:             show26 = min(92%, show25 + lift)                                 base +4 pts · stretch +8 pts
Recovered forms:       recover_rate × 275 unfinished forms × blended show rate           base 30% · stretch 45%
Walk-ins:              150 · 300
Identified:            registrations ÷ 0.80 · ÷ 0.82
Peak day:              visitors × (1,430 / 2,050)   (2025 peak-day share, from data)
Capacity:              2,200/day: ASSUMPTION (not in the dataset)
```

| Stage | 2025 actual | 2026 base | Stretch |
|---|---|---|---|
| Registered | 2,800 | 3,150 | ~3,415 |
| Show rate | 68.8% | ~78.9% | ~82% |
| **Verified unique attendees** | **2,050** | **2,635** | **3,110** |
| Cost per attendee | ₹134 | ₹113.9 | ₹96.5 |
| Peak day vs 2,200 (assumed) | 1,430 | 1,838 | ~2,170 |

**Worked example (C04 Clubs, base):** ₹/reg25 = 31,000 / 450 = 68.9.
- reg26 = 450 + (60,000 − 31,000) / (68.9 × 1.5) = **730.6**
- show = 85.6% + 4 pts = 89.6%
- visitors = **654**

**2026 budget:** Clubs 60k · Referrals 45k · Ambassadors 50k · Organic 20k · Community 20k · Paid 45k · Creators 20k · Reserve (show-up engine and walk-in activation) 40k = **₹300k**.

### 6.3 Prioritisation

**Score = extra base attendees × confidence ÷ cost in ₹k.** It's editable in the app.

| # | Bet | +Attendees base (stretch) | ₹ | Confidence | Score |
|---|---|---|---|---|---|
| 1 | Squad referral links | +251 (+301) | 26k | 0.8 | 7.7 |
| 2 | College club partnerships, group passes | +240 (+288) | 29k | 0.8 | 6.6 |
| 3 | Search + community capture | +83 (+100) | 10k | 0.7 | 5.8 |
| 4 | Show-up & completion engine | +182 (+347) | 25k | 0.5 | 3.6 |
| 5 | Ambassadors paid per verified attendee + kiosks | +75 (+234) | 23k | 0.5 | 1.6 |

**Rejected:**
- **Scaling paid or creators:** 50% show rates, rising ₹/reg, 12.2% opt-out.
- **Generic email blasts:** no measurable lift (69.0% vs 68.7%).
- **A headline artist:** cost, and the peak day would exceed the assumed capacity.

### 6.4 Experiments and thresholds (encoded as editable rules)

| Rule | Condition | Flag |
|---|---|---|
| Paid guardrail | ₹/reg over the last 30 days > ₹200 | Stop |
| Opt-out guardrail | opt-outs ÷ page visits > 10% | Stop |
| Clubs freeze | C04 ₹/reg > ₹110 | Stop |
| Ambassador revert | C01 ₹/reg > ₹120 | Change |
| Weak show-up | show rate < 60% | Change |
| Form completion | C06/C07 completion < 85% | Change |
| Clubs scale | C04 confirm ≥ 85% and ₹/reg ≤ ₹110 | Scale |
| Cheap registrations | C05/C06/C07 ₹/reg ≤ ₹60 | Scale |
| Efficient attendance | ₹/visitor ≤ ₹100 | Scale |

- **Result on 2025 data:** Stop C02 · Change C03 · Scale C04, C05, C06, C07 · Watch C01.
- **Off-pace alert:** a KPI more than 15% behind its target path for 3 days running. For example, registrations are at 59% of the path on 15 Feb 2025.
- **Not faked:** the deck's leading indicators that the data doesn't contain (invites per registrant, holdout lift, check-ins per ambassador) are listed as limitations.

---

## 7. Setup and deployment

### 7.1 Run locally

```bash
git clone https://github.com/ActiveMasquerade/campusfest-growth-center && cd campusfest-growth-center
npm install
cp .env.example .env.local     # set HF_TOKEN (or COPILOT_API_KEY for Claude)
npm run seed                   # loads data/Attendee_Dataset.xlsx + the 2026 plan into data/growth.db
npm run dev                    # http://localhost:3000
```

The app also seeds itself on the first request if the database is empty.

| Env var | Purpose |
|---|---|
| `HF_TOKEN` (or `HF_KEY`) | Hugging Face token for the copilot (default provider). `HF_MODEL` overrides the model; `openai/gpt-oss-120b` and `meta-llama/Llama-3.3-70B-Instruct` also support tool calling. |
| `COPILOT_PROVIDER`, `COPILOT_API_KEY`, `COPILOT_MODEL` | Use Claude instead (`COPILOT_PROVIDER=anthropic`). |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` (or `DATABASE_URL`, `DATABASE_AUTH_TOKEN`) | Hosted database. If unset, a local `data/growth.db` file is used. On Vercel a database URL is required. |

### 7.2 Deploy (Vercel + Turso)

1. Import the GitHub repo into Vercel.
2. Add the **Turso** integration from the Vercel Marketplace. It creates `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`; the app reads them directly.
3. Add `HF_TOKEN` (Production, Sensitive).
4. Deploy. `vercel.json` pins functions to `bom1`; keep the function region next to your Turso region.
5. Open the site. The first request seeds the database from the bundled xlsx.
6. Check `/api/health`: `db_roundtrip_ms` should be in single or low double digits.

**Reset data:** the "Reset data" button (per dataset), or `npm run seed` locally.

---

## 8. Testing and evaluation

- **`npm test` runs 20 Vitest tests:**
  - every golden number and all five snapshot rows;
  - target version switching;
  - live edits flowing to KPIs, the campaign table and copilot tools, then reset restoring them;
  - status changes not altering earlier snapshots;
  - task persistence;
  - confirmed budget changes moving the projection;
  - the calculator and the SQL guard;
  - `propose_*` never writing.
- **`npm run eval` sends 21 chatbot questions to the live model:**
  - single questions;
  - the "biggest problem → why → what to do → simulate → do it" chain;
  - cannot-answer cases;
  - a live spend edit.
  - It checks each reply for the expected facts and writes `eval-results.md` and `eval-transcript.md`.
- **Latest eval run (Qwen3-235B): 20/21.**
  - The one miss answered correctly but didn't name the target version that run (LLM variance).
  - Earlier runs exposed real bugs, all fixed:
    - a number given without a tool call;
    - spend compared against campaign allocations instead of the approved budget;
    - a mis-computed ₹30k move;
    - "Clubs" mapped to the wrong campaign;
    - the 11 April spend drop explained from the audit log instead of vendor credits;
    - invented assumption overrides.
- **Documentation visuals are generated, not drawn:**
  - `npm run charts` regenerates the SVG charts in `docs/charts/` from the metrics layer;
  - the screenshots and GIFs in `docs/` were captured from the running app with a headless browser.
- **Manual checks:**
  - headless-browser screenshots of every page with no console errors;
  - an HTTP walkthrough of draft → confirm → database → Overview projection (2,635 → 2,718 on the 2026 plan);
  - production latency measured before and after the region fix.

---

## 9. Tools, plans and AI assistance

- **Free tiers:** Next.js, Vercel (Hobby), Turso, Recharts, SheetJS (`xlsx`), Vitest, Geist font.
- **Model:** Hugging Face Inference Providers (HF token, pay-as-you-go after free credits) running Qwen3-235B-A22B-Instruct-2507. The Claude API is supported as an alternative.
- **AI assistance:** the app and this README were built with Claude Code (Anthropic), working from the brief and the hand-verified golden numbers.
  - Every metric is checked against those numbers by automated tests.
  - Strategy numbers were re-derived in the planning model.
- **Design reference:** layout patterns (KPI strip, hatched funnel, goal tiles, campaign rows with sparklines and insight lines) were inspired by public Dribbble marketing-dashboard shots (Outcrowd's "Signalry", "Zolatto"). No assets were copied.
- **Reused:** the `create-next-app` scaffold.
- **Written for this project:** ETL, metrics, rules, planning model, copilot tools and prompt, and the UI.

---

## 10. Known limitations

- **Synthetic data.** The 2026 actuals are simulated demo entries, and the 2026 event dates (11–12 Apr 2026) are assumed.
- **Capacity (2,200/day) is an assumption.** The dataset has no venue capacity.
- **Attribution is single-touch** by design. Walk-ins are unattributed; there's no multi-touch model.
- **Cohorts are correlational.** Engagement vs show rate is not causal, and the opt-out and question cohorts are small.
- **Some deck indicators aren't in the data** (referral invites, holdout lift, check-ins per ambassador). Those thresholds can only run once that data is collected.
- **2025 campaign budgets** are seeded equal to actual net spend (the source has none), so the 2025 next-edition projection is a what-if, not a forecast.
- **Pre-event visitor projections** use an assumed show rate (70%) and walk-ins (100), and say so.
- **LLM variance.** Numbers come from tools and the guards catch untooled numbers, but an open model can still pick the wrong tool or date, or omit a caveat. The "Data used" trace makes this visible.
- **Cross-instance freshness.** A change made on one serverless instance appears on another within 3 seconds (version-check window); on the same instance it is immediate.
- **No authentication.** "Acting as" is a selector, not a login. Anyone with the URL can edit data (by design, for grading) and use the copilot, which spends the model token.
