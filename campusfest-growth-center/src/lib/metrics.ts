/**
 * The single metrics layer. Every number on screen and every number the copilot
 * quotes comes from `snapshot()` (or functions that take a snapshot). Pure functions:
 * dataset + as-of date in, numbers out. No caching, no hardcoded answers.
 */
import {
  cutoffMs, ts, istDate, calendarDays, DAY_MS, versionsUpTo, latestPer, dedupeById, upTo,
} from "./asof";
import { thresholds } from "./contracts";
import { ratio, round } from "./format";
import type { Dataset, OppHistRow, Stage, Campaign } from "./types";
import { OPEN_STAGES, STAGES } from "./types";

export const WARM_CHANNELS = new Set(["introduction", "web_inbound"]);
const ROOT_EVENTS = new Set(["outreach_sent", "introduction_received", "web_inbound"]);
const LATE_STAGES: Stage[] = ["proposal_sent", "negotiating"];

export interface OppState {
  opportunity_id: string; opportunity_name: string; brand_id: string; brand_name: string;
  campaign_id: string; campaign_name: string; channel: string; segment: "warm" | "cold";
  support_type: string; stage: Stage; proposed_value_inr: number; confirmed_value_inr: number;
  owner_id: string; owner_name: string; created_at: string; last_update_at: string;
  days_since_update: number; stage_entered_at: string; days_in_stage: number;
  confirmed_at: string | null; stages_reached: Stage[]; versions: number; last_source: string; stale: boolean;
}

export interface Snapshot {
  asOf: string; cutoff: number; source: string; preFestival: boolean;
  eventStartDate: string; daysToEvent: number;
  campaigns: Campaign[];
  campaignById: Map<string, Campaign>;
  brandName: Map<string, string>;
  opps: OppState[];
  qualLatest: Map<string, { status: string; campaign_id: string; effective_at: string; reason: string }>;
  interactions: Dataset["interactions"];
  excludedPostEventInteractions: number;
  ds: Dataset;
}

export function snapshot(ds: Dataset, asOf: string, opts: { preFestival?: boolean } = {}): Snapshot {
  const preFestival = opts.preFestival ?? true;
  const cutoff = cutoffMs(asOf);
  const eventStart = ts(ds.event.event_starts_at);
  const campaignById = new Map(ds.campaigns.map((c) => [c.sponsor_campaign_id, c]));
  const brandName = new Map(ds.brands.map((b) => [b.brand_id, b.brand_name]));
  const stale = ds.assumptions.stale_days ?? 14;

  // interactions: dedupe, cutoff, optionally drop anything at/after event start
  const allInt = upTo(dedupeById(ds.interactions, "interaction_id"), "occurred_at", cutoff);
  const interactions = preFestival ? allInt.filter((i) => ts(i.occurred_at) < eventStart) : allInt;

  // qualification: latest full-state version per brand
  const qualLatest = new Map<string, { status: string; campaign_id: string; effective_at: string; reason: string }>();
  for (const [b, v] of latestPer(dedupeById(ds.qualification, "history_id"), "brand_id", cutoff)) {
    qualLatest.set(b, { status: v.qualification_status, campaign_id: v.sponsor_campaign_id, effective_at: v.effective_at, reason: v.reason });
  }

  // opportunities: created <= cutoff, latest version per opportunity
  const versions = versionsUpTo(dedupeById(ds.oppHistory, "history_id"), "opportunity_id", cutoff);
  const opps: OppState[] = [];
  for (const o of ds.opportunities) {
    if (ts(o.created_at) > cutoff) continue;
    const list: OppHistRow[] = versions.get(o.opportunity_id) ?? [];
    if (!list.length) continue;
    const last = list[list.length - 1];
    // when did the current stage streak start?
    let i = list.length - 1;
    while (i > 0 && list[i - 1].stage === last.stage) i--;
    const stageEntered = list[i].effective_at;
    const camp = campaignById.get(o.sponsor_campaign_id);
    const channel = camp?.channel ?? "unknown";
    const daysSince = Math.floor((cutoff - ts(last.effective_at)) / DAY_MS);
    opps.push({
      opportunity_id: o.opportunity_id, opportunity_name: o.opportunity_name, brand_id: o.brand_id,
      brand_name: brandName.get(o.brand_id) ?? o.brand_id,
      campaign_id: o.sponsor_campaign_id, campaign_name: camp?.campaign_name ?? o.sponsor_campaign_id, channel,
      segment: WARM_CHANNELS.has(channel) ? "warm" : "cold",
      support_type: o.support_type, stage: last.stage,
      proposed_value_inr: Number(last.proposed_value_inr ?? 0), confirmed_value_inr: Number(last.confirmed_value_inr ?? 0),
      owner_id: last.owner_id, owner_name: last.owner_name, created_at: o.created_at,
      last_update_at: last.effective_at, days_since_update: daysSince,
      stage_entered_at: stageEntered, days_in_stage: Math.floor((cutoff - ts(stageEntered)) / DAY_MS),
      confirmed_at: last.stage === "partner_confirmed" ? stageEntered : null,
      stages_reached: [...new Set(list.map((v) => v.stage))],
      versions: list.length, last_source: last.source ?? "observed",
      stale: OPEN_STAGES.includes(last.stage) && daysSince >= stale,
    });
  }

  const eventStartDate = istDate(eventStart);
  return {
    asOf, cutoff, source: ds.source, preFestival, eventStartDate,
    daysToEvent: Math.max(0, calendarDays(asOf, eventStartDate)),
    campaigns: ds.campaigns, campaignById, brandName, opps, qualLatest, interactions,
    excludedPostEventInteractions: allInt.length - interactions.length, ds,
  };
}

