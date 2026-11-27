import type { ReactNode } from "react";

export function Card({ title, subtitle, children, right, className = "" }: { title?: ReactNode; subtitle?: ReactNode; children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-line bg-white p-4 shadow-sm ${className}`}>
      {(title || right) && (
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            {title && <h2 className="text-sm font-semibold text-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export type Provenance = "observed" | "modelled" | "entered";
export function Tag({ kind }: { kind: Provenance }) {
  const cls = { observed: "bg-emerald-50 text-emerald-700 ring-emerald-200", modelled: "bg-amber-50 text-amber-700 ring-amber-200", entered: "bg-sky-50 text-sky-700 ring-sky-200" }[kind];
  return <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide ring-1 ${cls}`}>{kind}</span>;
}

export function Stat({ label, value, sub, kind = "observed", tone, hint }: { label: string; value: ReactNode; sub?: ReactNode; kind?: Provenance; tone?: "good" | "bad" | "warn"; hint?: string }) {
  const toneCls = tone === "good" ? "text-emerald-700" : tone === "bad" ? "text-rose-700" : tone === "warn" ? "text-amber-700" : "text-ink";
  return (
    <div className="rounded-xl border border-line bg-white p-4 shadow-sm" title={hint}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted">{label}</span>
        <Tag kind={kind} />
      </div>
      <div className={`num mt-1 text-2xl font-semibold ${toneCls}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}

const VERDICT: Record<string, string> = {
  scale: "bg-emerald-100 text-emerald-800", change: "bg-amber-100 text-amber-800", stop: "bg-rose-100 text-rose-800",
  insufficient_evidence: "bg-slate-100 text-slate-600",
};
export function Verdict({ v, rule }: { v: string; rule?: string }) {
  return <span title={rule} className={`rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${VERDICT[v] ?? VERDICT.insufficient_evidence}`}>{v.replace("_", " ")}</span>;
}

export function Info({ text }: { text: string }) {
  return <span title={text} className="ml-1 cursor-help select-none rounded-full border border-line px-1 text-[10px] text-muted">?</span>;
}

export function Th({ children, right, hint }: { children: ReactNode; right?: boolean; hint?: string }) {
  return <th className={`border-b border-line px-2 py-2 text-xs font-semibold text-muted ${right ? "text-right" : "text-left"}`}>{children}{hint && <Info text={hint} />}</th>;
}
export function Td({ children, right, className = "" }: { children: ReactNode; right?: boolean; className?: string }) {
  return <td className={`border-b border-line/70 px-2 py-1.5 text-sm ${right ? "num text-right" : ""} ${className}`}>{children}</td>;
}

export function Bar({ value, max, tone = "brand" }: { value: number; max: number; tone?: "brand" | "good" | "bad" }) {
  const w = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const c = tone === "good" ? "bg-emerald-500" : tone === "bad" ? "bg-rose-500" : "bg-brand";
  return <div className="h-1.5 w-full rounded bg-slate-100"><div className={`h-1.5 rounded ${c}`} style={{ width: `${w}%` }} /></div>;
}

export function Warning({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">{children}</div>;
}
