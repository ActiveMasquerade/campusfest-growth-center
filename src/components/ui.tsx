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

type Tone = "good" | "bad" | "warn" | "neutral";
export const toneForPct = (p: number | null | undefined): Tone => (p === null || p === undefined ? "neutral" : p >= 1 ? "good" : p >= 0.9 ? "warn" : "bad");

export function Delta({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`delta delta-${tone}`}>{children}</span>;
}

/** One KPI cell: label, thin oversized number, a tinted "% of target" pill and a hairline meter. */
export function KpiCell({ label, value, target, pctToTarget, sub, invert }: { label: string; value: string; target?: string | null; pctToTarget?: number | null; sub?: ReactNode; invert?: boolean }) {
  const p = pctToTarget ?? null;
  const tone: Tone = p === null ? "neutral" : invert ? (p <= 1 ? "good" : "bad") : toneForPct(p);
  return (
    <div className="kpi-cell">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {target && p !== null ? (
        <>
          <div className="kpi-meta"><Delta tone={tone}>{(p * 100).toFixed(1)}%</Delta><span>of {target} {invert ? "budget" : "target"}</span></div>
          <div className={`meter ${tone === "bad" || tone === "warn" ? "is-warn" : ""}`}><span style={{ width: `${Math.min(100, p * 100)}%` }} /></div>
        </>
      ) : null}
      {sub && <div className="kpi-meta">{sub}</div>}
    </div>
  );
}

export function KpiStrip({ children, cols }: { children: ReactNode; cols?: number }) {
  return <div className="kpi-strip" style={cols ? ({ "--cols": cols } as React.CSSProperties) : undefined}>{children}</div>;
}

/** Stand-alone KPI tile (used where a strip doesn't fit). */
export function KpiCard({ label, value, target, pctToTarget, projection, sub, warn }: { label: string; value: string; target?: string | null; pctToTarget?: number | null; projection?: string | null; sub?: ReactNode; warn?: boolean }) {
  const p = pctToTarget ?? null;
  return (
    <div className="kpi">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {target && p !== null && <div className="kpi-meta"><Delta tone={warn ? "bad" : toneForPct(p)}>{(p * 100).toFixed(1)}%</Delta><span>of {target}</span></div>}
      {projection && <div className="kpi-meta">Projected <b>{projection}</b></div>}
      {sub && <div className="kpi-meta">{sub}</div>}
    </div>
  );
}

/** Vertical hatched funnel with drop-off badges between steps. */
export function Funnel({ steps }: { steps: { label: string; value: number; extra?: boolean }[] }) {
  const max = Math.max(1, ...steps.map((s) => s.value));
  return (
    <div className="funnel" style={{ "--steps": steps.length } as React.CSSProperties}>
      {steps.map((s, i) => {
        const prev = i > 0 && !s.extra ? steps[i - 1].value : null;
        const drop = prev ? (prev - s.value) / prev : null;
        const h = Math.max(6, (s.value / max) * 100);
        return (
          <div key={s.label} className={`funnel-col ${s.extra ? "is-extra" : ""}`}>
            <div className="funnel-track">
              {drop !== null && drop > 0.0005 && <span className="funnel-drop" style={{ bottom: `calc(${Math.min(h, 84)}% + 8px)` }}>▼ {(drop * 100).toFixed(1)}%</span>}
              <div className={`funnel-bar ${h < 14 ? "is-short" : ""}`} style={{ height: `${h}%` }}><span>{s.value.toLocaleString("en-IN")}</span></div>
            </div>
            <div className="funnel-label">{s.label}</div>
          </div>
        );
      })}
    </div>
  );
}

/** Folder-style goal tiles: on track / at risk / off track vs the target in effect. */
export function GoalTiles({ goals }: { goals: { name: string; pct: number | null; detail: string; invert?: boolean }[] }) {
  return (
    <div className="goals" style={{ "--goals": goals.length } as React.CSSProperties}>
      {goals.map((g) => {
        const p = g.pct;
        const state = p === null ? "no-target" : g.invert ? (p <= 1 ? "on-track" : "off-track") : p >= 1 ? "on-track" : p >= 0.9 ? "at-risk" : "off-track";
        const label = { "on-track": "On track", "at-risk": "At risk", "off-track": "Off track", "no-target": "No target" }[state];
        return (
          <div key={g.name} className={`goal ${state}`}>
            <div className="goal-state">{label}</div>
            <div className="goal-value">{p === null ? "—" : `${(p * 100).toFixed(1)}%`}</div>
            <div className="goal-name"><b>{g.name}</b><br />{g.detail}</div>
          </div>
        );
      })}
    </div>
  );
}

/** Tiny inline trend line (server-rendered SVG). */
export function Sparkline({ values, width = 96, height = 26, color = "var(--accent)" }: { values: number[]; width?: number; height?: number; color?: string }) {
  if (values.length < 2) return <span className="fine">—</span>;
  const max = Math.max(...values, 1);
  const step = width / (values.length - 1);
  const pts = values.map((v, i) => [i * step, height - 2 - (v / max) * (height - 4)]);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  return (
    <svg className="spark" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <path className="spark-area" d={`${line} L${width},${height} L0,${height} Z`} style={{ fill: color }} />
      <path d={line} style={{ stroke: color }} />
    </svg>
  );
}

export function Insight({ children }: { children: ReactNode }) {
  return <div className="insight"><span className="insight-icon" aria-hidden="true">i</span><span>{children}</span></div>;
}

export function CardLink({ href, label }: { href: string; label: string }) {
  return <Link href={href} className="icon-btn" aria-label={label} title={label}><svg viewBox="0 0 16 16"><path d="M5 11 11 5M6 5h5v5" /></svg></Link>;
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