// ------------------------------------------------------------------ headline numbers
export const confirmed = (s: Snapshot) => s.opps.filter((o) => o.stage === "partner_confirmed");
export const openOpps = (s: Snapshot) => s.opps.filter((o) => OPEN_STAGES.includes(o.stage));
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function headline(s: Snapshot) {
  const conf = confirmed(s);
  const open = openOpps(s);
  const cash = conf.filter((o) => o.support_type === "cash");
  const inKind = conf.filter((o) => o.support_type !== "cash");
  const qualified = [...s.qualLatest.values()].filter((q) => q.status === "qualified").length;
  return {
    as_of: s.asOf,
    confirmed_partnerships: conf.length,
    confirmed_value_inr: sum(conf.map((o) => o.confirmed_value_inr)),
    confirmed_cash_deals: cash.length,
    confirmed_cash_value_inr: sum(cash.map((o) => o.confirmed_value_inr)),
    confirmed_in_kind_deals: inKind.length,
    confirmed_in_kind_value_inr: sum(inKind.map((o) => o.confirmed_value_inr)),
    qualified_brands: qualified,
    opportunities_created: s.opps.length,
    open_opportunities: open.length,
    open_pipeline_proposed_value_inr: sum(open.map((o) => o.proposed_value_inr)),
    lost: s.opps.filter((o) => o.stage === "lost").length,
    withdrawn: s.opps.filter((o) => o.stage === "withdrawn").length,
    stale_open_opportunities: open.filter((o) => o.stale).length,
    days_to_event: s.daysToEvent,
    excluded_post_event_interactions: s.excludedPostEventInteractions,
  };
}

// ------------------------------------------------------------------ funnel
export interface FunnelStep { key: string; label: string; count: number; unit: string; rate_from_previous: number | null; definition: string }

function brandSets(interactions: Snapshot["interactions"]) {
  const reached = new Set<string>(), replied = new Set<string>(), positive = new Set<string>(), meeting = new Set<string>();
  const attempts = new Set<string>(), contacts = new Set<string>();
  for (const i of interactions) {
    if (ROOT_EVENTS.has(i.event_type)) { reached.add(i.brand_id); attempts.add(i.attempt_id); contacts.add(i.contact_id); }
    if (i.event_type === "replied") { replied.add(i.brand_id); if (i.outcome === "positive") positive.add(i.brand_id); }
    if (i.event_type === "meeting_held") meeting.add(i.brand_id);
  }
  return { reached, replied, positive, meeting, attempts, contacts };
}

