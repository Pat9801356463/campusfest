export interface EventRow { event_name: string; history_start: string; history_end: string; event_starts_at: string; event_ends_at: string; timezone: string; currency: string }
export interface TargetRow { target_version: string; effective_at: string; qualified_brands_goal: number; confirmed_partnerships_goal: number; cash_goal_inr: number | null }
export interface Brand { brand_id: string; brand_name: string; industry: string; owner_id: string; owner_name: string; created_at: string }
export interface Contact { contact_id: string; contact_name: string; job_title: string; brand_id: string; created_at: string }
export interface Campaign { sponsor_campaign_id: string; campaign_name: string; channel: string; objective: string; audience: string; owner_id: string; owner_name: string; planned_start_at: string; planned_end_at: string; created_at: string; planned_cost_inr: number | null }
export interface Interaction { interaction_id: string; attempt_id: string; origin_interaction_id: string | null; brand_id: string; contact_id: string; sponsor_campaign_id: string; owner_id: string; channel: string; event_type: string; outcome: string; summary: string; occurred_at: string }
export interface QualRow { history_id: string; brand_id: string; qualification_status: string; reason: string; sponsor_campaign_id: string; effective_at: string }
export interface Opportunity { opportunity_id: string; opportunity_name: string; brand_id: string; primary_contact_id: string; sponsor_campaign_id: string; support_type: "cash" | "in_kind" | string; created_at: string }
export interface OppHistRow { history_id: string; opportunity_id: string; brand_id: string; stage: Stage; proposed_value_inr: number | null; confirmed_value_inr: number | null; owner_id: string; owner_name: string; effective_at: string; source: string }
export interface Activation { activation_id: string; brand_id: string; opportunity_id: string; attendee_campaign_id: string; attendee_campaign_name: string; activation_note: string; linked_at: string }
export interface Task { task_id: string; title: string; owner: string; due_date: string | null; status: "todo" | "doing" | "done" | string; priority: string | null; linked_type: string | null; linked_id: string | null; created_by: "user" | "copilot" | string; created_at: string; notes: string | null }
export interface Payment { payment_id: string; opportunity_id: string; kind: "advance" | "balance" | "other" | string; invoice_date: string | null; due_date: string | null; amount_inr: number; received_at: string | null; created_at: string }
export interface Assumption { key: string; value: number; label: string; kind: string }
export interface Proposal { proposal_id: string; kind: string; payload: string; summary: string; status: "pending" | "confirmed" | "rejected" | string; created_at: string; resolved_at: string | null }
export interface AuditRow { id: string; at: string; actor: string; action: string; entity: string; entity_id: string; before: string | null; after: string | null }

export type Stage = "prospecting" | "contacted" | "proposal_sent" | "negotiating" | "partner_confirmed" | "lost" | "withdrawn";
export const STAGES: Stage[] = ["prospecting", "contacted", "proposal_sent", "negotiating", "partner_confirmed", "lost", "withdrawn"];
export const OPEN_STAGES: Stage[] = ["prospecting", "contacted", "proposal_sent", "negotiating"];
export const CLOSED_STAGES: Stage[] = ["partner_confirmed", "lost", "withdrawn"];

export interface Dataset {
  source: "working" | "baseline";
  event: EventRow;
  targets: TargetRow[];
  brands: Brand[];
  contacts: Contact[];
  campaigns: Campaign[];
  interactions: Interaction[];
  qualification: QualRow[];
  opportunities: Opportunity[];
  oppHistory: OppHistRow[];
  activations: Activation[];
  tasks: Task[];
  payments: Payment[];
  assumptions: Record<string, number>;
}
