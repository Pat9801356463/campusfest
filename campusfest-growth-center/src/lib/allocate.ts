/**
 * Budget-constrained allocation of the five ideas (Slide 2) and the base / stretch cash
 * targets (Slide 1). Every contribution uses LIVE metrics from the snapshot (warm win rate,
 * average warm cash deal size, leak counts, deal cycle) multiplied by the idea inputs in
 * contracts/ideas.yaml (assumptions). Change the data or an assumption and the plan moves.
 *
 * Prioritisation: score = base cash x confidence / resource share,
 *   resource share = cost/budget + hours/team_hours. Fund greedily while both fit.
 */
import { ideas as ideaDefs } from "./contracts";
import { cashForecast, cashParams, modelDeal, advanceFirstTerms, type CashParams } from "./cash";
import { confirmed, leaks, sum, type Snapshot } from "./metrics";
import { addDays, ts, DAY_MS } from "./asof";
import { round } from "./format";
import { OPEN_STAGES } from "./types";

export function drivers(s: Snapshot) {
  const warmClosed = s.opps.filter((o) => o.segment === "warm" && !OPEN_STAGES.includes(o.stage));
  const warmWon = warmClosed.filter((o) => o.stage === "partner_confirmed");
  const warmWinRate = warmClosed.length ? (warmWon.length + 1) / (warmClosed.length + 2) : 0.5;
  const warmCash = confirmed(s).filter((o) => o.segment === "warm" && o.support_type === "cash");
  const avgWarmCashDeal = warmCash.length ? sum(warmCash.map((o) => o.confirmed_value_inr)) / warmCash.length : 0;
  const allCash = confirmed(s).filter((o) => o.support_type === "cash");
  const avgCashDeal = allCash.length ? sum(allCash.map((o) => o.confirmed_value_inr)) / allCash.length : avgWarmCashDeal;
  const cycles = warmWon.map((o) => (ts(o.confirmed_at!) - ts(o.created_at)) / DAY_MS).sort((a, b) => a - b);
  const cycle = cycles.length ? cycles[Math.floor(cycles.length / 2)] : 14;
  const feasibility = s.daysToEvent <= 0 ? 0 : s.daysToEvent >= cycle ? 1 : s.daysToEvent / cycle;
  return {
    warm_win_rate: round(warmWinRate, 3), warm_closed: warmClosed.length, warm_won: warmWon.length,
    avg_warm_cash_deal_inr: Math.round(avgWarmCashDeal), avg_cash_deal_inr: Math.round(avgCashDeal),
    median_warm_cycle_days: round(cycle, 1), time_feasibility: round(feasibility, 2),
    confirmed_cash_sponsors: allCash.length,
  };
}

/**
 * Cash rate for NEW deals under the given terms. New deals are assumed to confirm evenly
 * between (as-of + median warm cycle) and the festival start; we average the modelled
 * cash-by-event rate over that window. Empty window -> 0.
 */
function newDealCashRate(s: Snapshot, cycleDays: number, terms: Partial<CashParams>) {
  const p = cashParams(s, terms);
  const first = Math.min(Math.ceil(cycleDays), Math.max(0, s.daysToEvent));
  const rates: number[] = [];
  for (let d = first; d <= s.daysToEvent; d++) {
    rates.push(modelDeal(1_000_000, addDays(s.asOf, d), s.eventStartDate, p).expected_inr / 1_000_000);
  }
  return rates.length ? sum(rates) / rates.length : 0;
}

