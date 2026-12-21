/** Call the Next.js route handlers directly, with fakes and collected background jobs. */
import { setTestHooks } from "@/lib/server/deps";
import * as arena from "@/app/api/arena/route";
import * as health from "@/app/api/health/route";
import * as sessions from "@/app/api/sessions/route";
import * as session from "@/app/api/sessions/[id]/route";
import * as audio from "@/app/api/sessions/[id]/audio/route";
import * as events from "@/app/api/sessions/[id]/events/route";
import * as link from "@/app/api/sessions/[id]/link/route";
import * as chunk from "@/app/api/sessions/[id]/live/chunk/route";
import * as finish from "@/app/api/sessions/[id]/live/finish/route";
import * as transcript from "@/app/api/sessions/[id]/transcript/route";
import { fakeDeps, type TestDeps } from "./fixtures";

const BASE = "http://test.local/api";
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const jsonReq = (path: string, body: unknown, method = "POST", headers: Record<string, string> = {}) =>
  new Request(BASE + path, { method, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

export function fileForm(name: string, bytes: string, extra: Record<string, string> = {}) {
  const form = new FormData();
  form.append("file", new Blob([bytes]), name);
  for (const [k, v] of Object.entries(extra)) form.append(k, v);
  return form;
}

export class Client {
  pending: Promise<unknown>[] = [];
  constructor(readonly deps: TestDeps = fakeDeps()) {
    setTestHooks(deps, (p) => this.pending.push(p));
  }
  close() {
    setTestHooks(undefined);
  }
  health = () => health.GET();
  createSession = (body: unknown = {}) => sessions.POST(jsonReq("/sessions", body), undefined);
  listSessions = () => sessions.GET(new Request(BASE + "/sessions"), undefined);
  getSession = (id: string) => session.GET(new Request(`${BASE}/sessions/${id}`), ctx(id));
  transcript = (id: string, text: string) => transcript.POST(jsonReq(`/sessions/${id}/transcript`, { text }), ctx(id));
  link = (id: string, url: string) => link.POST(jsonReq(`/sessions/${id}/link`, { url }), ctx(id));
  arena = (body: unknown, headers: Record<string, string> = {}) => arena.POST(jsonReq("/arena", body, "POST", headers), undefined);
  audio = (id: string, form: FormData) => audio.POST(new Request(`${BASE}/sessions/${id}/audio`, { method: "POST", body: form }), ctx(id));
  chunk = (id: string, form: FormData, headers: Record<string, string> = {}) => chunk.POST(new Request(`${BASE}/sessions/${id}/live/chunk`, { method: "POST", body: form, headers }), ctx(id));
  finish = (id: string) => finish.POST(new Request(`${BASE}/sessions/${id}/live/finish`, { method: "POST" }), ctx(id));
  events = (id: string, headers: Record<string, string> = {}) => events.GET(new Request(`${BASE}/sessions/${id}/events`, { headers }), ctx(id));

  async newSession(title = "t"): Promise<string> {
    return ((await (await this.createSession({ title })).json()) as { id: string }).id;
  }

  /** Wait for every background job (and the jobs they start), then return the session. */
  async waitDone(id: string) {
    for (let i = 0; i < 50; i++) {
      const n = this.pending.length;
      await Promise.all(this.pending);
      if (this.pending.length === n) break;
    }
    return (await (await this.getSession(id)).json()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  }
}
