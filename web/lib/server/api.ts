/** Route helpers: FastAPI-style errors ({"detail": ...}) and the same checks the Python API made. */
import { NextResponse } from "next/server";
import { getSettings, keysConfigured, speechConfigured } from "./config";
import { getDeps, skipKeyCheck } from "./deps";
import type { SessionRow } from "./store/types";
import { cpLen } from "./text";

export class HttpError extends Error {
  constructor(readonly status: number, readonly detail: unknown, readonly headers?: HeadersInit) {
    super(typeof detail === "string" ? detail : JSON.stringify(detail));
  }
}

export const json = (body: unknown, status = 200, headers?: HeadersInit) => NextResponse.json(body, { status, headers });

export type RouteCtx = { params: Promise<{ id: string }> };

/** Wrap a handler: HttpError becomes {"detail": ...}; anything else is a plain 500. */
export function handler<C>(fn: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      return await fn(req, ctx);
    } catch (exc) {
      if (exc instanceof HttpError) return json({ detail: exc.detail }, exc.status, exc.headers);
      console.error(exc);
      return json({ detail: "Internal Server Error" }, 500);
    }
  };
}

export function requireKeys(): void {
  if (skipKeyCheck()) return;
  if (!keysConfigured(getSettings())) {
    throw new HttpError(503, "API keys missing: set OPENROUTER_API_KEY or NVIDIA_API_KEY, and TAVILY_API_KEY, in .env (or the Vercel project settings), then restart or redeploy.");
  }
}

export function requireSpeech(): void {
  if (skipKeyCheck()) return;
  if (!speechConfigured(getSettings())) {
    throw new HttpError(503, "Speech-to-text isn't set up on this server, so audio can't be checked. Paste a transcript or a link instead.");
  }
}

export async function requireSession(id: string): Promise<SessionRow> {
  const row = await getDeps().store.getSessionRow(id);
  if (!row) throw new HttpError(404, "session not found");
  return row;
}

/** Move the session from "created" to "queued" exactly once; a second start is a 409. */
export async function startOnce(id: string, row: SessionRow): Promise<void> {
  if (row.status !== "created" || !(await getDeps().store.claimStart(id))) {
    const now = (await getDeps().store.getSessionRow(id))?.status ?? row.status;
    throw new HttpError(409, `session already ${now}`);
  }
}

const invalid = (loc: string[], msg: string, type: string, input?: unknown) =>
  new HttpError(422, [{ type, loc, msg, input }]);

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw invalid(["body"], "JSON decode error", "json_invalid");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) throw invalid(["body"], "Input should be a valid dictionary", "dict_type", body);
  return body as Record<string, unknown>;
}

/** A string field with pydantic's length rules (lengths in characters). */
export function str(body: Record<string, unknown>, field: string, o: { min?: number; max?: number; def?: string } = {}): string {
  const v = body[field] ?? o.def;
  if (v === undefined) throw invalid(["body", field], "Field required", "missing");
  if (typeof v !== "string") throw invalid(["body", field], "Input should be a valid string", "string_type", v);
  const n = cpLen(v);
  if (o.min !== undefined && n < o.min) throw invalid(["body", field], `String should have at least ${o.min} characters`, "string_too_short", v);
  if (o.max !== undefined && n > o.max) throw invalid(["body", field], `String should have at most ${o.max} characters`, "string_too_long", v);
  return v;
}

export function int(body: Record<string, unknown>, field: string, o: { min: number; max: number; def: number }): number {
  const v = body[field] ?? o.def;
  if (typeof v !== "number" || !Number.isInteger(v)) throw invalid(["body", field], "Input should be a valid integer", "int_type", v);
  if (v < o.min) throw invalid(["body", field], `Input should be greater than or equal to ${o.min}`, "greater_than_equal", v);
  if (v > o.max) throw invalid(["body", field], `Input should be less than or equal to ${o.max}`, "less_than_equal", v);
  return v;
}

export const MAX_AUDIO_BYTES = 25 * 1024 * 1024; // the usual Whisper-style upload limit
export const AUDIO_TYPES = [".mp3", ".wav", ".m4a", ".webm", ".ogg", ".mp4", ".flac", ".mpeg", ".mpga"];

export async function readForm(req: Request): Promise<FormData> {
  try {
    return await req.formData();
  } catch {
    throw invalid(["body", "file"], "Field required", "missing");
  }
}

export async function readAudio(form: FormData, defaultName: string): Promise<[string, Uint8Array]> {
  const file = form.get("file");
  if (!file || typeof file === "string") throw invalid(["body", "file"], "Field required", "missing");
  const name = (file.name || defaultName).toLowerCase();
  if (!AUDIO_TYPES.some((t) => name.endsWith(t))) {
    throw new HttpError(415, `unsupported audio type; use one of ${AUDIO_TYPES.join(", ")}`);
  }
  if (file.size > MAX_AUDIO_BYTES) throw new HttpError(413, "audio file is larger than 25 MB");
  return [name, new Uint8Array(await file.arrayBuffer())];
}