export function funnel(s: Snapshot, campaignId?: string) {
  const ints = campaignId ? s.interactions.filter((i) => i.sponsor_campaign_id === campaignId) : s.interactions;
  const b = brandSets(ints);
  const qualified = [...s.qualLatest.entries()].filter(([, q]) => q.status === "qualified" && (!campaignId || q.campaign_id === campaignId));
  const opps = campaignId ? s.opps.filter((o) => o.campaign_id === campaignId) : s.opps;
  const conf = opps.filter((o) => o.stage === "partner_confirmed");
  const raw: Omit<FunnelStep, "rate_from_previous">[] = [
    { key: "brands_reached", label: "Brands reached", count: b.reached.size, unit: "brand", definition: "Distinct brands with a root touch (outreach sent, introduction received or partner form)" },
    { key: "brands_replied", label: "Brands replied", count: b.replied.size, unit: "brand", definition: "Distinct brands with any reply (positive, neutral, not interested, wrong contact). Delivery is not a reply." },
    { key: "brands_meeting_held", label: "Meeting held", count: b.meeting.size, unit: "brand", definition: "Distinct brands where a discovery meeting took place" },
    { key: "brands_qualified", label: "Qualified brands", count: qualified.length, unit: "brand", definition: "Brands whose latest qualification status is 'qualified' (a positive reply alone is not qualification)" },
    { key: "brands_with_opportunity", label: "Brands with opportunity", count: new Set(opps.map((o) => o.brand_id)).size, unit: "brand", definition: "Distinct brands with at least one opportunity created by the cutoff" },
    { key: "confirmed_partnerships", label: "Confirmed partnerships", count: conf.length, unit: "opportunity", definition: "Opportunities whose latest stage is partner_confirmed (unit changes from brand to opportunity here)" },
  ];
  const steps: FunnelStep[] = raw.map((st, i) => ({ ...st, rate_from_previous: i === 0 ? null : round(ratio(st.count, raw[i - 1].count) ?? 0, 3) }));
  return {
    as_of: s.asOf, campaign_id: campaignId ?? "all",
    outreach_attempts: b.attempts.size, contacts_reached: b.contacts.size, brands_positive_reply: b.positive.size,
    steps,
  };
}

// ------------------------------------------------------------------ targets & pace
export function targetVersion(s: Snapshot) {
  const eligible = s.ds.targets.filter((t) => ts(t.effective_at) <= s.cutoff).sort((a, b) => ts(a.effective_at) - ts(b.effective_at));
  return eligible[eligible.length - 1] ?? null;
}

export function targets(s: Snapshot) {
  const t = targetVersion(s);
  const h = headline(s);
  const conf = confirmed(s);
  const last14 = conf.filter((o) => o.confirmed_at && ts(o.confirmed_at) > s.cutoff - 14 * DAY_MS).length;
  const ratePerDay = last14 / 14;
  const gap = t ? Math.max(0, t.confirmed_partnerships_goal - h.confirmed_partnerships) : null;
  const weeksLeft = s.daysToEvent / 7;
  const cashGoal = t?.cash_goal_inr ?? s.ds.assumptions.cash_goal_inr ?? null;
  return {
    as_of: s.asOf,
    target_version: t?.target_version ?? null,
    target_effective_at: t?.effective_at ?? null,
    qualified_brands_goal: t?.qualified_brands_goal ?? null,
    qualified_brands_actual: h.qualified_brands,
    qualified_brands_gap: t ? t.qualified_brands_goal - h.qualified_brands : null,
    partnerships_goal: t?.confirmed_partnerships_goal ?? null,
    partnerships_actual: h.confirmed_partnerships,
    partnerships_gap: gap,
    days_to_event: s.daysToEvent,
    confirmations_last_14_days: last14,
    recent_pace_per_week: round(ratePerDay * 7, 2),
    required_pace_per_week: gap !== null && weeksLeft > 0 ? round(gap / weeksLeft, 2) : null,
    pace_projection_at_event: round(h.confirmed_partnerships + ratePerDay * s.daysToEvent, 1),
    cash_goal_inr: cashGoal,
    cash_goal_source: t?.cash_goal_inr ? "targets table" : "assumption (our own goal)",
  };
}

