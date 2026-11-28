"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { callMutate } from "./client-api";
import { CustomSelect } from "./CustomSelect";

const NAV = [
  ["/", "Overview"], ["/campaigns", "Campaigns"], ["/diagnose", "Diagnose"], ["/plan", "Plan"], ["/execution", "Execute"],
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
    <header className="app-header">
      <div className="app-header-inner">
        <Link href={`/${qs({})}`} className="brand-lockup">
          <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
          <span>RISA <small>/ Growth Center</small></span>
        </Link>
        <nav className="segmented-control" aria-label="Sections">
          {NAV.map(([href, label]) => {
            const active = href === "/" ? path === "/" : path.startsWith(href);
            return <Link key={href} href={`${href}${qs({})}`} className={active ? "is-active" : ""} aria-current={active ? "page" : undefined}>{label}</Link>;
          })}
        </nav>
        <div className="app-controls">
          <label className="field">Data
            <CustomSelect ariaLabel="Data set" className="shell-select-data" value={ds} onChange={(value) => go({ ds: value, asOf: null })} options={[{ value: "orig2025", label: "2025 source data" }, { value: "plan2026", label: "2026 plan · simulated demo" }]} />
          </label>
          <label className="field">As of
            <input type="date" className="inp" value={asOf} min={range[ds].min} max={range[ds].max} onChange={(e) => e.target.value && go({ asOf: e.target.value })} />
          </label>
          <label className="field">Acting as
            <CustomSelect ariaLabel="Acting as" className="shell-select-actor" value={actor} onChange={(value) => { setActor(value); document.cookie = `actor=${encodeURIComponent(value)}; path=/; max-age=31536000`; router.refresh(); }} options={ACTORS.map((a) => ({ value: a, label: a }))} />
          </label>
          <button onClick={reset} disabled={resetting} className="btn-secondary">{resetting ? "Resetting…" : "Reset data"}</button>
        </div>
      </div>
    </header>
  );
}
