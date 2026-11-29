import type { Metadata } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Shell } from "@/components/Shell";
import { Copilot } from "@/components/Copilot";
import { getRanges } from "@/lib/metrics";

const sans = Geist({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = { title: { default: "Growth Center · CampusFest", template: "%s · Growth Center" }, description: "Attendee growth dashboard, campaign & task manager and AI copilot for CampusFest (RISA Growth APM, Challenge A)" };
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const range = await getRanges();
  const def = { orig2025: range.orig2025.def, plan2026: range.plan2026.def };
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-screen antialiased">
        <Suspense>
          <Shell range={range} defaultAsOf={def} />
        </Suspense>
        <main className="app-main">{children}</main>
        <Suspense>
          <Copilot defaultAsOf={def} />
        </Suspense>
      </body>
    </html>
  );
}
