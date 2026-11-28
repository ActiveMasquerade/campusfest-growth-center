"use client";
const S: Record<string, [string, string]> = { Scale: ["scale", "▲"], Watch: ["watch", "●"], Change: ["change", "◆"], Stop: ["stop", "■"] };
export function FlagBadgeClient({ flag, title }: { flag: string; title?: string }) {
  const [status, icon] = S[flag] ?? S.Watch;
  return <span title={title} className={`tag flag-badge flag-${status}`}><span aria-hidden>{icon}</span>{flag}</span>;
}
