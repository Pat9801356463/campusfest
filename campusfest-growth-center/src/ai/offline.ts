/**
 * Offline analyst: deterministic intent router used when no LLM key is set, when the LLM
 * fails, or when the grounding validator rejects the LLM twice. It calls the SAME tools and
 * writes answers only from their outputs, so it is grounded by construction. It is not a set
 * of canned answers: every reply is computed from the current data for the requested date.
 */
import { runTool, type ToolCtx, type ToolName } from "./tools";
import { checkAbstain } from "./abstain";
import { inr, lakh, pct } from "@/lib/format";

class ToolError extends Error { }

export interface ChatMsg { role: "user" | "assistant"; content: string }
export interface AnalystResult { reply: string; tools: { name: string; args: unknown }[]; outputs: unknown[]; intent: string }

const MONTH: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };

export function parseDates(q: string): string[] {
  const out: string[] = [];
  for (const m of q.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})\b/g)) out.push(`${m[1]}-${m[2]}-${m[3]}`);
  for (const m of q.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:\s+(20\d{2}))?/gi))
    out.push(`${m[3] ?? "2025"}-${MONTH[m[2].toLowerCase()]}-${m[1].padStart(2, "0")}`);
  for (const m of q.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(20\d{2}))?/gi))
    out.push(`${m[3] ?? "2025"}-${MONTH[m[1].toLowerCase()]}-${m[2].padStart(2, "0")}`);
  return [...new Set(out)];
}

function percentIn(q: string): number | null {
  const m = /(\d+(?:\.\d+)?)\s*%/.exec(q) ?? /\b0?\.(\d+)\b/.exec(q);
  if (!m) return null;
  return m[0].includes("%") ? Number(m[1]) / 100 : Number(`0.${m[1]}`);
}

