/**
 * Typed tools the copilot may call. The model never touches the database and never does
 * arithmetic on its own: every number it may say must come out of one of these tools
 * (enforced by validator.ts). Write tools only create PROPOSALS; the user confirms in the UI.
 */
import { z } from "zod";
import { getDataset, type Source } from "@/lib/data";
import {
  snapshot, headline, funnel, targets, campaignPerformance, diagnose, pipelineOpen, leaks, ownerPerformance,
  forecastPartnerships, findOpportunity, segments, stageCounts, type Snapshot,
} from "@/lib/metrics";
import { cashForecast, cashScenarios } from "@/lib/cash";
import { ideaPlan } from "@/lib/allocate";
import { campaignActions, leakTasks, staleTasks, type TaskDraft } from "@/lib/decide";
import { isValidAsOf, ts } from "@/lib/asof";
import { createProposal } from "@/lib/mutations";
import { STAGES, type Dataset } from "@/lib/types";
import { evaluate } from "./calc";

export interface ToolCtx {
  source: Source;
  asOf: string; // the date selected in the UI
  ds: Dataset;
  snaps: Map<string, Snapshot>;
  proposals: { proposal_id: string; kind: string; summary: string; payload: unknown }[];
  allowWrites: boolean;
}

export async function makeCtx(source: Source, asOf: string, allowWrites = true): Promise<ToolCtx> {
  return { source, asOf, ds: await getDataset(source), snaps: new Map(), proposals: [], allowWrites };
}

function snap(ctx: ToolCtx, asOf?: string) {
  const d = asOf && isValidAsOf(asOf) ? asOf : ctx.asOf;
  if (asOf && !isValidAsOf(asOf)) throw new Error(`Invalid date "${asOf}". Use YYYY-MM-DD.`);
  const hs = ctx.ds.event.history_start.slice(0, 10), he = ctx.ds.event.history_end.slice(0, 10);
  if (d < hs || d > he) throw new Error(`${d} is outside the data window ${hs} to ${he}; no records exist for that date.`);
  if (!ctx.snaps.has(d)) ctx.snaps.set(d, snapshot(ctx.ds, d));
  return ctx.snaps.get(d)!;
}

const asOf = z.string().optional().describe("As-of date YYYY-MM-DD (end of day IST). Omit to use the date selected in the dashboard.");

const COMPARABLE = [
  "confirmed_partnerships", "confirmed_value_inr", "confirmed_cash_value_inr", "qualified_brands",
  "opportunities_created", "open_opportunities", "open_pipeline_proposed_value_inr", "lost", "withdrawn", "stale_open_opportunities",
] as const;

