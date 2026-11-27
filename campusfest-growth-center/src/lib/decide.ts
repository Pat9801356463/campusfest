/** Scale / change / stop engine -> concrete, trackable task drafts. */
import { addDays } from "./asof";
import { campaignPerformance, leaks, pipelineOpen, type Snapshot } from "./metrics";

export interface TaskDraft {
  title: string; owner: string; due_date: string; priority: "high" | "medium" | "low";
  linked_type: "campaign" | "brand" | "opportunity" | "none"; linked_id: string | null; notes: string;
}

const due = (s: Snapshot, days: number) => {
  const d = addDays(s.asOf, days);
  return d > s.eventStartDate ? s.eventStartDate : d;
};

export function campaignActions(s: Snapshot, campaignId: string): TaskDraft[] {
  const c = campaignPerformance(s).find((x) => x.sponsor_campaign_id === campaignId);
  if (!c) return [];
  const base = { owner: c.owner_name, linked_type: "campaign" as const, linked_id: c.sponsor_campaign_id };
  const out: TaskDraft[] = [];
  if (c.verdict === "scale") {
    out.push({ ...base, title: `Scale ${c.campaign_name}: source 5 more ${c.channel === "web_inbound" ? "inbound leads" : "introductions"} this week`, due_date: due(s, 7), priority: "high", notes: `Rule: ${c.rule}` });
    out.push({ ...base, title: `Move all open ${c.campaign_name} deals to advance-first terms`, due_date: due(s, 3), priority: "medium", notes: `${c.open_opportunities} open deal(s)` });
  } else if (c.verdict === "stop") {
    out.push({ ...base, title: `Stop new outreach on ${c.campaign_name}; reassign hours to warm leads`, due_date: due(s, 1), priority: "high", notes: `Rule: ${c.rule}` });
    out.push({ ...base, title: `Close out or revive ${c.stale_open} stale ${c.campaign_name} deal(s) with one final call`, due_date: due(s, 5), priority: "medium", notes: "Mark lost if no response" });
  } else if (c.verdict === "change") {
    out.push({ ...base, title: `Change ${c.campaign_name}: new offer + A/B subject lines; review in 7 days`, due_date: due(s, 7), priority: "medium", notes: `Rule: ${c.rule}` });
  }
  if (c.leak_action) out.push({ ...base, title: `Create opportunities for ${c.qualified_without_opportunity} qualified ${c.campaign_name} brand(s)`, due_date: due(s, 3), priority: "high", notes: "Qualified with no opportunity" });
  return out;
}

export function leakTasks(s: Snapshot, opts: { warmOnly?: boolean } = {}): TaskDraft[] {
  return leaks(s).leads.filter((l) => !opts.warmOnly || l.warm).map((l) => ({
    title: `Send proposal to ${l.brand_name} (qualified, no opportunity)`,
    owner: l.brand_owner ?? "Unassigned", due_date: due(s, l.warm ? 3 : 5), priority: l.warm ? "high" : "medium",
    linked_type: "brand", linked_id: l.brand_id,
    notes: `Source: ${l.source_campaign} (${l.warm ? "warm" : "cold"}); qualified ${l.qualified_on}, ${l.days_since_qualified} days ago`,
  }));
}

export function staleTasks(s: Snapshot, limit = 10): TaskDraft[] {
  return pipelineOpen(s, { staleOnly: true, limit }).opportunities.map((o) => ({
    title: `Follow up ${o.brand_name} — ${o.stage.replace("_", " ")} for ${o.days_since_update} days`,
    owner: o.owner_name, due_date: due(s, 2), priority: o.segment === "warm" ? "high" : "low",
    linked_type: "opportunity", linked_id: o.opportunity_id, notes: `${o.campaign_name}; last update ${o.last_update}`,
  }));
}

export function decisions(s: Snapshot) {
  return campaignPerformance(s).map((c) => ({
    sponsor_campaign_id: c.sponsor_campaign_id, campaign_name: c.campaign_name, verdict: c.verdict, rule: c.rule,
    actions: campaignActions(s, c.sponsor_campaign_id),
  }));
}
