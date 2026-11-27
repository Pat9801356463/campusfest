/**
 * Numeric grounding check. Every number in a reply must match a number in THIS turn's tool
 * outputs (or the user's own messages), allowing common renderings:
 *   2240000 == "22,40,000" == "22.4L" == "22.4 lakh" == "2.24 million"; 0.762 == "76%" == "76.2%".
 * Dates ("15 Mar", "2025-04-11"), IDs ("O006", "SC01") and tiny counting words (<= 10) are ignored.
 */

export interface GroundingResult { ok: boolean; checked: number; ungrounded: string[] }

function collect(v: unknown, out: number[]) {
  if (typeof v === "number" && Number.isFinite(v)) out.push(v);
  else if (typeof v === "string") {
    for (const m of v.matchAll(/(?<![A-Za-z_\d])-?\d[\d,]*(?:\.\d+)?/g)) {
      const n = Number(m[0].replace(/,/g, ""));
      if (Number.isFinite(n)) out.push(n);
    }
  } else if (Array.isArray(v)) v.forEach((x) => collect(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => collect(x, out));
}

export function allowedNumbers(sources: unknown[]): number[] {
  const raw: number[] = [];
  sources.forEach((s) => collect(s, raw));
  const set = new Set<number>();
  const add = (x: number) => set.add(Math.round(x * 1000) / 1000);
  for (const v of raw) {
    add(v); add(Math.abs(v));
    add(v * 100); // ratio -> percent
    add(Math.round(v * 100)); add(Math.round(v * 1000) / 10);
    add(v / 100000); add(Math.round(v / 10000) / 10); add(Math.round(v / 1000) / 100); // lakh
    add(v / 1000); add(Math.round(v / 1000)); add(Math.round(v / 100) / 10); // thousand
    add(v / 1e6); add(Math.round(v / 1e5) / 10); add(Math.round(v / 1e4) / 100); // million
    add(Math.round(v)); add(Math.round(v * 10) / 10); add(Math.round(v * 100) / 100);
    add(Math.floor(v)); add(Math.ceil(v));
  }
  return [...set];
}

const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";

export function extractReplyNumbers(text: string): { token: string; value: number; unit: string }[] {
  const scrubbed = text
    .replace(/\b\d{4}-\d{2}-\d{2}(?:T[\d:.+]+)?\b/g, " ")
    .replace(new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${MONTHS})\\b(?:\\s+\\d{4})?`, "gi"), " ")
    .replace(new RegExp(`\\b(?:${MONTHS})\\s+\\d{1,2}(?:st|nd|rd|th)?\\b(?:,?\\s+\\d{4})?`, "gi"), " ")
    .replace(/\b(?:19|20)\d{2}\b/g, " ")
    .replace(/\b[A-Za-z]+\d+[A-Za-z\d-]*\b/g, " ") // IDs like O006, SC01, PR-..., I3
    .replace(/\bNet\s*\d+\b/gi, " ")
    .replace(/\b\d{1,2}:\d{2}\b/g, " ");
  const out: { token: string; value: number; unit: string }[] = [];
  const re = /(?<![\w.])(-?\d[\d,]*(?:\.\d+)?)\s*(%|L\b|lakh|lakhs|lac|k\b|K\b|million|mn|cr\b|crore)?/gi;
  for (const m of scrubbed.matchAll(re)) {
    const value = Number(m[1].replace(/,/g, ""));
    if (!Number.isFinite(value)) continue;
    out.push({ token: m[0].trim(), value, unit: (m[2] ?? "").toLowerCase() });
  }
  return out;
}

export function checkGrounding(reply: string, sources: unknown[]): GroundingResult {
  const allowed = allowedNumbers(sources);
  const nums = extractReplyNumbers(reply);
  const ungrounded: string[] = [];
  for (const n of nums) {
    if (Math.abs(n.value) <= 10 && Number.isInteger(n.value) && !n.unit) continue; // counting words, "top 3"
    const v = n.value;
    const tol = (x: number) => Math.max(0.051, Math.abs(x) * 0.005);
    const hit = allowed.some((a) => Math.abs(a - v) <= tol(v));
    if (!hit) ungrounded.push(n.token);
  }
  return { ok: ungrounded.length === 0, checked: nums.length, ungrounded: [...new Set(ungrounded)] };
}
