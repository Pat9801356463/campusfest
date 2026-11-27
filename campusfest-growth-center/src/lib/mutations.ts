/**
 * The ONE write path. Every change (UI or confirmed copilot action) goes through here and
 * writes audit_log. Analytics recompute on the next read because nothing is cached.
 */
import { getStore, resetWorking } from "./store";
import { cutoffMs, istIso, isValidAsOf, ts } from "./asof";
import { STAGES, type OppHistRow, type Task, type Payment, type Proposal, type Stage } from "./types";
import type { TaskDraft } from "./decide";

const nowIso = () => istIso(Date.now());
const id = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

async function audit(actor: string, action: string, entity: string, entityId: string, before: unknown, after: unknown) {
  const s = await getStore();
  await s.insertMany("audit_log", [{
    id: id("AU"), at: nowIso(), actor, action, entity, entity_id: entityId,
    before: before === undefined ? null : JSON.stringify(before), after: after === undefined ? null : JSON.stringify(after),
  }]);
}

export class ValidationError extends Error { }

// ------------------------------------------------------------------ tasks
export async function createTasks(drafts: (Partial<TaskDraft> | Partial<Task>)[], actor: "user" | "copilot" = "user") {
  const s = await getStore();
  const rows: Task[] = drafts.map((raw) => {
    const d = raw as Partial<Task>;
    if (!d.title || !String(d.title).trim()) throw new ValidationError("Task title is required");
    if (d.due_date && !isValidAsOf(d.due_date)) throw new ValidationError(`Bad due date ${d.due_date}`);
    return {
      task_id: id("T"), title: String(d.title).trim(), owner: d.owner || "Unassigned", due_date: d.due_date || null,
      status: d.status || "todo", priority: d.priority || "medium", linked_type: d.linked_type || "none",
      linked_id: d.linked_id || null, created_by: actor, created_at: nowIso(), notes: d.notes || null,
    };
  });
  await s.insertMany("tasks", rows as unknown as Record<string, unknown>[]);
  for (const r of rows) await audit(actor, "create", "task", r.task_id, undefined, r);
  return rows;
}

export async function updateTask(taskId: string, patch: Partial<Task>, actor = "user") {
  const s = await getStore();
  const before = await s.get<Task>("tasks", taskId);
  if (!before) throw new ValidationError(`Task ${taskId} not found`);
  if (patch.due_date && !isValidAsOf(patch.due_date)) throw new ValidationError(`Bad due date ${patch.due_date}`);
  if (patch.status && !["todo", "doing", "done"].includes(patch.status)) throw new ValidationError("Status must be todo, doing or done");
  const allowed: (keyof Task)[] = ["title", "owner", "due_date", "status", "priority", "notes", "linked_type", "linked_id"];
  const clean = Object.fromEntries(Object.entries(patch).filter(([k]) => allowed.includes(k as keyof Task)));
  await s.update("tasks", taskId, clean);
  await audit(actor, "update", "task", taskId, before, { ...before, ...clean });
}

export async function deleteTask(taskId: string, actor = "user") {
  const s = await getStore();
  const before = await s.get<Task>("tasks", taskId);
  await s.remove("tasks", taskId);
  await audit(actor, "delete", "task", taskId, before, undefined);
}

// ------------------------------------------------------------------ opportunities
/**
 * Edits append a NEW full-state version (history is never rewritten). It becomes effective
 * at the end of the as-of day being viewed (23:59:00 IST) so it shows in that snapshot and
 * later ones; later observed versions in the source, if any, still supersede it on later dates.
 */
export async function updateOpportunity(
  oppId: string,
  patch: { stage?: Stage; proposed_value_inr?: number; confirmed_value_inr?: number; owner_name?: string },
  asOf: string, actor: "user" | "copilot" = "user",
) {
  if (!isValidAsOf(asOf)) throw new ValidationError("Bad as-of date");
  const s = await getStore();
  const hist = (await s.all<OppHistRow>("opportunity_history")).filter((h) => h.opportunity_id === oppId);
  if (!hist.length) throw new ValidationError(`Opportunity ${oppId} not found`);
  const cutoff = cutoffMs(asOf);
  const eligible = hist.filter((h) => ts(h.effective_at) <= cutoff).sort((a, b) => ts(a.effective_at) - ts(b.effective_at));
  const prev = eligible[eligible.length - 1];
  if (!prev) throw new ValidationError(`Opportunity ${oppId} does not exist yet on ${asOf}`);
  if (patch.stage && !STAGES.includes(patch.stage)) throw new ValidationError(`Unknown stage ${patch.stage}`);
  for (const k of ["proposed_value_inr", "confirmed_value_inr"] as const) {
    if (patch[k] !== undefined && (!Number.isFinite(Number(patch[k])) || Number(patch[k]) < 0)) throw new ValidationError(`${k} must be a non-negative number`);
  }
  const stage = patch.stage ?? prev.stage;
  const proposed = patch.proposed_value_inr ?? prev.proposed_value_inr ?? 0;
  let confirmedValue = patch.confirmed_value_inr ?? prev.confirmed_value_inr ?? 0;
  if (stage === "partner_confirmed" && patch.confirmed_value_inr === undefined && !confirmedValue) confirmedValue = proposed;
  if (stage !== "partner_confirmed") confirmedValue = 0; // source rule: zero unless confirmed
  const owners: Record<string, string> = { "Riya Kapoor": "T01", "Kabir Shah": "T02", "Meera Iyer": "T03", "Nisha Rao": "T05" };
  const ownerName = patch.owner_name ?? prev.owner_name;
  let eff = cutoff - 59_999; // 23:59:00.000 IST of the as-of day
  while (hist.some((h) => ts(h.effective_at) === eff)) eff += 1000;
  const row: OppHistRow = {
    history_id: id("OHE"), opportunity_id: oppId, brand_id: prev.brand_id, stage,
    proposed_value_inr: Number(proposed), confirmed_value_inr: Number(confirmedValue),
    owner_id: owners[ownerName] ?? prev.owner_id, owner_name: ownerName,
    effective_at: istIso(eff), source: actor === "copilot" ? "copilot" : "entered",
  };
  await s.insertMany("opportunity_history", [row as unknown as Record<string, unknown>]);
  await audit(actor, "new_version", "opportunity", oppId, prev, row);
  return row;
}

