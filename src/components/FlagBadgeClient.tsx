"use client";
const S: Record<string, [string, string]> = {
  Scale: ["scale", "▲"],
  Watch: ["watch", "●"],
  Change: ["change", "◆"],
  Stop: ["stop", "■"],
};
export function FlagBadgeClient({ flag }: { flag: string }) {
  const [status, i] = S[flag] ?? S.Watch;
  return <span className={`tag flag-badge flag-${status}`}><span aria-hidden>{i}</span>{flag}</span>;
}