// ------------------------------------------------------------------ stage probabilities (empirical)
/** P(confirmed | reached stage) from opportunities CLOSED by the cutoff, per segment. */
export function stageWinRates(s: Snapshot) {
  const closed = s.opps.filter((o) => !OPEN_STAGES.includes(o.stage));
  const out: Record<string, Record<string, { closed: number; won: number; p: number | null }>> = {};
  for (const seg of ["warm", "cold", "all"] as const) {
    out[seg] = {};
    for (const st of OPEN_STAGES) {
      const pool = closed.filter((o) => (seg === "all" || o.segment === seg) && o.stages_reached.includes(st));
      const won = pool.filter((o) => o.stage === "partner_confirmed").length;
      // Laplace-smoothed so small samples (e.g. 16 of 16) are not read as certainty
      out[seg][st] = { closed: pool.length, won, p: pool.length ? round((won + 1) / (pool.length + 2), 3) : null };
    }
  }
  return out;
}

export function forecastPartnerships(s: Snapshot) {
  const t = targets(s);
  const rates = stageWinRates(s);
  const open = openOpps(s);
  const staleDiscount = s.ds.assumptions.stale_discount ?? 0.5;
  let expected = 0;
  const missing: string[] = [];
  for (const o of open) {
    const seg = rates[o.segment][o.stage];
    const p = seg.p ?? rates.all[o.stage].p;
    if (p === null) { missing.push(o.opportunity_id); continue; }
    expected += o.stale ? p * staleDiscount : p;
  }
  const pipelineProjection = round(t.partnerships_actual + expected, 1);
  const low = Math.floor(Math.min(pipelineProjection, t.pace_projection_at_event));
  const high = Math.ceil(Math.max(pipelineProjection, t.pace_projection_at_event));
  return {
    as_of: s.asOf,
    current_confirmed: t.partnerships_actual,
    goal: t.partnerships_goal,
    days_to_event: t.days_to_event,
    pace_projection: t.pace_projection_at_event,
    pipeline_expected_additional: round(expected, 1),
    pipeline_projection: pipelineProjection,
    range_low: low,
    range_high: high,
    goal_within_range: t.partnerships_goal !== null ? t.partnerships_goal <= high : null,
    open_opportunities_without_probability: missing.length,
    method: "Range = min/max of (a) recent 14-day confirmation pace extended to the event and (b) current confirmed + sum of Laplace-smoothed empirical win rates of open deals by segment and stage (from deals already closed), stale deals discounted by the stale_discount assumption. Both are projections, not promises; they assume no new opportunities are created.",
  };
}

