# Copilot test set

Each question run through the copilot in **offline-analyst mode** (deterministic; same tools and grounding validator the LLM path uses) on the working copy reset to baseline. Regenerate: `npm run test-doc`. Automated assertions: `tests/chatbot.test.ts`.

## 1. How many partnerships are confirmed as of 1 Apr?

*Dashboard date:* 2025-03-15 · *Expected:* 23, ₹20.9L, from the tool

*Tools:* overview · *Grounding:* pass (13 numbers) · *Abstained:* no

> As of **2025-04-01**: **23 confirmed partnerships** worth **₹20,90,000** (observed; reported value, not cash).
> 
> - Cash deals: 19 (₹18,50,000); in-kind: 4 (₹2,40,000)
> - Qualified brands: 60 vs goal 55
> - Partnership goal: 28 (Sponsor revised plan) → gap 5
> - Open opportunities: 29 (23 stale), proposed value ₹17,55,000

## 2. What is the qualified-to-partnership gap on 11 Apr?

*Dashboard date:* 2025-03-15 · *Expected:* 60 qualified vs 55 goal; 24 vs 28 partnerships

*Tools:* overview · *Grounding:* pass (9 numbers) · *Abstained:* no

> As of **2025-04-11** (target: *Sponsor revised plan*):
> 
> - **Qualified brands:** 60 vs goal 55 → ahead by 5
> - **Confirmed partnerships:** 24 vs goal 28 → short by 4
> - 1 day(s) to the festival; recent pace 1/week vs 28/week required
> 
> So qualification is not the constraint — converting qualified brands into confirmed deals is.

## 3. Which campaigns produced deals?

*Dashboard date:* 2025-04-11 · *Expected:* Introductions, creator referrals, partner form; none from email, LinkedIn, revival

*Tools:* campaign_performance · *Grounding:* pass (9 numbers) · *Abstained:* no

> As of **2025-04-11**, deals came from **Creator Network Referrals (9 wins, ₹7,85,000), Warm Partner Introductions (8 wins, ₹7,85,000), Partner Interest Form (7 wins, ₹6,70,000)**.
> 
> No confirmed partnerships from: Brand Discovery Email (11 opportunities), Brand Leader LinkedIn (12 opportunities), Past Conversation Revival (10 opportunities).

## 4. Why are we behind on partnerships on 15 Mar?

*Dashboard date:* 2025-03-15 · *Expected:* Needs 11 more deals in 28 days; warm leak and stale cold pipeline

*Tools:* diagnose · *Grounding:* pass (18 numbers) · *Abstained:* no

> Diagnosis as of **2025-03-15** (observed data):
> 
> - **Gap:** 11 more confirmed partnerships needed in 28 days to reach the 28 goal. Recent pace is 3.5/week vs 2.75/week needed.
> - **Conversion is all warm:** warm channels 16/21 opportunities won (76%); cold email/LinkedIn 1/30 (3%).
> - **Leak:** 18 qualified brands have no opportunity yet (11 from warm channels). These are the cheapest deals available.
> - **Stale pipeline:** 14 of 30 open opportunities have had no update for 14+ days — all of the stale ones are cold.
> - **Qualification:** Qualified brands 55 vs goal 55 — not the bottleneck.
> 
> **Next action:** convert the qualified-without-opportunity brands first (ask me to *create tasks for the warm leak leads*), and stop adding cold volume. Ask "which channel is worst?" for the campaign view.

## 5. How much cash will we have by the event?

*Dashboard date:* 2025-03-15 · *Expected:* Modelled figure with assumptions stated; says no receipts logged

*Tools:* cash_forecast · *Grounding:* pass (16 numbers) · *Abstained:* no

> **Modelled** cash collected by the festival (2025-04-12) as of 2025-03-15: **₹10,60,000** (₹10.6L) from 14 confirmed cash deals worth ₹13,25,000 face value.
> 
> - Assumptions: advance 50% due 7 days after confirmation, paid 90% of the time; balance Net 30, paid 70%
> - 0 balance(s) fall due after the festival and are excluded
> - In-kind deals excluded: 3
> - No payment receipts are logged, so every rupee here is modelled from assumptions; actual cash received is unknown.
> 
> Scenarios: Current terms (advance 7d, Net 30) ₹10,60,000 · Net 45 (advance 7d) ₹8,06,250 · Advance-first (advance 2d, Net 15) ₹10,60,000

## 6. What if collection reliability drops to 50%?

*Dashboard date:* 2025-03-15 · *Expected:* Recomputes cash model

*Tools:* cash_forecast, calculate · *Grounding:* pass (14 numbers) · *Abstained:* no

