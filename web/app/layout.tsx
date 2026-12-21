import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Verbatim Arena: the fact-checker that can't make things up",
  description: "Every verdict is pinned to an exact source quote that code has checked, or it says it doesn't know.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans overflow-x-hidden">
        <header className="no-print border-b border-line/80 bg-ink/70 backdrop-blur sticky top-0 z-20">
          <div className="mx-auto max-w-7xl px-5 h-14 flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2.5 group">
              <span className="grid place-items-center size-7 rounded-md bg-ok/15 ring-1 ring-ok/40 font-mono text-ok text-sm">
                &ldquo;&rdquo;
              </span>
              <span className="font-semibold tracking-tight">
                Verbatim<span className="text-ok">Arena</span>
              </span>
            </Link>
            <nav className="flex items-center gap-5 text-sm text-muted">
              <Link href="/" className="hover:text-fg">New check</Link>
              <Link href="/arena" className="hover:text-fg">Arena</Link>
              <span className="hidden sm:inline font-mono text-xs text-muted/70">verdicts checked by code</span>
            </nav>
          </div>
        </header>
        <main className="flex-1">{children}</main>
      </body>
    </html>
  );
}
