"use client";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { STAGES } from "@/lib/types";

async function send(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true); setMsg(null);
    try { await fn(); if (ok) setMsg(ok); router.refresh(); }
    catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  };
  return { busy, msg, run };
}

export function ActionButton({ label, kind, campaignId, asOf, disabled, small }: { label: ReactNode; kind: "campaign" | "leaks" | "warm_leaks" | "stale"; campaignId?: string; asOf: string; disabled?: boolean; small?: boolean }) {
  const { busy, msg, run } = useAction();
  return (
    <span className="inline-flex items-center gap-2">
      <button disabled={busy || disabled} onClick={() => run(async () => { const r = await send("/api/actions", "POST", { kind, campaignId, asOf }); return r; }, "Tasks created")}
        className={`rounded-md bg-brand font-medium text-white hover:bg-indigo-800 disabled:opacity-40 ${small ? "px-2 py-0.5 text-xs" : "px-3 py-1.5 text-sm"}`}>
        {busy ? "…" : label}
      </button>
      {msg && <span className="text-xs text-muted">{msg}</span>}
    </span>
  );
}

export function OppEditor({ id, stage, proposed, confirmed, asOf, readOnly }: { id: string; stage: string; proposed: number; confirmed: number; asOf: string; readOnly?: boolean }) {
  const { busy, msg, run } = useAction();
  const [open, setOpen] = useState(false);
  const [st, setSt] = useState(stage);
  const [pv, setPv] = useState(String(proposed));
  const [cv, setCv] = useState(String(confirmed));
  if (readOnly) return null;
  if (!open) return <button onClick={() => setOpen(true)} className="text-xs text-brand hover:underline">edit</button>;
  return (
    <div className="mt-1 space-y-1 rounded border border-line bg-slate-50 p-2 text-xs">
      <select value={st} onChange={(e) => setSt(e.target.value)} className="w-full rounded border border-line px-1 py-0.5">
        {STAGES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
      </select>
      <label className="block">Proposed ₹<input value={pv} onChange={(e) => setPv(e.target.value)} className="ml-1 w-24 rounded border border-line px-1" inputMode="numeric" /></label>
      <label className="block">Confirmed ₹<input value={cv} onChange={(e) => setCv(e.target.value)} className="ml-1 w-24 rounded border border-line px-1" inputMode="numeric" /></label>
      <div className="flex gap-2">
        <button disabled={busy} onClick={() => run(() => send(`/api/opportunities/${id}`, "PATCH", { asOf, stage: st, proposed_value_inr: pv, confirmed_value_inr: st === "partner_confirmed" ? cv : undefined }), "Saved").then(() => setOpen(false))}
          className="rounded bg-brand px-2 py-0.5 text-white">{busy ? "…" : "Save"}</button>
        <button onClick={() => setOpen(false)} className="text-muted">cancel</button>
      </div>
      <p className="text-[10px] text-muted">Saved as a new version effective {asOf} 23:59 IST.</p>
      {msg && <p className="text-rose-700">{msg}</p>}
    </div>
  );
}

export function CostEditor({ id, value, readOnly }: { id: string; value: number | null; readOnly?: boolean }) {
  const { busy, msg, run } = useAction();
  const [v, setV] = useState(value === null ? "" : String(value));
  if (readOnly) return <span>{value ?? "—"}</span>;
  return (
    <span className="inline-flex items-center gap-1">
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder="₹ not entered" className="w-24 rounded border border-line px-1 py-0.5 text-right text-xs" inputMode="numeric" />
      <button disabled={busy} onClick={() => run(() => send(`/api/campaigns/${id}`, "PATCH", { planned_cost_inr: v }))} className="text-xs text-brand">save</button>
      {msg && <span className="text-[10px] text-rose-700">{msg}</span>}
    </span>
  );
}

export function AssumptionEditor({ k, label, value, readOnly }: { k: string; label: string; value: number; readOnly?: boolean }) {
  const { busy, msg, run } = useAction();
  const [v, setV] = useState(String(value));
  return (
    <div className="flex items-center justify-between gap-2 border-b border-line/60 py-1.5 text-sm">
      <span className="text-xs text-muted" title={k}>{label}</span>
      <span className="flex items-center gap-1">
        <input disabled={readOnly} value={v} onChange={(e) => setV(e.target.value)} className="num w-24 rounded border border-line px-1 py-0.5 text-right text-xs" />
        {!readOnly && <button disabled={busy} onClick={() => run(() => send("/api/assumptions", "PATCH", { key: k, value: v }), "✓")} className="text-xs text-brand">save</button>}
        {msg && <span className={`text-[10px] ${msg === "✓" ? "text-emerald-700" : "text-rose-700"}`}>{msg}</span>}
      </span>
    </div>
  );
}

export function PaymentForm({ deals, readOnly }: { deals: { id: string; label: string }[]; readOnly?: boolean }) {
  const { busy, msg, run } = useAction();
  const [f, setF] = useState({ opportunity_id: deals[0]?.id ?? "", kind: "advance", amount_inr: "", invoice_date: "", due_date: "", received_at: "" });
  if (readOnly) return <p className="text-xs text-muted">Switch to the working copy to log payments.</p>;
  const set = (k: string) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="grid grid-cols-2 gap-2 text-xs md:grid-cols-7">
      <select value={f.opportunity_id} onChange={set("opportunity_id")} className="col-span-2 rounded border border-line px-1 py-1">{deals.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select>
      <select value={f.kind} onChange={set("kind")} className="rounded border border-line px-1 py-1"><option value="advance">advance</option><option value="balance">balance</option><option value="other">other</option></select>
      <input placeholder="Amount ₹" value={f.amount_inr} onChange={set("amount_inr")} className="rounded border border-line px-1 py-1" inputMode="numeric" />
      <label className="flex flex-col">invoice<input type="date" value={f.invoice_date} onChange={set("invoice_date")} className="rounded border border-line px-1" /></label>
      <label className="flex flex-col">received<input type="date" value={f.received_at} onChange={set("received_at")} className="rounded border border-line px-1" /></label>
      <button disabled={busy} onClick={() => run(() => send("/api/payments", "POST", f), "Logged")} className="rounded bg-brand px-2 py-1 font-medium text-white">{busy ? "…" : "Log payment"}</button>
      {msg && <span className="col-span-full text-muted">{msg}</span>}
    </div>
  );
}

export function DeleteButton({ url, label = "delete" }: { url: string; label?: string }) {
  const { busy, run } = useAction();
  return <button disabled={busy} onClick={() => run(() => send(url, "DELETE"))} className="text-xs text-rose-700 hover:underline">{label}</button>;
}

export function TaskRowControls({ id, status, readOnly }: { id: string; status: string; readOnly?: boolean }) {
  const { busy, run } = useAction();
  if (readOnly) return <span>{status}</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <select disabled={busy} value={status} onChange={(e) => run(() => send(`/api/tasks/${id}`, "PATCH", { status: e.target.value }))} className="rounded border border-line px-1 py-0.5 text-xs">
        <option value="todo">todo</option><option value="doing">doing</option><option value="done">done</option>
      </select>
      <button disabled={busy} onClick={() => run(() => send(`/api/tasks/${id}`, "DELETE"))} className="text-xs text-rose-700">×</button>
    </span>
  );
}

export function NewTaskForm({ owners, defaultDue }: { owners: string[]; defaultDue: string }) {
  const { busy, msg, run } = useAction();
  const [f, setF] = useState({ title: "", owner: owners[0] ?? "", due_date: defaultDue, priority: "medium" });
  const set = (k: string) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <input placeholder="New task…" value={f.title} onChange={set("title")} className="min-w-64 flex-1 rounded border border-line px-2 py-1" />
      <select value={f.owner} onChange={set("owner")} className="rounded border border-line px-1 py-1 text-xs">{owners.map((o) => <option key={o}>{o}</option>)}</select>
      <input type="date" value={f.due_date} onChange={set("due_date")} className="rounded border border-line px-1 py-1 text-xs" />
      <select value={f.priority} onChange={set("priority")} className="rounded border border-line px-1 py-1 text-xs"><option>high</option><option>medium</option><option>low</option></select>
      <button disabled={busy || !f.title.trim()} onClick={() => run(() => send("/api/tasks", "POST", f), "Added").then(() => setF({ ...f, title: "" }))} className="rounded bg-brand px-3 py-1 text-xs font-medium text-white disabled:opacity-40">Add</button>
      {msg && <span className="text-xs text-muted">{msg}</span>}
    </div>
  );
}
