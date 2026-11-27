/** Reconciliation report against the plan's expected values (baseline copy). */
import { getDataset } from "../src/lib/data";
import { loadBaseline } from "../src/lib/store";
import { snapshot, headline, leaks } from "../src/lib/metrics";

(async () => {
  const b = loadBaseline();
  const ds = await getDataset("baseline");
  const rows: [string, unknown, unknown][] = [
    ["Brands", b.brands.length, 180],
    ["Unique interactions after dedupe", b.interactions.length, 950],
    ["Opportunities", b.opportunities.length, 58],
    ["Opportunity history rows after dedupe", b.opportunity_history.length, 228],
  ];
  for (const [d, deals, value, q, open] of [["2025-02-15", 2, 170000, 24, 17], ["2025-03-15", 17, 1505000, 55, 30], ["2025-04-01", 23, 2090000, 60, 29], ["2025-04-11", 24, 2240000, 60, 26]] as const) {
    const h = headline(snapshot(ds, d));
    rows.push([`${d} confirmed deals / value / qualified / open`, `${h.confirmed_partnerships} / ${h.confirmed_value_inr} / ${h.qualified_brands} / ${h.open_opportunities}`, `${deals} / ${value} / ${q} / ${open}`]);
  }
  const l = leaks(snapshot(ds, "2025-04-11"));
  rows.push(["Qualified with no opportunity (warm)", `${l.count} (${l.warm_count})`, "18 (12)"]);
  let bad = 0;
  for (const [k, got, exp] of rows) { const ok = String(got) === String(exp); if (!ok) bad++; console.log(`${ok ? "✓" : "✗"} ${k}: ${got}${ok ? "" : `  (expected ${exp})`}`); }
  process.exit(bad ? 1 : 0);
})();
