/**
 * Reads data/raw/Sponsor_Dataset.xlsx (never modified), cleans it and writes
 * data/seed/baseline.json. That JSON is the read-only BASELINE copy used for
 * chatbot testing; the WORKING database is initialised from it on first run and by
 * `npm run reset-demo`.
 *
 * Cleaning rules (from the dataset "Read me" sheet):
 *  - exact rows repeated with the same interaction_id / history_id are import retries -> dedupe
 *  - all timestamps are India time; we write ISO-8601 with an explicit +05:30 offset
 *  - names are labels only; IDs are kept as keys
 */
import * as XLSX from "xlsx";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "data/raw/Sponsor_Dataset.xlsx");
const OUT = path.join(ROOT, "data/seed/baseline.json");

type Raw = Record<string, unknown>;

function isoIST(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") {
    // Excel serial date: days since 1899-12-30, wall-clock IST.
    const ms = Math.round((v - 25569) * 86400000);
    const d = new Date(ms);
    const p = (n: number) => String(n).padStart(2, "0");
    return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}+05:30`;
  }
  const s = String(v).trim();
  if (/[+-]\d\d:\d\d$|Z$/.test(s)) return s;
  return s.replace(" ", "T") + "+05:30";
}
const str = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));
const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));

function sheet(wb: XLSX.WorkBook, name: string): Raw[] {
  const ws = wb.Sheets[name];
  if (!ws) throw new Error(`Missing sheet ${name}`);
  return XLSX.utils.sheet_to_json<Raw>(ws, { raw: true, defval: null });
}

function dedupe<T extends Raw>(rows: T[], id: string, label: string, report: string[]): T[] {
  const seen = new Map<string, string>();
  const out: T[] = [];
  let retries = 0;
  for (const r of rows) {
    const k = String(r[id]);
    const payload = JSON.stringify(r);
    if (seen.has(k)) {
      if (seen.get(k) !== payload) throw new Error(`${label}: id ${k} repeats with a different payload`);
      retries++;
      continue;
    }
    seen.set(k, payload);
    out.push(r);
  }
  report.push(`${label}: ${rows.length} source rows, ${retries} import retries removed, ${out.length} unique`);
  return out;
}

function main() {
  const wb = XLSX.read(fs.readFileSync(SRC), { type: "buffer" });
  const report: string[] = [];

  const ev = sheet(wb, "Event")[0];
  const event = [{
    event_name: str(ev.event_name), history_start: isoIST(ev.history_start), history_end: isoIST(ev.history_end),
    event_starts_at: isoIST(ev.event_starts_at), event_ends_at: isoIST(ev.event_ends_at),
    timezone: str(ev.timezone), currency: str(ev.currency),
  }];

  const targets = sheet(wb, "Targets").map((r) => ({
    target_version: str(r.target_version), effective_at: isoIST(r.effective_at),
    qualified_brands_goal: num(r.qualified_brands_goal), confirmed_partnerships_goal: num(r.confirmed_partnerships_goal),
    cash_goal_inr: null,
  }));

  const brands = sheet(wb, "Brands").map((r) => ({
    brand_id: str(r.brand_id), brand_name: str(r.brand_name), industry: str(r.industry),
    owner_id: str(r.owner_id), owner_name: str(r.owner_name), created_at: isoIST(r.created_at),
  }));

  const contacts = sheet(wb, "Sponsor contacts").map((r) => ({
    contact_id: str(r.contact_id), contact_name: str(r.contact_name), job_title: str(r.job_title),
    brand_id: str(r.brand_id), created_at: isoIST(r.created_at),
  }));

  const sponsor_campaigns = sheet(wb, "Sponsor campaigns").map((r) => ({
    sponsor_campaign_id: str(r.sponsor_campaign_id), campaign_name: str(r.campaign_name), channel: str(r.channel),
    objective: str(r.objective), audience: str(r.audience), owner_id: str(r.owner_id), owner_name: str(r.owner_name),
    planned_start_at: isoIST(r.planned_start_at), planned_end_at: isoIST(r.planned_end_at), created_at: isoIST(r.created_at),
    planned_cost_inr: null,
  }));

  const interactions = dedupe(sheet(wb, "Sponsor interactions"), "interaction_id", "Interactions", report).map((r) => ({
    interaction_id: str(r.interaction_id), attempt_id: str(r.attempt_id), origin_interaction_id: str(r.origin_interaction_id),
    brand_id: str(r.brand_id), contact_id: str(r.contact_id), sponsor_campaign_id: str(r.sponsor_campaign_id),
    owner_id: str(r.owner_id), channel: str(r.channel), event_type: str(r.event_type), outcome: str(r.outcome),
    summary: str(r.summary), occurred_at: isoIST(r.occurred_at),
  }));

  const qualification_history = dedupe(sheet(wb, "Brand qualification"), "history_id", "Qualification history", report).map((r) => ({
    history_id: str(r.history_id), brand_id: str(r.brand_id), qualification_status: str(r.qualification_status),
    reason: str(r.reason), sponsor_campaign_id: str(r.sponsor_campaign_id), effective_at: isoIST(r.effective_at),
  }));

  const opportunities = sheet(wb, "Partner opportunities").map((r) => ({
    opportunity_id: str(r.opportunity_id), opportunity_name: str(r.opportunity_name), brand_id: str(r.brand_id),
    primary_contact_id: str(r.primary_contact_id), sponsor_campaign_id: str(r.sponsor_campaign_id),
    support_type: str(r.support_type), created_at: isoIST(r.created_at),
  }));

  const opportunity_history = dedupe(sheet(wb, "Opportunity history"), "history_id", "Opportunity history", report).map((r) => ({
    history_id: str(r.history_id), opportunity_id: str(r.opportunity_id), brand_id: str(r.brand_id), stage: str(r.stage),
    proposed_value_inr: num(r.proposed_value_inr), confirmed_value_inr: num(r.confirmed_value_inr),
    owner_id: str(r.owner_id), owner_name: str(r.owner_name), effective_at: isoIST(r.effective_at), source: "observed",
  }));

  const activations = sheet(wb, "Sponsor activations").map((r) => ({
    activation_id: str(r.activation_id), brand_id: str(r.brand_id), opportunity_id: str(r.opportunity_id),
    attendee_campaign_id: str(r.attendee_campaign_id), attendee_campaign_name: str(r.attendee_campaign_name),
    activation_note: str(r.activation_note), linked_at: isoIST(r.linked_at),
  }));

  // Referential checks
  const brandIds = new Set(brands.map((b) => b.brand_id));
  const oppIds = new Set(opportunities.map((o) => o.opportunity_id));
  const bad = [
    ...interactions.filter((i) => !brandIds.has(i.brand_id)).map((i) => `interaction ${i.interaction_id}`),
    ...opportunity_history.filter((h) => !oppIds.has(h.opportunity_id)).map((h) => `opp history ${h.history_id}`),
  ];
  if (bad.length) throw new Error("Orphan rows: " + bad.join(", "));

  const data = {
    generated_from: "data/raw/Sponsor_Dataset.xlsx",
    event, targets, brands, contacts, sponsor_campaigns, interactions,
    qualification_history, opportunities, opportunity_history, activations,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(data, null, 1));
  report.push(`Brands ${brands.length}, contacts ${contacts.length}, campaigns ${sponsor_campaigns.length}, opportunities ${opportunities.length}, activations ${activations.length}`);
  console.log(report.join("\n"));
  console.log(`Wrote ${path.relative(ROOT, OUT)}`);
}

main();
