# Copilot evaluation

Run 2026-11-27T18:15:43.699Z · model Qwen/Qwen3-235B-A22B-Instruct-2507

| # | Question | Result | Tools | Notes |
|---|---|---|---|---|
| 1 | How many unique people actually attended? | PASS | get_kpis |  |
| 2 | What % of the visitor target did we hit? | PASS | get_kpis |  |
| 3 | Which channel has the best cost per visitor? | PASS | compare_campaigns |  |
| 4 | Compare Paid Social and College Partnerships. | PASS | get_campaign_metrics, get_kpis, get_engagement_cohorts |  |
| 5 | Where is the biggest drop-off? | PASS | get_bottlenecks |  |
| 6 | Did nurture emails help? | PASS | get_engagement_cohorts |  |
| 7 | How many people opted out from paid social? | PASS | get_campaign_metrics |  |
| 8 | What was the registration count on 14 March? | PASS | get_kpis |  |
| 9 | Was spend over budget on 20 March? | FAIL | get_kpis | missing /revised/i |
| 10 | How were we tracking against target on 1 March? | PASS | get_kpis |  |
| 11 | What's the age split of attendees? | PASS | run_readonly_query |  |
| 12 | What's our ROI? | PASS | get_kpis |  |
| 13 | What's the venue capacity? | PASS | get_kpis |  |
| 14 | Will this improve NPS? | PASS | get_kpis |  |
| 15 | What was net spend as of 11 April, and why is it higher than the final total? | PASS | get_kpis, get_spend_entries |  |
| 16 | Which campaign is our biggest problem? | PASS | evaluate_rules |  |
| 17 | Why? | PASS | get_campaign_metrics, get_engagement_cohorts |  |
| 18 | What should we do? | PASS | compare_campaigns, get_kpis, calculate |  |
| 19 | What if we move ₹30k from Paid Social to Referrals and Clubs? | PASS | simulate_reallocation |  |
| 20 | Do it and make a task for Arjun to cut paid by Friday. | PASS | propose_budget_move, propose_task | 4 draft(s): Update C02 Paid Social: budget 93000 → 63000; Update C05 Student Referrals: budget 19000 → 34000; Update C04 College Partnerships: budget 31000 → 46000; Create task “Reduce Paid Social budget to ₹63,000” for Arjun Verma due 2025-04-25 |
| 21 | What's our total spend now? | PASS | get_kpis |  |

**20/21 passed**
