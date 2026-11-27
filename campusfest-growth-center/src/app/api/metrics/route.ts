import { getDataset, type Source } from "@/lib/data";
import { snapshot, headline, targets, funnel, campaignPerformance, leaks, pipelineOpen, ownerPerformance, forecastPartnerships } from "@/lib/metrics";
import { cashForecast } from "@/lib/cash";
import { ideaPlan } from "@/lib/allocate";
import { handle } from "@/lib/http";
import { parseAsOf } from "@/lib/asof";

export const dynamic = "force-dynamic";
/** Read-only JSON of every metric for one date: GET /api/metrics?asOf=2025-04-11&source=baseline */
export const GET = handle(async (req: Request) => {
  const u = new URL(req.url);
  const { asOf, error } = parseAsOf(u.searchParams.get("asOf"));
  const source = (u.searchParams.get("source") === "baseline" ? "baseline" : "working") as Source;
  const s = snapshot(await getDataset(source), asOf);
  return { as_of: asOf, source, warning: error, headline: headline(s), targets: targets(s), funnel: funnel(s), campaigns: campaignPerformance(s), leaks: leaks(s), pipeline: pipelineOpen(s), owners: ownerPerformance(s), forecast: forecastPartnerships(s), cash: cashForecast(s), plan: ideaPlan(s) };
});
