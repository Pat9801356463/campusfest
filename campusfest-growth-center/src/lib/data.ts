import { getStore, loadBaseline } from "./store";
import { assumptionMap } from "./contracts";
import type {
  Dataset, EventRow, TargetRow, Brand, Contact, Campaign, Interaction, QualRow, Opportunity, OppHistRow,
  Activation, Task, Payment, Assumption,
} from "./types";

export type Source = "working" | "baseline";

/** Load every row for one copy of the data. Baseline = original file, read-only. */
export async function getDataset(source: Source = "working"): Promise<Dataset> {
  if (source === "baseline") {
    const b = loadBaseline();
    return {
      source,
      event: (b.event as unknown as EventRow[])[0],
      targets: b.targets as unknown as TargetRow[],
      brands: b.brands as unknown as Brand[],
      contacts: b.contacts as unknown as Contact[],
      campaigns: b.sponsor_campaigns as unknown as Campaign[],
      interactions: b.interactions as unknown as Interaction[],
      qualification: b.qualification_history as unknown as QualRow[],
      opportunities: b.opportunities as unknown as Opportunity[],
      oppHistory: b.opportunity_history as unknown as OppHistRow[],
      activations: b.activations as unknown as Activation[],
      tasks: [], payments: [],
      assumptions: assumptionMap(),
    };
  }
  const s = await getStore();
  const [event, targets, brands, contacts, campaigns, interactions, qualification, opportunities, oppHistory, activations, tasks, payments, assumptions] =
    await Promise.all([
      s.all<EventRow>("event"), s.all<TargetRow>("targets"), s.all<Brand>("brands"), s.all<Contact>("contacts"),
      s.all<Campaign>("sponsor_campaigns"), s.all<Interaction>("interactions"), s.all<QualRow>("qualification_history"),
      s.all<Opportunity>("opportunities"), s.all<OppHistRow>("opportunity_history"), s.all<Activation>("activations"),
      s.all<Task>("tasks"), s.all<Payment>("payments"), s.all<Assumption>("assumptions"),
    ]);
  return {
    source, event: event[0], targets, brands, contacts, campaigns, interactions, qualification, opportunities,
    oppHistory, activations, tasks, payments,
    assumptions: { ...assumptionMap(), ...Object.fromEntries(assumptions.map((a) => [a.key, Number(a.value)])) },
  };
}
