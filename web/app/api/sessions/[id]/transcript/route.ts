import { handler, json, readJson, requireKeys, requireSession, startOnce, str, type RouteCtx } from "@/lib/server/api";
import { background, getDeps } from "@/lib/server/deps";
import { runTranscript } from "@/lib/server/run";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export const POST = handler(async (req: Request, { params }: RouteCtx) => {
  const { id } = await params;
  const text = str(await readJson(req), "text", { min: 10, max: 30_000 });
  requireKeys();
  await startOnce(id, await requireSession(id));
  background(() => runTranscript(getDeps(), id, text), id);
  return json({ status: "queued" }, 202);
});
