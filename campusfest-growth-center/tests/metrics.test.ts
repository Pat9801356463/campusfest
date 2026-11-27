import { describe, it, expect } from "vitest";
import { getDataset } from "@/lib/data";
import {
  snapshot, headline, leaks, campaignPerformance, targets, funnel, ownerPerformance, forecastPartnerships, pipelineOpen,
} from "@/lib/metrics";
import { cutoffMs, istDate, parseAsOf } from "@/lib/asof";
import { loadBaseline } from "@/lib/store";

const ds = await getDataset("baseline");

describe("data foundation (reconciliation)", () => {
  const b = loadBaseline();
  it("loads cleaned counts", () => {
    expect(b.brands.length).toBe(180);
    expect(b.interactions.length).toBe(950); // 953 source rows less 3 import retries
    expect(b.opportunities.length).toBe(58);
    expect(b.opportunity_history.length).toBe(228); // 230 less 2 retries
    expect(b.qualification_history.length).toBe(433); // 434 less 1 retry
  });
});

describe("as-of regression table", () => {
  const cases: [string, number, number, number, number][] = [
    ["2025-02-15", 2, 170000, 24, 17],
    ["2025-03-15", 17, 1505000, 55, 30],
    ["2025-04-01", 23, 2090000, 60, 29],
    ["2025-04-11", 24, 2240000, 60, 26],
  ];
  for (const [d, deals, value, qualified, open] of cases) {
    it(d, () => {
      const h = headline(snapshot(ds, d));
      expect(h.confirmed_partnerships).toBe(deals);
      expect(h.confirmed_value_inr).toBe(value);
      expect(h.qualified_brands).toBe(qualified);
      expect(h.open_opportunities).toBe(open);
    });
  }
});

describe("extra assertions", () => {
  const s = snapshot(ds, "2025-04-11");
  it("cash vs in-kind split", () => {
    const h = headline(s);
    expect([h.confirmed_cash_deals, h.confirmed_cash_value_inr]).toEqual([20, 2000000]);
    expect([h.confirmed_in_kind_deals, h.confirmed_in_kind_value_inr]).toEqual([4, 240000]);
  });
  it("18 qualified brands with no opportunity, 12 warm", () => {
    const l = leaks(s);
    expect(l.count).toBe(18);
    expect(l.warm_count).toBe(12);
    expect(l.leads.filter((x) => ["SC04", "SC05"].includes(x.sponsor_campaign_id)).length).toBe(12);
  });
  it("O006 is withdrawn, not confirmed", () => {
    expect(s.opps.find((o) => o.opportunity_id === "O006")?.stage).toBe("withdrawn");
  });
  it("two interactions on/after event start are excluded from pre-festival metrics", () => {
    const late = snapshot(ds, "2025-04-20");
    expect(late.excludedPostEventInteractions).toBe(2);
    expect(snapshot(ds, "2025-04-20", { preFestival: false }).excludedPostEventInteractions).toBe(0);
  });
  it("only warm campaigns produced deals", () => {
    const winners = campaignPerformance(s).filter((c) => c.wins > 0).map((c) => c.sponsor_campaign_id).sort();
    expect(winners).toEqual(["SC02", "SC04", "SC05"]);
  });
  it("qualified vs partnership gap on 11 Apr", () => {
    const t = targets(s);
    expect([t.qualified_brands_actual, t.qualified_brands_goal]).toEqual([60, 55]);
    expect([t.partnerships_actual, t.partnerships_goal]).toEqual([24, 28]);
  });
  it("target version switches on 15 Mar", () => {
    expect(targets(snapshot(ds, "2025-03-14")).partnerships_goal).toBe(20);
    expect(targets(snapshot(ds, "2025-03-15")).partnerships_goal).toBe(28);
  });
  it("15 Mar needs 11 more deals in 28 days", () => {
    const t = targets(snapshot(ds, "2025-03-15"));
    expect(t.partnerships_gap).toBe(11);
    expect(t.days_to_event).toBe(28);
  });
});

describe("no future leakage", () => {
  it("every number is monotone-safe: later records never appear earlier", () => {
    const s = snapshot(ds, "2025-02-15");
    const c = cutoffMs("2025-02-15");
    expect(s.interactions.every((i) => Date.parse(i.occurred_at) <= c)).toBe(true);
    expect(s.opps.every((o) => Date.parse(o.last_update_at) <= c)).toBe(true);
  });
  it("cutoff is end of day IST", () => {
    expect(istDate(cutoffMs("2025-03-15"))).toBe("2025-03-15");
    expect(new Date(cutoffMs("2025-03-15")).toISOString()).toBe("2025-03-15T18:29:59.999Z");
  });
  it("bad dates fall back with an error", () => {
    expect(parseAsOf("2025-02-30").error).toBeTruthy();
    expect(parseAsOf("hello").asOf).toBe("2025-03-15");
  });
});

describe("shapes", () => {
  const s = snapshot(ds, "2025-03-15");
  it("reach >= reply >= meeting (nested populations); qualification is a separate record", () => {
    const f = funnel(s).steps;
    expect(f[1].count).toBeLessThanOrEqual(f[0].count);
    expect(f[2].count).toBeLessThanOrEqual(f[1].count);
    // 55 qualified vs 53 meeting-held brands on 15 Mar: qualification is not gated on a meeting
    expect(f[3].count).toBe(55);
  });
  it("owner table covers every opportunity", () => {
    expect(ownerPerformance(s).reduce((a, o) => a + o.opportunities, 0)).toBe(s.opps.length);
  });
  it("forecast range is ordered", () => {
    const f = forecastPartnerships(s);
    expect(f.range_low).toBeLessThanOrEqual(f.range_high);
  });
  it("stale list is sorted", () => {
    const p = pipelineOpen(s).opportunities;
    for (let i = 1; i < p.length; i++) expect(p[i].days_since_update).toBeLessThanOrEqual(p[i - 1].days_since_update);
  });
});
