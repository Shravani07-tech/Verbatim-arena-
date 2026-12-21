/** The one store for this server process: Postgres when DATABASE_URL is set, otherwise in memory. */
import { getSettings } from "../config";
import { MemoryStore } from "./memory";
import { PostgresStore } from "./postgres";
import type { Store } from "./types";

const g = globalThis as unknown as { __verbatimStore?: Store };

export function getStore(): Store {
  // kept on globalThis so every route module (and dev hot reloads) share one in-memory store
  g.__verbatimStore ??= getSettings().databaseUrl ? new PostgresStore(getSettings().databaseUrl) : new MemoryStore();
  return g.__verbatimStore;
}

export function setStore(store: Store | undefined) {
  g.__verbatimStore = store;
}

export type { Store };
