import { handler, json, readJson, str } from "@/lib/server/api";
import { getDeps } from "@/lib/server/deps";
import { enforceRateLimit } from "@/lib/server/rateLimit";
import { pyStrip } from "@/lib/server/text";

export const dynamic = "force-dynamic";

export const POST = handler(async (req: Request) => {
  const title = str(await readJson(req), "title", { max: 200, def: "Untitled session" });
  await enforceRateLimit(req, "session");
  return json({ id: await getDeps().store.createSession(pyStrip(title) || "Untitled session") }, 201);
});

export const GET = handler(async () => json(await getDeps().store.listSessions()));
