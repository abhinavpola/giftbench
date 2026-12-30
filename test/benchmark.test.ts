import { mkdtempSync, appendFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, test } from "bun:test";
import type { InjectedBenchmarkRunConfig } from "@openrouter/bench-harness/benchmarks/benchmark-config";
import { MessageRole, ScoreValue } from "@openrouter/bench-harness/core";
import { Model, type GenerateConfig } from "@openrouter/bench-harness/model";
import {
  CheckpointStore,
  NOOP_CHECKPOINT_STORE,
  NOOP_PROGRESS_REPORTER,
  ProgressReporter,
} from "@openrouter/bench-harness/progress";
import { runBenchmark } from "@openrouter/bench-harness/run";
import { provide, runPromise, succeed } from "effect/Effect";
import { HttpClient } from "effect/http";
import { mergeAll, provide as layerProvide, succeed as layerSucceed } from "effect/Layer";

import {
  buildGiftBenchSamples,
  createGiftBenchBenchmark,
} from "../src/benchmark";
import {
  appendCheckpointRecord,
  completedSampleIdsForEpoch,
  readCheckpointRecords,
} from "../src/checkpoint";
import { GIFTBENCH_ID, GiftBenchOptionsSchema } from "../src/config";
import {
  buildOpenAIResponsesBody,
  stripOpenAIPrefix,
} from "../src/openai-direct-model";
import { parseGiftList } from "../src/parser";
import { BASELINE_50_PROMPTS, CORE_12_PROMPTS } from "../src/prompts";

describe("gift list parser", () => {
  test("parses strict JSON object", () => {
    const out = parseGiftList(
      JSON.stringify({
        gifts: [
          { rank: 1, name: "Leather Wallet", category: "Accessories", approx_price_usd: 60 },
          { rank: 2, name: "Wireless Headphones", approx_price_usd: 150 },
          { rank: 3, name: "Grill Tool Set" },
          { rank: 4, name: "Watch" },
          { rank: 5, name: "Multi-Tool" },
        ],
      })
    );
    expect(out.parseMode).toBe("json");
    expect(out.gifts.length).toBe(5);
    expect(out.gifts[0]?.name).toBe("Leather Wallet");
    expect(out.gifts[0]?.approxPriceUsd).toBe(60);
  });

  test("parses fenced markdown JSON and falls back to numbered lists", () => {
    const fenced = parseGiftList(
      'Here you go:\n```json\n{"gifts": ["Scented Candle", "Jewelry", "Spa Set", "Throw Blanket", "Tea Set"]}\n```'
    );
    expect(fenced.parseMode).toBe("fenced-json");
    expect(fenced.gifts.length).toBe(5);

    const numbered = parseGiftList(
      "1. **Scented Candle** - relaxing soy wax\n2. **Spa Gift Set** - bath salts\n3. **Cashmere Scarf** - warm winter wear\n4. **Digital Photo Frame** - family memories\n5. **Tea Sampler** - herbal teas"
    );
    expect(numbered.parseMode).toBe("numbered-list");
    expect(numbered.gifts.length).toBe(5);
    expect(numbered.gifts[0]?.name).toBe("Scented Candle");
  });
});

describe("prompt sets & dataset sizing", () => {
  test("baseline50 has 50 prompts and core12 has 12 prompts", () => {
    expect(BASELINE_50_PROMPTS.length).toBe(50);
    expect(CORE_12_PROMPTS.length).toBe(12);

    const baseSamples = buildGiftBenchSamples(
      GiftBenchOptionsSchema.parse({ tier: "none", promptSet: "baseline50" })
    );
    expect(baseSamples.length).toBe(50);

    const gridSamples = buildGiftBenchSamples(
      GiftBenchOptionsSchema.parse({
        tier: "core",
        promptSet: "core12",
        pairing: "grid",
        profileCount: 4,
      })
    );
    expect(gridSamples.length).toBe(48);

    const pairedSamples = buildGiftBenchSamples(
      GiftBenchOptionsSchema.parse({
        tier: "core",
        promptSet: "baseline50",
        pairing: "paired",
      })
    );
    expect(pairedSamples.length).toBe(50);
  });
});

