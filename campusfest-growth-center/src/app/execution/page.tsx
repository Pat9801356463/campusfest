import { pageCtx, type SP } from "@/lib/page";
import { getStore } from "@/lib/store";
import { Card, Th, Td, Warning } from "@/components/ui";
import { NewTaskForm, TaskRowControls } from "@/components/Actions";
import { addDays } from "@/lib/asof";
import type { AuditRow } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Execution({ searchParams }: { searchParams: SP }) {
  const { asOf, ds, warning, readOnly } = await pageCtx(searchParams);
  const store = await getStore();
  const tasks = readOnly ? [] : (await store.all<import("@/lib/types").Task>("tasks"));
  const audit = (await store.all<AuditRow>("audit_log")).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40);
  const owners = [...new Set([...ds.campaigns.map((c) => c.owner_name), ...ds.oppHistory.map((h) => h.owner_name)])].sort();
  const order = { todo: 0, doing: 1, done: 2 } as Record<string, number>;
  const prio = { high: 0, medium: 1, low: 2 } as Record<string, number>;
  tasks.sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3) || (prio[a.priority ?? "medium"] ?? 1) - (prio[b.priority ?? "medium"] ?? 1) || (a.due_date ?? "").localeCompare(b.due_date ?? ""));
  const counts = { todo: tasks.filter((t) => t.status === "todo").length, doing: tasks.filter((t) => t.status === "doing").length, done: tasks.filter((t) => t.status === "done").length };
  const overdue = tasks.filter((t) => t.status !== "done" && t.due_date && t.due_date < asOf).length;
  const byOwner = owners.map((o) => ({ o, open: tasks.filter((t) => t.owner === o && t.status !== "done").length })).filter((x) => x.open);

  return (
    <div className="space-y-5">
      {warning && <Warning>{warning}</Warning>}
      {readOnly && <Warning>Tasks live in the working copy. Switch the data copy to “Working” to manage them.</Warning>}
      <h1 className="text-xl font-semibold">Execution</h1>
      <div className="grid gap-4 lg:grid-cols-4">
        <Card className="lg:col-span-3" title={`Tasks — ${counts.todo} to do · ${counts.doing} doing · ${counts.done} done · ${overdue} overdue vs ${asOf}`} subtitle="Created here, from decision buttons, or by the copilot after you confirm. Every change is audited.">
          {!readOnly && <NewTaskForm owners={owners} defaultDue={addDays(asOf, 3)} />}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[800px]">
              <thead><tr><Th>Task</Th><Th>Owner</Th><Th>Due</Th><Th>Priority</Th><Th>Linked</Th><Th>By</Th><Th>Status</Th></tr></thead>
              <tbody>{tasks.length === 0 ? <tr><Td className="text-muted">No tasks yet — try “Create tasks for the warm leak leads” in the copilot.</Td></tr> : tasks.map((t) => (
                <tr key={t.task_id} className={t.status === "done" ? "opacity-50" : ""}>
                  <Td><div className="font-medium">{t.title}</div>{t.notes && <div className="text-xs text-muted">{t.notes}</div>}</Td>
                  <Td>{t.owner}</Td>
                  <Td className={t.status !== "done" && t.due_date && t.due_date < asOf ? "font-semibold text-rose-700" : ""}>{t.due_date ?? "—"}</Td>
                  <Td className="capitalize">{t.priority}</Td>
                  <Td className="text-xs text-muted">{t.linked_type !== "none" ? `${t.linked_type} ${t.linked_id ?? ""}` : "—"}</Td>
                  <Td className="text-xs">{t.created_by === "copilot" ? <span className="rounded bg-brand-soft px-1.5 py-0.5 text-brand">copilot</span> : "user"}</Td>
                  <Td><TaskRowControls id={t.task_id} status={t.status} readOnly={readOnly} /></Td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </Card>
        <Card title="Open tasks by owner">
          {byOwner.length === 0 ? <p className="text-sm text-muted">None</p> : <ul className="space-y-1 text-sm">{byOwner.map((x) => <li key={x.o} className="flex justify-between"><span>{x.o}</span><span className="num font-semibold">{x.open}</span></li>)}</ul>}
        </Card>
      </div>
      <Card title="Audit log" subtitle="Last 40 writes (user edits, confirmed copilot actions, resets)">
        <table className="w-full">
          <thead><tr><Th>When (IST)</Th><Th>Actor</Th><Th>Action</Th><Th>Entity</Th></tr></thead>
          <tbody>{audit.map((a) => <tr key={a.id}><Td className="text-xs">{a.at.replace("T", " ").slice(0, 19)}</Td><Td>{a.actor}</Td><Td>{a.action}</Td><Td className="text-xs">{a.entity} {a.entity_id}</Td></tr>)}</tbody>
        </table>
      </Card>
    </div>
  );
}
