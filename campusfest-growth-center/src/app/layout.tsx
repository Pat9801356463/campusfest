import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import Header from "@/components/Header";
import Copilot from "@/components/Copilot";

export const metadata: Metadata = {
  title: "CampusFest Growth Center — Sponsorship",
  description: "Sponsorship growth command center: funnel analytics, campaign management and an embedded AI growth analyst.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Suspense fallback={<div className="h-12 border-b border-line bg-white" />}><Header /></Suspense>
        <main className="mx-auto max-w-7xl px-4 py-5 pb-24">{children}</main>
        <footer className="mx-auto max-w-7xl px-4 pb-8 text-xs text-muted">
          Synthetic CampusFest 2025 data (15 Jan – 20 Apr 2025). <b>Observed</b> = from the dataset · <b>Modelled</b> = computed from editable assumptions · <b>Entered</b> = team edits. Every number is computed on read from the same metrics layer the copilot uses.
        </footer>
        <Suspense><Copilot /></Suspense>
      </body>
    </html>
  );
}
