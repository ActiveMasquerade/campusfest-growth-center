"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { callMutate } from "./client-api";
import { CustomSelect } from "./CustomSelect";

const NAV = [
  ["/", "Performance"], ["/diagnose", "Diagnose"], ["/plan", "Plan"], ["/execution", "Execute"],
] as const;
const ACTORS = ["T03 Meera Iyer", "T04 Arjun Verma", "T05 Nisha Rao", "T06 Dev Malhotra"];

export function Shell({ range, defaultAsOf }: { range: Record<string, { min: string; max: string; def: string }>; defaultAsOf: Record<string, string> }) {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const ds = sp.get("ds") === "plan2026" ? "plan2026" : "orig2025";
  const asOf = sp.get("asOf") ?? defaultAsOf[ds];
  const [actor, setActor] = useState(ACTORS[0]);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    const m = document.cookie.match(/(?:^|; )actor=([^;]+)/);
    if (m) setActor(decodeURIComponent(m[1]));
  }, []);

  const qs = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) { if (v === null) p.delete(k); else p.set(k, v); }
    const s = p.toString();
    return s ? `?${s}` : "";
  };
  const go = (patch: Record<string, string | null>) => router.push(`${path}${qs(patch)}`);

  async function reset() {
    const label = ds === "orig2025" ? "Reload the original 2025 data from the xlsx? All edits to 2025 data (spend, statuses, budgets, settings) are discarded and logged." : "Re-seed the 2026 plan (campaigns, budgets, bets, tasks, simulated actuals)? All 2026 edits are discarded.";
    if (!confirm(label)) return;
    const tasks = ds === "plan2026" || confirm("Also delete tasks in this dataset?");
    setResetting(true);
    try { await callMutate(ds, "reset", { resetTasks: tasks }); router.refresh(); window.dispatchEvent(new Event("gc:data-changed")); }
    catch (e) { alert((e as Error).message); }
    finally { setResetting(false); }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
        <Link href={`/${qs({})}`} className="brand-lockup flex items-center gap-2.5 font-semibold tracking-tight text-slate-900">
          <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
          <span>RISA <span className="font-normal text-slate-500">/ Growth Center</span></span>
        </Link>
        <nav className="flex flex-wrap gap-1 text-sm">
          {NAV.map(([href, label]) => {
            const active = href === "/" ? path === "/" : path.startsWith(href);
            return <Link key={href} href={`${href}${qs({})}`} className={`rounded-md px-2.5 py-1.5 ${active ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{label}</Link>;
          })}
        </nav>
        <div className="ml-auto flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-1 text-slate-500">Data
            <CustomSelect ariaLabel="Data set" className="shell-select shell-select-data" value={ds} onChange={(value) => go({ ds: value, asOf: null })} options={[{ value: "orig2025", label: "2025 source data" }, { value: "plan2026", label: "2026 plan · simulated demo" }]} />
          </label>
          <label className="flex items-center gap-1 text-slate-500">As of
            <input type="date" value={asOf} min={range[ds].min} max={range[ds].max} onChange={(e) => e.target.value && go({ asOf: e.target.value })} className="rounded-md border border-slate-300 px-2 py-1 text-slate-900" />
          </label>
          <label className="flex items-center gap-1 text-slate-500">Acting as
            <CustomSelect ariaLabel="Acting as" className="shell-select shell-select-actor" value={actor} onChange={(value) => { setActor(value); document.cookie = `actor=${encodeURIComponent(value)}; path=/; max-age=31536000`; router.refresh(); }} options={ACTORS.map((actor) => ({ value: actor, label: actor }))} />
          </label>
          <button onClick={reset} disabled={resetting} className="rounded-md border border-slate-300 px-2 py-1 text-slate-700 hover:bg-slate-100 disabled:opacity-50">{resetting ? "Resetting…" : "Reset to original"}</button>
        </div>
      </div>
    </header>
  );
}
