import type { Metadata } from "next";
import type React from "react";
import { IBM_Plex_Sans, Source_Serif_4 } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const plex = IBM_Plex_Sans({ variable: "--font-plex", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const serif = Source_Serif_4({ variable: "--font-source-serif", subsets: ["latin"], style: ["normal", "italic"] });

const SITE_URL =
  process.env.SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Verbatim Arena: the fact-checker that can't make things up",
  description: "Every verdict is pinned to an exact source quote that code has checked, or it says it doesn't know.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plex.variable} ${serif.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans overflow-x-hidden">
        <header className="no-print border-b border-line bg-paper/90 backdrop-blur sticky top-0 z-20">
          <div className="mx-auto max-w-6xl px-5 h-14 flex items-center justify-between gap-6">
            <Link href="/" className="flex items-baseline gap-1.5 text-[17px] tracking-tight">
              <span className="font-serif italic text-[19px]">Verbatim</span>
              <span className="font-semibold">Arena</span>
            </Link>
            <nav className="flex items-center gap-1 text-sm">
              <Link href="/" className="rounded-md px-3 py-1.5 text-soft hover:bg-sheet hover:text-ink">
                <span className="sm:hidden">Check</span>
                <span className="hidden sm:inline">Check a transcript</span>
              </Link>
              <Link href="/arena" className="rounded-md px-3 py-1.5 text-soft hover:bg-sheet hover:text-ink">
                <span className="sm:hidden">Arena</span>
                <span className="hidden sm:inline">Debate arena</span>
              </Link>
            </nav>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="no-print border-t border-line">
          <div className="mx-auto max-w-6xl px-5 py-6 text-xs text-muted flex flex-wrap justify-between gap-2">
            <span>Highlighted words were found in the source by code, not by the AI.</span>
            <a href="https://github.com/Shravani07-tech/Verbatim-arena-" className="hover:text-ink underline-offset-2 hover:underline">
              Source on GitHub
            </a>
          </div>
        </footer>
      </body>
    </html>
  );
}
