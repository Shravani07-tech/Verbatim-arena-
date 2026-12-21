/** Fake external clients. Mocks live only under test/. */
import type { LLMClient, SearchClient, SearchResult, SpeechClient, TranscriptPiece, Validator } from "@/lib/server/clients/base";
import { ValueError } from "@/lib/server/models";

export const result = (r: Partial<SearchResult> & { url: string }): SearchResult => ({ title: "", content: "", raw_content: null, ...r });

/** Answers by validator name (parseJudgment, parseExtractedClaims, parseTurn). Each handler gets the user prompt. */
export class FakeLLM implements LLMClient {
  calls: [string, string][] = [];
  constructor(public handlers: Record<string, (user: string) => unknown>) {}
  async chatJson<T>(_system: string, user: string, validate: Validator<T>): Promise<T> {
    this.calls.push([validate.name, user]);
    return validate(this.handlers[validate.name](user));
  }
}

export class FakeSearch implements SearchClient {
  queries: string[] = [];
  constructor(public results: SearchResult[]) {}
  async search(query: string, maxResults = 5) {
    this.queries.push(query);
    return this.results.slice(0, maxResults);
  }
  async extract(url: string): Promise<[string, string]> {
    if (url.includes("empty")) throw new ValueError("couldn't read any text from that page");
    return ["A page about Mars", "# Mars\n\nMars has two moons, Phobos and Deimos. The Eiffel Tower is in Paris. I think Mars is the best planet."];
  }
}

export class FakeSpeech implements SpeechClient {
  constructor(public pieces: TranscriptPiece[]) {}
  async transcribe() {
    return this.pieces;
  }
}
