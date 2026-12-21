/** Interfaces the pipeline depends on. Tests pass fakes that satisfy these. */

/** The model returned JSON that failed validation twice. */
export class LLMOutputError extends Error {
  override name = "LLMOutputError";
}

export type Validator<T> = (data: unknown) => T;

export interface LLMClient {
  chatJson<T>(system: string, user: string, validate: Validator<T>, opts?: { temperature?: number }): Promise<T>;
}

export interface SearchResult {
  url: string;
  title: string;
  content: string;
  raw_content: string | null;
}

export function toSearchResult(r: Record<string, unknown>): SearchResult {
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  return { url: s(r.url), title: s(r.title), content: s(r.content), raw_content: typeof r.raw_content === "string" ? r.raw_content : null };
}

export interface SearchClient {
  search(query: string, maxResults?: number): Promise<SearchResult[]>;
  /** Readable text of one web page: [title, text]. */
  extract(url: string): Promise<[string, string]>;
}

export interface TranscriptPiece {
  start: number;
  end: number;
  text: string;
}

export interface SpeechClient {
  transcribe(filename: string, data: Uint8Array): Promise<TranscriptPiece[]>;
}
