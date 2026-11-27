import { pageCtx, type SP } from "@/lib/page";
import { cashForecast, cashScenarios } from "@/lib/cash";
import { targets, confirmed } from "@/lib/metrics";
import { getStore } from "@/lib/store";
import { inr, lakh, pct } from "@/lib/format";
import { Card, Stat, Th, Td, Tag, Warning } from "@/components/ui";
import { AssumptionEditor, PaymentForm, DeleteButton } from "@/components/Actions";
import type { Assumption } from "@/lib/types";
import { assumptionDefaults } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export default async function Cash({ searchParams }: { searchParams: SP }) {
  const { asOf, s, ds, warning, readOnly } = await pageCtx(searchParams);
  const f = cashForecast(s);
  const sc = cashScenarios(s);
  const t = targets(s);
  const rows: Assumption[] = readOnly ? (assumptionDefaults() as Assumption[]) : await (await getStore()).all<Assumption>("assumptions");
  const order = assumptionDefaults().map((a) => a.key);
  rows.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  const deals = confirmed(s).map((o) => ({ id: o.opportunity_id, label: `${o.brand_name} (${o.opportunity_id}) ${inr(o.confirmed_value_inr)}` }));
  const brand = new Map(s.opps.map((o) => [o.opportunity_id, o.brand_name]));

  return (
    <div className="space-y-5">
      {warning && <Warning>{warning}</Warning>}
      <h1 className="text-xl font-semibold">Cash · as of {asOf}</h1>
      {f.receipts_logged === 0 && <Warning>{f.note} Log receipts below — a logged receipt replaces the model for that deal.</Warning>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Cash by festival" kind={f.receipts_logged ? "entered" : "modelled"} value={lakh(f.cash_by_event_inr, 2)} sub={`${pct(f.cash_rate_of_face_value)} of face value`} />
        <Stat label="Collected (receipts)" kind="entered" value={inr(f.collected_actual_inr)} sub={`${f.receipts_logged} receipt(s) logged`} />
        <Stat label="Confirmed cash face value" value={inr(f.confirmed_face_value_inr)} sub={`${f.deals_counted} cash deals · ${f.excluded_in_kind_deals} in-kind excluded`} />
        <Stat label="Cash goal" kind="entered" value={lakh(t.cash_goal_inr)} sub={t.cash_goal_inr ? `gap ${inr(Math.max(0, t.cash_goal_inr - f.cash_by_event_inr))} · ${t.cash_goal_source}` : ""} tone={t.cash_goal_inr && f.cash_by_event_inr < t.cash_goal_inr ? "warn" : "good"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Payment-term scenarios" subtitle="Same confirmed deals, different terms" right={<Tag kind="modelled" />}>
          <table className="w-full"><thead><tr><Th>Scenario</Th><Th right>Cash by festival</Th><Th right>Balances after festival</Th></tr></thead>
            <tbody>{sc.map((x) => <tr key={x.scenario}><Td>{x.scenario}</Td><Td right>{inr(x.cash_by_event_inr)}</Td><Td right>{x.balances_due_after_event}</Td></tr>)}</tbody></table>
          <p className="mt-2 text-xs text-muted">Blended rate if every tranche falls due before the festival: {pct(f.blended_rate_if_all_due_before_event)}.</p>
        </Card>
        <Card className="lg:col-span-2" title="Assumptions (editable)" subtitle="Saved to the database; cash, plan and copilot recompute on next read. These are assumptions, not data." right={<Tag kind="entered" />}>
          <div className="grid gap-x-6 md:grid-cols-2">{rows.map((a) => <AssumptionEditor key={a.key} k={a.key} label={a.label} value={a.value} readOnly={readOnly} />)}</div>
        </Card>
      </div>

      <Card title="Cash by deal" subtitle="Advance and balance due dates under current terms; only tranches due on or before the festival count">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px]">
            <thead><tr><Th>Deal</Th><Th>Confirmed on</Th><Th right>Value</Th><Th>Advance due</Th><Th>Balance due</Th><Th right>Expected by festival</Th><Th right>Collected</Th><Th>Status</Th></tr></thead>
            <tbody>{f.deals.map((d) => (
              <tr key={d.opportunity_id}>
                <Td><span className="font-medium">{d.brand_name}</span> <span className="text-xs text-muted">{d.opportunity_id}</span></Td>
                <Td>{d.confirmed_on}</Td><Td right>{inr(d.confirmed_value_inr)}</Td>
                <Td className={d.advance_before_event ? "" : "text-rose-700"}>{d.advance_due}</Td>
                <Td className={d.balance_before_event ? "" : "text-rose-700"}>{d.balance_due}{!d.balance_before_event && " (after festival)"}</Td>
                <Td right>{inr(d.expected_inr)}</Td><Td right>{d.collected_inr ? inr(d.collected_inr) : "—"}</Td>
                <Td><Tag kind={d.status === "collected" ? "entered" : "modelled"} /></Td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </Card>

      <Card title="Payments log" subtitle="Invoices and receipts entered by the team">
        <PaymentForm deals={deals} readOnly={readOnly} />
        <table className="mt-3 w-full">
          <thead><tr><Th>Deal</Th><Th>Kind</Th><Th right>Amount</Th><Th>Invoice</Th><Th>Received</Th><Th>{""}</Th></tr></thead>
          <tbody>{ds.payments.length === 0 ? <tr><Td className="text-muted">No payments logged yet.</Td></tr> : ds.payments.map((p) => (
            <tr key={p.payment_id}><Td>{brand.get(p.opportunity_id) ?? p.opportunity_id} <span className="text-xs text-muted">{p.opportunity_id}</span></Td><Td>{p.kind}</Td><Td right>{inr(p.amount_inr)}</Td><Td>{p.invoice_date ?? "—"}</Td><Td>{p.received_at?.slice(0, 10) ?? "not yet"}</Td><Td>{!readOnly && <DeleteButton url={`/api/payments/${p.payment_id}`} />}</Td></tr>
          ))}</tbody>
        </table>
      </Card>
    </div>
  );
}
