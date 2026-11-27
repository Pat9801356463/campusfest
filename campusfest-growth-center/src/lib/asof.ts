/** As-of engine: every selected date means the END of that day in Asia/Kolkata. */

export const DEFAULT_AS_OF = "2025-03-15";
export const DAY_MS = 86_400_000;

export function isValidAsOf(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00+05:30`);
  return Number.isFinite(t) && istDate(t) === s;
}

export function parseAsOf(input: unknown, fallback = DEFAULT_AS_OF): { asOf: string; error?: string } {
  if (input === undefined || input === null || input === "") return { asOf: fallback };
  if (isValidAsOf(input)) return { asOf: input };
  return { asOf: fallback, error: `"${String(input)}" is not a valid date (use YYYY-MM-DD); showing ${fallback}` };
}

/** Last millisecond of the selected day in IST. */
export const cutoffMs = (asOf: string) => Date.parse(`${asOf}T23:59:59.999+05:30`);
export const ts = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);

/** YYYY-MM-DD of an instant in IST. */
export function istDate(ms: number): string {
  const d = new Date(ms + 5.5 * 3600_000);
  return d.toISOString().slice(0, 10);
}
/** ISO string with +05:30 for an instant. */
export function istIso(ms: number): string {
  const d = new Date(ms + 5.5 * 3600_000);
  return d.toISOString().slice(0, 19) + "+05:30";
}
/** Whole calendar days between two IST dates (b - a). */
export function calendarDays(aDate: string, bDate: string): number {
  return Math.round((Date.parse(`${bDate}T00:00:00Z`) - Date.parse(`${aDate}T00:00:00Z`)) / DAY_MS);
}
export const addDays = (date: string, n: number) => istDate(Date.parse(`${date}T12:00:00+05:30`) + n * DAY_MS);

/** Records with timestamp <= cutoff. */
export function upTo<T>(rows: T[], field: keyof T, cutoff: number): T[] {
  return rows.filter((r) => ts(r[field] as unknown as string) <= cutoff);
}

interface Versioned { effective_at: string; history_id: string; source?: string }
/** Stable ordering for full-state versions: time, then team-entered after observed, then id. */
export function versionOrder(a: Versioned, b: Versioned): number {
  const d = ts(a.effective_at) - ts(b.effective_at);
  if (d !== 0) return d;
  const sa = a.source && a.source !== "observed" ? 1 : 0;
  const sb = b.source && b.source !== "observed" ? 1 : 0;
  if (sa !== sb) return sa - sb;
  return a.history_id < b.history_id ? -1 : a.history_id > b.history_id ? 1 : 0;
}

/** Versions per entity up to the cutoff, oldest first. Never sums states. */
export function versionsUpTo<T extends Versioned>(rows: T[], key: keyof T, cutoff: number): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    if (ts(r.effective_at) > cutoff) continue;
    const k = String(r[key]);
    (out.get(k) ?? out.set(k, []).get(k)!).push(r);
  }
  for (const list of out.values()) list.sort(versionOrder);
  return out;
}

export function latestPer<T extends Versioned>(rows: T[], key: keyof T, cutoff: number): Map<string, T> {
  const out = new Map<string, T>();
  for (const [k, list] of versionsUpTo(rows, key, cutoff)) out.set(k, list[list.length - 1]);
  return out;
}

/** Remove exact import retries (same ID); used again defensively on read. */
export function dedupeById<T>(rows: T[], id: keyof T): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => {
    const k = String(r[id]);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
