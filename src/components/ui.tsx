import type { ReactNode } from "react";
import Link from "next/link";
export { FlagBadgeClient as FlagBadge } from "./FlagBadgeClient";

/** Standard page header: eyebrow · title · context line · actions. Used on every page. */
export function PageHeader({ eyebrow, title, sub, actions, back }: { eyebrow: string; title: ReactNode; sub?: ReactNode; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="page-head">
      <div className="min-w-0">
        {back && <Link className="back-link" href={back.href}>← {back.label}</Link>}
        <p className="page-eyebrow">{eyebrow}</p>
        <h1 className="page-title">{title}</h1>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function KpiCard({ label, value, target, pctToTarget, projection, sub, warn }: { label: string; value: string; target?: string | null; pctToTarget?: number | null; projection?: string | null; sub?: ReactNode; warn?: boolean }) {
  const p = pctToTarget ?? null;
  return (
    <div className="kpi">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {target && <div className="kpi-meta">Target {target}{p !== null && <> · <b className={warn ? "text-red-700" : ""}>{(p * 100).toFixed(1)}%</b></>}</div>}
      {target && p !== null && <div className={`kpi-bar ${warn ? "is-warn" : ""}`}><span style={{ width: `${Math.min(100, p * 100)}%` }} /></div>}
      {projection && <div className="kpi-meta">Projected <b>{projection}</b></div>}
      {sub && <div className="kpi-meta">{sub}</div>}
    </div>
  );
}

export function Section({ title, sub, children, right, className = "" }: { title: string; sub?: ReactNode; children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      <div className="section-head">
        <div><h2 className="h2">{title}</h2>{sub && <p className="muted">{sub}</p>}</div>
        {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
      </div>
      {children}
    </section>
  );
}

export function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  return <div className={`note ${tone === "warn" ? "note-warn" : ""}`}>{children}</div>;
}

export function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return <div><div className="stat-label">{label}</div><div className={`stat-value ${warn ? "text-red-700" : ""}`}>{value}</div></div>;
}
