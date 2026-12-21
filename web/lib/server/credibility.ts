/**
 * Source credibility, from the web address alone. Plain rules, no LLM.
 * Used to put the most credible pages first (the judge reads S1 first) and to label evidence in the UI.
 * A label is a hint about the kind of site, never a verdict on a page's truth.
 */
export type Tier = "official" | "research" | "news" | "reference" | "other";

const OFFICIAL_SUFFIXES = [".gov", ".gov.in", ".nic.in", ".gov.uk", ".gov.au", ".gc.ca", ".mil", ".europa.eu", ".int"];
const OFFICIAL_DOMAINS = [
  "un.org", "who.int", "worldbank.org", "imf.org", "oecd.org", "ipcc.ch", "nasa.gov", "isro.gov.in", "esa.int",
  "rbi.org.in", "pib.gov.in", "census.gov", "ons.gov.uk", "data.gov.in", "iea.org", "noaa.gov", "unesco.org",
];
const RESEARCH_SUFFIXES = [".edu", ".ac.uk", ".ac.in", ".edu.au", ".ac.jp"];
const RESEARCH_DOMAINS = [
  "nature.com", "science.org", "sciencedirect.com", "ncbi.nlm.nih.gov", "nih.gov", "thelancet.com", "nejm.org",
  "pnas.org", "springer.com", "wiley.com", "arxiv.org", "jstor.org", "pewresearch.org", "ourworldindata.org",
];
const NEWS_DOMAINS = [
  "reuters.com", "apnews.com", "bbc.com", "bbc.co.uk", "theguardian.com", "nytimes.com", "washingtonpost.com",
  "economist.com", "ft.com", "bloomberg.com", "npr.org", "aljazeera.com", "thehindu.com", "indianexpress.com",
  "hindustantimes.com", "ndtv.com", "livemint.com", "timesofindia.indiatimes.com", "cnn.com", "nationalgeographic.com",
  "scientificamerican.com", "newscientist.com", "space.com", "cnbc.com", "wsj.com", "theprint.in", "scroll.in",
];
const REFERENCE_DOMAINS = ["wikipedia.org", "britannica.com", "history.com", "worldatlas.com", "statista.com"];

export const RANK: Record<Tier, number> = { official: 0, research: 1, news: 2, reference: 3, other: 4 };
export const LABEL: Record<Tier, string> = {
  official: "Official", research: "Research", news: "News", reference: "Reference", other: "",
};

function host(url: string): string {
  try {
    const h = new URL(url).hostname.toLowerCase();
    return h.startsWith("www.") ? h.slice(4) : h;
  } catch {
    return "";
  }
}

const matches = (h: string, domains: string[]) => domains.some((d) => h === d || h.endsWith("." + d));

export function tier(url: string): Tier {
  const h = host(url);
  if (!h) return "other";
  if (OFFICIAL_SUFFIXES.some((s) => h.endsWith(s)) || matches(h, OFFICIAL_DOMAINS)) return "official";
  if (RESEARCH_SUFFIXES.some((s) => h.endsWith(s)) || matches(h, RESEARCH_DOMAINS)) return "research";
  if (matches(h, NEWS_DOMAINS)) return "news";
  if (matches(h, REFERENCE_DOMAINS)) return "reference";
  return "other";
}

export const rankKey = (url: string) => RANK[tier(url)];
