import Link from "next/link";
import { pageCtx, type SP } from "@/lib/page";
import { headline, targets, funnel, diagnose, forecastPartnerships, campaignPerformance, segments, snapshot, confirmed } from "@/lib/metrics";
import { cashForecast } from "@/lib/cash";
import { addDays, calendarDays, ts } from "@/lib/asof";
import { inr, lakh, pct } from "@/lib/format";
import { Card, Stat, Verdict, Warning, Tag, Th, Td } from "@/components/ui";
import { FunnelChart, PaceChart, SegmentChart } from "@/components/Charts";
import { ActionButton } from "@/components/Actions";

export const dynamic = "force-dynamic";

export default async function Overview({ searchParams }: { searchParams: SP }) {
  const { asOf, ds, s, warning, readOnly, source } = await pageCtx(searchParams);
  const h = headline(s);
  const t = targets(s);
  const f = funnel(s);
  const d = diagnose(s);
  const fc = forecastPartnerships(s);
  const cash = cashForecast(s);
  const camps = campaignPerformance(s);
  const segs = segments(s);

  // pace series: one snapshot per day (computed on read, same metrics layer)
  const start = ds.event.history_start.slice(0, 10);
  const days = Math.max(0, calendarDays(start, asOf));
  const series = Array.from({ length: days + 1 }, (_, i) => {
    const day = addDays(start, i);
    const sn = snapshot(ds, day);
    const goal = ds.targets.filter((x) => ts(x.effective_at) <= sn.cutoff).sort((a, b) => ts(a.effective_at) - ts(b.effective_at)).pop();
    return { date: day, confirmed: confirmed(sn).length, goal: goal?.confirmed_partnerships_goal ?? null };
  });
  const qs = `asOf=${asOf}&source=${source}`;

  return (
    <div className="space-y-5">
      {warning && <Warning>{warning}</Warning>}
      {readOnly && <Warning>You are viewing the <b>baseline</b> (original file, read-only). Edits and tasks apply to the working copy.</Warning>}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Sponsorship overview</h1>
          <p className="text-sm text-muted">{ds.event.event_name} · festival {ds.event.event_starts_at.slice(0, 10)} · snapshot at end of {asOf} IST · target in force: <b>{t.target_version ?? "none"}</b></p>
        </div>
        <span className="text-xs text-muted">{h.excluded_post_event_interactions ? `${h.excluded_post_event_interactions} interaction(s) on/after festival start excluded` : ""}</span>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Stat label="Confirmed partnerships" value={<>{h.confirmed_partnerships}<span className="text-base text-muted"> / {t.partnerships_goal ?? "—"}</span></>} sub={t.partnerships_gap ? `${t.partnerships_gap} short of goal` : "goal met"} tone={t.partnerships_gap ? "bad" : "good"} hint="Opportunities whose latest stage is partner_confirmed" />
        <Stat label="Confirmed value" value={lakh(h.confirmed_value_inr, 2)} sub={`${inr(h.confirmed_cash_value_inr)} cash · ${inr(h.confirmed_in_kind_value_inr)} in-kind`} hint="Reported partnership value; not cash received" />
        <Stat label="Qualified brands" value={<>{h.qualified_brands}<span className="text-base text-muted"> / {t.qualified_brands_goal ?? "—"}</span></>} sub={t.qualified_brands_gap !== null && t.qualified_brands_gap <= 0 ? "at or above goal" : `${t.qualified_brands_gap} short`} tone={t.qualified_brands_gap !== null && t.qualified_brands_gap <= 0 ? "good" : "warn"} />
        <Stat label="Open pipeline" value={h.open_opportunities} sub={`${h.stale_open_opportunities} stale · ${lakh(h.open_pipeline_proposed_value_inr)} proposed`} tone={h.stale_open_opportunities > h.open_opportunities / 2 ? "warn" : undefined} />
        <Stat label="Days to festival" value={t.days_to_event} sub={`pace ${t.recent_pace_per_week}/wk vs ${t.required_pace_per_week ?? "—"}/wk needed`} tone={t.required_pace_per_week !== null && t.recent_pace_per_week < t.required_pace_per_week ? "bad" : undefined} />
        <Stat label="Cash by festival" kind={cash.receipts_logged ? "entered" : "modelled"} value={lakh(cash.cash_by_event_inr, 2)} sub={`goal ${lakh(t.cash_goal_inr)} · ${cash.receipts_logged} receipts logged`} tone={t.cash_goal_inr && cash.cash_by_event_inr < t.cash_goal_inr ? "warn" : "good"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3" title="Growth funnel" subtitle={`${f.outreach_attempts} outreach attempts · ${f.contacts_reached} contacts · ${f.brands_positive_reply} brands replied positively. Hover a bar for its definition.`} right={<Tag kind="observed" />}>
          <FunnelChart steps={f.steps} />
          <div className="mt-2 grid grid-cols-3 gap-2 text-xs text-muted md:grid-cols-6">
            {f.steps.map((st) => <div key={st.key}><div className="font-medium text-ink">{st.label}</div><div className="num">{st.count} {st.rate_from_previous !== null && <span>({pct(st.rate_from_previous)})</span>}</div></div>)}
          </div>
        </Card>
        <Card className="lg:col-span-2" title="Diagnosis" subtitle="Evidence-backed findings for this date" right={<Tag kind="observed" />}>
          <ul className="space-y-2 text-sm">
            {d.findings.map((x) => <li key={x.id} className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />{x.title}</li>)}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
            <ActionButton small kind="warm_leaks" asOf={asOf} disabled={readOnly} label="Create tasks for warm leaks" />
            <ActionButton small kind="stale" asOf={asOf} disabled={readOnly} label="Create follow-ups for stale deals" />
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3" title="Confirmed partnerships vs goal over time" subtitle="Goal line steps up when the revised plan takes effect (15 Mar)">
          <PaceChart data={series} goal={t.partnerships_goal} />
        </Card>
        <Card className="lg:col-span-2" title="Projection at festival" subtitle="Range from two methods — a projection, not a promise" right={<Tag kind="modelled" />}>
          <div className="num text-3xl font-semibold">{fc.range_low}–{fc.range_high}<span className="ml-2 text-base font-normal text-muted">vs goal {fc.goal ?? "—"}</span></div>
          <ul className="mt-2 space-y-1 text-sm text-muted">
            <li>Pace method: {fc.current_confirmed} + recent 14-day pace → <b className="text-ink">{fc.pace_projection}</b></li>
            <li>Pipeline method: {fc.current_confirmed} + {fc.pipeline_expected_additional} expected from {h.open_opportunities} open deals → <b className="text-ink">{fc.pipeline_projection}</b></li>
          </ul>
          <p className="mt-2 text-xs text-muted">{fc.method}</p>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3" title="Campaign decisions" subtitle="Scale / change / stop from contracts/thresholds.yaml — hover a badge for the rule" right={<Link href={`/campaigns?${qs}`} className="text-xs text-brand">details →</Link>}>
          <table className="w-full">
            <thead><tr><Th>Campaign</Th><Th>Channel</Th><Th right>Opps</Th><Th right>Wins</Th><Th right>Value</Th><Th>Verdict</Th></tr></thead>
            <tbody>{camps.map((c) => (
              <tr key={c.sponsor_campaign_id}><Td>{c.campaign_name}</Td><Td className="text-muted">{c.channel} · {c.segment}</Td><Td right>{c.opportunities}</Td><Td right>{c.wins}</Td><Td right>{inr(c.confirmed_value_inr)}</Td><Td><Verdict v={c.verdict} rule={c.rule} /></Td></tr>
            ))}</tbody>
          </table>
        </Card>
        <Card className="lg:col-span-2" title="Warm vs cold" subtitle={`Warm (SC02, SC04, SC05): ${segs[0].wins}/${segs[0].opportunities} won · Cold (SC01, SC03, SC06): ${segs[1].wins}/${segs[1].opportunities} won`}>
          <SegmentChart data={camps.map((c) => ({ name: c.sponsor_campaign_id, opportunities: c.opportunities, wins: c.wins }))} />
        </Card>
      </div>
    </div>
  );
}
