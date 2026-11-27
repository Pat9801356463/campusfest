// Single definition of every table. Used to generate SQLite DDL at runtime and the
// Postgres migration (scripts/gen-sql.ts). Timestamps are stored as ISO-8601 text
// with an explicit +05:30 offset so both databases behave identically.

export type ColType = "text" | "int" | "real";
export interface TableDef {
  pk: string;
  cols: Record<string, ColType>;
}

export const SCHEMA = {
  event: {
    pk: "event_name",
    cols: {
      event_name: "text", history_start: "text", history_end: "text",
      event_starts_at: "text", event_ends_at: "text", timezone: "text", currency: "text",
    },
  },
  targets: {
    pk: "target_version",
    cols: { target_version: "text", effective_at: "text", qualified_brands_goal: "int", confirmed_partnerships_goal: "int", cash_goal_inr: "int" },
  },
  brands: {
    pk: "brand_id",
    cols: { brand_id: "text", brand_name: "text", industry: "text", owner_id: "text", owner_name: "text", created_at: "text" },
  },
  contacts: {
    pk: "contact_id",
    cols: { contact_id: "text", contact_name: "text", job_title: "text", brand_id: "text", created_at: "text" },
  },
  sponsor_campaigns: {
    pk: "sponsor_campaign_id",
    cols: {
      sponsor_campaign_id: "text", campaign_name: "text", channel: "text", objective: "text", audience: "text",
      owner_id: "text", owner_name: "text", planned_start_at: "text", planned_end_at: "text", created_at: "text",
      planned_cost_inr: "int", // entered by the team; null = unknown
    },
  },
  interactions: {
    pk: "interaction_id",
    cols: {
      interaction_id: "text", attempt_id: "text", origin_interaction_id: "text", brand_id: "text", contact_id: "text",
      sponsor_campaign_id: "text", owner_id: "text", channel: "text", event_type: "text", outcome: "text",
      summary: "text", occurred_at: "text",
    },
  },
  qualification_history: {
    pk: "history_id",
    cols: {
      history_id: "text", brand_id: "text", qualification_status: "text", reason: "text",
      sponsor_campaign_id: "text", effective_at: "text",
    },
  },
  opportunities: {
    pk: "opportunity_id",
    cols: {
      opportunity_id: "text", opportunity_name: "text", brand_id: "text", primary_contact_id: "text",
      sponsor_campaign_id: "text", support_type: "text", created_at: "text",
    },
  },
  opportunity_history: {
    pk: "history_id",
    cols: {
      history_id: "text", opportunity_id: "text", brand_id: "text", stage: "text", proposed_value_inr: "int",
      confirmed_value_inr: "int", owner_id: "text", owner_name: "text", effective_at: "text",
      source: "text", // observed (dataset) | entered (team edit) | copilot (confirmed copilot action)
    },
  },
  activations: {
    pk: "activation_id",
    cols: {
      activation_id: "text", brand_id: "text", opportunity_id: "text", attendee_campaign_id: "text",
      attendee_campaign_name: "text", activation_note: "text", linked_at: "text",
    },
  },
  tasks: {
    pk: "task_id",
    cols: {
      task_id: "text", title: "text", owner: "text", due_date: "text", status: "text", priority: "text",
      linked_type: "text", linked_id: "text", created_by: "text", created_at: "text", notes: "text",
    },
  },
  payments: {
    pk: "payment_id",
    cols: {
      payment_id: "text", opportunity_id: "text", kind: "text", invoice_date: "text", due_date: "text",
      amount_inr: "int", received_at: "text", created_at: "text",
    },
  },
  assumptions: {
    pk: "key",
    cols: { key: "text", value: "real", label: "text", kind: "text" },
  },
  proposals: {
    pk: "proposal_id",
    cols: { proposal_id: "text", kind: "text", payload: "text", summary: "text", status: "text", created_at: "text", resolved_at: "text" },
  },
  audit_log: {
    pk: "id",
    cols: { id: "text", at: "text", actor: "text", action: "text", entity: "text", entity_id: "text", before: "text", after: "text" },
  },
} satisfies Record<string, TableDef>;

export type TableName = keyof typeof SCHEMA;
export const SOURCE_TABLES: TableName[] = [
  "event", "targets", "brands", "contacts", "sponsor_campaigns", "interactions",
  "qualification_history", "opportunities", "opportunity_history", "activations",
];
export const ALL_TABLES = Object.keys(SCHEMA) as TableName[];

export function ddl(dialect: "sqlite" | "postgres"): string {
  const map: Record<ColType, string> =
    dialect === "sqlite"
      ? { text: "TEXT", int: "INTEGER", real: "REAL" }
      : { text: "text", int: "bigint", real: "double precision" };
  return ALL_TABLES.map((t) => {
    const def: TableDef = SCHEMA[t];
    const cols = Object.entries(def.cols).map(
      ([c, ty]) => `  "${c}" ${map[ty]}${c === def.pk ? " PRIMARY KEY" : ""}`,
    );
    return `CREATE TABLE IF NOT EXISTS "${t}" (\n${cols.join(",\n")}\n);`;
  }).join("\n\n");
}
