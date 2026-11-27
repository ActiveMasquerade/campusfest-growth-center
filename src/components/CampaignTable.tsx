"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { FlagBadgeClient } from "./FlagBadgeClient";

type Row = Record<string, unknown> & { campaign_id: string; name: string; flag: string; reason: string };
const COLS: { key: string; label: string; fmt: "inr" | "num" | "pct" | "text" }[] = [
  { key: "spend_inr", label: "Spend", fmt: "inr" },
  { key: "budget_used", label: "Budget used", fmt: "pct" },
  { key: "impressions", label: "Impr.", fmt: "num" },
  { key: "clicks", label: "Clicks", fmt: "num" },
  { key: "ctr", label: "CTR", fmt: "pct" },
  { key: "identified", label: "Identified", fmt: "num" },
  { key: "registrants", label: "Registrants", fmt: "num" },
  { key: "confirm_rate", label: "Confirm %", fmt: "pct" },
  { key: "visitors", label: "Visitors", fmt: "num" },
  { key: "show_rate", label: "Reg→Visit", fmt: "pct" },
  { key: "cost_per_reg", label: "₹/reg", fmt: "inr" },
  { key: "cost_per_visitor", label: "₹/visitor", fmt: "inr" },
  { key: "cost_per_reg_30d", label: "₹/reg 30d", fmt: "inr" },
  { key: "opt_out_rate", label: "Opt-out", fmt: "pct" },
  { key: "form_completion", label: "Form compl.", fmt: "pct" },
];
const f = (v: unknown, t: string) => {
  if (v === null || v === undefined) return "—";
  const n = Number(v);
  if (t === "inr") return "₹" + Math.round(n).toLocaleString("en-IN");
  if (t === "pct") return (n * 100).toFixed(1) + "%";
  if (t === "num") return n.toLocaleString("en-IN");
  return String(v);
};

export function CampaignTable({ rows, unattributed }: { rows: Row[]; unattributed: { identified: number; walk_in_visitors: number } }) {
  const sp = useSearchParams();
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: "spend_inr", dir: -1 });
  const sorted = useMemo(() => [...rows].sort((a, b) => {
    const av = a[sort.key], bv = b[sort.key];
    if (av === null || av === undefined) return 1;
    if (bv === null || bv === undefined) return -1;
    return (typeof av === "string" ? String(av).localeCompare(String(bv)) : Number(av) - Number(bv)) * sort.dir;
  }), [rows, sort]);
  const th = (key: string, label: string, num = true) => (
    <th className={`${num ? "num" : ""} cursor-pointer select-none hover:text-slate-900`} onClick={() => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : -1 }))}>
      {label}{sort.key === key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
    </th>
  );
  return (
    <div className="overflow-x-auto">
      <table className="tbl">
        <thead><tr>{th("flag", "Health", false)}{th("campaign_id", "Campaign", false)}{th("owner", "Owner", false)}{COLS.map((c) => <th key={c.key} className="num cursor-pointer" onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? (s.dir === 1 ? -1 : 1) : -1 }))}>{c.label}{sort.key === c.key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}</th>)}</tr></thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.campaign_id} className="hover:bg-slate-50">
              <td title={r.reason}><FlagBadgeClient flag={r.flag} /></td>
              <td><Link className="font-medium text-blue-700 hover:underline" href={`/campaigns/${r.campaign_id}?${sp.toString()}`}>{r.campaign_id} {r.name}</Link></td>
              <td>{String(r.owner)}</td>
              {COLS.map((c) => <td key={c.key} className="num">{f(r[c.key], c.fmt)}</td>)}
            </tr>
          ))}
          <tr className="text-slate-500">
            <td /><td>Unattributed walk-ins / no first campaign</td><td />
            {COLS.map((c) => <td key={c.key} className="num">{c.key === "identified" ? unattributed.identified.toLocaleString("en-IN") : c.key === "visitors" ? unattributed.walk_in_visitors.toLocaleString("en-IN") : "n/a"}</td>)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
