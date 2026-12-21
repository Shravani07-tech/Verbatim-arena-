import { HttpError, handler, json, readAudio, readForm, requireKeys, requireSession, requireSpeech, type RouteCtx } from "@/lib/server/api";
import { background, getDeps } from "@/lib/server/deps";
import { enforceRateLimit } from "@/lib/server/rateLimit";
import { runLiveChunk } from "@/lib/server/run";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function offset(form: FormData): number {
  const raw = form.get("offset_s");
  if (raw === null) return 0;
  const v = Number(raw);
  if (typeof raw !== "string" || raw.trim() === "" || !Number.isFinite(v)) {
    throw new HttpError(422, [{ type: "float_parsing", loc: ["body", "offset_s"], msg: "Input should be a valid number", input: raw }]);
  }
  if (v < 0 || v > 6 * 3600) {
    throw new HttpError(422, [{ type: v < 0 ? "greater_than_equal" : "less_than_equal", loc: ["body", "offset_s"],
      msg: v < 0 ? "Input should be greater than or equal to 0" : "Input should be less than or equal to 21600", input: raw }]);
  }
  return v;
}

/** One short, complete audio file from a live recording. The first chunk starts the session. */
export const POST = handler(async (req: Request, { params }: RouteCtx) => {
  const { id } = await params;
  const form = await readForm(req);
  const offsetS = offset(form);
  requireKeys();
  requireSpeech();
  const store = getDeps().store;
  let row = await requireSession(id);
  if (row.status === "created" && (await store.claimStart(id, "live"))) {
    await store.setSession(id, { source_type: "live" });
    await store.emit(id, "status", { status: "live" });
    row = { ...row, status: "live" };
  } else {
    row = await requireSession(id);
  }
  if (row.status !== "live") throw new HttpError(409, `session already ${row.status}`);
  if (row.meta.live_finished) throw new HttpError(409, "live session already finished");
  const [name, data] = await readAudio(form, "chunk.webm");
  if (data.length) {
    // a silent or empty chunk is fine: nothing to check
    await enforceRateLimit(req, "chunk", id);
    await store.livePending(id, 1);
    background(() => runLiveChunk(getDeps(), id, name, data, offsetS));
  }
  return json({ status: "live" }, 202);
});
