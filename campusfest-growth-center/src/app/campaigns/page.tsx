import { pageCtx, type SP } from "@/lib/page";
import { campaignPerformance } from "@/lib/metrics";
import { ideaPlan } from "@/lib/allocate";
import { inr, lakh, pct } from "@/lib/format";
import { Card, Verdict, Th, Td, Tag, Warning, Bar } from "@/components/ui";
import { ActionButton, CostEditor } from "@/components/Actions";

export const dynamic = "force-dynamic";

export default async function Campaigns({ searchParams }: { searchParams: SP }) {
  const { asOf, s, warning, readOnly } = await pageCtx(searchParams);
  const camps = campaignPerformance(s);
  const plan = ideaPlan(s);
  const maxValue = Math.max(1, ...camps.map((c) => c.confirmed_value_inr));

  return (
    <div className="space-y-5">
      {warning && <Warning>{warning}</Warning>}
      <h1 className="text-xl font-semibold">Campaigns · as of {asOf}</h1>

      <Card title="Campaign performance" subtitle="Interactions attributed by campaign on the touch; qualification by latest version's source; opportunities by originating campaign. Reply ≠ qualification ≠ partnership." right={<Tag kind="observed" />}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px]">
            <thead><tr>
              <Th>Campaign</Th><Th>Owner</Th><Th right hint="Distinct brands with a root touch">Reached</Th><Th right hint="Brands replied / brands reached">Reply rate</Th><Th right>Meetings</Th>
              <Th right>Qualified</Th><Th right hint="Qualified brands from this campaign with no opportunity">Leaks</Th><Th right>Opps</Th><Th right>Open (stale)</Th><Th right>Wins</Th>
              <Th right hint="Wins / closed opportunities">Closed win %</Th><Th right>Confirmed value</Th><Th right hint="Entered by the team; enables cost per win">Cost ₹</Th><Th right>Cost/win</Th><Th>Verdict</Th><Th>Action</Th>
            </tr></thead>
            <tbody>{camps.map((c) => (
              <tr key={c.sponsor_campaign_id} className="align-top">
                <Td><div className="font-medium">{c.campaign_name}</div><div className="text-xs text-muted">{c.sponsor_campaign_id} · {c.channel} · {c.segment}</div></Td>
                <Td className="text-muted">{c.owner_name}</Td>
                <Td right>{c.brands_reached}</Td><Td right>{pct(c.reply_rate)}</Td><Td right>{c.meetings_held_brands}</Td>
                <Td right>{c.qualified_brands}</Td><Td right className={c.qualified_without_opportunity ? "font-semibold text-amber-700" : ""}>{c.qualified_without_opportunity}</Td>
                <Td right>{c.opportunities}</Td><Td right>{c.open_opportunities} ({c.stale_open})</Td><Td right className="font-semibold">{c.wins}</Td>
                <Td right>{c.win_rate_of_closed === null ? "—" : pct(c.win_rate_of_closed)}</Td>
                <Td right><div>{inr(c.confirmed_value_inr)}</div><Bar value={c.confirmed_value_inr} max={maxValue} tone="good" /></Td>
                <Td right><CostEditor id={c.sponsor_campaign_id} value={c.planned_cost_inr} readOnly={readOnly} /></Td>
                <Td right>{c.cost_per_win_inr === null ? <span className="text-xs text-muted">{c.planned_cost_inr ? "no wins" : "needs cost"}</span> : inr(c.cost_per_win_inr)}</Td>
                <Td><Verdict v={c.verdict} rule={c.rule} /><div className="mt-1 max-w-48 text-[11px] text-muted">{c.rule}</div></Td>
                <Td><ActionButton small kind="campaign" campaignId={c.sponsor_campaign_id} asOf={asOf} disabled={readOnly || c.verdict === "insufficient_evidence"} label="Create tasks" /></Td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </Card>

      <Card title="Where to place our bets — five ideas, ranked" subtitle={`Score = base cash × confidence ÷ (cost/budget + hours/team hours). Funded greedily within ${inr(plan.budget_inr)} and ${plan.team_hours} hours (used ${inr(plan.budget_used_inr)}, ${plan.hours_used}h).`} right={<Tag kind="modelled" />}>
        <div className="mb-3 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
          <div><div className="text-xs text-muted">Status quo cash</div><div className="num font-semibold">{lakh(plan.targets.status_quo_cash_inr, 2)}</div></div>
          <div><div className="text-xs text-muted">Base target</div><div className="num font-semibold">{lakh(plan.targets.base_cash_inr, 2)} · {plan.targets.base_partnerships} deals</div></div>
          <div><div className="text-xs text-muted">Stretch target</div><div className="num font-semibold">{lakh(plan.targets.stretch_cash_inr, 2)} · {plan.targets.stretch_partnerships} deals</div></div>
          <div className="text-xs text-muted">Drivers (live): warm win rate {pct(plan.drivers.warm_win_rate)}, avg warm cash deal {inr(plan.drivers.avg_warm_cash_deal_inr)}, median warm cycle {plan.drivers.median_warm_cycle_days} days, new-deal cash rate {pct(plan.new_deal_cash_rate_current_terms)} → {pct(plan.new_deal_cash_rate_advance_first)} with advance-first.</div>
        </div>
        <table className="w-full">
          <thead><tr><Th>#</Th><Th>Idea</Th><Th right>Base cash</Th><Th right>Stretch cash</Th><Th right>Base deals</Th><Th right>Confidence</Th><Th right>Cost / hours</Th><Th right>Score</Th><Th>Decision</Th><Th>KPIs</Th></tr></thead>
          <tbody>{plan.ideas.map((i) => (
            <tr key={i.id} className="align-top">
              <Td>{i.rank}</Td>
              <Td><div className="font-medium">{i.id} · {i.name}</div><div className="max-w-md text-xs text-muted">{i.concept}</div></Td>
              <Td right>{inr(i.base.cash_inr)}</Td><Td right>{inr(i.stretch.cash_inr)}</Td><Td right>{i.base.deals}</Td><Td right>{pct(i.confidence)}</Td>
              <Td right>{inr(i.cost_inr)} / {i.team_hours}h</Td><Td right>{i.score.toLocaleString("en-IN")}</Td>
              <Td>{i.funded ? <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-semibold text-emerald-800">fund</span> : <span className="text-xs text-muted">{i.reason}</span>}</Td>
              <Td className="text-xs text-muted">{i.kpis.join(" · ")}</Td>
            </tr>
          ))}</tbody>
        </table>
        <div className="mt-3 text-sm"><b>Rejected:</b> {plan.rejected.map((r) => <span key={r.name} className="mr-3">{r.name} <span className="text-muted">— {r.reason}</span></span>)}</div>
      </Card>
    </div>
  );
}
