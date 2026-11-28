"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { callMutate } from "./client-api";
import { CustomSelect } from "./CustomSelect";

const NAV = [
  ["/", "Overview", "M3 12h4l3-8 4 16 3-8h4"],
  ["/campaigns", "Campaigns", "M4 19V9m6 10V5m6 14v-7m4 7H2"],
  ["/diagnose", "Diagnose", "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Zm4.6-1.9L20 20"],
  ["/plan", "Plan & allocate", "M4 6h16M4 12h10M4 18h6m8-3v6m-3-3h6"],
  ["/execution", "Execute", "M9 11l3 3 8-8M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"],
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
    <aside className="app-sidebar">
      <Link href={`/${qs({})}`} className="brand-lockup">
        <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
        <span>RISA Growth<small>CampusFest · Chennai</small></span>
      </Link>
      <div>
        <p className="side-label">Workspace</p>
        <nav className="side-nav" aria-label="Sections">
          {NAV.map(([href, label, icon]) => {
            const active = href === "/" ? path === "/" : path.startsWith(href);
            return (
              <Link key={href} href={`${href}${qs({})}`} className={active ? "is-active" : ""} aria-current={active ? "page" : undefined}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>{label}
              </Link>
            );
          })}
        </nav>
      </div>
      <div>
        <p className="side-label">Context</p>
        <div className="side-controls">
          <label className="field">Dataset
            <CustomSelect ariaLabel="Data set" value={ds} onChange={(value) => go({ ds: value, asOf: null })} options={[{ value: "orig2025", label: "2025 source data" }, { value: "plan2026", label: "2026 plan · simulated demo" }]} />
          </label>
          <label className="field">As of (end of day IST)
            <input type="date" className="inp" value={asOf} min={range[ds].min} max={range[ds].max} onChange={(e) => e.target.value && go({ asOf: e.target.value })} />
          </label>
          <label className="field">Acting as
            <CustomSelect ariaLabel="Acting as" value={actor} onChange={(value) => { setActor(value); document.cookie = `actor=${encodeURIComponent(value)}; path=/; max-age=31536000`; router.refresh(); }} options={ACTORS.map((a) => ({ value: a, label: a }))} />
          </label>
          <button onClick={reset} disabled={resetting} className="btn-secondary">{resetting ? "Resetting…" : "Reset to original data"}</button>
        </div>
      </div>
      <p className="side-foot">Every number comes from one metrics layer shared by the dashboard and the copilot.</p>
    </aside>
  );
}
