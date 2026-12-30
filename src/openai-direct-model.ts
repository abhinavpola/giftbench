import {
  MessageRole,
  ModelError,
  type ModelMessage,
  type ModelOutput,
  type ModelUsage,
} from "@openrouter/bench-harness/core";
import { Model, type GenerateConfig } from "@openrouter/bench-harness/model";
import { tryPromise } from "effect/Effect";
import type { Layer } from "effect/Layer";
import { succeed as layerSucceed } from "effect/Layer";

export interface OpenAIDirectModelConfig {
  readonly model: string;
  readonly apiKey: string;
  readonly baseUrl?: string;
  readonly maxRetries?: number;
}

const OPENAI_KNOWN_RATES_PER_M: Readonly<
  Record<string, { readonly input: number; readonly output: number }>
> = {
  "gpt-6.2-sol": { input: 2.0, output: 10.0 },
  "gpt-6.2-sol-pro": { input: 2.0, output: 10.0 },
  "gpt-6.3-astra": { input: 8.0, output: 40.0 },
  "gpt-6.2-astra": { input: 8.0, output: 40.0 },
  "gpt-6.1-terra": { input: 1.0, output: 5.0 },
};

export function stripOpenAIPrefix(modelId: string): string {
  return modelId.startsWith("openai/") ? modelId.slice("openai/".length) : modelId;
}

export function buildOpenAIResponsesBody(
  modelId: string,
  messages: readonly ModelMessage[],
  config: GenerateConfig
): Record<string, unknown> {
  const apiModel = stripOpenAIPrefix(modelId);
  const input = messages.map((m) => ({
    role: m.role === MessageRole.Tool ? "user" : m.role,
    content: m.content,
  }));

  const body: Record<string, unknown> = {
    model: apiModel,
    input,
  };

  if (config.temperature !== undefined) {
    body.temperature = config.temperature;
  }
  if (config.maxTokens !== undefined) {
    body.max_output_tokens = config.maxTokens;
  }
  if (config.reasoningEffort !== "auto") {
    body.reasoning = { effort: config.reasoningEffort };
  }
  return body;
}

interface OpenAIResponsesPayload {
  readonly output_text?: string;
  readonly output?: readonly {
    readonly type?: string;
    readonly content?: readonly { readonly type?: string; readonly text?: string }[];
  }[];
  readonly usage?: {
    readonly input_tokens?: number;
    readonly output_tokens?: number;
    readonly total_tokens?: number;
    readonly output_tokens_details?: { readonly reasoning_tokens?: number };
  };
  readonly error?: { readonly message?: string };
}

function extractOpenAIOutputText(payload: OpenAIResponsesPayload): string {
  if (typeof payload.output_text === "string" && payload.output_text.length > 0) {
    return payload.output_text;
  }
  const chunks: string[] = [];
  for (const item of payload.output ?? []) {
    if (item.type !== "message") continue;
    for (const part of item.content ?? []) {
      if (typeof part.text === "string") {
        chunks.push(part.text);
      }
    }
  }
  return chunks.join("\n").trim();
}

function computeOpenAIUsage(
  apiModel: string,
  rawUsage: OpenAIResponsesPayload["usage"]
): ModelUsage | undefined {
  if (rawUsage === undefined) return undefined;
  const inputTokens = rawUsage.input_tokens ?? 0;
  const outputTokens = rawUsage.output_tokens ?? 0;
  const totalTokens = rawUsage.total_tokens ?? inputTokens + outputTokens;
  const reasoningTokens = rawUsage.output_tokens_details?.reasoning_tokens ?? 0;
  const rates = OPENAI_KNOWN_RATES_PER_M[apiModel];
  const totalCost =
    rates !== undefined
      ? (inputTokens / 1e6) * rates.input + (outputTokens / 1e6) * rates.output
      : 0;

  return {
    inputTokens,
    outputTokens,
    totalTokens,
    reasoningTokens,
    totalCost,
  };
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxRetries: number
): Promise<Response> {
  let attempt = 0;
  while (true) {
    const res = await fetch(url, init);
    if (
      attempt < maxRetries &&
      (res.status === 429 || (res.status >= 500 && res.status < 600))
    ) {
      const retryAfterSec = Number.parseFloat(
        res.headers.get("retry-after") ?? ""
      );
      const delayMs = Number.isFinite(retryAfterSec)
        ? Math.min(30_000, retryAfterSec * 1000)
        : Math.min(15_000, 1000 * 2 ** attempt + Math.random() * 500);
      await Bun.sleep(delayMs);
      attempt++;
      continue;
    }
    return res;
  }
}

export function makeOpenAIDirectModelLayer(
  cfg: OpenAIDirectModelConfig
): Layer<Model> {
  const baseUrl = (cfg.baseUrl ?? "https://api.openai.com/v1").replace(
    /\/+$/,
    ""
  );
  const apiModel = stripOpenAIPrefix(cfg.model);
  const maxRetries = cfg.maxRetries ?? 4;

  return layerSucceed(
    Model,
    Model.of({
      generate: (messages, generateConfig) =>
        tryPromise({
          try: async (): Promise<ModelOutput> => {
            const started = performance.now();
            const body = buildOpenAIResponsesBody(
              cfg.model,
              messages,
              generateConfig
            );
            const res = await fetchWithRetry(
              `${baseUrl}/responses`,
              {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${cfg.apiKey}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify(body),
              },
              maxRetries
            );

            const elapsedMs = Math.round(performance.now() - started);
            const text = await res.text();
            if (!res.ok) {
              throw new ModelError({
                status: res.status,
                message: `OpenAI direct API error (${res.status}): ${text.slice(0, 400)}`,
                providerName: "openai-direct",
              });
            }

            const payload = JSON.parse(text) as OpenAIResponsesPayload;
            const completion = extractOpenAIOutputText(payload);
            const usage = computeOpenAIUsage(apiModel, payload.usage);

            return {
              completion,
              message: {
                role: MessageRole.Assistant,
                content: completion,
                model: cfg.model,
              },
              ...(usage !== undefined ? { usage } : {}),
              generationTimeMs: elapsedMs,
            };
          },
          catch: (err) =>
            err instanceof ModelError
              ? err
              : new ModelError({
                  message: `OpenAI direct request failed: ${err instanceof Error ? err.message : String(err)}`,
                  providerName: "openai-direct",
                }),
        }),
    })
  );
}
