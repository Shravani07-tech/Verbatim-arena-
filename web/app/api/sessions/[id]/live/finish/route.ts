import { HttpError, handler, json, requireSession, type RouteCtx } from "@/lib/server/api";
import { background, getDeps } from "@/lib/server/deps";
import { finishLive } from "@/lib/server/run";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export const POST = handler(async (_req: Request, { params }: RouteCtx) => {
  const { id } = await params;
  const row = await requireSession(id);
  if (row.status !== "live") throw new HttpError(409, "session is not live");
  if (!row.meta.live_finished) {
    await getDeps().store.setSession(id, { meta: { ...row.meta, live_finished: true } });
    background(() => finishLive(getDeps(), id));
  }
  return json({ status: "finishing" }, 202);
});
