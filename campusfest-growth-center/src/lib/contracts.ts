import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";

const DIR = path.join(process.cwd(), "contracts");
const cache = new Map<string, unknown>();
function load<T>(file: string): T {
  if (!cache.has(file)) cache.set(file, YAML.parse(fs.readFileSync(path.join(DIR, file), "utf8")));
  return cache.get(file) as T;
}

export interface Thresholds {
  min_evidence: { brands_reached: number; opportunities: number };
  scale: { min_wins: number; min_win_rate_of_closed: number };
  stop: { max_wins: number; min_opportunities: number; max_live_late_stage_open: number };
  leak: { min_qualified_without_opportunity: number };
}
export interface IdeaDef {
  id: string; name: string; concept: string; confidence: number; cost_inr: number; team_hours: number; timeline_days: number;
  inputs: Record<string, number>; kpis: string[];
}
export interface AssumptionDef { key: string; value: number; kind: string; label: string }

export const thresholds = () => load<Thresholds>("thresholds.yaml");
export const assumptionDefaults = () => load<AssumptionDef[]>("assumptions.yaml");
export function ideas(): { ideas: IdeaDef[]; rejected: { name: string; reason: string }[] } {
  return load<{ ideas: IdeaDef[]; rejected: { name: string; reason: string }[] }>("ideas.yaml");
}
export function assumptionMap(): Record<string, number> {
  return Object.fromEntries(assumptionDefaults().map((a) => [a.key, a.value]));
}
