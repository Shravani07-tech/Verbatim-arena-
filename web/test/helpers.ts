import type { Judgment, Source } from "@/lib/server/models";

export const src = (sid: string, raw_text: string, o: Partial<Source> = {}): Source => ({ sid, url: "u", title: "", snippet: "", raw_text, ...o });
export const jud = (o: Partial<Judgment> & Pick<Judgment, "verdict">): Judgment => ({ source_id: "", quote: "", explanation: "", ...o });
