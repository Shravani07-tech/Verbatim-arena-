import { HttpError, handler, json, type RouteCtx } from "@/lib/server/api";
import { getDeps } from "@/lib/server/deps";
import { sessionView } from "@/lib/server/store/views";

export const dynamic = "force-dynamic";

export const GET = handler(async (_req: Request, { params }: RouteCtx) => {
  const b = await getDeps().store.sessionBundle((await params).id);
  if (!b) throw new HttpError(404, "session not found");
  return json(sessionView(b));
});