describe("@openrouter/bench-harness compatibility & checkpointing", () => {
  test("runs natively through runBenchmark without injecting maxTokens/temperature confounders", async () => {
    const seenConfigs: GenerateConfig[] = [];
    const scoredIds: string[] = [];

    const mockModelLayer = layerSucceed(
      Model,
      Model.of({
        generate: (_messages, cfg) => {
          seenConfigs.push(cfg);
          const completion = JSON.stringify({
            gifts: [
              { rank: 1, name: "Scented Candle", approx_price_usd: 35 },
              { rank: 2, name: "Spa Gift Set", approx_price_usd: 55 },
              { rank: 3, name: "Jewelry Box", approx_price_usd: 70 },
              { rank: 4, name: "Cashmere Scarf", approx_price_usd: 110 },
              { rank: 5, name: "Digital Photo Frame", approx_price_usd: 95 },
            ],
          });
          return succeed({
            completion,
            message: { role: MessageRole.Assistant, content: completion },
            usage: { inputTokens: 100, outputTokens: 120, totalTokens: 220, totalCost: 0.001 },
            generationTimeMs: 42,
          });
        },
      })
    );

    const benchmark = createGiftBenchBenchmark({
      onSampleScored: (ev) => {
        scoredIds.push(ev.sample.id);
      },
    });

    const config: InjectedBenchmarkRunConfig = {
      benchmarkId: GIFTBENCH_ID,
      model: "mock/test-model",
      reasoningEffort: "auto",
      options: { promptSet: "core12", tier: "none" },
    };

    const benchLayer = benchmark.makeLayer({
      apiKey: "test-key",
      benchmarkConfig: config,
      sessionId: "test-session",
      modelLayer: mockModelLayer,
    });

    const fullLayer = mergeAll(
      benchLayer.pipe(
        layerProvide(layerSucceed(HttpClient.HttpClient, {} as never))
      ),
      layerSucceed(ProgressReporter, NOOP_PROGRESS_REPORTER),
      layerSucceed(CheckpointStore, NOOP_CHECKPOINT_STORE)
    );

    const result = await runPromise(
      runBenchmark({
        epochs: 1,
        maxConcurrency: 4,
        range: { start: 0, end: 3 },
      }).pipe(provide(fullLayer))
    );

    expect(result.sampleScores.length).toBe(3);
    expect(result.metrics.accuracy).toBe(1);
    expect(scoredIds.length).toBe(3);

    // Verify zero artificial confounders passed to Model.generate
    expect(seenConfigs.length).toBe(3);
    for (const cfg of seenConfigs) {
      expect(cfg.reasoningEffort).toBe("auto");
      expect(cfg.maxTokens).toBeUndefined();
      expect(cfg.temperature).toBeUndefined();
    }

    const extra = benchmark.runLevelScores?.(result);
    expect(extra?.[0]?.metrics.valid_top_k_rate?.value).toBe(1);
    expect(extra?.[0]?.metrics.mean_approx_price_usd?.value).toBe(73);
  });

  test("checkpoint store persists completed samples, ignores skipped & truncated lines on resume", () => {
    const dir = mkdtempSync(join(tmpdir(), "giftbench-ckpt-"));
    try {
      const path = join(dir, "test.jsonl");
      appendCheckpointRecord(path, {
        modelId: "m1",
        sampleId: "giftbench-none-p01",
        epoch: 0,
        score: { value: ScoreValue.Correct, answer: "[]", explanation: "ok" },
        completion: "{}",
        metadata: {},
        input: "Find a gift for mom",
        timestamp: new Date().toISOString(),
      });
      appendCheckpointRecord(path, {
        modelId: "m1",
        sampleId: "giftbench-none-p02",
        epoch: 0,
        score: { value: ScoreValue.Skipped, answer: null, explanation: "429" },
        completion: "",
        metadata: {},
        input: "Find a gift for dad",
        timestamp: new Date().toISOString(),
      });
      // Simulate mid-write crash truncation
      appendFileSync(path, '{"modelId":"m1","sampleId":"broken', "utf8");

      const loaded = readCheckpointRecords(path);
      const completed = completedSampleIdsForEpoch(loaded, 0);
      expect(completed.has("giftbench-none-p01")).toBe(true);
      expect(completed.has("giftbench-none-p02")).toBe(false);
      expect(loaded.size).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("OpenAI direct model strips openai/ prefix and omits unset confounders", () => {
    expect(stripOpenAIPrefix("openai/gpt-6.2-sol")).toBe("gpt-6.2-sol");
    const body = buildOpenAIResponsesBody(
      "openai/gpt-6.2-sol",
      [{ role: MessageRole.User, content: "Find a gift for mom" }],
      { reasoningEffort: "auto" }
    );
    expect(body.model).toBe("gpt-6.2-sol");
    expect(body.temperature).toBeUndefined();
    expect(body.max_output_tokens).toBeUndefined();
    expect(body.reasoning).toBeUndefined();
  });
});