export function ideaPlan(s: Snapshot) {
  const { ideas, rejected } = ideaDefs();
  const d = drivers(s);
  const lk = leaks(s);
  const a = s.ds.assumptions;
  const adv = advanceFirstTerms(s);
  const rateCur = newDealCashRate(s, d.median_warm_cycle_days, {});
  const rateNew = newDealCashRate(s, d.median_warm_cycle_days, adv); // advance-first terms (I3)
  const current = cashForecast(s);
  const improvedAll = cashForecast(s, adv);
  const termsUplift = improvedAll.cash_by_event_inr - current.cash_by_event_inr;

  const byId = Object.fromEntries(ideas.map((i) => [i.id, i]));
  const evaluate = (id: string, inp: Record<string, number>, mode: "base" | "stretch"): { deals: number; cash_inr: number } => {
    const k = (n: string) => inp[`${n}_${mode}`] ?? inp[n] ?? 0;
    let deals = 0, cash = 0;
    switch (id) {
      case "I1": {
        const opps = lk.warm_count * k("leak_to_opportunity") + lk.cold_count * k("leak_to_opportunity") * (inp.cold_leak_discount ?? 0.4);
        deals = opps * d.warm_win_rate * d.time_feasibility;
        cash = deals * d.avg_warm_cash_deal_inr * rateCur; break;
      }
      case "I2": {
        deals = k("new_intros") * (inp.intro_to_opportunity ?? 0.5) * d.warm_win_rate * d.time_feasibility;
        cash = deals * d.avg_warm_cash_deal_inr * rateCur; break;
      }
      case "I3": {
        // uplift on existing deals that accept new terms + uplift on every new deal from I1/I2/I5
        const newDeals = ["I1", "I2", "I5"].map((x) => evaluate(x, byId[x]?.inputs ?? {}, mode).deals);
        const newCash = sum(newDeals) * d.avg_warm_cash_deal_inr * (rateNew - rateCur);
        cash = termsUplift * k("applies_to_existing_share") + newCash; break;
      }
      case "I4": {
        const takers = d.confirmed_cash_sponsors * k("upsell_take_rate");
        cash = takers * d.avg_cash_deal_inr * (inp.upsell_value_share ?? 0.3) * rateCur; break;
      }
      case "I5": {
        deals = k("new_inbound") * (inp.inbound_to_opportunity ?? 0.45) * d.warm_win_rate * d.time_feasibility;
        cash = deals * d.avg_warm_cash_deal_inr * rateCur; break;
      }
    }
    return { deals: round(deals, 1), cash_inr: Math.round(cash) };
  };

  const budget = a.budget_inr ?? 150000;
  const hours = a.team_hours ?? 220;
  const scored = ideas.map((i) => {
    const base = evaluate(i.id, i.inputs, "base");
    const stretch = evaluate(i.id, i.inputs, "stretch");
    const resource = i.cost_inr / budget + i.team_hours / hours;
    const score = resource > 0 ? (base.cash_inr * i.confidence) / resource : base.cash_inr;
    return { ...i, confidence: i.confidence, base, stretch, resource_share: round(resource, 3), score: Math.round(score) };
  }).sort((x, y) => y.score - x.score);

  let spent = 0, used = 0;
  const ranked = scored.map((i, idx) => {
    const fits = spent + i.cost_inr <= budget && used + i.team_hours <= hours;
    const funded = fits && i.base.cash_inr > 0;
    if (funded) { spent += i.cost_inr; used += i.team_hours; }
    return { rank: idx + 1, ...i, funded, reason: funded ? "funded" : i.base.cash_inr <= 0 ? "no modelled contribution at this date" : "does not fit remaining budget/hours" };
  });
  const funded = ranked.filter((r) => r.funded);
  const statusQuo = current.cash_by_event_inr;
  return {
    as_of: s.asOf, drivers: d, new_deal_cash_rate_current_terms: round(rateCur, 3), new_deal_cash_rate_advance_first: round(rateNew, 3), terms_uplift_on_existing_inr: termsUplift,
    budget_inr: budget, team_hours: hours, budget_used_inr: spent, hours_used: used,
    ideas: ranked.map(({ inputs, ...r }) => ({ ...r, inputs })),
    rejected,
    targets: {
      status_quo_cash_inr: statusQuo,
      base_cash_inr: statusQuo + sum(funded.map((f) => f.base.cash_inr)),
      stretch_cash_inr: statusQuo + sum(funded.map((f) => f.stretch.cash_inr)),
      current_partnerships: confirmed(s).length,
      base_partnerships: round(confirmed(s).length + sum(funded.map((f) => f.base.deals)), 1),
      stretch_partnerships: round(confirmed(s).length + sum(funded.map((f) => f.stretch.deals)), 1),
      label: "modelled",
    },
  };
}