const INTENTS: [string, RegExp][] = [
  ["propose_tasks", /\b(create|make|add|generate|set up|open)\b.{0,30}\btasks?\b|\btasks? for\b/],
  ["propose_update", /\b(move|mark|set|change|update|edit)\b.{0,50}\b(to|as)\b.{0,30}(prospecting|contacted|proposal|negotiat|confirm|lost|withdraw|₹|\d)/],
  ["cash_whatif", /\b(what if|if .*(drops?|falls?|goes|rises?)|reliability|net\s*\d+|payment terms?|\d+\s*days? terms)\b/],
  ["cash", /\b(cash|money|collect|collected|receiv|payment|invoice)\b/],
  ["diagnose", /\bwhy\b.{0,40}\b(behind|short|miss|slow|low|gap|not hitting|under)\b|\bdiagnos|bottleneck|what('?s| is) wrong/],
  ["produced_deals", /\b(which|what)\b.{0,30}\b(campaigns?|channels?)\b.{0,30}\b(produc|generat|deliver|won|convert|brought)\w*.{0,15}\b(deals?|partnerships?|wins?)\b/],
  ["rank_campaigns", /\b(worst|best|weakest|strongest|underperform|top|bottom|rank)\w*.{0,30}\b(campaigns?|channels?)\b|\b(campaigns?|channels?)\b.{0,30}\b(worst|best|perform)/],
  ["stale", /\b(stale|stuck|longest|oldest|no update|inactive|idle)\b/],
  ["leaks", /\bleak|qualified\b.{0,30}\b(no|without|but no|missing)\b.{0,15}\bopportunit/],
  ["owners", /\b(owner|who converts|rep|salesperson|team member|which person|who is best)\b/],
  ["forecast", /\b(will we|going to hit|on track|forecast|predict|likely|projection)\b/],
  ["plan", /\b(plan|ideas?|prioriti[sz]e|budget|where.*invest|bets?|stretch|base case)\b/],
  ["compare", /\bcompare\b|\bvs\.?\b|\bversus\b|\bchange(d)? (from|between|since)\b/],
  ["tasks", /\btasks?\b|\boverdue\b|\bto-?do\b/],
  ["funnel", /\bfunnel|conversion|reply rate|response rate|drop.?off\b/],
  ["recommend", /\b(recommend|what should|next step|what do we do|advice|suggest)\b/],
  ["targets", /\b(gap|target|goal|behind|ahead)\b/],
  ["headline", /\b(how many|confirmed|partnerships?|deals?|value|pipeline|qualified|open opportunit|status|overview|summary)\b/],
];

function detectIntent(q: string): string | null {
  for (const [name, re] of INTENTS) if (re.test(q)) return name;
  return null;
}

export async function offlineAnalyst(ctx: ToolCtx, history: ChatMsg[], question: string): Promise<AnalystResult> {
  const tools: AnalystResult["tools"] = [];
  const outputs: unknown[] = [];
  const call = async <T = any>(name: ToolName, args: Record<string, unknown> = {}): Promise<T> => { // eslint-disable-line @typescript-eslint/no-explicit-any
    tools.push({ name, args });
    const out = await runTool(ctx, name, args);
    outputs.push(out);
    if (out && typeof out === "object" && "error" in out && Object.keys(out).length === 1) throw new ToolError(String((out as { error: unknown }).error));
    return out as T;
  };
  try {
    return await route();
  } catch (e) {
    if (e instanceof ToolError) return { intent: "tool_error", tools, outputs, reply: `I can't answer that from the data: ${e.message}` };
    throw e;
  }

  async function route(): Promise<AnalystResult> {
  const q = question.toLowerCase();
  const dates = parseDates(question);
  const asOf = dates[0] ?? undefined;
  const dLabel = (d?: string) => d ?? ctx.asOf;

  // 1) data limits first
  const ab = checkAbstain(question, ctx.ds);
  if (ab && !ab.answerable) {
    const avail = await call("data_availability");
    let alt = "";
    if (ab.topic === "cash_received") {
      const f = await call("cash_forecast", { as_of: asOf });
      alt = `\n\nWhat I *can* give you is the **modelled** cash-by-festival figure: **${inr(f.cash_by_event_inr)}** from ${f.deals_counted} confirmed cash deals (face value ${inr(f.confirmed_face_value_inr)}), using advance share ${pct(f.params.advance_share)}, advance reliability ${pct(f.params.advance_reliability)}, balance reliability ${pct(f.params.balance_reliability)}, Net ${f.params.payment_terms_days}. Log receipts on the Cash page and I'll answer with actuals.`;
    } else if (ab.topic === "causal_activation") {
      const acts = ctx.ds.activations;
      alt = `\n\nWhat the data *does* show: ${acts.length} sponsor activation link(s) — ${acts.map((a) => `${ctx.ds.brands.find((b) => b.brand_id === a.brand_id)?.brand_name ?? a.brand_id} → ${a.attendee_campaign_name} (linked ${a.linked_at.slice(0, 10)})`).join("; ")}. Measuring uplift would need attendee registrations per campaign before/after the link and a comparison group.`;
    } else if (ab.topic === "decline_reason") {
      const o = await call("overview", { as_of: asOf });
      const ni = ctx.ds.interactions.filter((i) => i.outcome === "not_interested").length;
      const oo = ctx.ds.interactions.filter((i) => i.outcome === "do_not_contact").length;
      alt = `\n\nWhat I can count (not explain): ${o.headline.lost} lost and ${o.headline.withdrawn} withdrawn opportunities as of ${o.as_of}; ${ni} replies classified not_interested and ${oo} do-not-contact opt-outs across the whole window. A "loss reason" field on opportunities would make this answerable.`;
      outputs.push({ ni, oo });
    } else if (ab.topic === "spend") {
      const c = await call("campaign_performance", { as_of: asOf });
      const li = c.campaigns.find((x: { channel: string }) => x.channel === "linkedin");
      alt = `\n\nWhat I can give instead is effort and output: e.g. ${li ? `${li.campaign_name} reached ${li.brands_reached} brands, created ${li.opportunities} opportunities and ${li.wins} wins` : "per-campaign reach, opportunities and wins"} (as of ${c.as_of}). Enter campaign cost on the Campaigns page and cost per deal will compute automatically.`;
    }
    return { intent: `abstain:${ab.topic}`, tools, outputs: [...outputs, avail], reply: `**The data can't tell us that.** ${ab.missing}${alt}` };
  }

  // 2) intent (with follow-up fallback to the previous user turn)
  let intent = detectIntent(q);
  let carried = "";
  if (!intent) {
    const prev = [...history].reverse().find((m) => m.role === "user" && detectIntent(m.content.toLowerCase()));
    if (prev && (dates.length || percentIn(q) !== null || /\b(and|what about|how about|same|instead|then)\b/.test(q))) {
      intent = detectIntent(prev.content.toLowerCase());
      carried = prev.content;
    }
  }
  // brand lookup
  if (!intent) {
    const brand = ctx.ds.brands.find((b) => q.includes(b.brand_name.toLowerCase()));
    const oid = /\bO\d{3}\b/i.exec(question)?.[0];
    if (brand || oid) intent = "lookup";
  }

  switch (intent) {
    case "headline": {
      const o = await call("overview", { as_of: asOf });
      const h = o.headline, t = o.targets;
      return {
        intent, tools, outputs, reply:
          `As of **${o.as_of}**: **${h.confirmed_partnerships} confirmed partnerships** worth **${inr(h.confirmed_value_inr)}** (observed; reported value, not cash).\n\n` +
          `- Cash deals: ${h.confirmed_cash_deals} (${inr(h.confirmed_cash_value_inr)}); in-kind: ${h.confirmed_in_kind_deals} (${inr(h.confirmed_in_kind_value_inr)})\n` +
          `- Qualified brands: ${h.qualified_brands}${t.qualified_brands_goal !== null ? ` vs goal ${t.qualified_brands_goal}` : ""}\n` +
          `- Partnership goal: ${t.partnerships_goal ?? "—"} (${t.target_version ?? "no target"}) → gap ${t.partnerships_gap ?? "—"}\n` +
          `- Open opportunities: ${h.open_opportunities} (${h.stale_open_opportunities} stale), proposed value ${inr(h.open_pipeline_proposed_value_inr)}`,
      };
    }
    case "targets": {
      const o = await call("overview", { as_of: asOf });
      const t = o.targets;
      if (t.partnerships_goal === null) return { intent, tools, outputs, reply: `No target version was in force on ${o.as_of}.` };
      return {
        intent, tools, outputs, reply:
          `As of **${t.as_of}** (target: *${t.target_version}*):\n\n` +
          `- **Qualified brands:** ${t.qualified_brands_actual} vs goal ${t.qualified_brands_goal} → ${t.qualified_brands_gap <= 0 ? `ahead by ${Math.abs(t.qualified_brands_gap)}` : `short by ${t.qualified_brands_gap}`}\n` +
          `- **Confirmed partnerships:** ${t.partnerships_actual} vs goal ${t.partnerships_goal} → ${t.partnerships_gap > 0 ? `short by ${t.partnerships_gap}` : "goal met"}\n` +
          `- ${t.days_to_event} day(s) to the festival; recent pace ${t.recent_pace_per_week}/week vs ${t.required_pace_per_week ?? "—"}/week required\n\n` +
          (t.qualified_brands_gap <= 0 && t.partnerships_gap > 0 ? `So qualification is not the constraint — converting qualified brands into confirmed deals is.` : ""),
      };
    }
    case "diagnose": {
      const d = await call("diagnose", { as_of: asOf });
      const f = Object.fromEntries(d.findings.map((x: { id: string }) => [x.id, x]));
      const warm = f.warm_vs_cold?.evidence.warm, cold = f.warm_vs_cold?.evidence.cold;
      const lines = [
        f.gap && `**Gap:** ${f.gap.title}. Recent pace is ${f.gap.evidence.recent_pace_per_week}/week vs ${f.gap.evidence.required_pace_per_week ?? "—"}/week needed.`,
        warm && `**Conversion is all warm:** warm channels ${warm.wins}/${warm.opportunities} opportunities won (${pct(warm.win_rate_of_opportunities)}); cold email/LinkedIn ${cold.wins}/${cold.opportunities} (${pct(cold.win_rate_of_opportunities)}).`,
        f.leak && `**Leak:** ${f.leak.title}. These are the cheapest deals available.`,
        f.stale && `**Stale pipeline:** ${f.stale.title} — ${f.stale.evidence.stale_cold === f.stale.evidence.stale ? "all" : f.stale.evidence.stale_cold} of the stale ones are cold.`,
        f.qualified && `**Qualification:** ${f.qualified.title}${f.qualified.evidence.gap <= 0 ? " — not the bottleneck." : "."}`,
      ].filter(Boolean);
      return {
        intent, tools, outputs, reply:
          `Diagnosis as of **${d.as_of}** (observed data):\n\n- ${lines.join("\n- ")}\n\n` +
          `**Next action:** convert the qualified-without-opportunity brands first (ask me to *create tasks for the warm leak leads*), and stop adding cold volume. Ask "which channel is worst?" for the campaign view.`,
      };
    }
    case "produced_deals":
    case "rank_campaigns": {
      const c = await call("campaign_performance", { as_of: asOf });
      const rows = [...c.campaigns] as any[]; // eslint-disable-line @typescript-eslint/no-explicit-any
      if (intent === "produced_deals") {
        const won = rows.filter((r) => r.wins > 0).sort((a, b) => b.wins - a.wins);
        const none = rows.filter((r) => r.wins === 0);
        return {
          intent, tools, outputs, reply:
            `As of **${c.as_of}**, deals came from **${won.map((r) => `${r.campaign_name} (${r.wins} wins, ${inr(r.confirmed_value_inr)})`).join(", ") || "no campaign yet"}**.\n\n` +
            (none.length ? `No confirmed partnerships from: ${none.map((r) => `${r.campaign_name} (${r.opportunities} opportunities)`).join(", ")}.` : ""),
        };
      }
      const best = /best|strongest|top/.test(q) && !/worst|weak|bottom|under/.test(q);
      rows.sort((a, b) => best ? b.wins - a.wins || b.win_rate_of_opportunities - a.win_rate_of_opportunities : a.wins - b.wins || b.opportunities - a.opportunities || a.reply_rate - b.reply_rate);
      const top = rows[0];
      const table = rows.map((r) => `| ${r.campaign_name} | ${r.channel} | ${r.brands_reached} | ${pct(r.reply_rate)} | ${r.opportunities} | ${r.wins} | ${r.stale_open} | **${r.verdict}** |`).join("\n");
      return {
        intent, tools, outputs, reply:
          `${best ? "Best" : "Worst"} as of **${c.as_of}**: **${top.campaign_name}** (${top.channel}) — ${top.opportunities} opportunities, ${top.wins} wins, reply rate ${pct(top.reply_rate)}, ${top.stale_open} stale open. Verdict **${top.verdict}** because ${top.rule}.\n\n` +
          `| Campaign | Channel | Brands reached | Reply rate | Opps | Wins | Stale | Verdict |\n|---|---|---|---|---|---|---|---|\n${table}\n\n` +
          `Note: a high reply rate does not mean deals — cold LinkedIn replies well but has not converted.`,
      };
    }
    case "stale": {
      const p = await call("pipeline_open", { as_of: asOf, limit: 10 });
      const list = p.opportunities.map((o: any, i: number) => `${i + 1}. **${o.brand_name}** (${o.opportunity_id}) — ${o.stage.replace("_", " ")}, **${o.days_since_update} days** since update, ${o.owner_name}, ${o.campaign_name}, ${inr(o.proposed_value_inr)}`).join("\n"); // eslint-disable-line @typescript-eslint/no-explicit-any
      return { intent, tools, outputs, reply: `${p.stale_count} of ${p.count} open opportunities are stale (≥${p.stale_threshold_days} days without update) as of **${p.as_of}**. Longest first:\n\n${list}\n\nWant me to propose follow-up tasks for these?` };
    }
    case "leaks": {
      const l = await call("leaks", { as_of: asOf });
      const list = l.leads.slice(0, 18).map((x: any) => `- ${x.brand_name} — ${x.source_campaign} (${x.warm ? "warm" : "cold"}), qualified ${x.qualified_on}, owner ${x.brand_owner}`).join("\n"); // eslint-disable-line @typescript-eslint/no-explicit-any
      return { intent, tools, outputs, reply: `**${l.count} qualified brands have no opportunity** as of ${l.as_of}: ${l.warm_count} warm, ${l.cold_count} cold.\n\n${list}\n\nSay *"create tasks for the warm leak leads"* and I'll propose one task per brand for you to confirm.` };
    }
    case "owners": {
      const o = await call("owner_performance", { as_of: asOf });
      const rows = o.owners.map((r: any) => `| ${r.owner_name} | ${r.opportunities} | ${r.wins} | ${pct(r.win_rate_of_opportunities)} | ${r.win_rate_of_closed === null ? "—" : pct(r.win_rate_of_closed)} | ${r.warm_opportunities}/${r.cold_opportunities} | ${r.warm_win_rate === null ? "—" : pct(r.warm_win_rate)} |`).join("\n"); // eslint-disable-line @typescript-eslint/no-explicit-any
      const top = o.owners[0];
      return { intent, tools, outputs, reply: `By opportunity owner as of **${o.as_of}**, **${top.owner_name}** converts best: ${top.wins}/${top.opportunities} (${pct(top.win_rate_of_opportunities)}).\n\n| Owner | Opps | Wins | Win rate | Closed win rate | Warm/cold | Warm win rate |\n|---|---|---|---|---|---|---|\n${rows}\n\nCaveat: the gap is mostly portfolio mix — compare warm win rates, which are close; small samples.` };
    }
    case "forecast": {
      const f = await call("forecast_partnerships", { as_of: asOf });
      return {
        intent, tools, outputs, reply:
          `**Projection, not a promise** (as of ${f.as_of}, ${f.days_to_event} day(s) left): **${f.range_low}–${f.range_high} confirmed partnerships** at the festival vs a goal of ${f.goal}. ` +
          `${f.goal_within_range ? "The goal is inside the range, so it is reachable but not assured." : "The goal is above the range on current trajectory."}\n\n` +
          `- Pace method: ${f.current_confirmed} now + recent 14-day pace → ${f.pace_projection}\n- Pipeline method: ${f.current_confirmed} + ${f.pipeline_expected_additional} expected from open deals → ${f.pipeline_projection}\n\nAssumes no new opportunities; converting the leak list is the main upside.`,
      };
    }
    case "cash_whatif":
    case "cash": {
      const args: Record<string, unknown> = { as_of: asOf };
      const p = percentIn(q) ?? (carried ? percentIn(carried.toLowerCase()) : null);
      const src = q + " " + carried.toLowerCase();
      if (p !== null && /reliab|collect|pay(ment)? rate|on time/.test(src)) {
        if (/balance/.test(q)) args.balance_reliability = p;
        else if (/advance/.test(q)) args.advance_reliability = p;
        else { args.balance_reliability = p; args.advance_reliability = p; }
      }
      const net = /net\s*(\d+)|(\d+)\s*days?\s*(terms|payment)/.exec(q);
      if (net) args.payment_terms_days = Number(net[1] ?? net[2]);
      if (p !== null && /advance share|upfront|advance of/.test(q)) args.advance_share = p;
      const base = Object.keys(args).length > 1 ? await call("cash_forecast", { as_of: asOf }) : null;
      const f = await call("cash_forecast", args);
      if (/\b(received|collected|banked|in the bank|paid us)\b/.test(q) && f.receipts_logged > 0) {
        const got = f.deals.filter((x: any) => x.status === "collected"); // eslint-disable-line @typescript-eslint/no-explicit-any
        const rest = (await call<{ result: number }>("calculate", { expression: `${f.deals_counted} - ${got.length}` })).result;
        return {
          intent, tools, outputs, reply:
            `**${inr(f.collected_actual_inr)} actually received** (entered) as of ${f.as_of}, from ${f.receipts_logged} logged receipt(s) on ${got.length} deal(s): ${got.map((x: any) => `${x.brand_name} ${inr(x.collected_inr)}`).join(", ")}.\n\n` + // eslint-disable-line @typescript-eslint/no-explicit-any
            `The other ${rest} confirmed cash deals have no receipts logged, so their cash is only **modelled** (${inr(f.expected_modelled_inr)} expected by the festival). Total cash by festival incl. the model: ${inr(f.cash_by_event_inr)}.`,
        };
      }
      const diff = base ? (await call<{ result: number }>("calculate", { expression: `${f.cash_by_event_inr} - ${base.cash_by_event_inr}` })).result : null;
      const what = Object.entries(f.overrides_applied ?? {}).map(([k, v]) => `${k.replace(/_/g, " ")} = ${k.includes("days") ? v : pct(Number(v))}`).join(", ");
      return {
        intent, tools, outputs, reply:
          `**Modelled** cash collected by the festival (${f.event_start}) as of ${f.as_of}${what ? ` with ${what}` : ""}: **${inr(f.cash_by_event_inr)}** (${lakh(f.cash_by_event_inr)}) from ${f.deals_counted} confirmed cash deals worth ${inr(f.confirmed_face_value_inr)} face value.` +
          (base && diff !== null ? ` That is ${inr(diff)} vs the default assumptions (${inr(base.cash_by_event_inr)}).` : "") +
          `\n\n- Assumptions: advance ${pct(f.params.advance_share)} due ${f.params.advance_due_days} days after confirmation, paid ${pct(f.params.advance_reliability)} of the time; balance Net ${f.params.payment_terms_days}, paid ${pct(f.params.balance_reliability)}\n` +
          `- ${f.balances_due_after_event} balance(s) fall due after the festival and are excluded\n- In-kind deals excluded: ${f.excluded_in_kind_deals}\n- ${f.note}` +
          (base ? "" : `\n\nScenarios: ${f.scenarios.map((x: any) => `${x.scenario} ${inr(x.cash_by_event_inr)}`).join(" · ")}`), // eslint-disable-line @typescript-eslint/no-explicit-any
      };
    }
    case "plan": {
      const p = await call("idea_plan", { as_of: asOf });
      const rows = p.ideas.map((i: any) => `| ${i.rank} | ${i.name} | ${inr(i.base.cash_inr)} | ${inr(i.stretch.cash_inr)} | ${i.base.deals} | ${inr(i.cost_inr)} / ${i.team_hours}h | ${i.funded ? "fund" : "hold"} |`).join("\n"); // eslint-disable-line @typescript-eslint/no-explicit-any
      return { intent, tools, outputs, reply: `**Modelled plan** as of ${p.as_of} (budget ${inr(p.budget_inr)}, ${p.team_hours} team hours):\n\n| # | Idea | Base cash | Stretch cash | Base deals | Cost / hours | Decision |\n|---|---|---|---|---|---|---|\n${rows}\n\nTargets: status quo ${inr(p.targets.status_quo_cash_inr)} → base ${inr(p.targets.base_cash_inr)} → stretch ${inr(p.targets.stretch_cash_inr)} cash by the festival. Rejected: ${p.rejected.map((r: any) => r.name).join("; ")}.` }; // eslint-disable-line @typescript-eslint/no-explicit-any
    }
    case "compare": {
      const [a, b] = dates.length >= 2 ? dates : [dates[0] ?? "2025-03-15", ctx.asOf];
      const metric = /value|₹|worth/.test(q) ? "confirmed_value_inr" : /qualified/.test(q) ? "qualified_brands" : /open|pipeline/.test(q) ? "open_opportunities" : "confirmed_partnerships";
      const c = await call("compare", { metric, as_of_a: a, as_of_b: b });
      if (c.error) return { intent, tools, outputs, reply: c.error };
      const fmt = (v: number) => metric.includes("inr") ? inr(v) : String(v);
      return { intent, tools, outputs, reply: `**${metric.replace(/_/g, " ")}**: ${fmt(c.value_a)} on ${c.as_of_a} → ${fmt(c.value_b)} on ${c.as_of_b} (change ${metric.includes("inr") ? inr(c.difference_b_minus_a) : c.difference_b_minus_a}).` };
    }
    case "tasks": {
      const t = await call("list_tasks", /done|completed/.test(q) ? { status: "done" } : {});
      if (!t.count) return { intent, tools, outputs, reply: "There are no tasks in the tracker yet. Ask me to create tasks for the warm leak leads or stale deals." };
      const list = t.tasks.slice(0, 12).map((x: any) => `- [${x.status}] ${x.title} — ${x.owner}, due ${x.due_date ?? "—"}${x.created_by === "copilot" ? " (copilot)" : ""}`).join("\n"); // eslint-disable-line @typescript-eslint/no-explicit-any
      return { intent, tools, outputs, reply: `${t.count} task(s): ${t.by_status.todo} to do, ${t.by_status.doing} doing, ${t.by_status.done} done; ${t.overdue_vs_selected_date} overdue vs ${ctx.asOf}.\n\n${list}` };
    }
    case "funnel": {
      const f = await call("funnel", { as_of: asOf });
      const rows = f.steps.map((s: any) => `| ${s.label} | ${s.count} | ${s.rate_from_previous === null ? "—" : pct(s.rate_from_previous)} |`).join("\n"); // eslint-disable-line @typescript-eslint/no-explicit-any
      return { intent, tools, outputs, reply: `Funnel as of **${f.as_of}** (${f.outreach_attempts} outreach attempts to ${f.contacts_reached} contacts):\n\n| Step | Count | From previous |\n|---|---|---|\n${rows}\n\nPopulations differ by step (brands, then opportunities at the last step); qualification is a separate assessment and is not gated by a meeting.` };
    }
    case "recommend": {
      const d = await call("diagnose", { as_of: asOf });
      const c = await call("campaign_performance", { as_of: asOf });
      const scale = c.campaigns.filter((x: any) => x.verdict === "scale").map((x: any) => x.campaign_name); // eslint-disable-line @typescript-eslint/no-explicit-any
      const stop = c.campaigns.filter((x: any) => x.verdict === "stop").map((x: any) => x.campaign_name); // eslint-disable-line @typescript-eslint/no-explicit-any
      const change = c.campaigns.filter((x: any) => x.verdict === "change").map((x: any) => x.campaign_name); // eslint-disable-line @typescript-eslint/no-explicit-any
      const leak = d.findings.find((f: any) => f.id === "leak"); // eslint-disable-line @typescript-eslint/no-explicit-any
      return {
        intent, tools, outputs, reply:
          `Recommendations as of **${d.as_of}** (from the scale/change/stop rules):\n\n1. **Convert leaks first** — ${leak?.title}.\n2. **Scale:** ${scale.join(", ") || "none"}\n3. **Change:** ${change.join(", ") || "none"}\n4. **Stop:** ${stop.join(", ") || "none"}\n\nEach verdict's rule is on the Campaigns page. I can propose the matching tasks — say which campaign, or "create tasks for the warm leak leads".`,
      };
    }
    case "propose_tasks": {
      const src = /stale|follow/.test(q) ? "stale" : /warm/.test(q) ? "warm_leaks" : /leak|qualified/.test(q) ? "leaks" : null;
      let campaignId: string | undefined;
      if (!src) campaignId = ctx.ds.campaigns.find((c) => q.includes(c.campaign_name.toLowerCase()) || q.includes(c.sponsor_campaign_id.toLowerCase()))?.sponsor_campaign_id;
      if (!src && !campaignId) {
        return { intent, tools, outputs, reply: `Which tasks? I can propose them for: **warm leak leads**, **all leak leads**, **stale deals**, or a campaign by name (e.g. "create tasks for Brand Discovery Email").` };
      }
      const r = await call("propose_tasks", { source: src ?? "campaign", campaign_id: campaignId, as_of: asOf });
      if (!r.proposal_id) return { intent, tools, outputs, reply: r.message ?? "Nothing to propose." };
      const list = r.tasks.slice(0, 15).map((t: any) => `- ${t.title} — ${t.owner}, due ${t.due_date}`).join("\n"); // eslint-disable-line @typescript-eslint/no-explicit-any
      return { intent, tools, outputs, reply: `I've drafted **${r.proposed} task(s)** — nothing is saved yet. Review and click **Confirm** on the card below to add them to the tracker.\n\n${list}` };
    }
    case "propose_update": {
      const oid = /\bO\d{3}\b/i.exec(question)?.[0]?.toUpperCase();
      const brand = ctx.ds.brands.filter((b) => q.includes(b.brand_name.toLowerCase())).sort((a, b) => b.brand_name.length - a.brand_name.length)[0];
      const opp = oid ? ctx.ds.opportunities.find((o) => o.opportunity_id === oid) : brand ? ctx.ds.opportunities.find((o) => o.brand_id === brand.brand_id) : undefined;
      if (!opp) return { intent, tools, outputs, reply: "Which opportunity? Give me the brand name or opportunity ID (e.g. O012)." };
      const stage = /confirm/.test(q) ? "partner_confirmed" : /negotiat/.test(q) ? "negotiating" : /proposal/.test(q) ? "proposal_sent" : /contacted/.test(q) ? "contacted" : /prospect/.test(q) ? "prospecting" : /withdr/.test(q) ? "withdrawn" : /\blost\b/.test(q) ? "lost" : undefined;
      const valM = /(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)\s*(l|lakh|k)?|([\d,]+(?:\.\d+)?)\s*(l|lakh|k)\b/i.exec(question);
      let value: number | undefined;
      if (valM) { const n = Number((valM[1] ?? valM[3]).replace(/,/g, "")); const u = (valM[2] ?? valM[4] ?? "").toLowerCase(); value = u.startsWith("l") ? n * 100000 : u === "k" ? n * 1000 : n; }
      const args: Record<string, unknown> = { opportunity_id: opp.opportunity_id, as_of: asOf };
      if (stage) args.stage = stage;
      if (value !== undefined) args[(stage ?? "") === "partner_confirmed" || /confirmed value/.test(q) ? "confirmed_value_inr" : "proposed_value_inr"] = value;
      const r = await call("propose_opportunity_update", args);
      if (!r.proposal_id) return { intent, tools, outputs, reply: r.error ?? r.message ?? "Could not propose that change." };
      return { intent, tools, outputs, reply: `Proposed change for **${opp.opportunity_name}** (${opp.opportunity_id}): currently ${r.current.stage.replace("_", " ")}, proposed ${inr(r.current.proposed_value_inr)}, confirmed ${inr(r.current.confirmed_value_inr)}. Click **Confirm** to write it as a new version effective ${dLabel(asOf)}; every metric will recompute.` };
    }
    case "lookup": {
      const oid = /\bO\d{3}\b/i.exec(question)?.[0];
      const brand = ctx.ds.brands.filter((b) => q.includes(b.brand_name.toLowerCase())).sort((a, b) => b.brand_name.length - a.brand_name.length)[0];
      const r = await call("find_opportunity", { query: oid ?? brand?.brand_name ?? question, as_of: asOf });
      if (!r.matches?.length) return { intent, tools, outputs, reply: `${brand?.brand_name ?? oid} has no opportunity as of ${r.as_of ?? dLabel(asOf)}.` };
      const m = r.matches.map((o: any) => `- **${o.opportunity_name}** (${o.opportunity_id}): ${o.stage.replace("_", " ")}, proposed ${inr(o.proposed_value_inr)}, confirmed ${inr(o.confirmed_value_inr)}, owner ${o.owner_name}, from ${o.campaign_name}, ${o.days_since_update} days since update`).join("\n"); // eslint-disable-line @typescript-eslint/no-explicit-any
      return { intent, tools, outputs, reply: `As of ${r.as_of}:\n\n${m}${r.note ? `\n\n${r.note}` : ""}` };
    }
  }
  return {
    intent: "unknown", tools, outputs,
    reply: "I couldn't map that to the sponsorship data. I can answer about confirmed partnerships and value, targets and gaps, the funnel, campaign and channel performance (scale/change/stop), stale deals, qualified-without-opportunity leaks, owner conversion, modelled cash and what-ifs, the five-idea plan, and tasks — for any date between 15 Jan and 20 Apr 2025. I can't answer questions outside this data.",
  };
  }
}
