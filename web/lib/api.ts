import type { Health, SessionSummary, SessionView } from "./types";

// The API is part of this Next.js app (app/api). NEXT_PUBLIC_API_URL can point the UI at another deployment.
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "/api").replace(/\/$/, "");

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { cache: "no-store", ...init });
  } catch {
    throw new Error(`Cannot reach the API at ${API_URL}. Is it running?`);
  }
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (body?.detail) detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {
      // not our JSON: the hosting platform answered. Vercel refuses request bodies over 4.5 MB itself.
      if (res.status === 413) detail = "This file is too large for the server (the limit on the free hosting is 4.5 MB). Use a shorter clip, or paste the transcript.";
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  health: () => call<Health>("/health"),
  sessions: () => call<SessionSummary[]>("/sessions"),
  session: (id: string) => call<SessionView>(`/sessions/${id}`),
  createSession: (title: string) => call<{ id: string }>("/sessions", json({ title })),
  sendTranscript: (id: string, text: string) => call(`/sessions/${id}/transcript`, json({ text })),
  sendLink: (id: string, url: string) => call(`/sessions/${id}/link`, json({ url })),
  sendAudio: (id: string, file: Blob, filename: string) => {
    const form = new FormData();
    form.append("file", file, filename);
    return call(`/sessions/${id}/audio`, { method: "POST", body: form });
  },
  sendLiveChunk: (id: string, chunk: Blob, filename: string, offsetS: number) => {
    const form = new FormData();
    form.append("file", chunk, filename);
    form.append("offset_s", String(offsetS));
    return call(`/sessions/${id}/live/chunk`, { method: "POST", body: form });
  },
  finishLive: (id: string) => call(`/sessions/${id}/live/finish`, { method: "POST" }),
  eventsUrl: (id: string) => `${API_URL}/sessions/${id}/events`,
};
