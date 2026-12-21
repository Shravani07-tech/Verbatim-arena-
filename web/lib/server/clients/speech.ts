/**
 * Optional speech-to-text over any OpenAI-compatible /audio/transcriptions endpoint (Whisper-style).
 * OpenRouter and NVIDIA NIM don't offer one, so audio features stay off unless STT_* is set.
 */
import type { SpeechClient, TranscriptPiece } from "./base";
import { requestWithRetry } from "./http";

export class SpeechNotConfigured extends Error {
  override name = "SpeechNotConfigured";
}

export class WhisperClient implements SpeechClient {
  private baseUrl: string;
  constructor(baseUrl: string, private apiKey: string, readonly model: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  async transcribe(filename: string, data: Uint8Array): Promise<TranscriptPiece[]> {
    const form = new FormData();
    form.append("file", new Blob([data as BlobPart]), filename);
    form.append("model", this.model);
    form.append("response_format", "verbose_json");
    form.append("temperature", "0");
    const resp = await requestWithRetry(`${this.baseUrl}/audio/transcriptions`, {
      method: "POST", headers: { Authorization: `Bearer ${this.apiKey}` }, body: form,
    }, { service: "Speech-to-text", timeoutMs: 120_000 });
    const body = (await resp.json()) as { segments?: { start?: number; end?: number; text?: string }[]; text?: string; duration?: number };
    let pieces: TranscriptPiece[] = (body.segments ?? []).map((s) => ({
      start: Number(s.start ?? 0), end: Number(s.end ?? 0), text: (s.text ?? "").trim(),
    }));
    if (!pieces.length && body.text) pieces = [{ start: 0, end: Number(body.duration ?? 0), text: body.text.trim() }];
    return pieces.filter((p) => p.text);
  }
}

export class NoSpeech implements SpeechClient {
  async transcribe(): Promise<TranscriptPiece[]> {
    throw new SpeechNotConfigured("speech-to-text is not set up: add STT_BASE_URL, STT_API_KEY and STT_MODEL to .env");
  }
}
