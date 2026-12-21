/**
 * LLM access over OpenAI-compatible chat APIs, with fallback across providers and models.
 * Order: every model of the first provider (NVIDIA NIM), then every model of the next (OpenRouter). A model
 * that runs out of quota is skipped for the rest of the process. Output is JSON, validated.
 */
import { LLMOutputError, type LLMClient, type Validator } from "./base";
import { ExternalAPIError, RateLimitedError, requestWithRetry, type RetryOptions } from "./http";

export const OPENROUTER_URL = "https://openrouter.ai/api/v1";
export const NVIDIA_URL = "https://integrate.api.nvidia.com/v1";

export interface Provider {
  name: string;
  base_url: string;
  api_key: string;
  models: string[];
  extra_headers?: Record<string, string>;
}

type Message = { role: string; content: string };

/** Models without a strict JSON mode wrap JSON in reasoning tags or code fences; take the object itself. */
export function parseJson(content: string): unknown {
  const text = content
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim()
    .replace(/^```(?:json)?\s*|\s*```$/g, "")
    .trim();
  try {
    return JSON.parse(text);
  } catch (exc) {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start !== -1 && end > start) return JSON.parse(text.slice(start, end + 1));
    throw exc;
  }
}

export class ChatClient implements LLMClient {
  readonly providers: Provider[];
  private exhausted = new Set<string>();
  private noJsonMode = new Set<string>(); // models that reject response_format
  lastModel = "";

  constructor(providers: Provider[], private retry: Partial<RetryOptions> = {}) {
    this.providers = providers.filter((p) => p.api_key && p.models.length);
  }

  get primary(): string {
    return this.providers.length ? `${this.providers[0].name}: ${this.providers[0].models[0]}` : "none";
  }

  private body(model: string, messages: Message[], temperature: number, jsonMode: boolean) {
    const body: Record<string, unknown> = { model, messages, temperature };
    if (jsonMode) body.response_format = { type: "json_object" };
    if (model.includes("gpt-oss")) body.reasoning_effort = "low";
    return body;
  }

  private async post(p: Provider, model: string, messages: Message[], temperature: number): Promise<Response> {
    const key = `${p.name}\u0000${model}`;
    const headers = { Authorization: `Bearer ${p.api_key}`, "Content-Type": "application/json", ...p.extra_headers };
    const opts = { timeoutMs: 25_000, retries: 1, fastFail429: true, ...this.retry, service: `${p.name} chat (${model})` };
    const jsonMode = !this.noJsonMode.has(key);
    const send = (json: boolean) =>
      requestWithRetry(`${p.base_url}/chat/completions`, {
        method: "POST", headers, body: JSON.stringify(this.body(model, messages, temperature, json)),
      }, opts);
    try {
      return await send(jsonMode);
    } catch (exc) {
      if (exc instanceof RateLimitedError) throw exc;
      const msg = String((exc as Error).message);
      if (!(exc instanceof ExternalAPIError && jsonMode && msg.includes("HTTP 400") && msg.includes("response_format"))) throw exc;
      this.noJsonMode.add(key); // this model has no JSON mode: ask again in plain text
      return send(false);
    }
  }

  private async postChat(messages: Message[], temperature: number): Promise<Response> {
    if (!this.providers.length) {
      throw new ExternalAPIError("no AI provider configured: set OPENROUTER_API_KEY or NVIDIA_API_KEY in .env");
    }
    let last: ExternalAPIError | null = null;
    for (const p of this.providers) {
      for (const model of p.models) {
        const key = `${p.name}\u0000${model}`;
        if (this.exhausted.has(key)) continue;
        try {
          const resp = await this.post(p, model, messages, temperature);
          this.lastModel = `${p.name}: ${model}`;
          return resp;
        } catch (exc) {
          if (exc instanceof RateLimitedError) {
            console.warn(`${exc.message}; moving to the next model`);
            this.exhausted.add(key);
            last = exc;
          } else if (exc instanceof ExternalAPIError) {
            // this call failed here; try the next model, don't blacklist
            console.warn(`${exc.message}; trying the next model`);
            last = exc;
          } else {
            throw exc;
          }
        }
      }
    }
    throw last ?? new RateLimitedError("every configured AI model is out of quota");
  }

  /** One JSON call, validated. Invalid output is retried once, then throws. */
  async chatJson<T>(system: string, user: string, validate: Validator<T>, { temperature = 0.1 } = {}): Promise<T> {
    let messages: Message[] = [
      { role: "system", content: system + "\nReply with one JSON object only." },
      { role: "user", content: user },
    ];
    let lastError = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) {
        messages = [...messages, { role: "user", content: `Your last reply was invalid (${lastError}). Reply with valid JSON only.` }];
      }
      const resp = await this.postChat(messages, temperature);
      const data = (await resp.json()) as { choices: { message: { content?: string | null } }[] };
      const content = data.choices[0].message.content ?? "";
      try {
        return validate(parseJson(content));
      } catch (exc) {
        lastError = String((exc as Error).message).split("\n")[0].slice(0, 200);
        console.warn(`invalid LLM output (attempt ${attempt + 1}): ${lastError}`);
      }
    }
    throw new LLMOutputError(`model output failed validation twice: ${lastError}`);
  }
}
