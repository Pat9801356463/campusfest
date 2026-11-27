/**
 * Cash-by-event model. Confirmed value is a reported amount, NOT cash. Until a receipt
 * is logged in `payments`, each deal's cash is MODELLED from editable assumptions:
 *   advance = value x advance_share, due confirmation + advance_due_days, paid with p = advance_reliability
 *   balance = value x (1 - advance_share), due confirmation + payment_terms_days, paid with p = balance_reliability
 * A tranche only counts if it is due on or before the festival start date.
 * Once any receipt exists for a deal, the receipts REPLACE the model for that deal.
 */
import { addDays, ts } from "./asof";
import { confirmed, sum, type Snapshot } from "./metrics";
import { round } from "./format";

export interface CashParams {
  advance_share: number; advance_due_days: number; advance_reliability: number;
  balance_reliability: number; payment_terms_days: number; in_kind_counts_as_cash: number;
}
export const CASH_KEYS: (keyof CashParams)[] = [
  "advance_share", "advance_due_days", "advance_reliability", "balance_reliability", "payment_terms_days", "in_kind_counts_as_cash",
];

export function cashParams(s: Snapshot, overrides: Partial<CashParams> = {}): CashParams {
  const a = s.ds.assumptions;
  const base: CashParams = {
    advance_share: a.advance_share ?? 0.5, advance_due_days: a.advance_due_days ?? 7,
    advance_reliability: a.advance_reliability ?? 0.9, balance_reliability: a.balance_reliability ?? 0.7,
    payment_terms_days: a.payment_terms_days ?? 30, in_kind_counts_as_cash: a.in_kind_counts_as_cash ?? 0,
  };
  for (const k of CASH_KEYS) if (overrides[k] !== undefined && Number.isFinite(Number(overrides[k]))) base[k] = Number(overrides[k]);
  return base;
}

/** Expected cash-by-event for one deal value confirmed on `confirmedDate` (YYYY-MM-DD). */
export function modelDeal(value: number, confirmedDate: string, eventDate: string, p: CashParams) {
  const advDue = addDays(confirmedDate, p.advance_due_days);
  const balDue = addDays(confirmedDate, p.payment_terms_days);
  const advIn = advDue <= eventDate;
  const balIn = balDue <= eventDate;
  const adv = advIn ? value * p.advance_share * p.advance_reliability : 0;
  const bal = balIn ? value * (1 - p.advance_share) * p.balance_reliability : 0;
  return { advance_due: advDue, balance_due: balDue, advance_before_event: advIn, balance_before_event: balIn, expected_inr: Math.round(adv + bal) };
}

export function cashForecast(s: Snapshot, overrides: Partial<CashParams> = {}) {
  const p = cashParams(s, overrides);
  const deals = confirmed(s).filter((o) => o.support_type === "cash" || p.in_kind_counts_as_cash === 1);
  const receipts = s.ds.payments.filter((x) => x.received_at && ts(x.received_at) <= s.cutoff);
  const invoices = s.ds.payments;
  const rows = deals.map((o) => {
    const confirmedDate = (o.confirmed_at ?? o.last_update_at).slice(0, 10);
    const m = modelDeal(o.confirmed_value_inr, confirmedDate, s.eventStartDate, p);
    const got = receipts.filter((x) => x.opportunity_id === o.opportunity_id);
    const collected = sum(got.map((x) => Number(x.amount_inr)));
    return {
      opportunity_id: o.opportunity_id, brand_name: o.brand_name, support_type: o.support_type,
      confirmed_value_inr: o.confirmed_value_inr, confirmed_on: confirmedDate, ...m,
      invoices_logged: invoices.filter((x) => x.opportunity_id === o.opportunity_id).length,
      collected_inr: collected,
      status: got.length ? "collected" : "expected",
      cash_by_event_inr: got.length ? collected : m.expected_inr,
      label: got.length ? "entered" : "modelled",
    };
  });
  const modelledRows = rows.filter((r) => r.status === "expected");
  const collectedRows = rows.filter((r) => r.status === "collected");
  const face = sum(rows.map((r) => r.confirmed_value_inr));
  const total = sum(rows.map((r) => r.cash_by_event_inr));
  return {
    as_of: s.asOf, event_start: s.eventStartDate, params: p,
    deals_counted: rows.length,
    excluded_in_kind_deals: confirmed(s).length - rows.length,
    confirmed_face_value_inr: face,
    receipts_logged: receipts.length,
    collected_actual_inr: sum(collectedRows.map((r) => r.collected_inr)),
    expected_modelled_inr: sum(modelledRows.map((r) => r.expected_inr)),
    cash_by_event_inr: total,
    cash_rate_of_face_value: face ? round(total / face, 3) : null,
    blended_rate_if_all_due_before_event: round(p.advance_share * p.advance_reliability + (1 - p.advance_share) * p.balance_reliability, 3),
    balances_due_after_event: rows.filter((r) => !r.balance_before_event && r.status === "expected").length,
    deals: rows,
    note: receipts.length === 0
      ? "No payment receipts are logged, so every rupee here is modelled from assumptions; actual cash received is unknown."
      : `${collectedRows.length} deal(s) use logged receipts; the rest are modelled.`,
  };
}

/** Idea I3: advance due almost at signing and a shorter balance term. */
export function advanceFirstTerms(s: Snapshot): Partial<CashParams> {
  const a = s.ds.assumptions;
  return { payment_terms_days: a.improved_terms_days ?? 15, advance_due_days: a.improved_advance_due_days ?? 2 };
}

export function cashScenarios(s: Snapshot) {
  const p = cashParams(s);
  const adv = advanceFirstTerms(s);
  return [
    { scenario: `Current terms (advance ${p.advance_due_days}d, Net ${p.payment_terms_days})`, ...pick(cashForecast(s)) },
    { scenario: `Net 45 (advance ${p.advance_due_days}d)`, ...pick(cashForecast(s, { payment_terms_days: 45 })) },
    { scenario: `Advance-first (advance ${adv.advance_due_days}d, Net ${adv.payment_terms_days})`, ...pick(cashForecast(s, adv)) },
  ];
}
function pick(f: ReturnType<typeof cashForecast>) {
  return { cash_by_event_inr: f.cash_by_event_inr, balances_due_after_event: f.balances_due_after_event, cash_rate_of_face_value: f.cash_rate_of_face_value };
}
