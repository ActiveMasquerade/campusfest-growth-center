"use client";
const S: Record<string, [string, string]> = {
  Scale: ["bg-emerald-50 text-emerald-800 ring-1 ring-emerald-300", "▲"],
  Watch: ["bg-slate-100 text-slate-700 ring-1 ring-slate-300", "●"],
  Change: ["bg-amber-50 text-amber-900 ring-1 ring-amber-300", "◆"],
  Stop: ["bg-red-50 text-red-800 ring-1 ring-red-300", "■"],
};
export function FlagBadgeClient({ flag }: { flag: string }) {
  const [c, i] = S[flag] ?? S.Watch;
  return <span className={`tag ${c}`}><span aria-hidden>{i}</span>{flag}</span>;
}