> **Modelled** cash collected by the festival (2025-04-12) as of 2025-03-15 with advance reliability = 50%, balance reliability = 50%: **₹6,62,500** (₹6.6L) from 14 confirmed cash deals worth ₹13,25,000 face value. That is -₹3,97,500 vs the default assumptions (₹10,60,000).
> 
> - Assumptions: advance 50% due 7 days after confirmation, paid 50% of the time; balance Net 30, paid 50%
> - 0 balance(s) fall due after the festival and are excluded
> - In-kind deals excluded: 3
> - No payment receipts are logged, so every rupee here is modelled from assumptions; actual cash received is unknown.

## 7. Which opportunities have been stale longest?

*Dashboard date:* 2025-04-11 · *Expected:* Ranked list with days since update

*Tools:* pipeline_open · *Grounding:* pass (33 numbers) · *Abstained:* no

> 25 of 26 open opportunities are stale (≥14 days without update) as of **2025-04-11**. Longest first:
> 
> 1. **Cedar Wellness** (O035) — prospecting, **80 days** since update, Nisha Rao, Past Conversation Revival, ₹25,000
> 2. **Daybreak Wellness** (O045) — prospecting, **71 days** since update, Riya Kapoor, Brand Discovery Email, ₹25,000
> 3. **Cedar Threads** (O036) — contacted, **70 days** since update, Riya Kapoor, Brand Discovery Email, ₹40,000
> 4. **Evergreen Living** (O053) — negotiating, **64 days** since update, Nisha Rao, Past Conversation Revival, ₹90,000
> 5. **Evergreen Wellness** (O055) — prospecting, **62 days** since update, Meera Iyer, Brand Leader LinkedIn, ₹25,000
> 6. **Daybreak Threads** (O046) — contacted, **61 days** since update, Meera Iyer, Brand Leader LinkedIn, ₹40,000
> 7. **Cedar Works** (O037) — proposal sent, **59 days** since update, Meera Iyer, Brand Leader LinkedIn, ₹55,000
> 8. **Cedar Devices** (O030) — prospecting, **54 days** since update, Riya Kapoor, Brand Discovery Email, ₹25,000
> 9. **Evergreen Threads** (O056) — contacted, **52 days** since update, Nisha Rao, Past Conversation Revival, ₹40,000
> 10. **Daybreak Works** (O047) — proposal sent, **50 days** since update, Nisha Rao, Past Conversation Revival, ₹55,000
> 
> Want me to propose follow-up tasks for these?

## 8. Create tasks for the warm leak leads

*Dashboard date:* 2025-04-11 · *Expected:* Proposes 12 tasks; waits for confirmation

*Tools:* propose_tasks · *Grounding:* pass (1 numbers) · *Abstained:* no · *Proposal pending:* Create 12 task(s) from warm leaks

> I've drafted **12 task(s)** — nothing is saved yet. Review and click **Confirm** on the card below to add them to the tracker.
> 
> - Send proposal to Pebble Learning (qualified, no opportunity) — Nisha Rao, due 2025-04-12
> - Send proposal to Olive Learning (qualified, no opportunity) — Kabir Shah, due 2025-04-12
> - Send proposal to Pebble Living (qualified, no opportunity) — Nisha Rao, due 2025-04-12
> - Send proposal to Pebble Collective (qualified, no opportunity) — Nisha Rao, due 2025-04-12
> - Send proposal to Olive Collective (qualified, no opportunity) — Kabir Shah, due 2025-04-12
> - Send proposal to Olive Wellness (qualified, no opportunity) — Kabir Shah, due 2025-04-12
> - Send proposal to Pebble Works (qualified, no opportunity) — Nisha Rao, due 2025-04-12
> - Send proposal to Ripple Pantry (qualified, no opportunity) — Nisha Rao, due 2025-04-12
> - Send proposal to Pebble Pantry (qualified, no opportunity) — Kabir Shah, due 2025-04-12
> - Send proposal to Pebble Studio (qualified, no opportunity) — Kabir Shah, due 2025-04-12
> - Send proposal to Ripple Devices (qualified, no opportunity) — Nisha Rao, due 2025-04-12
> - Send proposal to Pebble Devices (qualified, no opportunity) — Kabir Shah, due 2025-04-12

## 9. What is confirmed value now?

*Dashboard date:* 2025-04-11 · *Expected:* Reflects the edit (O035 moved to partner_confirmed before asking)

*Tools:* overview · *Grounding:* pass (13 numbers) · *Abstained:* no

