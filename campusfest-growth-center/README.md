# CampusFest Growth Center — Sponsorship (Challenge B)

A working command center for sponsorship growth: **funnel analytics → diagnosis → scale/change/stop decisions → tasks**, with an **embedded AI Growth Analyst** that answers only from live data, proposes actions you confirm, and says when the data can't answer.

**Author:** Sundaram Pandey (IIT Guwahati) · RISA Labs Growth APM assignment · Live demo: `<your Vercel URL>`

---

## 1. Run it

### Local (zero setup, ~1 minute)
```bash
npm install
npm run dev            # http://localhost:3000
```
No keys needed. On first request the app creates `.data/campusfest.db` (SQLite via Node's built-in `node:sqlite`) and seeds it from `data/seed/baseline.json`. Without an LLM key the copilot runs in **offline-analyst mode** (same tools, same data, deterministic).

Requires **Node ≥ 22.13**.

### Turn on the LLM copilot
```bash
cp .env.example .env.local
# LLM_PROVIDER=google  LLM_API_KEY=<Google AI Studio key>   (free tier: gemini-2.5-flash)
# or LLM_PROVIDER=anthropic LLM_API_KEY=<key>  LLM_MODEL=<model id>
```

### Deploy (Supabase + Vercel)
1. Create a Supabase project → SQL editor → run `supabase/migrations/0001_schema.sql` (optional: the app also creates tables on boot).
2. Copy the **Transaction pooler** connection string (port 6543) into `DATABASE_URL`.
3. Import the repo in Vercel; set `DATABASE_URL`, `LLM_PROVIDER`, `LLM_API_KEY`. Deploy.
4. First request seeds the working copy automatically. `npm run reset-demo` (with `DATABASE_URL` set) or the **Reset demo data** button restores it.

| Script | What it does |
|---|---|
| `npm run seed:json` | Re-reads `data/raw/Sponsor_Dataset.xlsx` → cleans → `data/seed/baseline.json` |
| `npm run validate` | Reconciliation report vs expected counts (exit 1 on mismatch) |
| `npm test` | 44 tests: as-of regression table, metric invariants, all 15 copilot questions, validator |
| `npm run test-doc` | Regenerates `docs/test-questions.md` (copilot answers to the test set) |
| `npm run reset-demo` | Restores the working copy from baseline |
| `npm run gen-sql` | Regenerates the Postgres migration from `src/lib/schema.ts` |

---

## 2. What's in the product

| Screen | Measure | Diagnose | Decide | Execute |
|---|---|---|---|---|
| **Overview** | KPI tiles (observed / modelled labels), funnel with definitions on hover, confirmed vs goal over time | Evidence-backed findings (gap & pace, warm vs cold, leak, stale) | Campaign verdicts, projection range | One-click tasks for warm leaks / stale deals |
| **Campaigns** | Reach, reply rate, meetings, qualified, leaks, opps, wins, value, cost/win | Verdict + the rule that fired | Five ideas ranked & funded within budget/hours | “Create tasks” per campaign; enter campaign cost |
| **Pipeline** | Kanban by stage, days since update | Red = stale (≥14d), 18-brand leak list | — | Edit stage / value / owner (new version, audited) |
| **Cash** | Modelled cash by festival per deal, receipts | Balances falling after the festival | Payment-term scenarios | Edit assumptions, log invoices/receipts |
| **Execution** | Tasks by status/owner, overdue | — | — | Task CRUD, audit log of every write |
| **Copilot** (all pages) | Answers from tools only | Diagnosis, comparisons, rankings | Recommendations citing rules | Proposes tasks / deal edits → **Confirm** card → written + dashboards update |

Header controls: **as-of date** (end of day IST, presets 15 Feb / 15 Mar / 1 Apr / 11 Apr) and **data copy** (*Working* = editable, *Baseline* = original file, read-only — kept for chatbot testing).

---

## 3. Architecture — one source of truth

```
xlsx ──seed.ts──► baseline.json ──(first boot / reset)──► working DB (SQLite | Supabase Postgres)
                                                             │  rows only, no aggregates
                                   src/lib/metrics.ts ◄──────┘  snapshot(dataset, asOf) — computed on read
                                     ├── cash.ts      cash-by-event model + receipts
                                     ├── decide.ts    scale/change/stop → task drafts
                                     └── allocate.ts  5-idea scoring, base/stretch targets
                     ┌───────────────────┴───────────────────┐
              Dashboard pages (server components)     src/ai/tools.ts (17 typed tools)
                                                        ├── agent.ts      LLM tool loop (Vercel AI SDK)
                                                        ├── validator.ts  numeric grounding check
                                                        ├── abstain.ts    data-limit rules (dynamic)
                                                        └── offline.ts    deterministic analyst fallback
   All writes ──► src/lib/mutations.ts (validation + audit_log) ──► DB
```

- **Every number on screen and every number the copilot says comes from `metrics.ts`** for a chosen as-of date. No cached aggregates, no hardcoded answers. Change a deal, an assumption or the date and everything moves together.
- `contracts/` holds the editable rules: `kpis.yaml` (definitions), `thresholds.yaml` (scale/change/stop), `assumptions.yaml` (cash terms, budget), `ideas.yaml` (the five bets).
- Stack: Next.js 16 (App Router, TS), Tailwind 4, Recharts, Vercel AI SDK 5 (Gemini or Claude), Supabase Postgres or SQLite, Vitest.

---

## 4. Data: sources, cleaning, reconciliation

**Source:** the provided `Sponsor_Dataset.xlsx` (kept unmodified in `data/raw/`). All brands, contacts and outreach are synthetic (per its Read-me sheet).

Cleaning rules (from the dataset's own guidance):
- Exact rows repeated with the same ID are import retries → **deduplicated** (payload must match, else the seed fails loudly).
- Every as-of date = **end of that day in Asia/Kolkata**; histories are **full-state versions** — take the latest version ≤ cutoff, never sum states; nothing after the cutoff leaks into a snapshot.
- Names are labels; all joins use IDs. Attempts, contacts, brands, qualified brands and partnerships are **different populations** and are never mixed in one rate without saying so.
- Interactions on/after festival start (2 rows) are excluded from pre-festival metrics.

| Check (`npm run validate`) | Result |
|---|---|
| Brands | 180 |
| Interactions | 953 rows → **950** unique (3 retries) |
| Qualification history | 434 rows → **433** (1 retry) |
| Opportunity history | 230 rows → **228** (2 retries) |
| Opportunities | 58 |
| Confirmed on 15 Feb / 15 Mar / 1 Apr / 11 Apr | 2 / 17 / 23 / 24 deals; ₹1.70L / ₹15.05L / ₹20.90L / ₹22.40L |
| Qualified brands same dates | 24 / 55 / 60 / 60 · open opps 17 / 30 / 29 / 26 |
| 11 Apr split | 20 cash deals ₹20,00,000 + 4 in-kind ₹2,40,000 |
| Qualified with no opportunity (11 Apr) | 18, of which 12 warm (partner form + creator referrals) |
| O006 | confirmed 25 Feb, **withdrawn** 20 Mar → counted as withdrawn |

> Note: the earlier phase plan listed 954/951 interactions and 231/229 history rows; the file actually has 953 and 230 raw rows. The cleaned counts above are what the code asserts.

### Sourced facts vs assumptions
| Item | Type | Value / source |
|---|---|---|
| Deals, values, stages, dates, campaigns, owners, targets | **Observed** | Dataset |
| Confirmed value is a reported amount, not cash | **Observed** (dataset guidance) | Read-me sheet |
| Advance share 50%, advance due 7d, reliability 90%; balance Net 30, reliability 70% | **Assumption** | `assumptions.yaml` (editable in UI) |
| Advance-first policy: advance due 2d, balance Net 15 | **Assumption** | idea I3 |
| Cash goal ₹25L, budget ₹1.5L, 220 team hours | **Assumption** (our own) | editable |
| Stale = 14 days; stale deals weighted 0.5 in forecast | **Assumption** | editable |
| Idea inputs (leak→opportunity 60%/80%, 12/24 new intros, upsell take rate …) | **Assumption** | `ideas.yaml` |
| Warm win rate, average warm cash deal, median deal cycle | **Computed from data** at the selected date | `allocate.ts` |

---

## 5. Strategy numbers (Slide 1–3 support) — computed by the app at **15 Mar 2025**

15 Mar is the decision point: the revised plan (28 partnerships, 55 qualified) takes effect that morning with 28 days to go.

**Where we are (observed):** 17 confirmed (₹15.05L reported: ₹13.25L cash from 14 deals + ₹1.80L in-kind), 55 qualified (= goal), 30 open deals of which 14 stale. Warm channels won **16 of 21** opportunities; cold email/LinkedIn **1 of 30** (and that one, O006, later withdrew). **18 qualified brands have no opportunity** (11 warm).

**Cash model** (per confirmed cash deal of value V confirmed on day c):
```
cash_by_festival = V·a·r_adv·[c + d_adv ≤ festival] + V·(1−a)·r_bal·[c + terms ≤ festival]
                 = V·0.5·0.9 + V·0.5·0.7 = 0.80·V   when both tranches fall before 12 Apr
```
Status quo at 15 Mar: 14 cash deals, ₹13,25,000 face → **₹10,60,000 modelled** (all due before the festival on Net 30; Net 45 would drop it to ₹8,06,250).
New deals signed after 15 Mar mostly miss Net 30: averaging over confirmation days from 15 Mar + median warm cycle (10.1 days) to the festival, a new deal yields **27.5%** of its value in cash by the festival on current terms vs **45.8%** on advance-first terms.

**Five ideas, ranked** (score = base cash × confidence ÷ (cost/budget + hours/team hours); all funded within ₹1.5L / 220h):

| # | Idea | Base cash | Stretch cash | Base new deals | Cost / hours | Confidence |
|---|---|---|---|---|---|---|
| 1 | I3 Advance-first payment terms | ₹2,80,922 | ₹4,70,545 | — | ₹0 / 15h | 70% |
| 2 | I1 Warm-leak conversion sprint | ₹2,05,854 | ₹2,74,472 | 7.8 | ₹10k / 40h | 80% |
| 3 | I2 Alumni + creator referral engine | ₹1,49,170 | ₹2,98,340 | 5.7 | ₹60k / 60h | 60% |
| 4 | I5 Partner-form inbound boost | ₹67,126 | ₹1,34,253 | 2.5 | ₹50k / 30h | 40% |
| 5 | I4 Tiered packages + activation upsell | ₹21,863 | ₹38,259 | — | ₹30k / 35h | 40% |

Formulas (live drivers at 15 Mar: warm win rate 94.4% Laplace-smoothed from 16/16, avg warm cash deal ₹95,769):
- I1: (11 warm × 0.6 + 7 cold × 0.6 × 0.4) opportunities × 0.944 × ₹95,769 × 0.275
- I2: 12 intros × 0.5 × 0.944 × ₹95,769 × 0.275 (stretch 24 intros)
- I5: 6 submissions × 0.45 × 0.944 × ₹95,769 × 0.275
- I3: (0.458 − 0.275) × ₹95,769 × new deals from I1+I2+I5, plus uplift on existing deals (₹0 at 15 Mar — they were all early)
- I4: 14 cash sponsors × 20% take × 30% uplift × ₹94,643 × 0.275

**Targets (modelled):** cash by festival **₹10.6L status quo → ₹17.85L base → ₹22.76L stretch**; partnerships **17 → 33 base → 43.8 stretch**.
Partnership projection without new ideas: **26–31** vs 28 (pace method 31, pipeline method 26.9).

**Rejected:** more cold email/LinkedIn/revival volume (33 opportunities, 0 wins by 11 Apr); paid awareness ads (no spend/attribution data, payback too slow for 4 weeks).

**What actually happened (observed, 11 Apr):** 24 confirmed (goal 28 missed by 4), all 24 from warm channels; 12 warm leaks were never converted; modelled cash ₹13.36L on current terms vs ₹15.11L had advance-first been applied to existing deals.

> All figures above recompute in the app for any date; if you change an assumption, quote the app, not this table.

**City (assumption for the slides):** Bengaluru — densest concentration of D2C/consumer and startup brand marketing teams in India (the sponsor profile that converted here), strong creator and alumni networks for warm intros, and a large student population. Swap freely; nothing in the code depends on the city.

---

## 6. Prioritisation & experiment rules

- **Prioritisation framework:** expected cash × confidence ÷ share of the two binding constraints (money, team hours); greedy funding. Confidence reflects evidence strength (I1 is backed by 16/16 warm wins; I4/I5 rely mostly on assumptions).
- **Scale / change / stop** (`contracts/thresholds.yaml`), per campaign at the selected date:
  - *Insufficient evidence* if < 8 brands reached and < 3 opportunities.
  - **Scale** if ≥ 3 wins and closed win rate ≥ 60%.
  - **Stop** if 0 wins, ≥ 6 opportunities and ≤ 1 *non-stale* deal in proposal/negotiation.
  - **Change** otherwise. Leak action if ≥ 2 qualified brands without an opportunity.
  - At 15 Mar: scale SC02/SC04/SC05, change SC01/SC03, stop SC06. At 11 Apr: all three cold campaigns flip to stop.
- **Leading indicators on the dashboard:** proposals sent to leak brands within 72h, intros per week, days since update (stale), recent vs required pace, share of contracts on advance-first terms, receipts logged vs modelled.

---

## 7. The AI Growth Analyst

**Grounded by design**
- The model can only reach data through **17 typed tools** (`src/ai/tools.ts`): overview, funnel, campaign_performance, diagnose, pipeline_open, leaks, owner_performance, forecast_partnerships, cash_forecast (with what-if overrides), idea_plan, compare, find_opportunity, list_tasks, data_availability, calculate, propose_tasks, propose_opportunity_update.
- **No model arithmetic:** a `calculate` tool does exact maths.
- **Grounding validator** (`validator.ts`): every number in a reply must match a number in *this turn's* tool outputs (accepting ₹22,40,000 = ₹22.4L = 22.4 lakh; 0.762 = 76%). IDs and dates are ignored. On failure the model is asked to retry once; if it fails again the reply is **blocked** and the offline analyst's grounded answer is shown with a notice.
- **Abstention** (`abstain.ts`) names the missing data and is *dynamic*: "cash actually received" becomes answerable the moment a receipt is logged; "cost per deal" once campaign spend is entered. Causal activation impact, decline reasons and attendee data always abstain.
- **Execution with confirmation:** write tools create a *proposal*; the chat shows a card; nothing is written until **Confirm**. Confirmed actions go through the same audited write path and the dashboards refresh.
- **Follow-ups:** the conversation is sent each turn; the model re-calls tools (data may have changed). The offline analyst carries the previous intent for short follow-ups ("and on 11 Apr?").
- **Degrades gracefully:** no key → offline analyst; LLM error/timeout (45s) → offline analyst with notice; dashboard never depends on the LLM.

**Demo workflow (≈1 minute):** Overview at 15 Mar → open copilot → "Why are we behind on partnerships?" → "Which channel is worst?" → "Create tasks for the warm leak leads" → **Confirm** → Execution shows 11 new copilot tasks; audit log records it. Then move a deal to *partner confirmed* on Pipeline and ask "What is confirmed value now?".

`docs/test-questions.md` shows answers to all 15 test questions (15/15 grounded, 4 abstentions with the missing data named).

---

## 8. Testing & verification

- `npm test` — **44 tests**: plan regression table (4 dates × 4 metrics), cash/in-kind split, leaks, O006, post-event exclusion, target version switch, no-future-leakage, funnel invariants, all 15 copilot questions (each must pass grounding), dynamic abstention, follow-ups, out-of-window dates, validator and calculator.
- The full write + copilot suite was also run against **Postgres** (PGlite server via the `postgres` driver) — 24/24 pass — to cover the Supabase path.
- `next build` clean; pages exercised in a headless browser (Playwright) including the copilot → confirm → tasks flow, with no console errors.
- HTTP flow checked: proposal → nothing written → confirm → tasks created; double-confirm rejected (400); deal edit changes funnel, cash and campaign row; baseline untouched; invalid stage/assumption rejected (400); reset restores.

## 9. Known limitations
- **LLM path not exercised against a live key in my build environment** (no outbound access to model APIs). The tool loop, validator and fallback are unit-tested via the offline analyst; verify once with your key. Model IDs default to `gemini-2.5-flash` / `claude-sonnet-4-5` — override with `LLM_MODEL` if they change.
- Opportunity edits append a version effective **23:59 IST on the viewed as-of date**; if the source already has later versions for that deal, those still win on later dates (correct for full-state history, but can surprise).
- Single-team tool: no auth or per-user permissions; anyone with the link can edit the working copy (reset button restores it).
- Cash is modelled until receipts are logged; the dataset contains no bank evidence by design.
- Campaign attribution is observational; activations are associations only.
- Small samples (16–25 closed warm deals) → win rates are Laplace-smoothed and labelled as such; treat stretch numbers as stretch.
- Overview's pace chart builds one snapshot per day (≈90) on each load — fine at this data size, would need materialisation at scale.

## 10. Tools used
Next.js 16, React 19, Tailwind CSS 4, Recharts 3, Vercel AI SDK 5 (`@ai-sdk/google`, `@ai-sdk/anthropic`), Zod 4, `postgres` (porsager), Node `node:sqlite`, SheetJS `xlsx` (seed only), `yaml`, `react-markdown` + `remark-gfm`, Vitest, Playwright (verification), PGlite (Postgres test). Free tiers: Supabase, Vercel Hobby, Google AI Studio. Code written with AI assistance (Claude) and reviewed/verified with the tests above.

MIT licence.
