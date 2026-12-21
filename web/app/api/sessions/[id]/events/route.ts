import { handler, requireSession, type RouteCtx } from "@/lib/server/api";
import { getDeps } from "@/lib/server/deps";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const TERMINAL = new Set(["done", "error"]);
const KEEPALIVE_MS = 15_000;
// close a little before the platform's time limit; the browser reconnects with Last-Event-ID and misses nothing
const STREAM_MS = (maxDuration - 20) * 1000;

/** Server-sent events: every stored event after Last-Event-ID (or ?after=), then new ones as they happen. */
export const GET = handler(async (req: Request, { params }: RouteCtx) => {
  const { id } = await params;
  const row = await requireSession(id);
  const store = getDeps().store;
  const last = req.headers.get("last-event-id");
  const afterParam = new URL(req.url).searchParams.get("after");
  const start = last && /^\d+$/.test(last) ? Number(last) : afterParam && /^\d+$/.test(afterParam) ? Number(afterParam) : 0;
  const enc = new TextEncoder();

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (s: string) => controller.enqueue(enc.encode(s));
      const began = Date.now();
      let pos = start;
      let lastSent = Date.now();
      try {
        send("retry: 2000\n\n");
        if (TERMINAL.has(row.status) && !(await store.eventsAfter(id, start)).length) {
          // finished, with nothing after the client's position: tell it to load GET /sessions/{id} instead of
          // holding a connection (and a server function) open for nothing
          send('event: done\ndata: {"type": "done", "claim_id": null, "data": {"replay": false}}\n\n');
          return;
        }
        while (!req.signal.aborted && Date.now() - began < STREAM_MS) {
          const evs = await store.eventsAfter(id, pos);
          for (const ev of evs) {
            pos = ev.seq;
            send(`id: ${ev.seq}\nevent: ${ev.type}\ndata: ${JSON.stringify({ type: ev.type, claim_id: ev.claim_id, data: ev.data })}\n\n`);
            lastSent = Date.now();
            if (TERMINAL.has(ev.type)) return;
          }
          if (!evs.length) {
            if (Date.now() - lastSent >= KEEPALIVE_MS) {
              send(": keep-alive\n\n");
              lastSent = Date.now();
            }
            await store.waitForEvents(id, KEEPALIVE_MS);
          }
        }
      } catch (exc) {
        console.error("event stream failed", exc);
      } finally {
        try {
          controller.close();
        } catch {
          /* the client already left */
        }
      }
    },
  });
  return new Response(body, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", "X-Accel-Buffering": "no" },
  });
});
