import type { Metadata } from "next";
import type React from "react";
import { IBM_Plex_Sans, Manrope, Plus_Jakarta_Sans, Source_Serif_4 } from "next/font/google";
import { AppMotionProvider, PageLiquidTransition } from "@/components/MotionPrimitives";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import "./globals.css";

const plex = IBM_Plex_Sans({ variable: "--font-plex", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const serif = Source_Serif_4({ variable: "--font-source-serif", subsets: ["latin"], style: ["normal", "italic"] });
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"] });
const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"] });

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
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${plex.variable} ${serif.variable} ${manrope.variable} ${jakarta.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col font-sans bg-paper text-ink overflow-x-hidden">
        <AppMotionProvider>
          <SiteHeader />
          <main className="flex-1">
            <PageLiquidTransition>{children}</PageLiquidTransition>
          </main>
          <SiteFooter />
        </AppMotionProvider>
      </body>
    </html>
  );
}
