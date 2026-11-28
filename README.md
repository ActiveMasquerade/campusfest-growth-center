# Growth Center: CampusFest attendee growth (RISA Labs Growth APM, Challenge A)

A working growth analytics dashboard, campaign and task manager, and embedded AI Growth Analyst & Copilot, built on the supplied `Attendee_Dataset.xlsx`.

| | |
|---|---|
| Live app | https://campusfest-growth-center-cyan.vercel.app |
| Code | https://github.com/ActiveMasquerade/campusfest-growth-center |
| Demo video | _add link_ (3.5 min, captioned; regenerate with `scripts/record-demo.mjs`; script in [§8.6](#86-demo-workflow-insight--recommendation--confirmed-task--analytics-update)) |
| Strategy deck (Part 1) | _add PDF link_ |
| Challenge / city | **A: Attendee Growth**, **Chennai** |

---

## 1. Summary

- **Goal:** maximise people who *actually attend*. The 2025 baseline was **2,050 unique verified external visitors**, 93.2% of the 2,200 target.
- **2026 plan on the same ₹3.0L budget:** **2,630 attendees (base)** and **3,100 (stretch)**. The extra attendees come from moving money out of Paid Social and Creators (50% show rates, ₹274 and ₹337 per visitor) into Referrals, Clubs and Search/Community (79–86% show rates, ₹69–₹97 per visitor), plus a show-up engine.
- **Product:** one metrics layer (`src/lib/metrics.ts`) feeds the dashboard, the decision rules, the planning model and every copilot tool, so the UI and the chatbot cannot disagree.
  - Every change is saved to a database, recorded in an audit log, and recomputed immediately.
  - Reset reloads the original xlsx.

## 2. Challenge choice and city

- **Why Challenge A:** attendance is the outcome that pays for everything else (sponsors, footfall, brand). The dataset has verified, person-level attendance, so we can measure it honestly instead of using reach as a proxy.
- **Why Chennai:**
  - There are 443 colleges and universities in Chennai district (AISHE HEI directory, https://aishe.gov.in).
  - Large fests already draw big crowds. IIT Madras press releases put Saarang at about 80k footfall.
  - That density makes **club partnerships and peer referrals**, the channels that performed best in 2025, scalable.
- _Sources were used in the deck; the candidate should add exact page links here._

## 3. Data handling: every cleaning rule and where it is implemented

| # | Rule | Implementation |
|---|---|---|
| 1 | Deduplicate by stable ID (import retries) | `etl.ts` `dedup()` keeps the first row per `activity_id` / `history_id` / `event_id`. The DB primary key `(dataset, id)` enforces it again. Import report: Daily Marketing 483→481, Registration History 5,911→5,907, Check-ins 3,390→3,370. |
| 2 | External people only | `metrics.ts` `snapshot()` filters on `person_type='external'` for identified, registrations, status and attendance. 40 internal registrants, 10 staff and 10 test people are excluded. |
| 3 | Verified attendance; unique visitors = distinct `person_id` | Admissions count only if `result='admitted' AND verification='verified'`; then distinct by person. Denied (50) and pending/unverified (30) are excluded. 725 people have more than one admission. |
| 4 | Status at D = latest history version ≤ end of D | `statusAt()` walks the history sorted by `effective_at`. UI status changes are **appended as new versions** (never overwritten) and win timestamp ties. |
| 5 | Snapshot = end of day IST; no later outcome leaks | Every query filters on `≤ 'D T23:59:59'`. Timestamps are stored as IST wall-clock text. A test checks that a later spend edit doesn't appear in earlier snapshots. |
| 6 | Spend = net INR on the posting date, including credits | Spend sums `marketing_spend_inr` including the negative credits, which is why spend as of 11 Apr (₹276,500) is higher than the final ₹274,000. |
| 7 | Anonymous counts are not people | Impressions, clicks, reach, sessions and form-start *events* live only in the "Anonymous reach" panel and are never added to people. The copilot system prompt repeats this rule. |
| 8 | Attribution | Identified people use `People.first_campaign_id` (first touch). Registrants, visitors and status use `Registrations.campaign_id`. Opt-outs, page visits and form starts use the interaction's `campaign_id`. Walk-ins are reported as **unattributed** (no campaign doesn't mean zero acquisition cost). |
| 9 | `L…` people = interested, not registered; names aren't keys | Everything keys on IDs. Names are never used. |
| 10 | 125 external walk-ins attended without registering | Added to unique visitors as a separate line, never to the show rate. |
| 11 | Plan dates are plans | Campaign plan dates are shown as plans, and the copilot is told so. |

## 4. Verified baseline (reproduced exactly by `tests/golden.test.ts`)

Final, as of 2025-04-20:

| Metric | Value |
|---|---|
| Identified external people | 3,625 (101% of 3,600) |
| External people with a registration | 2,800 (88% of 3,200) |
| Final status | confirmed 2,500 · cancelled 183 · waitlisted 88 · interested 29 |
| Unique verified visitors | **2,050** (93.2% of 2,200) = 1,925 registered + 125 walk-ins |
| Show rate (registered → attended) | 68.75%; confirmed → attended 77% |
| Net spend | ₹274,000 of ₹300,000; ₹133.66 per visitor |
| Daily unique visitors | 12 Apr 1,430 · 13 Apr 1,345 · 725 came both days |
| Identified people who started the registration form | 3,075 → 2,800 completed (91%); 275 didn't finish |

Snapshots (all five tested):

| As of | Identified | Registered | Confirmed | Cancelled | Interested | Waitlisted | Spend ₹ | Visitors | Targets in effect |
|---|---|---|---|---|---|---|---|---|---|
| 2025-02-15 | 1,055 | 587 | 426 | 30 | 115 | 16 | 73,475 | 0 | launch |
| 2025-03-14 | 2,329 | 1,506 | 1,255 | 106 | 97 | 48 | 189,575 | 0 | launch |
| 2025-03-31 | 3,320 | 2,337 | 1,962 | 154 | 150 | 71 | 248,150 | 0 | revised |
| 2025-04-11 | 3,500 | 2,800 | 2,500 | 183 | 29 | 88 | 276,500 | 0 | revised |
| 2025-04-20 | 3,625 | 2,800 | 2,500 | 183 | 29 | 88 | 274,000 | 2,050 | revised |

Per campaign:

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
- Monthly ₹/reg: C02 113 → 199 → 150, C05 177 → 46 → 15.
- C02 opt-outs: 117 of 960 page visits.
- Engagement cohorts: brochure downloaders 74.7% vs 61.9%; nurture email sent 69.0% vs not sent 68.7%.

## 5. Target model (2026)

All model inputs are **2025 per-channel actuals from the dataset** (evidence). Every multiplier is an **assumption** and can be edited on *Plan & allocate*.

```
Scaling a channel up:  reg26 = reg25 + (spend26 − spend25) / (₹/reg25 × scale_penalty)   base 1.5 · stretch 1.25
Cutting a channel:     reg26 = min(reg25, spend26 / (₹/reg25 × cut_factor))             base 0.85 · stretch 0.75
Show rate:             show26 = min(92%, show25 + lift)                                 base +4 pts · stretch +8 pts
Recovered forms:       recover_rate × 275 unfinished forms, at the blended show rate     base 30% · stretch 45%
Walk-ins:              150 · 300
Identified:            registrations ÷ 0.80 · ÷ 0.82
Reach:                 2025 impressions per ₹ × 2026 spend
Peak day:              visitors × (1,430 / 2,050)   (2025 share of visitors on the peak day, from data)
Capacity:              2,200/day: ASSUMPTION (the dataset has no venue capacity)
```

| Stage | 2025 actual | 2026 base | Stretch |
|---|---|---|---|
| Registered | 2,800 | 3,150 | ~3,415 |
| Show rate | 68.8% | ~78.9% | ~82% |
| **Verified unique attendees** | **2,050** | **2,635** | **3,110** |
| Cost per attendee | ₹134 | ₹113.9 | ₹96.5 |
| Peak day vs 2,200 (assumed) | 1,430 | 1,838 | ~2,170 |

These are the app's live numbers (`planProjection`), and a test checks them against the deck.

Worked example (C04 Clubs, base): ₹/reg25 = 31,000 / 450 = 68.9.
- reg26 = 450 + (60,000 − 31,000) / (68.9 × 1.5) = **730.6**
- show = 85.6% + 4 = 89.6%
- visitors = **654**

2026 budget: Clubs 60k · Referrals 45k · Ambassadors 50k · Organic 20k · Community 20k · Paid 45k · Creators 20k · Reserve (show-up engine and walk-in activation) 40k = **₹300k**.

## 6. Prioritisation framework

**Score = extra base attendees × confidence ÷ cost in ₹k.** It's editable in the app and the ranking updates live.

| # | Bet | +Attendees base (stretch) | ₹ | Confidence | Score |
|---|---|---|---|---|---|
| 1 | Squad referral links | +251 (+301) | 26k | 0.8 | 7.7 |
| 2 | College club partnerships, group passes | +240 (+288) | 29k | 0.8 | 6.6 |
| 3 | Search + community capture | +83 (+100) | 10k | 0.7 | 5.8 |
| 4 | Show-up & completion engine | +182 (+347) | 25k | 0.5 | 3.6 |
| 5 | Ambassadors paid per verified attendee + kiosks | +75 (+234) | 23k | 0.5 | 1.6 |

**Rejected:**
- **Scaling paid or creators:** 50% show rate, rising ₹/reg, and C02's 12.2% opt-out rate.
- **Generic email blasts:** the nurture cohort shows no lift (69.0% vs 68.7%).
- **A headline artist:** cost, and the peak day would exceed the assumed capacity.

## 7. Experiments and thresholds (encoded as editable rules)

The decision engine (`evaluateRules`) applies the deck's thresholds to metrics that exist in the data. The most severe matching rule wins: Stop > Change > Scale > Watch.

| Rule | Condition | Flag |
|---|---|---|
| Paid guardrail | ₹/reg over the last 30 days > ₹200 | Stop |
| Opt-out guardrail | opt-outs ÷ page visits > 10% | Stop |
| Clubs freeze | C04 ₹/reg > ₹110 | Stop |
| Ambassador revert | C01 ₹/reg > ₹120 | Change |
| Weak show-up | show rate < 60% | Change |
| Form completion | C06/C07 completion < 85% | Change |
| Clubs scale | C04 confirm ≥ 85% and ₹/reg ≤ ₹110 | Scale |
| Cheap regs | C05/C06/C07 ₹/reg ≤ ₹60 | Scale |
| Efficient attendance | ₹/visitor ≤ ₹100 | Scale |

**Result on 2025 data:**
- **Stop:** C02 (opt-out 12.2%).
- **Change:** C03 (show rate 50%).
- **Scale:** C04, C05, C06, C07.
- **Watch:** C01.

The deck's leading indicators that the dataset doesn't contain (invites per registrant, holdout lift, check-ins per ambassador) aren't faked. They're listed as limitations, and the copilot says it can't answer questions about them.

**Off-pace alert:** a KPI more than 15% behind its target curve for 3 days in a row. For example, as of 15 Feb 2025 registrations are at 59% of the curve.

## 8. Product architecture

```
xlsx ──ETL (dedup)──► libSQL / SQLite (Turso in prod)
                         │   tables: event, targets, campaigns, daily_marketing, people, interactions,
                         │   registrations, reg_history, checkins, manual_entries, bets, tasks,
                         │   settings (assumptions/rules), audit_log, chat_sessions, meta(version)
                         ▼
               src/lib/metrics.ts ── one metrics layer (cached per dataset version)
              ┌──────────┴───────────┐
   Dashboard pages (RSC)      Copilot tools (src/lib/copilot/tools.ts)
              │                      │
   /api/mutate (repo.ts: write + audit + version bump)  ◄── /api/chat/confirm (only after user confirms)
```

- **Stack:** Next.js 15 (App Router, server components) · TypeScript · Tailwind 4 · Recharts · `@libsql/client` · Anthropic TypeScript SDK · Vitest.
- **Two datasets, switchable at the top of the page:**
  - **CampusFest 2025 (original):** loaded from the xlsx. Editable, audited, and *Reset to original* reloads the source.
  - **CampusFest 2026 plan:** seeded from the deck (budgets, 8 campaigns including the reserve line, 5 bets, 13 tasks). The first three weeks of actuals are **simulated** and labelled as such.
- **As-of date selector** on every page; it drives KPIs, status mix, target version, projections and the copilot.
- **Acting as** selector (cookie) to pick the owner (T03–T06). It's recorded in the audit log.
- **Recompute after changes:** every write bumps `meta.version`. The metrics cache is keyed by version, so the next page render or copilot tool call recomputes from the DB. There's no redeploy and no stale cache, even across serverless instances.

### 8.5 Copilot

- **Model:** **Qwen3-235B-A22B-Instruct-2507** through the **Hugging Face Inference router** (OpenAI-compatible tool calling, `HF_TOKEN`). Claude (`claude-opus-5-5`) is a drop-in alternative (`COPILOT_PROVIDER=anthropic`). Both use the same tools, prompt and confirmation flow.
- **Loop:** a manual tool-use loop in `src/lib/copilot/agent.ts`. Conversation history is stored in the DB so follow-up questions keep context.
- **Grounding guards for the open model:**
  - The first step of every turn *requires* a tool call.
  - An answer containing numbers with no tool call that turn is rejected and retried.
  - Tools are switched off near the step cap (9) so the model must answer.
  - Budget moves are computed by the tools (`simulate_reallocation` with `move`, and `propose_budget_move`), never by the model.
- **24 tools**, all backed by the metrics layer:
  - KPIs, funnel, campaign metrics, time series, comparisons, status mix, engagement cohorts, daily attendance, bottlenecks, weekly drivers, pace and alerts, spend ledger (including credits), rules, simulation, targets, campaigns, bets, tasks and the audit log.
  - `calculate` (a safe arithmetic parser) so the model never does arithmetic itself.
  - `run_readonly_query` for unfamiliar questions: SELECT/WITH only, whitelisted tables, must filter by dataset, 200-row limit.
  - `propose_task` / `propose_campaign_update` / `propose_budget_move` return **drafts only**. The UI shows a Confirm / Edit / Cancel card, and only `/api/chat/confirm` writes, with `via=copilot` in the audit log. The confirmation is fed back to the model on the next turn.
- **System prompt:** the data dictionary and cleaning rules, a list of fields the data lacks (capacity, demographics, colleges, price, revenue/ROI, sponsors, ad creative, NPS, 2026 actuals), instructions to cite tools and label **Evidence** vs **Judgement/Assumption**, to say "the data can't answer this" when appropriate, and to treat cohort differences as correlation, not causation.
- **Per-turn context line:** dataset, as-of date, acting-as and today's date. This keeps the system prompt stable so it can be cached.
- The panel shows a **"Data used"** trace (every tool call with its inputs and output) under each answer.

### 8.6 Demo workflow: insight → recommendation → confirmed task → analytics update

1. *"Which campaign is our biggest problem?"* The copilot answers Paid Social: 34% of spend, 50% show rate, ₹274 per visitor, ₹/reg rising from ₹113 (Feb) to ₹199 (Mar), and 12.2% opt-out, which triggers the Stop rule. It cites the tools it used.
2. *"What if we move ₹30k from Paid Social to Referrals and Clubs?"* It runs `simulate_reallocation` (C02 93k → 63k, C05 +15k, C04 +15k).
   - On the 2025 baseline the model gives **+209 attendees at the same total budget, −₹10.4 per attendee**.
   - It states the assumptions: scale penalty, cut factor, show lift.
3. *"Do it and make a task for Arjun to cut paid by Friday."* It drafts 3 campaign-budget cards and 1 task card. The user clicks **Confirm**; the DB updates and the audit log records `via copilot`.
   - The Overview "projection from current budgets" card and *Plan & allocate* change immediately.
   - The task appears in *Execution* with `source = ai`.
4. *"Will this improve NPS?"* The dataset has no NPS or satisfaction data, so it can't say. It would need a post-event survey linked to `person_id`.

## 9. Setup

```bash
cd growth-center
npm install
cp .env.example .env.local     # set HF_TOKEN (or COPILOT_API_KEY for Claude)
npm run seed                   # loads data/Attendee_Dataset.xlsx + seeds the 2026 plan into data/growth.db
npm run dev                    # http://localhost:3000  (or: npm run build && npm start)
```

The app also seeds itself automatically on first request if the DB is empty.

| Env var | Purpose |
|---|---|
| `HF_TOKEN` (or `HF_KEY`) | Hugging Face token. When set, the copilot uses the HF router (default provider). `HF_MODEL` overrides the model; `openai/gpt-oss-120b` and `meta-llama/Llama-3.3-70B-Instruct` also do tool calling. |
| `COPILOT_API_KEY` (or `ANTHROPIC_API_KEY`) | Claude API key, used with `COPILOT_PROVIDER=anthropic` or when no HF token is set. `COPILOT_API_KEY` is checked first, because an *empty* `ANTHROPIC_API_KEY` exported in your shell would otherwise override `.env.local`. |
| `ANTHROPIC_BASE_URL` | Optional: route through an Anthropic-compatible gateway (then set `COPILOT_MODEL` to that gateway's model ID). |
| `COPILOT_MODEL`, `COPILOT_EFFORT` | Defaults: `claude-opus-5-5`, `medium`. |
| `DATABASE_URL`, `DATABASE_AUTH_TOKEN` | Default: a local file `data/growth.db`. In production use Turso: `libsql://…` plus a token. |

**Deploy (Vercel + Turso, free tiers):**
1. `turso db create growth-center`, then `turso db tokens create growth-center`.
2. Import the repo in Vercel with root directory `growth-center`.
3. Set `DATABASE_URL`, `DATABASE_AUTH_TOKEN` and `HF_TOKEN`.
4. Deploy.

The first request seeds the database (`next.config.ts` bundles the xlsx). A SQLite *file* is not persistent on Vercel, so Turso is required there.

**Reset data:** use the *Reset to original* button (per dataset; optionally keeps tasks), or `npm run seed`.

## 10. Testing

- `npm test` runs **20 Vitest tests**:
  - every §4 golden number and all 5 snapshot rows;
  - target version switching (1 Mar → launch plan, 20 Mar → revised plan);
  - live edits (spend, status) flowing to KPIs, the campaign table and copilot tools, then reset restoring them;
  - status changes not altering earlier snapshots;
  - tasks persisting;
  - confirmed budget changes moving the projection;
  - the calculator and the SQL guard;
  - `propose_*` never writing.
- `npm run eval` sends the §9 chatbot questions to the live model: single questions, a "biggest problem → why → what to do → simulate → do it" chain, cannot-answer cases, and a live spend edit. It regex-checks each reply for the expected facts and writes `eval-results.md` and `eval-transcript.md`.
  > **Latest run (Qwen3-235B via the HF router): 20 / 21 passed.**
  > - The miss: "Was spend over budget on 20 March?" was answered correctly (₹2,12,000 vs the ₹3,00,000 approved budget, so not over), but that run didn't name the "revised plan" version. It did on an earlier run, so this is LLM variance.
  > - Earlier runs found real bugs, now fixed: a made-up number with no tool call, comparing spend to campaign allocations instead of the approved budget, the model mis-computing a ₹30k move, mapping "Clubs" to the wrong campaign, and explaining the 11-April spend drop from the audit log instead of vendor credits.
  > - Also verified over HTTP: the copilot drafts the move and the task, the user confirms, the DB updates, the Overview projection moves 2,635 → 2,718, and the follow-up answer acknowledges the confirmed change.
- **Manual checks done:**
  - Headless-browser screenshots of every page, with no console errors.
  - API smoke tests: as of 11 Apr shows ₹2,76,500 and 0 visitors; as of 20 Apr shows ₹2,74,000 and 2,050; adding a ₹10k C05 spend entry shows ₹2,84,000 everywhere.

## 11. Tools, plans and AI assistance

- **Free tiers:** Next.js, Vercel (Hobby), Turso, Recharts, SheetJS (`xlsx`), Vitest.
- **Model:** Hugging Face Inference Providers (HF token; free monthly credits, then pay-as-you-go) running Qwen3-235B-A22B-Instruct-2507. Claude API supported as an alternative.
- **AI assistance:** the app and this README were written with Claude Code (Anthropic), working from the brief and the hand-verified golden numbers.
  - Every metric was checked against those numbers through the automated tests.
  - Strategy numbers were checked by re-deriving them in the planning model.
- **Reused:** the `create-next-app` scaffold and a validated colour-blind-safe chart palette.
- **Written for this project:** ETL, metrics, rules, planning model, copilot tools and prompt.

## 12. Known limitations

- **Synthetic data.** The 2026 "actuals" are simulated demo entries. The 2026 event dates (11–12 Apr 2026) are assumed.
- **Capacity (2,200/day) is an assumption.** The dataset has no venue capacity.
- **Attribution:** single-touch by design (first touch for identified people, recorded source for registrations). Walk-ins are unattributed. No multi-touch model.
- **Correlational cohorts:** engagement vs show rate is not causal, and opt-out and question cohorts are small.
- **Some deck indicators aren't in the data:** referral invites, holdout lift, check-ins per ambassador. Those thresholds can only run once that data is collected.
- **2025 campaign budgets** are seeded equal to actual net spend (the source has no per-campaign budgets), so the 2025 "next-edition projection" is a what-if, not a forecast.
- **Pre-event visitor projection** uses an assumed show rate (70%) and walk-ins (100), shown on the KPI card.
- **LLM variance:** the default model is an open model (Qwen3 via HF). Numbers come from tools and the guards above catch untooled numbers, but it can still pick the wrong tool or date, or leave out a caveat. The "Data used" trace makes that visible. The copilot needs a model token.
- **Auth:** none. "Acting as" is a selector, not authentication.
