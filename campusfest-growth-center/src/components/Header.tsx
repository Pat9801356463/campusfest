"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

const NAV = [
  ["/", "Overview"], ["/campaigns", "Campaigns"], ["/pipeline", "Pipeline"], ["/cash", "Cash"], ["/execution", "Execution"],
] as const;
const PRESETS = [["2025-02-15", "15 Feb"], ["2025-03-15", "15 Mar"], ["2025-04-01", "1 Apr"], ["2025-04-11", "11 Apr"]] as const;

export function useQs() {
  const sp = useSearchParams();
  return { asOf: sp.get("asOf") || "2025-03-15", source: sp.get("source") === "baseline" ? "baseline" : "working", qs: sp.toString() };
}

export default function Header() {
  const path = usePathname();
  const router = useRouter();
  const sp = useSearchParams();
  const { asOf, source } = useQs();
  const [busy, setBusy] = useState(false);

  const go = (patch: Record<string, string>) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) p.set(k, v);
    router.push(`${path}?${p.toString()}`);
  };
  const reset = async () => {
    if (!confirm("Restore the working copy from the original dataset? Tasks, payments and edits are cleared.")) return;
    setBusy(true);
    await fetch("/api/reset", { method: "POST" });
    setBusy(false);
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5">
        <Link href={`/?${sp.toString()}`} className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand text-xs font-bold text-white">CF</span>
          <span className="text-sm font-semibold">CampusFest Growth Center<span className="ml-1.5 font-normal text-muted">· Sponsorship</span></span>
        </Link>
        <nav className="flex gap-1">
          {NAV.map(([href, label]) => (
            <Link key={href} href={`${href}?${sp.toString()}`}
              className={`rounded-md px-2.5 py-1.5 text-sm ${path === href ? "bg-brand-soft font-medium text-brand" : "text-muted hover:bg-slate-100"}`}>{label}</Link>
          ))}
        </nav>
        <div className="ml-auto flex flex-wrap items-center gap-2 text-sm">
          <label className="text-xs text-muted" htmlFor="asof">As of (end of day IST)</label>
          <input id="asof" type="date" min="2025-01-15" max="2025-04-20" value={asOf}
            onChange={(e) => e.target.value && go({ asOf: e.target.value })}
            className="rounded-md border border-line px-2 py-1 text-sm" />
          <div className="hidden gap-1 md:flex">
            {PRESETS.map(([d, l]) => (
              <button key={d} onClick={() => go({ asOf: d })} className={`rounded px-1.5 py-0.5 text-xs ${asOf === d ? "bg-ink text-white" : "bg-slate-100 text-muted hover:bg-slate-200"}`}>{l}</button>
            ))}
          </div>
          <select value={source} onChange={(e) => go({ source: e.target.value })} className="rounded-md border border-line px-2 py-1 text-xs" title="Working = editable copy. Baseline = original file, read-only (for chatbot testing).">
            <option value="working">Working copy</option>
            <option value="baseline">Baseline (original, read-only)</option>
          </select>
          <button onClick={reset} disabled={busy} className="rounded-md border border-line px-2 py-1 text-xs text-muted hover:bg-slate-100">{busy ? "Resetting…" : "Reset demo data"}</button>
        </div>
      </div>
    </header>
  );
}