// ------------------------------------------------------------------ campaigns
export function campaignPerformance(s: Snapshot) {
  const th = thresholds();
  return s.campaigns.map((c) => {
    const ints = s.interactions.filter((i) => i.sponsor_campaign_id === c.sponsor_campaign_id);
    const b = brandSets(ints);
    const opps = s.opps.filter((o) => o.campaign_id === c.sponsor_campaign_id);
    const wins = opps.filter((o) => o.stage === "partner_confirmed");
    const closed = opps.filter((o) => !OPEN_STAGES.includes(o.stage));
    const open = opps.filter((o) => OPEN_STAGES.includes(o.stage));
    const qualified = [...s.qualLatest.values()].filter((q) => q.status === "qualified" && q.campaign_id === c.sponsor_campaign_id).length;
    const oppBrands = new Set(s.opps.map((o) => o.brand_id));
    const leaks = [...s.qualLatest.entries()].filter(([bid, q]) => q.status === "qualified" && q.campaign_id === c.sponsor_campaign_id && !oppBrands.has(bid)).length;
    const winValue = sum(wins.map((o) => o.confirmed_value_inr));
    const winRateClosed = ratio(wins.length, closed.length);
    const lateOpen = open.filter((o) => LATE_STAGES.includes(o.stage)).length;
    const liveLateOpen = open.filter((o) => LATE_STAGES.includes(o.stage) && !o.stale).length;
    const cost = c.planned_cost_inr;

    let verdict: "scale" | "change" | "stop" | "insufficient_evidence";
    let rule: string;
    if (b.reached.size < th.min_evidence.brands_reached && opps.length < th.min_evidence.opportunities) {
      verdict = "insufficient_evidence"; rule = `fewer than ${th.min_evidence.brands_reached} brands reached and ${th.min_evidence.opportunities} opportunities`;
    } else if (wins.length >= th.scale.min_wins && (winRateClosed ?? 0) >= th.scale.min_win_rate_of_closed) {
      verdict = "scale"; rule = `wins ${wins.length} >= ${th.scale.min_wins} and closed win rate ${Math.round((winRateClosed ?? 0) * 100)}% >= ${th.scale.min_win_rate_of_closed * 100}%`;
    } else if (wins.length <= th.stop.max_wins && opps.length >= th.stop.min_opportunities && liveLateOpen <= th.stop.max_live_late_stage_open) {
      verdict = "stop"; rule = `${opps.length} opportunities, ${wins.length} wins and only ${liveLateOpen} non-stale deal(s) in proposal/negotiation`;
    } else {
      verdict = "change"; rule = `evidence exists but neither scale nor stop rule matched (wins ${wins.length}, opportunities ${opps.length}, live late-stage open ${liveLateOpen})`;
    }
    return {
      sponsor_campaign_id: c.sponsor_campaign_id, campaign_name: c.campaign_name, channel: c.channel,
      segment: WARM_CHANNELS.has(c.channel) ? "warm" : "cold", owner_name: c.owner_name,
      outreach_attempts: b.attempts.size, brands_reached: b.reached.size, brands_replied: b.replied.size,
      reply_rate: round(ratio(b.replied.size, b.reached.size) ?? 0, 3), brands_positive_reply: b.positive.size,
      meetings_held_brands: b.meeting.size, qualified_brands: qualified, qualified_without_opportunity: leaks,
      opportunities: opps.length, open_opportunities: open.length, late_stage_open: lateOpen, live_late_stage_open: liveLateOpen,
      stale_open: open.filter((o) => o.stale).length, wins: wins.length,
      lost_or_withdrawn: closed.length - wins.length,
      win_rate_of_opportunities: round(ratio(wins.length, opps.length) ?? 0, 3),
      win_rate_of_closed: winRateClosed === null ? null : round(winRateClosed, 3),
      confirmed_value_inr: winValue, open_pipeline_value_inr: sum(open.map((o) => o.proposed_value_inr)),
      planned_cost_inr: cost, cost_per_win_inr: cost && wins.length ? Math.round(cost / wins.length) : null,
      verdict, rule, leak_action: leaks >= th.leak.min_qualified_without_opportunity,
    };
  });
}

