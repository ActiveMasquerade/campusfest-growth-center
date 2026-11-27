import type { ReactNode } from "react";

export function KpiCard({ label, value, target, pctToTarget, projection, sub, warn }: { label: string; value: string; target?: string | null; pctToTarget?: number | null; projection?: string | null; sub?: ReactNode; warn?: boolean }) {
  const p = pctToTarget ?? null;
  return (
    <div className="card flex flex-col gap-1">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="text-2xl font-semibold tabular-nums text-slate-900">{value}</div>
      {target && (
        <div className="text-xs text-slate-600">
          Target {target}{p !== null && <> · <span className={warn ? "font-semibold text-red-700" : "font-medium"}>{(p * 100).toFixed(1)}%</span></>}
          {p !== null && <div className="mt-1 h-1.5 w-full rounded-full bg-slate-100"><div className="h-1.5 rounded-full" style={{ width: `${Math.min(100, p * 100)}%`, background: warn ? "var(--critical)" : "var(--series-1)" }} /></div>}
        </div>
      )}
      {projection && <div className="text-xs text-slate-500">Projected: <span className="font-medium text-slate-700">{projection}</span></div>}
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

const FLAG_STYLE: Record<string, { bg: string; icon: string }> = {
  Scale: { bg: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-300", icon: "▲" },
  Watch: { bg: "bg-slate-100 text-slate-700 ring-1 ring-slate-300", icon: "●" },
  Change: { bg: "bg-amber-50 text-amber-900 ring-1 ring-amber-300", icon: "◆" },
  Stop: { bg: "bg-red-50 text-red-800 ring-1 ring-red-300", icon: "■" },
};
export function FlagBadge({ flag, title }: { flag: string; title?: string }) {
  const s = FLAG_STYLE[flag] ?? FLAG_STYLE.Watch;
  return <span title={title} className={`tag ${s.bg}`}><span aria-hidden>{s.icon}</span>{flag}</span>;
}

export function Section({ title, sub, children, right }: { title: string; sub?: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="card">
      <div className="mb-3 flex flex-wrap items-start gap-2">
        <div><h2 className="h2">{title}</h2>{sub && <p className="muted">{sub}</p>}</div>
        {right && <div className="ml-auto">{right}</div>}
      </div>
      {children}
    </section>
  );
}

export function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  return <div className={`rounded-lg px-3 py-2 text-sm ${tone === "warn" ? "border border-amber-300 bg-amber-50 text-amber-900" : "border border-slate-200 bg-slate-50 text-slate-700"}`}>{children}</div>;
}