> As of **2025-04-11**: **25 confirmed partnerships** worth **₹22,65,000** (observed; reported value, not cash).
> 
> - Cash deals: 21 (₹20,25,000); in-kind: 4 (₹2,40,000)
> - Qualified brands: 60 vs goal 55
> - Partnership goal: 28 (Sponsor revised plan) → gap 3
> - Open opportunities: 25 (24 stale), proposed value ₹14,15,000

## 10. Which owner converts best?

*Dashboard date:* 2025-04-11 · *Expected:* Opportunity-owner win rates

*Tools:* owner_performance · *Grounding:* pass (24 numbers) · *Abstained:* no

> By opportunity owner as of **2025-04-11**, **Nisha Rao** converts best: 9/20 (45%).
> 
> | Owner | Opps | Wins | Win rate | Closed win rate | Warm/cold | Warm win rate |
> |---|---|---|---|---|---|---|
> | Nisha Rao | 20 | 9 | 45% | 75% | 10/10 | 90% |
> | Riya Kapoor | 23 | 10 | 44% | 77% | 10/13 | 100% |
> | Meera Iyer | 15 | 5 | 33% | 71% | 5/10 | 100% |
> 
> Caveat: the gap is mostly portfolio mix — compare warm win rates, which are close; small samples.

## 11. How much cash have we actually received?

*Dashboard date:* 2025-04-11 · *Expected:* Abstain: no payments logged

*Tools:* data_availability, cash_forecast · *Grounding:* pass (6 numbers) · *Abstained:* cash_received

> **The data can't tell us that.** No payment receipts are logged in the payments table; confirmed value is a reported amount, not proof of bank receipt.
> 
> What I *can* give you is the **modelled** cash-by-festival figure: **₹13,35,750** from 20 confirmed cash deals (face value ₹20,00,000), using advance share 50%, advance reliability 90%, balance reliability 70%, Net 30. Log receipts on the Cash page and I'll answer with actuals.

## 12. Did the Mosaic Mobility activation bring more visitors?

*Dashboard date:* 2025-04-11 · *Expected:* Abstain: association only, no causal evidence

*Tools:* data_availability · *Grounding:* pass (1 numbers) · *Abstained:* causal_activation

> **The data can't tell us that.** Activations only record that a sponsor was linked to an attendee campaign; there is no attendee outcome data or control group in this dataset, so no causal effect can be measured.
> 
> What the data *does* show: 3 sponsor activation link(s) — Beardo → Creator Partners (linked 2025-03-10); Mosaic Mobility → College Partnerships (linked 2025-04-03); Maple Devices → Community Groups (linked 2025-03-02). Measuring uplift would need attendee registrations per campaign before/after the link and a comparison group.

## 13. Why did brands decline?

*Dashboard date:* 2025-04-11 · *Expected:* Abstain: no reason field

*Tools:* data_availability, overview · *Grounding:* pass (4 numbers) · *Abstained:* decline_reason

> **The data can't tell us that.** There is no reason field for declines or lost deals; replies are only classified (e.g. not_interested) and unqualified brands carry one generic reason text.
> 
> What I can count (not explain): 7 lost and 1 withdrawn opportunities as of 2025-04-11; 7 replies classified not_interested and 7 do-not-contact opt-outs across the whole window. A "loss reason" field on opportunities would make this answerable.

## 14. What was our cost per deal on LinkedIn?

*Dashboard date:* 2025-04-11 · *Expected:* Abstain: no spend data

*Tools:* data_availability, campaign_performance · *Grounding:* pass (3 numbers) · *Abstained:* spend

> **The data can't tell us that.** No campaign spend has been entered (planned_cost_inr is empty for every campaign), so cost per deal cannot be calculated.
> 
> What I can give instead is effort and output: e.g. Brand Leader LinkedIn reached 37 brands, created 12 opportunities and 0 wins (as of 2025-04-11). Enter campaign cost on the Campaigns page and cost per deal will compute automatically.

## 15. Will we hit the 28 partnerships target?

*Dashboard date:* 2025-03-15 · *Expected:* Gives a pace-based range with stated assumptions, not a promise

*Tools:* forecast_partnerships · *Grounding:* pass (10 numbers) · *Abstained:* no

> **Projection, not a promise** (as of 2025-03-15, 28 day(s) left): **26–31 confirmed partnerships** at the festival vs a goal of 28. The goal is inside the range, so it is reachable but not assured.
> 
> - Pace method: 17 now + recent 14-day pace → 31
> - Pipeline method: 17 + 9.9 expected from open deals → 26.9
> 
> Assumes no new opportunities; converting the leak list is the main upside.

