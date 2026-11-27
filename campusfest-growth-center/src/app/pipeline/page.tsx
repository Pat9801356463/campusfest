import { pageCtx, type SP } from "@/lib/page";
import { leaks } from "@/lib/metrics";
import { inr } from "@/lib/format";
import { Card, Th, Td, Tag, Warning } from "@/components/ui";
import { ActionButton, OppEditor } from "@/components/Actions";
import { STAGES } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Pipeline({ searchParams }: { searchParams: SP }) {
  const { asOf, s, warning, readOnly } = await pageCtx(searchParams);
  const lk = leaks(s);
  const byStage = Object.fromEntries(STAGES.map((st) => [st, s.opps.filter((o) => o.stage === st).sort((a, b) => b.days_since_update - a.days_since_update)]));
  const staleDays = s.ds.assumptions.stale_days ?? 14;

  return (
    <div className="space-y-5">
      {warning && <Warning>{warning}</Warning>}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Pipeline · as of {asOf}</h1>
          <p className="text-sm text-muted">Latest full-state version per opportunity. Red = no update for {staleDays}+ days. Edits append a new version (history is never overwritten) and every metric recomputes.</p>
        </div>
        <ActionButton kind="stale" asOf={asOf} disabled={readOnly} label="Create follow-ups for stale deals" />
      </div>

      <div className="grid gap-3 overflow-x-auto md:grid-cols-4 xl:grid-cols-7">
        {STAGES.map((st) => (
          <div key={st} className="min-w-44 rounded-xl border border-line bg-white">
            <div className="flex items-center justify-between border-b border-line px-3 py-2 text-xs font-semibold capitalize">
              <span>{st.replace("_", " ")}</span>
              <span className="num rounded bg-slate-100 px-1.5">{byStage[st].length}</span>
            </div>
            <div className="max-h-[560px] space-y-2 overflow-y-auto p-2">
              {byStage[st].map((o) => (
                <div key={o.opportunity_id} className={`rounded-lg border p-2 text-xs ${o.stale ? "border-rose-300 bg-rose-50" : "border-line bg-slate-50/50"}`}>
                  <div className="flex justify-between gap-1"><span className="font-semibold">{o.brand_name}</span><span className="text-muted">{o.opportunity_id}</span></div>
                  <div className="text-muted">{o.campaign_name} · <span className={o.segment === "warm" ? "text-emerald-700" : ""}>{o.segment}</span></div>
                  <div className="num mt-0.5">{st === "partner_confirmed" ? inr(o.confirmed_value_inr) : inr(o.proposed_value_inr)} · {o.support_type}</div>
                  <div className={o.stale ? "font-semibold text-rose-700" : "text-muted"}>{o.owner_name} · {o.days_since_update}d since update</div>
                  {o.last_source !== "observed" && <div className="mt-0.5"><Tag kind="entered" /></div>}
                  <OppEditor id={o.opportunity_id} stage={o.stage} proposed={o.proposed_value_inr} confirmed={o.confirmed_value_inr} asOf={asOf} readOnly={readOnly} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <Card title={`Leak list — ${lk.count} qualified brands with no opportunity (${lk.warm_count} warm)`} subtitle="The cheapest deals available: fit is already confirmed, but nobody has opened an opportunity."
        right={<div className="flex gap-2"><ActionButton small kind="warm_leaks" asOf={asOf} disabled={readOnly} label={`Tasks for ${lk.warm_count} warm`} /><ActionButton small kind="leaks" asOf={asOf} disabled={readOnly} label={`Tasks for all ${lk.count}`} /></div>}>
        <table className="w-full">
          <thead><tr><Th>Brand</Th><Th>Source campaign</Th><Th>Segment</Th><Th>Qualified on</Th><Th right>Days waiting</Th><Th>Brand owner</Th></tr></thead>
          <tbody>{lk.leads.map((l) => (
            <tr key={l.brand_id}><Td className="font-medium">{l.brand_name}</Td><Td>{l.source_campaign}</Td><Td>{l.warm ? <span className="text-emerald-700">warm</span> : "cold"}</Td><Td>{l.qualified_on}</Td><Td right>{l.days_since_qualified}</Td><Td>{l.brand_owner}</Td></tr>
          ))}</tbody>
        </table>
      </Card>
    </div>
  );
}
