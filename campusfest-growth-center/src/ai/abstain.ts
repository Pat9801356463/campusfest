/**
 * Questions the data cannot (fully) support. Each rule names the missing data. Some are
 * DYNAMIC: "cash received" becomes answerable as soon as a receipt is logged, "cost per deal"
 * as soon as campaign spend is entered.
 */
import type { Dataset } from "@/lib/types";

export interface AbstainHit { topic: string; answerable: boolean; missing: string; guidance: string }

export function checkAbstain(question: string, ds: Dataset): AbstainHit | null {
  const q = question.toLowerCase();
  const receipts = ds.payments.filter((p) => p.received_at).length;
  const costs = ds.campaigns.filter((c) => c.planned_cost_inr !== null && c.planned_cost_inr !== undefined).length;

  if (/(actually|really|so far|already|to date)?.{0,30}\b(received|collected|banked|in the bank|in our account|paid us|have been paid)\b/.test(q) && !/will|expect|forecast|by the (event|festival)/.test(q)) {
    return {
      topic: "cash_received", answerable: receipts > 0,
      missing: receipts > 0 ? "" : "No payment receipts are logged in the payments table; confirmed value is a reported amount, not proof of bank receipt.",
      guidance: receipts > 0 ? "Answer from logged receipts only (cash_forecast collected_actual_inr) and say which deals are still modelled." : "Say the data cannot answer this; offer the MODELLED cash forecast clearly labelled as modelled, and say receipts can be logged on the Cash page.",
    };
  }
  if (/(activation|sponsor).{0,60}\b(bring|brought|cause|caused|drive|drove|increase|lift|uplift|impact|more visitors|more attendees|footfall|attendance|work)\b/.test(q)
    || /\b(caus|uplift|incremental)\w*/.test(q) && /activation|attendee|visitor/.test(q)) {
    return {
      topic: "causal_activation", answerable: false,
      missing: "Activations only record that a sponsor was linked to an attendee campaign; there is no attendee outcome data or control group in this dataset, so no causal effect can be measured.",
      guidance: "Abstain on causality. You may state the association (which sponsor, which attendee campaign, linked date) from find_opportunity.",
    };
  }
  if (/\bwhy\b.{0,40}\b(declin|lost|lose|reject|say no|said no|not interested|turn(ed)? down|walk(ed)? away|withdr)/.test(q)) {
    return {
      topic: "decline_reason", answerable: false,
      missing: "There is no reason field for declines or lost deals; replies are only classified (e.g. not_interested) and unqualified brands carry one generic reason text.",
      guidance: "Say the reason is not recorded. You may give counts of not_interested replies, lost and withdrawn deals and where they came from, labelled as counts not reasons.",
    };
  }
  if (/(cost per|cpa|cac|\broi\b|return on|spend|spent|cost of|how much did .* cost|cost-effective|efficien)/.test(q)) {
    return {
      topic: "spend", answerable: costs > 0,
      missing: costs > 0 ? "" : "No campaign spend has been entered (planned_cost_inr is empty for every campaign), so cost per deal cannot be calculated.",
      guidance: costs > 0 ? "Use cost_per_win_inr from campaign_performance only for campaigns with cost entered; say which campaigns still lack cost." : "Abstain on cost metrics and say spend can be entered on the Campaigns page.",
    };
  }
  if (/\b(attendee|ticket|registration|footfall|visitors?)\b/.test(q) && !/activation/.test(q)) {
    return {
      topic: "attendee_data", answerable: false,
      missing: "This is the sponsorship dataset; attendee registrations and attendance are not included.",
      guidance: "Abstain and say only sponsor data is available.",
    };
  }
  if (/\b(will we|are we going to|going to hit|predict|forecast|on track|likely to)\b/.test(q)) {
    return {
      topic: "future", answerable: true, missing: "Future outcomes are not in the data.",
      guidance: "Give the forecast_partnerships range (or cash_forecast) with its method and assumptions; never promise an outcome.",
    };
  }
  return null;
}
