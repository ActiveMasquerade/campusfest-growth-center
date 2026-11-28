/**
 * Generates the README's metric charts (SVG) directly from the metrics layer,
 * so the documentation shows exactly what the app computes. Usage: npx tsx scripts/make-charts.ts
 */
import fs from "node:fs";
import { getCampaignMetrics, getData, getFunnel, getKpis, getPace, planProjection } from "../src/lib/metrics";

const OUT = "docs/charts";
const C = { ink: "#101114", ink2: "#33363d", muted: "#6b707a", faint: "#9a9fa8", line: "#e6e8ec", accent: "#ff4a1c", accentTint: "#ffd9cc", lilac: "#8b7cf6", gray: "#c4c8cf", good: "#149e61" };
const FONT = `font-family="Geist, Inter, -apple-system, Segoe UI, sans-serif"`;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const n = (v: number) => v.toLocaleString("en-IN");

function frame(w: number, h: number, title: string, sub: string, body: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" ${FONT}>
<rect width="${w}" height="${h}" rx="16" fill="#ffffff"/>
<text x="28" y="40" font-size="17" font-weight="600" fill="${C.ink}">${esc(title)}</text>
<text x="28" y="62" font-size="12.5" fill="${C.muted}">${esc(sub)}</text>
${body}
</svg>`;
}

function hbars(rows: { label: string; value: number; color: string; note?: string }[], opts: { x0: number; y0: number; w: number; rowH: number; fmt: (v: number) => string }) {
  const max = Math.max(...rows.map((r) => r.value));
  return rows.map((r, i) => {
    const y = opts.y0 + i * opts.rowH;
    const bw = Math.max(2, (r.value / max) * opts.w);
    return `<text x="${opts.x0 - 12}" y="${y + opts.rowH / 2 + 4}" font-size="12.5" fill="${C.ink2}" text-anchor="end">${esc(r.label)}</text>
<rect x="${opts.x0}" y="${y + 5}" width="${opts.w}" height="${opts.rowH - 10}" rx="6" fill="#f3f4f6"/>
<rect x="${opts.x0}" y="${y + 5}" width="${bw}" height="${opts.rowH - 10}" rx="6" fill="${r.color}"/>
<text x="${opts.x0 + bw + 8}" y="${y + opts.rowH / 2 + 4}" font-size="12.5" font-weight="600" fill="${C.ink}">${esc(opts.fmt(r.value))}${r.note ? `<tspan font-weight="400" fill="${C.muted}">  ${esc(r.note)}</tspan>` : ""}</text>`;
  }).join("\n");
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const d = await getData("orig2025");
  const asOf = "2025-04-20";
  const k = getKpis(d, asOf);
  const f = getFunnel(d, asOf);
  const cm = getCampaignMetrics(d, asOf).campaigns;

  // 1. People funnel
  const st = (s: string) => f.identified_stages.find((x) => x.stage === s)!.value;
  const fRows = [
    { label: "Identified", value: st("identified"), color: C.accentTint },
    { label: "Started form", value: st("form_started"), color: C.accent },
    { label: "Registered", value: st("registered"), color: C.accent },
    { label: "Confirmed", value: st("confirmed"), color: C.accent },
    { label: "Attended (registered)", value: st("attended"), color: C.accent, note: `show rate ${(k.show_rate_registered_to_attended! * 100).toFixed(1)}%` },
    { label: "+ Walk-ins", value: f.walk_in_visitors ?? 0, color: C.lilac },
    { label: "= Unique visitors", value: k.unique_verified_visitors, color: C.ink, note: `${(k.pct_to_target!.visitors! * 100).toFixed(1)}% of ${n(k.targets!.visitors)} target` },
  ];
  fs.writeFileSync(`${OUT}/funnel.svg`, frame(860, 90 + fRows.length * 40 + 20, "People funnel · CampusFest 2025", "External, deduplicated, verified people as of 20 Apr 2025. Biggest loss: registered → attended (875 people).", hbars(fRows, { x0: 200, y0: 86, w: 470, rowH: 40, fmt: n })));

  // 2. Cost per visitor by campaign
  const byCpv = [...cm].sort((a, b) => (a.cost_per_visitor ?? 0) - (b.cost_per_visitor ?? 0));
  const cRows = byCpv.map((c) => ({ label: c.name, value: Math.round(c.cost_per_visitor ?? 0), color: (c.show_rate ?? 0) < 0.6 ? C.accent : C.ink, note: `show rate ${((c.show_rate ?? 0) * 100).toFixed(1)}%` }));
  fs.writeFileSync(`${OUT}/cost-per-visitor.svg`, frame(860, 90 + cRows.length * 40 + 20, "Cost per verified visitor by campaign", "Orange = show rate below 60%. Blended: ₹133.7 per visitor.", hbars(cRows, { x0: 200, y0: 86, w: 430, rowH: 40, fmt: (v) => `₹${n(v)}` })));

  // 3. Share of spend vs share of registered visitors
  const W = 860, H = 380, x0 = 70, y0 = 96, ch = 220, gw = (W - x0 - 40) / cm.length;
  const maxShare = Math.max(...cm.flatMap((c) => [c.share_of_spend ?? 0, c.share_of_registered_visitors ?? 0]));
  const bars = [...cm].sort((a, b) => (b.share_of_spend ?? 0) - (a.share_of_spend ?? 0)).map((c, i) => {
    const gx = x0 + i * gw + 10, bw = (gw - 28) / 2;
    const hs = ((c.share_of_spend ?? 0) / maxShare) * ch, hv = ((c.share_of_registered_visitors ?? 0) / maxShare) * ch;
    return `<rect x="${gx}" y="${y0 + ch - hs}" width="${bw}" height="${hs}" rx="5" fill="${C.gray}"/>
<rect x="${gx + bw + 4}" y="${y0 + ch - hv}" width="${bw}" height="${hv}" rx="5" fill="${C.accent}"/>
<text x="${gx + bw / 2}" y="${y0 + ch - hs - 6}" font-size="11" fill="${C.muted}" text-anchor="middle">${Math.round((c.share_of_spend ?? 0) * 100)}%</text>
<text x="${gx + bw * 1.5 + 4}" y="${y0 + ch - hv - 6}" font-size="11" font-weight="600" fill="${C.ink}" text-anchor="middle">${Math.round((c.share_of_registered_visitors ?? 0) * 100)}%</text>
<text x="${gx + bw + 2}" y="${y0 + ch + 20}" font-size="12" fill="${C.ink2}" text-anchor="middle">${esc(c.name.split(" ")[0])}</text>`;
  }).join("\n");
  const legend = `<rect x="${W - 300}" y="30" width="12" height="12" rx="3" fill="${C.gray}"/><text x="${W - 282}" y="41" font-size="12" fill="${C.muted}">Share of spend</text>
<rect x="${W - 180}" y="30" width="12" height="12" rx="3" fill="${C.accent}"/><text x="${W - 162}" y="41" font-size="12" fill="${C.muted}">Share of registered visitors</text>`;
  fs.writeFileSync(`${OUT}/spend-vs-visitors.svg`, frame(W, H, "Where the money went vs where attendees came from", "Paid Social and Creators: 55% of spend, 27% of registered visitors.", `${legend}<line x1="${x0}" y1="${y0 + ch}" x2="${W - 40}" y2="${y0 + ch}" stroke="${C.line}"/>${bars}`));

  // 4. 2025 vs 2026 plan
  const p26 = await getData("plan2026");
  const base = await planProjection(p26, [], undefined, "base");
  const stretch = await planProjection(p26, [], undefined, "stretch");
  const cols = [
    { label: "2025 actual", v: k.unique_verified_visitors, cpa: k.cost_per_visitor_inr!, color: C.gray },
    { label: "2026 base", v: base.current_plan.visitors, cpa: base.current_plan.cost_per_attendee!, color: C.accent },
    { label: "2026 stretch", v: stretch.current_plan.visitors, cpa: stretch.current_plan.cost_per_attendee!, color: C.ink },
  ];
  const pmax = Math.max(...cols.map((c) => c.v)), pch = 210, pW = 860, pcw = 150;
  const pbars = cols.map((c, i) => {
    const x = 140 + i * 220, h = (c.v / pmax) * pch, y = 96 + pch - h;
    return `<rect x="${x}" y="${y}" width="${pcw}" height="${h}" rx="10" fill="${c.color}"/>
<text x="${x + pcw / 2}" y="${y - 12}" font-size="22" font-weight="300" fill="${C.ink}" text-anchor="middle">${n(c.v)}</text>
<text x="${x + pcw / 2}" y="${96 + pch + 22}" font-size="13" font-weight="600" fill="${C.ink2}" text-anchor="middle">${c.label}</text>
<text x="${x + pcw / 2}" y="${96 + pch + 40}" font-size="12" fill="${C.muted}" text-anchor="middle">₹${c.cpa.toFixed(1)} per attendee</text>`;
  }).join("\n");
  fs.writeFileSync(`${OUT}/plan-2026.svg`, frame(pW, 380, "Verified unique attendees: 2025 vs 2026 plan (same ₹3.0L budget)", "Planning model from 2025 per-channel actuals; multipliers are labelled assumptions.", pbars));

  // 5. Pace vs target (registrations)
  const pace = getPace(d, asOf);
  const lW = 860, lH = 360, lx0 = 70, ly0 = 90, lw = lW - lx0 - 40, lh = 210;
  const lmax = Math.max(...pace.map((x) => Math.max(x.registrations, x.target_registrations ?? 0)));
  const px = (i: number) => lx0 + (i / (pace.length - 1)) * lw, py = (v: number) => ly0 + lh - (v / lmax) * lh;
  const path = (key: "registrations" | "target_registrations") => pace.map((x, i) => `${i ? "L" : "M"}${px(i).toFixed(1)},${py(x[key] ?? 0).toFixed(1)}`).join(" ");
  const ticks = [0, 800, 1600, 2400, 3200].map((t) => `<line x1="${lx0}" y1="${py(t)}" x2="${lx0 + lw}" y2="${py(t)}" stroke="${C.line}"/><text x="${lx0 - 8}" y="${py(t) + 4}" font-size="11" fill="${C.faint}" text-anchor="end">${n(t)}</text>`).join("");
  const mi = pace.findIndex((x) => x.date === "2025-03-15");
  const months = ["2025-01-15", "2025-02-01", "2025-03-01", "2025-04-01", "2025-04-20"].map((dt) => { const i = pace.findIndex((x) => x.date === dt); return i < 0 ? "" : `<text x="${px(i)}" y="${ly0 + lh + 20}" font-size="11" fill="${C.faint}" text-anchor="middle">${dt.slice(5)}</text>`; }).join("");
  const lineLegend = `<line x1="${lW - 330}" y1="36" x2="${lW - 310}" y2="36" stroke="${C.accent}" stroke-width="2.5"/><text x="${lW - 304}" y="40" font-size="12" fill="${C.muted}">Registered (cumulative)</text>
<line x1="${lW - 160}" y1="36" x2="${lW - 140}" y2="36" stroke="${C.faint}" stroke-width="2" stroke-dasharray="5 4"/><text x="${lW - 134}" y="40" font-size="12" fill="${C.muted}">Target path</text>`;
  fs.writeFileSync(`${OUT}/pace.svg`, frame(lW, lH, "Registrations vs target path · 2025", "The target steps up on 15 Mar when the revised plan (3,200) replaces the launch plan (2,800). Final: 2,800 = 87.5%.",
    `${lineLegend}${ticks}${months}<path d="${path("target_registrations")}" fill="none" stroke="${C.faint}" stroke-width="2" stroke-dasharray="5 4"/><path d="${path("registrations")}" fill="none" stroke="${C.accent}" stroke-width="2.5"/>${mi > 0 ? `<line x1="${px(mi)}" y1="${ly0}" x2="${px(mi)}" y2="${ly0 + lh}" stroke="${C.lilac}" stroke-dasharray="2 3"/><text x="${px(mi) + 6}" y="${ly0 + 12}" font-size="11" fill="${C.lilac}">revised plan</text>` : ""}`));

  console.log("charts:", fs.readdirSync(OUT).join(", "));
})();