// ------------------------------------------------------------------ pipeline
export function pipelineOpen(s: Snapshot, opts: { staleOnly?: boolean; limit?: number } = {}) {
  const list = openOpps(s).filter((o) => !opts.staleOnly || o.stale).sort((a, b) => b.days_since_update - a.days_since_update);
  return {
    as_of: s.asOf, stale_threshold_days: s.ds.assumptions.stale_days ?? 14, count: list.length,
    stale_count: list.filter((o) => o.stale).length,
    proposed_value_inr: sum(list.map((o) => o.proposed_value_inr)),
    by_stage: Object.fromEntries(OPEN_STAGES.map((st) => [st, list.filter((o) => o.stage === st).length])),
    opportunities: list.slice(0, opts.limit ?? list.length).map((o) => ({
      opportunity_id: o.opportunity_id, brand_name: o.brand_name, stage: o.stage, segment: o.segment,
      campaign_name: o.campaign_name, owner_name: o.owner_name, proposed_value_inr: o.proposed_value_inr,
      days_since_update: o.days_since_update, days_in_stage: o.days_in_stage, last_update: istDate(ts(o.last_update_at)), stale: o.stale,
    })),
  };
}

export function stageCounts(s: Snapshot) {
  return Object.fromEntries(STAGES.map((st) => [st, s.opps.filter((o) => o.stage === st).length]));
}

// ------------------------------------------------------------------ leaks
export function leaks(s: Snapshot) {
  const oppBrands = new Set(s.opps.map((o) => o.brand_id));
  const owner = new Map(s.ds.brands.map((b) => [b.brand_id, b.owner_name]));
  const list = [...s.qualLatest.entries()]
    .filter(([bid, q]) => q.status === "qualified" && !oppBrands.has(bid))
    .map(([bid, q]) => {
      const c = s.campaignById.get(q.campaign_id);
      return {
        brand_id: bid, brand_name: s.brandName.get(bid) ?? bid, source_campaign: c?.campaign_name ?? q.campaign_id,
        sponsor_campaign_id: q.campaign_id, channel: c?.channel ?? "unknown",
        warm: WARM_CHANNELS.has(c?.channel ?? ""), qualified_on: istDate(ts(q.effective_at)),
        days_since_qualified: Math.floor((s.cutoff - ts(q.effective_at)) / DAY_MS), brand_owner: owner.get(bid) ?? null,
      };
    })
    .sort((a, b) => Number(b.warm) - Number(a.warm) || b.days_since_qualified - a.days_since_qualified);
  return { as_of: s.asOf, count: list.length, warm_count: list.filter((l) => l.warm).length, cold_count: list.filter((l) => !l.warm).length, leads: list };
}

// ------------------------------------------------------------------ owners
export function ownerPerformance(s: Snapshot) {
  const owners = new Map<string, OppState[]>();
  for (const o of s.opps) (owners.get(o.owner_name) ?? owners.set(o.owner_name, []).get(o.owner_name)!).push(o);
  return [...owners.entries()].map(([name, list]) => {
    const wins = list.filter((o) => o.stage === "partner_confirmed");
    const closed = list.filter((o) => !OPEN_STAGES.includes(o.stage));
    const warm = list.filter((o) => o.segment === "warm");
    return {
      owner_name: name, opportunities: list.length, warm_opportunities: warm.length, cold_opportunities: list.length - warm.length,
      wins: wins.length, open: list.length - closed.length, lost_or_withdrawn: closed.length - wins.length,
      win_rate_of_opportunities: round(ratio(wins.length, list.length) ?? 0, 3),
      win_rate_of_closed: closed.length ? round(wins.length / closed.length, 3) : null,
      warm_win_rate: warm.length ? round(warm.filter((o) => o.stage === "partner_confirmed").length / warm.length, 3) : null,
      confirmed_value_inr: sum(wins.map((o) => o.confirmed_value_inr)),
    };
  }).sort((a, b) => b.win_rate_of_opportunities - a.win_rate_of_opportunities);
}

// ------------------------------------------------------------------ segments & diagnosis
export function segments(s: Snapshot) {
  return (["warm", "cold"] as const).map((seg) => {
    const list = s.opps.filter((o) => o.segment === seg);
    const wins = list.filter((o) => o.stage === "partner_confirmed");
    return {
      segment: seg, channels: seg === "warm" ? "introduction, web_inbound" : "email, linkedin",
      opportunities: list.length, wins: wins.length, open: list.filter((o) => OPEN_STAGES.includes(o.stage)).length,
      stale_open: list.filter((o) => o.stale).length,
      win_rate_of_opportunities: round(ratio(wins.length, list.length) ?? 0, 3),
      confirmed_value_inr: sum(wins.map((o) => o.confirmed_value_inr)),
      avg_confirmed_value_inr: wins.length ? Math.round(sum(wins.map((o) => o.confirmed_value_inr)) / wins.length) : null,
    };
  });
}

