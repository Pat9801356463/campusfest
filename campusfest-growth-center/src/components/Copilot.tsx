"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useQs } from "./Header";

interface Proposal { proposal_id: string; kind: string; summary: string; payload: unknown; state?: "pending" | "confirmed" | "rejected"; result?: string }
interface Msg {
  role: "user" | "assistant"; content: string;
  meta?: { mode: string; provider: string | null; tools: { name: string }[]; grounding: { ok: boolean; checked: number; retried: boolean; ungrounded: string[] }; notice?: string; as_of: string; source: string; abstain_topic: string | null };
  proposals?: Proposal[];
}

const STARTERS = [
  "Why are we behind on partnerships?",
  "Which channel is worst?",
  "Create tasks for the warm leak leads",
  "How much cash will we have by the event?",
  "What if collection reliability drops to 50%?",
  "How much cash have we actually received?",
];
const KEY = "cf-copilot-v1";

export default function Copilot() {
  const { asOf, source } = useQs();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { try { const s = sessionStorage.getItem(KEY); if (s) setMsgs(JSON.parse(s)); } catch { /* storage unavailable */ } }, []);
  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-40))); } catch { /* ignore */ } end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);

  const ask = async (text: string) => {
    if (!text.trim() || busy) return;
    const next: Msg[] = [...msgs, { role: "user", content: text.trim() }];
    setMsgs(next); setInput(""); setBusy(true);
    try {
      const r = await fetch("/api/chat", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: next.map(({ role, content }) => ({ role, content })), asOf, source, offline }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setMsgs([...next, { role: "assistant", content: j.reply, meta: j, proposals: (j.proposals ?? []).map((p: Proposal) => ({ ...p, state: "pending" })) }]);
    } catch (e) {
      setMsgs([...next, { role: "assistant", content: `⚠️ ${(e as Error).message}` }]);
    } finally { setBusy(false); }
  };

  const resolve = async (mi: number, pi: number, decision: "confirm" | "reject") => {
    const p = msgs[mi].proposals![pi];
    const r = await fetch(`/api/proposals/${p.proposal_id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ decision }) });
    const j = await r.json();
    const copy = structuredClone(msgs);
    copy[mi].proposals![pi] = { ...p, state: r.ok ? (decision === "confirm" ? "confirmed" : "rejected") : "pending", result: r.ok ? (decision === "confirm" ? (Array.isArray(j.result) ? `${j.result.length} task(s) created` : "Change saved") : "Discarded") : j.error };
    setMsgs(copy);
    if (r.ok && decision === "confirm") router.refresh();
  };

  return (
    <>
      <button onClick={() => setOpen(!open)} className="fixed bottom-5 right-5 z-40 rounded-full bg-brand px-4 py-3 text-sm font-semibold text-white shadow-lg hover:bg-indigo-800">
        {open ? "Close copilot" : "✦ Ask the Growth Analyst"}
      </button>
      {open && (
        <aside className="fixed bottom-20 right-5 z-40 flex h-[72vh] w-[min(560px,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <div>
              <div className="text-sm font-semibold">Growth Analyst</div>
              <div className="text-[11px] text-muted">Answers from live data · as of {asOf} · {source} copy</div>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-muted">
              <label className="flex items-center gap-1" title="Force the deterministic offline analyst (no LLM)"><input type="checkbox" checked={offline} onChange={(e) => setOffline(e.target.checked)} />offline</label>
              <button onClick={() => setMsgs([])} className="hover:text-ink">clear</button>
            </div>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
            {msgs.length === 0 && (
              <div className="space-y-2">
                <p className="text-sm text-muted">Ask about performance, bottlenecks, cash or what to do next. Every number comes from the data for the selected date; I'll say when the data can't answer.</p>
                <div className="flex flex-wrap gap-1.5">{STARTERS.map((s) => <button key={s} onClick={() => ask(s)} className="rounded-full border border-line px-2.5 py-1 text-xs hover:bg-slate-50">{s}</button>)}</div>
              </div>
            )}
            {msgs.map((m, mi) => (
              <div key={mi} className={m.role === "user" ? "flex justify-end" : ""}>
                <div className={m.role === "user" ? "max-w-[85%] rounded-2xl rounded-br-sm bg-brand px-3 py-2 text-sm text-white" : "w-full"}>
                  {m.role === "user" ? m.content : <div className="md text-sm leading-relaxed"><ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown></div>}
                  {m.proposals?.map((p, pi) => (
                    <div key={p.proposal_id} className="mt-2 rounded-lg border border-indigo-200 bg-brand-soft p-2.5 text-xs">
                      <div className="font-semibold text-brand">Proposed action · needs your confirmation</div>
                      <div className="mt-0.5">{p.summary}</div>
                      {p.state === "pending" ? (
                        <div className="mt-2 flex gap-2">
                          <button onClick={() => resolve(mi, pi, "confirm")} className="rounded bg-brand px-2.5 py-1 font-medium text-white">Confirm</button>
                          <button onClick={() => resolve(mi, pi, "reject")} className="rounded border border-line bg-white px-2.5 py-1">Discard</button>
                        </div>
                      ) : <div className="mt-1.5 font-medium">{p.state === "confirmed" ? "✓ " : ""}{p.result}</div>}
                    </div>
                  ))}
                  {m.meta && (
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-muted">
                      <span>{m.meta.mode === "llm" ? `LLM (${m.meta.provider})` : m.meta.mode === "fallback" ? "fallback: offline analyst" : "offline analyst"}</span>
                      <span title={m.meta.tools.map((t) => t.name).join(", ")}>tools: {[...new Set(m.meta.tools.map((t) => t.name))].join(", ") || "none"}</span>
                      <span className={m.meta.grounding.ok ? "text-emerald-700" : "text-rose-700"}>{m.meta.grounding.ok ? `✓ ${m.meta.grounding.checked} numbers grounded` : `⚠ ungrounded: ${m.meta.grounding.ungrounded.join(", ")}`}{m.meta.grounding.retried ? " (after retry)" : ""}</span>
                      {m.meta.abstain_topic && <span className="text-amber-700">data limit: {m.meta.abstain_topic.replace("_", " ")}</span>}
                      {m.meta.notice && <span className="w-full text-amber-700">{m.meta.notice}</span>}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && <div className="text-xs text-muted">Analysing…</div>}
            <div ref={end} />
          </div>
          <form onSubmit={(e) => { e.preventDefault(); ask(input); }} className="flex gap-2 border-t border-line p-2.5">
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="e.g. Which opportunities have been stale longest?" className="flex-1 rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-brand" />
            <button disabled={busy || !input.trim()} className="rounded-lg bg-brand px-3 text-sm font-medium text-white disabled:opacity-40">Send</button>
          </form>
        </aside>
      )}
    </>
  );
}
