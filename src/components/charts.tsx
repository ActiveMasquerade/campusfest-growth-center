"use client";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const AXIS = { fontSize: 11, fill: "var(--chart-axis)" };
const GRID = "var(--chart-grid)";
const TOOLTIP = { backgroundColor: "#fff", border: "1px solid var(--line)", borderRadius: 8, color: "var(--ink)", fontSize: 12, boxShadow: "0 8px 24px rgb(16 24 40 / 12%)" };
const fmtN = (v: number) => (Math.abs(v) >= 100000 ? `${(v / 100000).toFixed(1)}L` : Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : String(Math.round(v * 10) / 10));
const fmtFull = (v: unknown) => (typeof v === "number" ? v.toLocaleString("en-IN", { maximumFractionDigits: 1 }) : String(v ?? "—"));

type PacePoint = { date: string; identified: number; registrations: number; spend: number; target_identified: number | null; target_registrations: number | null; target_spend: number | null; target_version: string | null };

export function PaceChart({ data, eventDate }: { data: PacePoint[]; eventDate: string }) {
  const [metric, setMetric] = useState<"registrations" | "identified" | "spend">("registrations");
  const tk = `target_${metric}` as const;
  const label = { registrations: "Registered people", identified: "Identified people", spend: "Net spend ₹" }[metric];
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="segmented-control segmented-sm" role="group" aria-label="Pace metric">
          {(["registrations", "identified", "spend"] as const).map((m) => (
            <button key={m} type="button" aria-pressed={metric === m} onClick={() => setMetric(m)} className={metric === m ? "is-active" : ""}>{m === "spend" ? "Spend" : m[0].toUpperCase() + m.slice(1)}</button>
          ))}
        </div>
        <span className="fine flex items-center gap-1.5"><span className="inline-block h-0.5 w-5" style={{ background: "var(--series-1)" }} /> Actual (cumulative)</span>
        <span className="fine flex items-center gap-1.5"><span className="inline-block w-5 border-t-2 border-dashed" style={{ borderColor: "var(--target)" }} /> Target path</span>
      </div>
      <div className="h-64">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="date" tick={AXIS} tickFormatter={(d: string) => d.slice(5)} minTickGap={28} />
            <YAxis tick={AXIS} tickFormatter={fmtN} width={44} />
            <Tooltip contentStyle={TOOLTIP} formatter={(v, n) => [fmtFull(v), n === tk ? "Target curve" : label]} labelFormatter={(l, p) => `${l}${p?.[0]?.payload?.target_version ? ` · ${p[0].payload.target_version}` : ""}${String(l ?? "") >= eventDate ? " (event)" : ""}`} />
            <Line type="monotone" dataKey={tk} stroke="var(--target)" strokeDasharray="5 4" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line type="monotone" dataKey={metric} stroke="var(--series-1)" strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function HBar({ data, height = 220, valueLabel = "People", color = "var(--series-1)" }: { data: { label: string; value: number; note?: string }[]; height?: number; valueLabel?: string; color?: string }) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 56, left: 8, bottom: 4 }} barCategoryGap={6}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="label" tick={{ ...AXIS, fill: "var(--chart-label)" }} width={200} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={TOOLTIP} formatter={(v) => [fmtFull(v), valueLabel]} cursor={{ fill: "#f3f4f6" }} />
          <Bar dataKey="value" fill={color} radius={[0, 4, 4, 0]} isAnimationActive={false}>
            <LabelList dataKey="value" position="right" formatter={(v) => fmtFull(v)} style={{ fontSize: 11, fill: "var(--chart-label)", fontWeight: 600 }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Bars({ data, xKey, yKey, label, height = 200, highlight, money = false }: { data: Record<string, unknown>[]; xKey: string; yKey: string; label: string; height?: number; highlight?: { key: string; op: ">" | "<="; value: number }; money?: boolean }) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 18, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey={xKey} tick={AXIS} axisLine={{ stroke: GRID }} tickLine={false} />
          <YAxis tick={AXIS} tickFormatter={fmtN} width={44} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={TOOLTIP} formatter={(v) => [(money ? "₹" : "") + fmtFull(v), label]} cursor={{ fill: "#f3f4f6" }} />
          <Bar dataKey={yKey} radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {data.map((r, i) => <Cell key={i} fill={highlight && (highlight.op === ">" ? Number(r[highlight.key]) > highlight.value : Number(r[highlight.key]) <= highlight.value) ? "var(--series-2)" : "var(--series-1)"} />)}
            <LabelList dataKey={yKey} position="top" formatter={(v) => (v === null || v === undefined ? "" : (money ? "₹" : "") + fmtN(Number(v)))} style={{ fontSize: 10, fill: "var(--chart-label)" }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TrendLines({ data, lines, height = 220 }: { data: Record<string, unknown>[]; lines: { key: string; label: string; color: string }[]; height?: number }) {
  return (
    <div>
      <div className="fine mb-2 flex gap-3">
        {lines.map((l) => <span key={l.key} className="flex items-center gap-1"><span className="inline-block h-0.5 w-4" style={{ background: l.color }} />{l.label}</span>)}
      </div>
      <div style={{ height }}>
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="period" tick={AXIS} tickFormatter={(d: string) => d.slice(5)} minTickGap={24} />
            <YAxis tick={AXIS} tickFormatter={fmtN} width={40} />
            <Tooltip contentStyle={TOOLTIP} formatter={(v, n) => [fmtFull(v), lines.find((l) => l.key === n)?.label ?? n]} />
            {lines.map((l) => <Line key={l.key} type="monotone" dataKey={l.key} stroke={l.color} strokeWidth={2} dot={false} isAnimationActive={false} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
