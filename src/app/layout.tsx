import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import { Shell } from "@/components/Shell";
import { Copilot } from "@/components/Copilot";
import { getRanges } from "@/lib/metrics";

export const metadata: Metadata = { title: "Growth Center · CampusFest", description: "Attendee growth dashboard, campaign & task manager and AI copilot" };
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const range = await getRanges();
  const def = { orig2025: range.orig2025.def, plan2026: range.plan2026.def };
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <Suspense>
          <Shell range={range} defaultAsOf={def} />
        </Suspense>
        <main className="mx-auto max-w-[1400px] px-4 py-6">{children}</main>
        <Suspense>
          <Copilot defaultAsOf={def} />
        </Suspense>
      </body>
    </html>
  );
}
