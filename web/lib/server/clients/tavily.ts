/** Tavily web search with raw page text. */
import { toSearchResult, type SearchClient, type SearchResult } from "./base";
import { requestWithRetry } from "./http";
import { cpSlice } from "../text";
import { ValueError } from "../models";

const SEARCH_URL = "https://api.tavily.com/search";
const EXTRACT_URL = "https://api.tavily.com/extract";

export class TavilyClient implements SearchClient {
  constructor(private key: string) {}

  private post(url: string, body: unknown) {
    return requestWithRetry(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }, { service: "Tavily", timeoutMs: 45_000 });
  }

  async search(query: string, maxResults = 5): Promise<SearchResult[]> {
    const resp = await this.post(SEARCH_URL, {
      query: cpSlice(query, 400), max_results: maxResults, search_depth: "basic", include_raw_content: true,
    });
    const data = (await resp.json()) as { results?: Record<string, unknown>[] };
    return (data.results ?? []).filter((r) => r.url).map(toSearchResult);
  }

  /** Readable text of one web page: [title, text]. Throws if the page gave no text. */
  async extract(url: string): Promise<[string, string]> {
    const resp = await this.post(EXTRACT_URL, { urls: [url], extract_depth: "basic" });
    const results = ((await resp.json()) as { results?: Record<string, unknown>[] }).results ?? [];
    const first = results[0];
    const text = first && typeof first.raw_content === "string" ? first.raw_content.trim() : "";
    if (!text) throw new ValueError("couldn't read any text from that page (it may be paywalled or need JavaScript)");
    return [typeof first.title === "string" ? first.title.trim() : "", text];
  }
}
