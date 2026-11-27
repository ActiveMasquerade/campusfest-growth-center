import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import { Shell } from "@/components/Shell";
import { Copilot } from "@/components/Copilot";
import { defaultAsOf, getData } from "@/lib/metrics";

export const metadata: Metadata = { title: "Growth Center · CampusFest", description: "Attendee growth dashboard, campaign & task manager and AI copilot" };
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [a, b] = await Promise.all([getData("orig2025"), getData("plan2026")]);
  const range = {
    orig2025: { min: a.event.history_start, max: a.event.history_end, def: defaultAsOf(a) },
    plan2026: { min: b.event.history_start, max: b.event.history_end, def: defaultAsOf(b) },
  };
  const def = { orig2025: range.orig2025.def, plan2026: range.plan2026.def };
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <Suspense>
          <Shell range={range} defaultAsOf={def} />
        </Suspense>
        <main className="mx-auto max-w-[1400px] px-4 py-5">{children}</main>
        <Suspense>
          <Copilot defaultAsOf={def} />
        </Suspense>
      </body>
    </html>
  );
}
