"use client";

import { useEffect, useState } from "react";
import { api } from "./api";
import type { ClaimView, Segment, SessionView, StreamEvent } from "./types";

export interface LiveState {
  session: SessionView | null;
  segments: Segment[];
  claims: ClaimView[];
  status: string;
  error: string;
  connected: boolean;
}

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const i = list.findIndex((x) => x.id === item.id);
  if (i === -1) return [...list, item];
  const next = list.slice();
  next[i] = item;
  return next;
}

/** Loads the session, then follows its SSE stream. Events replay from the start, so upserts keep state exact. */
export function useLiveSession(id: string): LiveState {
  const [state, setState] = useState<LiveState>({
    session: null, segments: [], claims: [], status: "loading", error: "", connected: false,
  });

  useEffect(() => {
    let es: EventSource | null = null;
    let cancelled = false;

    const reload = () =>
      api.session(id).then((s) => {
        if (cancelled) return;
        setState((st) => ({ ...st, session: s, segments: s.segments, claims: s.claims, status: s.status, error: s.error || "" }));
        return s;
      });

    // the API may be starting up: retry the first load a few times before showing an error
    const firstLoad = async (attempt = 0): Promise<SessionView | undefined> => {
      try {
        return await reload();
      } catch (e) {
        if (attempt >= 5 || cancelled || (e as Error).message.includes("not found")) throw e;
        await new Promise((r) => setTimeout(r, 1500));
        return firstLoad(attempt + 1);
      }
    };

    firstLoad()
      .then((s) => {
        if (cancelled || !s) return;
        es = new EventSource(api.eventsUrl(id));
        es.onopen = () => setState((st) => ({ ...st, connected: true }));
        es.onerror = () => setState((st) => ({ ...st, connected: false }));
        const handle = (e: MessageEvent) => {
          const ev = JSON.parse(e.data) as StreamEvent;
          setState((st) => {
            switch (ev.type) {
              case "segment":
                return { ...st, segments: upsert(st.segments, ev.data as unknown as Segment) };
              case "claim":
              case "verdict":
                return { ...st, claims: upsert(st.claims, ev.data as unknown as ClaimView) };
              case "status":
                return { ...st, status: String(ev.data.status) };
              case "done":
                return { ...st, status: "done" };
              case "error":
                return { ...st, status: "error", error: String(ev.data.error ?? "pipeline failed") };
              case "segment_error":
                return { ...st, error: st.error || String(ev.data.error ?? "claim extraction failed") };
              default:
                return st;
            }
          });
          if (ev.type === "done" || ev.type === "error") {
            es?.close();
            setState((st) => ({ ...st, connected: false }));
            void reload();
          }
        };
        for (const t of ["segment", "claim", "verdict", "status", "done", "error", "segment_error"]) es.addEventListener(t, handle);
      })
      .catch((e: Error) => !cancelled && setState((st) => ({ ...st, status: "error", error: e.message })));

    return () => {
      cancelled = true;
      es?.close();
    };
  }, [id]);

  return state;
}