// ------------------------------------------------------------------ campaigns, payments, assumptions
export async function setCampaignCost(campaignId: string, cost: number | null, actor = "user") {
  const s = await getStore();
  const before = await s.get("sponsor_campaigns", campaignId);
  if (!before) throw new ValidationError(`Campaign ${campaignId} not found`);
  if (cost !== null && (!Number.isFinite(cost) || cost < 0)) throw new ValidationError("Cost must be >= 0");
  await s.update("sponsor_campaigns", campaignId, { planned_cost_inr: cost });
  await audit(actor, "update", "campaign", campaignId, before, { ...before, planned_cost_inr: cost });
}

export async function addPayment(p: Partial<Payment>, actor = "user") {
  const s = await getStore();
  if (!p.opportunity_id) throw new ValidationError("opportunity_id required");
  if (!(Number(p.amount_inr) > 0)) throw new ValidationError("amount_inr must be > 0");
  for (const k of ["invoice_date", "due_date", "received_at"] as const) {
    if (p[k] && !isValidAsOf(String(p[k]).slice(0, 10))) throw new ValidationError(`Bad ${k}`);
  }
  const row: Payment = {
    payment_id: id("P"), opportunity_id: p.opportunity_id, kind: p.kind || "other",
    invoice_date: p.invoice_date || null, due_date: p.due_date || null, amount_inr: Number(p.amount_inr),
    // a received date means end-of-day receipt in IST
    received_at: p.received_at ? (p.received_at.length === 10 ? `${p.received_at}T12:00:00+05:30` : p.received_at) : null,
    created_at: nowIso(),
  };
  await s.insertMany("payments", [row as unknown as Record<string, unknown>]);
  await audit(actor, "create", "payment", row.payment_id, undefined, row);
  return row;
}

export async function deletePayment(paymentId: string, actor = "user") {
  const s = await getStore();
  const before = await s.get("payments", paymentId);
  await s.remove("payments", paymentId);
  await audit(actor, "delete", "payment", paymentId, before, undefined);
}

export async function setAssumption(key: string, value: number, actor = "user") {
  const s = await getStore();
  const before = await s.get<{ key: string; value: number }>("assumptions", key);
  if (!before) throw new ValidationError(`Unknown assumption ${key}`);
  if (!Number.isFinite(value)) throw new ValidationError("Value must be a number");
  if (/reliability|share|discount/.test(key) && (value < 0 || value > 1)) throw new ValidationError(`${key} must be between 0 and 1`);
  await s.update("assumptions", key, { value });
  await audit(actor, "update", "assumption", key, before, { ...before, value });
}

// ------------------------------------------------------------------ copilot proposals (confirm-before-write)
export async function createProposal(kind: string, payload: unknown, summary: string) {
  const s = await getStore();
  const row: Proposal = { proposal_id: id("PR"), kind, payload: JSON.stringify(payload), summary, status: "pending", created_at: nowIso(), resolved_at: null };
  await s.insertMany("proposals", [row as unknown as Record<string, unknown>]);
  return row;
}

export async function resolveProposal(proposalId: string, decision: "confirm" | "reject") {
  const s = await getStore();
  const p = await s.get<Proposal>("proposals", proposalId);
  if (!p) throw new ValidationError("Proposal not found");
  if (p.status !== "pending") throw new ValidationError(`Proposal already ${p.status}`);
  let result: unknown = null;
  if (decision === "confirm") {
    const payload = JSON.parse(p.payload);
    if (p.kind === "create_tasks") result = await createTasks(payload.tasks, "copilot");
    else if (p.kind === "update_opportunity") result = await updateOpportunity(payload.opportunity_id, payload.patch, payload.as_of, "copilot");
    else throw new ValidationError(`Unknown proposal kind ${p.kind}`);
  }
  await s.update("proposals", proposalId, { status: decision === "confirm" ? "confirmed" : "rejected", resolved_at: nowIso() });
  await audit("user", `proposal_${decision}`, "proposal", proposalId, p, { status: decision });
  return { proposal: { ...p, status: decision === "confirm" ? "confirmed" : "rejected" }, result };
}

export async function resetDemo() {
  const s = await getStore();
  await resetWorking(s);
  await audit("user", "reset_demo", "dataset", "working", undefined, { restored_from: "baseline" });
}
