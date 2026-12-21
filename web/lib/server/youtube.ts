/**
 * YouTube captions, fetched the way the youtube-transcript-api Python package does it: read the watch page for
 * the player API key, ask the player API (as the Android app) for the caption tracks, then download one track.
 */
import type { TranscriptPiece } from "./clients/base";

export class CaptionError extends Error {
  override name = "CaptionError";
  constructor(readonly kind: "no_captions" | "unavailable" | "blocked" | "failed", message: string = kind) {
    super(message);
  }
}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const CONTEXT = { client: { clientName: "ANDROID", clientVersion: "20.10.38" } };

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };
/** Enough of html.unescape for caption text: named basics and numeric references. */
export function unescapeHtml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

async function get(url: string, init: RequestInit = {}, cookie = ""): Promise<Response> {
  const headers: Record<string, string> = { "User-Agent": UA, "Accept-Language": "en-US", ...(init.headers as Record<string, string>) };
  if (cookie) headers.Cookie = cookie;
  let resp: Response;
  try {
    resp = await fetch(url, { ...init, headers, signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new CaptionError("failed");
  }
  if (resp.status === 429) throw new CaptionError("blocked");
  if (!resp.ok) throw new CaptionError("failed", `YouTube returned HTTP ${resp.status}`);
  return resp;
}

async function watchHtml(videoId: string): Promise<[string, string]> {
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  let cookie = "";
  let html = unescapeHtml(await (await get(url)).text());
  if (html.includes('action="https://consent.youtube.com/s"')) {
    const m = /name="v" value="(.*?)"/.exec(html);
    if (!m) throw new CaptionError("failed");
    cookie = `CONSENT=YES+${m[1]}`;
    html = unescapeHtml(await (await get(url, {}, cookie)).text());
    if (html.includes('action="https://consent.youtube.com/s"')) throw new CaptionError("failed");
  }
  return [html, cookie];
}

type Track = { baseUrl: string; languageCode: string; kind?: string };

export async function fetchCaptions(videoId: string, languages: string[]): Promise<{ start: number; duration: number; text: string }[]> {
  const [html, cookie] = await watchHtml(videoId);
  const key = /"INNERTUBE_API_KEY":\s*"([a-zA-Z0-9_-]+)"/.exec(html);
  if (!key) throw new CaptionError(html.includes('class="g-recaptcha"') ? "blocked" : "failed");
  const player = (await (await get(`https://www.youtube.com/youtubei/v1/player?key=${key[1]}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ context: CONTEXT, videoId }),
  }, cookie)).json()) as {
    playabilityStatus?: { status?: string; reason?: string };
    captions?: { playerCaptionsTracklistRenderer?: { captionTracks?: Track[] } };
  };
  const ps = player.playabilityStatus;
  if (ps?.status && ps.status !== "OK") {
    if (ps.status === "LOGIN_REQUIRED" && ps.reason?.includes("not a bot")) throw new CaptionError("blocked");
    throw new CaptionError("unavailable");
  }
  const tracks = player.captions?.playerCaptionsTracklistRenderer?.captionTracks;
  if (!tracks) throw new CaptionError("no_captions");
  // like find_transcript: languages in order, a hand-made track before an automatic one
  let track: Track | undefined;
  for (const lang of languages) {
    track = tracks.find((t) => t.languageCode === lang && t.kind !== "asr") ?? tracks.find((t) => t.languageCode === lang && t.kind === "asr");
    if (track) break;
  }
  if (!track) throw new CaptionError("no_captions");
  const xml = await (await get(track.baseUrl.replace("&fmt=srv3", ""), {}, cookie)).text();
  const out: { start: number; duration: number; text: string }[] = [];
  for (const m of xml.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)) {
    const attr = (name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(m[1])?.[1];
    // XML entities first, then HTML entities and tags inside the text, as the Python package does
    const text = unescapeHtml(unescapeHtml(m[2])).replace(/<[^>]*>/g, "");
    out.push({ start: parseFloat(attr("start") ?? "0"), duration: parseFloat(attr("dur") ?? "0"), text });
  }
  return out;
}

export type { TranscriptPiece };