/** Evidence-backed findings for "why are we behind?" Each finding cites its numbers. */
export function diagnose(s: Snapshot) {
  const t = targets(s);
  const seg = segments(s);
  const lk = leaks(s);
  const pipe = pipelineOpen(s);
  const camps = campaignPerformance(s);
  const warm = seg.find((x) => x.segment === "warm")!;
  const cold = seg.find((x) => x.segment === "cold")!;
  const findings: { id: string; title: string; evidence: Record<string, unknown>; type: "observed" | "modelled" }[] = [];
  if (t.partnerships_gap !== null) findings.push({
    id: "gap", type: "observed",
    title: t.partnerships_gap > 0
      ? `${t.partnerships_gap} more confirmed partnerships needed in ${t.days_to_event} days to reach the ${t.partnerships_goal} goal`
      : `Partnership goal of ${t.partnerships_goal} is met`,
    evidence: { goal: t.partnerships_goal, actual: t.partnerships_actual, gap: t.partnerships_gap, days_to_event: t.days_to_event, recent_pace_per_week: t.recent_pace_per_week, required_pace_per_week: t.required_pace_per_week, target_version: t.target_version },
  });
  findings.push({
    id: "warm_vs_cold", type: "observed",
    title: `Warm channels produced ${warm.wins} of ${warm.opportunities} opportunities as wins; cold channels ${cold.wins} of ${cold.opportunities}`,
    evidence: { warm, cold },
  });
  findings.push({
    id: "leak", type: "observed",
    title: `${lk.count} qualified brands have no opportunity yet (${lk.warm_count} from warm channels)`,
    evidence: { count: lk.count, warm: lk.warm_count, cold: lk.cold_count, by_campaign: countBy(lk.leads.map((l) => l.source_campaign)) },
  });
  findings.push({
    id: "stale", type: "observed",
    title: `${pipe.stale_count} of ${pipe.count} open opportunities have had no update for ${pipe.stale_threshold_days}+ days`,
    evidence: { open: pipe.count, stale: pipe.stale_count, stale_cold: pipe.opportunities.filter((o) => o.stale && o.segment === "cold").length, by_stage: pipe.by_stage },
  });
  if (t.qualified_brands_goal !== null) findings.push({
    id: "qualified", type: "observed",
    title: `Qualified brands ${t.qualified_brands_actual} vs goal ${t.qualified_brands_goal}`,
    evidence: { actual: t.qualified_brands_actual, goal: t.qualified_brands_goal, gap: t.qualified_brands_gap },
  });
  const worst = [...camps].filter((c) => c.verdict !== "insufficient_evidence")
    .sort((a, b) => a.wins - b.wins || b.opportunities - a.opportunities || a.reply_rate - b.reply_rate);
  return { as_of: s.asOf, findings, worst_campaigns: worst.slice(0, 3).map((c) => ({ name: c.campaign_name, channel: c.channel, opportunities: c.opportunities, wins: c.wins, reply_rate: c.reply_rate, stale_open: c.stale_open, verdict: c.verdict })) };
}

function countBy(xs: string[]) {
  const m: Record<string, number> = {};
  for (const x of xs) m[x] = (m[x] ?? 0) + 1;
  return m;
}

export function findOpportunity(s: Snapshot, q: string) {
  const needle = q.trim().toLowerCase();
  return s.opps.filter((o) => o.opportunity_id.toLowerCase() === needle || o.brand_name.toLowerCase().includes(needle) || o.opportunity_name.toLowerCase().includes(needle));
}