export const TOOL_DEFS = {
  overview: {
    description: "Headline numbers, targets vs actuals (with the target version in force), pace and the funnel for one as-of date.",
    schema: z.object({ as_of: asOf }),
    run: (ctx: ToolCtx, a: { as_of?: string }) => {
      const s = snap(ctx, a.as_of);
      return { as_of: s.asOf, data_copy: ctx.source, headline: headline(s), targets: targets(s), funnel: funnel(s).steps.map(({ definition, ...st }) => st) };
    },
  },
  funnel: {
    description: "Funnel with counts, step conversion rates and population definitions; optionally for one sponsor campaign (SC01..SC06).",
    schema: z.object({ as_of: asOf, campaign_id: z.string().optional() }),
    run: (ctx: ToolCtx, a: { as_of?: string; campaign_id?: string }) => funnel(snap(ctx, a.as_of), a.campaign_id),
  },
  campaign_performance: {
    description: "Per sponsor-campaign KPIs (reach, reply rate, qualified, opportunities, wins, value, stale, cost if entered) with the scale/change/stop verdict and the rule that triggered it. Also warm vs cold segment totals.",
    schema: z.object({ as_of: asOf }),
    run: (ctx: ToolCtx, a: { as_of?: string }) => { const s = snap(ctx, a.as_of); return { as_of: s.asOf, campaigns: campaignPerformance(s), segments: segments(s) }; },
  },
  diagnose: {
    description: "Evidence-backed findings explaining performance vs target: gap and pace, warm vs cold conversion, qualified-without-opportunity leak, stale pipeline, and the worst campaigns.",
    schema: z.object({ as_of: asOf }),
    run: (ctx: ToolCtx, a: { as_of?: string }) => diagnose(snap(ctx, a.as_of)),
  },
  pipeline_open: {
    description: "Open opportunities ranked by days since last update (stale first), with stage, owner, campaign and proposed value.",
    schema: z.object({ as_of: asOf, stale_only: z.boolean().optional(), limit: z.number().int().min(1).max(60).optional() }),
    run: (ctx: ToolCtx, a: { as_of?: string; stale_only?: boolean; limit?: number }) => ({ ...pipelineOpen(snap(ctx, a.as_of), { staleOnly: a.stale_only, limit: a.limit ?? 15 }), stage_counts_all: stageCounts(snap(ctx, a.as_of)) }),
  },
  leaks: {
    description: "Qualified brands that have no opportunity yet (warm = from introductions or the partner form).",
    schema: z.object({ as_of: asOf, warm_only: z.boolean().optional() }),
    run: (ctx: ToolCtx, a: { as_of?: string; warm_only?: boolean }) => {
      const l = leaks(snap(ctx, a.as_of));
      return a.warm_only ? { ...l, leads: l.leads.filter((x) => x.warm) } : l;
    },
  },
  owner_performance: {
    description: "Win rates per opportunity owner (latest owner on each opportunity), including warm/cold mix so conversion can be compared fairly.",
    schema: z.object({ as_of: asOf }),
    run: (ctx: ToolCtx, a: { as_of?: string }) => ({ as_of: snap(ctx, a.as_of).asOf, owners: ownerPerformance(snap(ctx, a.as_of)) }),
  },
  forecast_partnerships: {
    description: "Pace-based and pipeline-based projection RANGE of confirmed partnerships at the festival vs the goal. A projection with stated method, not a promise.",
    schema: z.object({ as_of: asOf }),
    run: (ctx: ToolCtx, a: { as_of?: string }) => forecastPartnerships(snap(ctx, a.as_of)),
  },
  cash_forecast: {
    description: "MODELLED cash collected by the festival from confirmed cash deals (receipts override the model when logged). Accepts what-if overrides, e.g. balance_reliability 0.5 or payment_terms_days 45. Also returns standard term scenarios.",
    schema: z.object({
      as_of: asOf,
      advance_share: z.number().min(0).max(1).optional(), advance_due_days: z.number().min(0).max(120).optional(),
      advance_reliability: z.number().min(0).max(1).optional(), balance_reliability: z.number().min(0).max(1).optional(),
      payment_terms_days: z.number().min(0).max(180).optional(),
    }),
    run: (ctx: ToolCtx, a: Record<string, unknown>) => {
      const s = snap(ctx, a.as_of as string | undefined);
      const { as_of: _ignored, ...ov } = a;
      const f = cashForecast(s, ov as never);
      return { ...f, deals: f.deals.slice(0, 30), scenarios: cashScenarios(s), overrides_applied: ov };
    },
  },
  idea_plan: {
    description: "The five growth ideas ranked by expected cash x confidence per resource, funded within budget/hours, with base and stretch cash and partnership targets (all modelled).",
    schema: z.object({ as_of: asOf }),
    run: (ctx: ToolCtx, a: { as_of?: string }) => ideaPlan(snap(ctx, a.as_of)),
  },
  compare: {
    description: "Compare one headline metric between two as-of dates; returns both values and the difference.",
    schema: z.object({ metric: z.enum(COMPARABLE), as_of_a: z.string(), as_of_b: z.string() }),
    run: (ctx: ToolCtx, a: { metric: (typeof COMPARABLE)[number]; as_of_a: string; as_of_b: string }) => {
      const va = headline(snap(ctx, a.as_of_a))[a.metric];
      const vb = headline(snap(ctx, a.as_of_b))[a.metric];
      return { metric: a.metric, as_of_a: a.as_of_a, value_a: va, as_of_b: a.as_of_b, value_b: vb, difference_b_minus_a: Number(vb) - Number(va) };
    },
  },
  find_opportunity: {
    description: "Look up opportunities by opportunity ID (e.g. O004) or brand name; returns current stage, values, owner, campaign and staleness.",
    schema: z.object({ query: z.string(), as_of: asOf }),
    run: (ctx: ToolCtx, a: { query: string; as_of?: string }) => {
      const s = snap(ctx, a.as_of);
      const hits = findOpportunity(s, a.query).slice(0, 10);
      const acts = ctx.ds.activations.filter((x) => hits.some((h) => h.opportunity_id === x.opportunity_id) && ts(x.linked_at) <= s.cutoff);
      return { as_of: s.asOf, matches: hits.map(({ stages_reached, ...o }) => o), activations: acts, note: acts.length ? "Activations record an association with an attendee campaign; they do not establish causal visitor impact." : undefined };
    },
  },
  list_tasks: {
    description: "Tasks in the execution tracker (owner, due date, status, linked item, created by user or copilot).",
    schema: z.object({ status: z.enum(["todo", "doing", "done"]).optional(), owner: z.string().optional() }),
    run: (ctx: ToolCtx, a: { status?: string; owner?: string }) => {
      const list = ctx.ds.tasks.filter((t) => (!a.status || t.status === a.status) && (!a.owner || t.owner.toLowerCase().includes(a.owner.toLowerCase())));
      const overdue = list.filter((t) => t.status !== "done" && t.due_date && t.due_date < ctx.asOf).length;
      return { count: list.length, overdue_vs_selected_date: overdue, by_status: { todo: list.filter((t) => t.status === "todo").length, doing: list.filter((t) => t.status === "doing").length, done: list.filter((t) => t.status === "done").length }, tasks: list.slice(0, 40) };
    },
  },
  data_availability: {
    description: "What the data can and cannot answer right now (payments logged, campaign spend entered, decline reasons, causal evidence, attendee data, data window). Call this before answering questions about money received, cost, causes, reasons or the future.",
    schema: z.object({}),
    run: (ctx: ToolCtx) => {
      const receipts = ctx.ds.payments.filter((p) => p.received_at).length;
      const costs = ctx.ds.campaigns.filter((c) => c.planned_cost_inr !== null && c.planned_cost_inr !== undefined);
      return {
        data_copy: ctx.source,
        data_window: { start: ctx.ds.event.history_start.slice(0, 10), end: ctx.ds.event.history_end.slice(0, 10), festival_start: ctx.ds.event.event_starts_at },
        payments_logged: ctx.ds.payments.length, receipts_logged: receipts,
        cash_received_answerable: receipts > 0,
        campaigns_with_cost_entered: costs.map((c) => c.sponsor_campaign_id),
        cost_per_deal_answerable_for: costs.map((c) => c.sponsor_campaign_id),
        decline_reason_field: "none — replies are only classified (positive / neutral / not_interested / wrong_contact) and lost deals carry no reason; unqualified brands have one generic reason text",
        causal_evidence: "none — activations link sponsors to attendee campaigns as an association only",
        attendee_data: "not in this dataset (sponsorship track only)",
        confirmed_value_meaning: "reported partnership value in INR, not proof of bank receipt",
      };
    },
  },
  calculate: {
    description: "Exact arithmetic on numbers you got from other tools (+ - * / parentheses, %). Use this instead of doing math yourself.",
    schema: z.object({ expression: z.string().max(200) }),
    run: (_ctx: ToolCtx, a: { expression: string }) => ({ expression: a.expression, result: evaluate(a.expression) }),
  },
  propose_tasks: {
    description: "PROPOSE tasks (not created until the user clicks Confirm). source: leaks | warm_leaks | stale | campaign (needs campaign_id) | custom (needs tasks).",
    schema: z.object({
      source: z.enum(["leaks", "warm_leaks", "stale", "campaign", "custom"]),
      as_of: asOf, campaign_id: z.string().optional(), limit: z.number().int().min(1).max(30).optional(),
      tasks: z.array(z.object({ title: z.string(), owner: z.string().optional(), due_date: z.string().optional(), priority: z.enum(["high", "medium", "low"]).optional(), notes: z.string().optional() })).optional(),
    }),
    run: async (ctx: ToolCtx, a: { source: string; as_of?: string; campaign_id?: string; limit?: number; tasks?: Partial<TaskDraft>[] }) => {
      const s = snap(ctx, a.as_of);
      let drafts: Partial<TaskDraft>[] = [];
      if (a.source === "leaks") drafts = leakTasks(s);
      else if (a.source === "warm_leaks") drafts = leakTasks(s, { warmOnly: true });
      else if (a.source === "stale") drafts = staleTasks(s, a.limit ?? 10);
      else if (a.source === "campaign") drafts = a.campaign_id ? campaignActions(s, a.campaign_id) : [];
      else drafts = (a.tasks ?? []).map((t) => ({ linked_type: "none", ...t }));
      if (a.limit) drafts = drafts.slice(0, a.limit);
      if (!drafts.length) return { proposed: 0, message: "Nothing to propose for that source on this date." };
      if (!ctx.allowWrites) return { proposed: drafts.length, tasks: drafts, message: "Read-only (baseline) data copy: switch to the working copy to create tasks." };
      const summary = `Create ${drafts.length} task(s) from ${a.source.replace("_", " ")}${a.campaign_id ? ` (${a.campaign_id})` : ""}`;
      const p = await createProposal("create_tasks", { tasks: drafts }, summary);
      ctx.proposals.push({ proposal_id: p.proposal_id, kind: p.kind, summary, payload: { tasks: drafts } });
      return { proposal_id: p.proposal_id, status: "pending_user_confirmation", proposed: drafts.length, tasks: drafts };
    },
  },
  propose_opportunity_update: {
    description: "PROPOSE a change to one opportunity (stage, proposed value, confirmed value, owner). Written only after the user confirms.",
    schema: z.object({
      opportunity_id: z.string(), as_of: asOf, stage: z.enum(STAGES as [string, ...string[]]).optional(),
      proposed_value_inr: z.number().min(0).optional(), confirmed_value_inr: z.number().min(0).optional(), owner_name: z.string().optional(),
    }),
    run: async (ctx: ToolCtx, a: { opportunity_id: string; as_of?: string; stage?: string; proposed_value_inr?: number; confirmed_value_inr?: number; owner_name?: string }) => {
      const s = snap(ctx, a.as_of);
      const o = s.opps.find((x) => x.opportunity_id === a.opportunity_id);
      if (!o) return { error: `Opportunity ${a.opportunity_id} not found on ${s.asOf}` };
      const { opportunity_id, as_of: _x, ...patch } = a;
      const summary = `Update ${o.brand_name} (${opportunity_id}): ${Object.entries(patch).map(([k, v]) => `${k} → ${v}`).join(", ")}`;
      if (!ctx.allowWrites) return { message: "Read-only (baseline) data copy: switch to the working copy to edit." };
      const p = await createProposal("update_opportunity", { opportunity_id, patch, as_of: s.asOf }, summary);
      ctx.proposals.push({ proposal_id: p.proposal_id, kind: p.kind, summary, payload: { opportunity_id, patch } });
      return { proposal_id: p.proposal_id, status: "pending_user_confirmation", current: { stage: o.stage, proposed_value_inr: o.proposed_value_inr, confirmed_value_inr: o.confirmed_value_inr, owner_name: o.owner_name }, patch };
    },
  },
} as const;

export type ToolName = keyof typeof TOOL_DEFS;

export async function runTool(ctx: ToolCtx, name: ToolName, args: unknown) {
  const def = TOOL_DEFS[name];
  const parsed = (def.schema as z.ZodTypeAny).parse(args ?? {});
  try {
    return await (def.run as (c: ToolCtx, a: unknown) => unknown)(ctx, parsed);
  } catch (e) {
    return { error: (e as Error).message };
  }
}
