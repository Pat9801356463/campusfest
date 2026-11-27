import { getDataset, type Source } from "./data";
import { snapshot } from "./metrics";
import { parseAsOf } from "./asof";

export type SP = Promise<Record<string, string | string[] | undefined>>;

/** Shared server-page context: parses ?asOf=&source=, loads data, builds the snapshot. */
export async function pageCtx(searchParams: SP) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const { asOf, error } = parseAsOf(one(sp.asOf));
  const source: Source = one(sp.source) === "baseline" ? "baseline" : "working";
  const ds = await getDataset(source);
  const s = snapshot(ds, asOf);
  const hs = ds.event.history_start.slice(0, 10), he = ds.event.history_end.slice(0, 10);
  const rangeWarning = asOf < hs || asOf > he ? `${asOf} is outside the data window (${hs} to ${he}).` : undefined;
  return { asOf, source, ds, s, warning: error ?? rangeWarning, readOnly: source === "baseline" };
}
