import type { Metadata } from "next";
import { Report } from "@/components/Report";
import { fetchSession, summarize } from "@/lib/serverSession";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const s = await fetchSession(id);
  if (!s) return { title: "Fact-check report | Verbatim Arena" };
  const m = summarize(s);
  const decided = m.supported + m.contradicted + m.unverifiable;
  const description =
    decided === 0
      ? "A fact-check with every verdict pinned to an exact source quote."
      : `${decided} ${decided === 1 ? "claim" : "claims"} checked: ${m.supported} supported, ${m.contradicted} contradicted, ${m.unverifiable} unverifiable. Every verdict cites the exact sentence from its source.`;
  return {
    title: `${m.heading} | Fact-check report`,
    description,
    openGraph: { title: `Fact-check: ${m.heading}`, description, type: "article", siteName: "Verbatim Arena" },
    twitter: { card: "summary_large_image", title: `Fact-check: ${m.heading}`, description },
  };
}

export default async function ReportPage({ params }: Props) {
  const { id } = await params;
  return <Report id={id} />;
}
