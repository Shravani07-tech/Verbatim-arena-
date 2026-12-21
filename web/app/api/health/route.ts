import { getSettings, keysConfigured, providers, speechConfigured } from "@/lib/server/config";

export const dynamic = "force-dynamic";

export function GET() {
  const s = getSettings();
  const ps = providers(s).filter((p) => p.api_key);
  return Response.json({
    status: "ok",
    keys_configured: keysConfigured(s),
    speech_configured: speechConfigured(s),
    llm_model: ps.length ? ps[0].models[0] : "",
    llm_providers: ps.map((p) => p.name),
    stt_model: speechConfigured(s) ? s.sttModel : "",
  });
}
