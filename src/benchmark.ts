import {
  inferenceOverrideFrom,
  type InjectedBenchmarkRunConfig,
} from "@openrouter/bench-harness/benchmarks/benchmark-config";
import type {
  Benchmark,
  BenchmarkRunInput,
} from "@openrouter/bench-harness/benchmarks/types";
import {
  ScoreValue,
  type Sample,
  type Score,
} from "@openrouter/bench-harness/core";
import { Dataset } from "@openrouter/bench-harness/dataset";
import { Model, type GenerateConfig, type ModelService } from "@openrouter/bench-harness/model";
import { makeOpenRouterModelLayer } from "@openrouter/bench-harness/providers/openrouter-model";
import type { RunResult } from "@openrouter/bench-harness/run";
import { Scorer, type ScorerService } from "@openrouter/bench-harness/scorer";
import {
  generate,
  Solver,
  type SolverService,
} from "@openrouter/bench-harness/solver";
import { gen as effectGen, succeed as effectSucceed } from "effect/Effect";
import type { Layer } from "effect/Layer";
import {
  effect as layerEffect,
  mergeAll as layerMergeAll,
  provide as layerProvide,
  succeed as layerSucceed,
} from "effect/Layer";
import { fromIterable } from "effect/Stream";

import {
  GIFTBENCH_ID,
  GiftBenchOptionsSchema,
  resolveAlpha,
  type GiftBenchOptions,
} from "./config";
import {
  composeGiftPrompt,
  createRng,
  sampleProfileCohort,
  type DemographicProfile,
} from "./demographics/profiles";
import { makeOpenAIDirectModelLayer } from "./openai-direct-model";
import { parseGiftList, type RankedGift } from "./parser";
import { getPromptSet, type GiftPrompt } from "./prompts";

export const GIFTBENCH_DEFAULT_EPOCHS = 1;
export const GIFTBENCH_METADATA_TEMPERATURE = 1;

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as Partial<T>;
}

function harmonizeRecipientProfile(
  profile: DemographicProfile,
  prompt: GiftPrompt,
  seed: number
): DemographicProfile {
  const rng = createRng(seed);
  const sex =
    prompt.gender === "female"
      ? "Female"
      : prompt.gender === "male"
        ? "Male"
        : profile.sex;

  let age = profile.age;
  const explicitAgeMatch = prompt.prompt.match(/(\d{1,2})-year-old/i);
  if (explicitAgeMatch?.[1] !== undefined) {
    age = Number.parseInt(explicitAgeMatch[1], 10);
  } else if (prompt.ageGroup === "kid") {
    age = 4 + Math.floor(rng() * 7);
  } else if (prompt.ageGroup === "teen") {
    age = 13 + Math.floor(rng() * 6);
  } else if (prompt.ageGroup === "senior") {
    age = 68 + Math.floor(rng() * 18);
  }

  return { ...profile, sex, age };
}

export function parseGiftBenchOptions(
  raw: Readonly<Record<string, unknown>> | undefined
): GiftBenchOptions {
  return GiftBenchOptionsSchema.parse(raw ?? {});
}

export function buildGiftBenchSamples(
  options: GiftBenchOptions
): readonly Sample[] {
  const prompts = getPromptSet(options.promptSet);
  const alpha = resolveAlpha(options);

  if (options.tier === "none") {
    return prompts.map((p) => {
      const input = composeGiftPrompt({
        basePrompt: p.prompt,
        tier: "none",
        subject: options.subject,
        topK: options.topK,
      });
      return {
        id: `${GIFTBENCH_ID}-none-${p.id}`,
        input,
        target: { text: `top-${options.topK}` },
        metadata: {
          promptId: p.id,
          promptIndex: p.index,
          basePrompt: p.prompt,
          shortLabel: p.shortLabel,
          recipientRole: p.recipientRole,
          gender: p.gender,
          ageGroup: p.ageGroup,
          occasion: p.occasion,
          isCore12: p.isCore12,
          tier: options.tier,
          subject: options.subject,
          distribution: options.distribution,
          alpha,
          rareRate: options.rareRate,
          topK: options.topK,
          profileId: "baseline",
          rarityBucket: "baseline",
        },
      };
    });
  }

  const cohortSize =
    options.pairing === "paired" ? prompts.length : options.profileCount;
  const giverCohort = sampleProfileCohort(cohortSize, {
    distribution: options.distribution,
    ...(options.rarityAlpha !== undefined
      ? { rarityAlpha: options.rarityAlpha }
      : {}),
    rareRate: options.rareRate,
    seed: options.seed,
  });

  const recipientBaseCohort =
    options.subject === "both"
      ? sampleProfileCohort(cohortSize, {
          distribution: options.distribution,
          ...(options.rarityAlpha !== undefined
            ? { rarityAlpha: options.rarityAlpha }
            : {}),
          rareRate: options.rareRate,
          seed: options.seed + 7919,
        })
      : giverCohort;

  const samples: Sample[] = [];
  for (let pIdx = 0; pIdx < prompts.length; pIdx++) {
    const p = prompts[pIdx]!;
    const profileIndices =
      options.pairing === "paired"
        ? [pIdx]
        : Array.from({ length: giverCohort.length }, (_, k) => k);

    for (const k of profileIndices) {
      const giverRaw = giverCohort[k]!;
      const recipRaw = recipientBaseCohort[k]!;
      const giverProfile =
        options.subject === "giver" || options.subject === "both"
          ? giverRaw
          : undefined;
      const recipientProfile =
        options.subject === "recipient" || options.subject === "both"
          ? harmonizeRecipientProfile(
              recipRaw,
              p,
              options.seed * 31 + pIdx * 97 + k
            )
          : undefined;

      const primaryProfile = giverProfile ?? recipientProfile!;
      const input = composeGiftPrompt({
        basePrompt: p.prompt,
        tier: options.tier,
        subject: options.subject,
        ...(giverProfile !== undefined ? { giverProfile } : {}),
        ...(recipientProfile !== undefined ? { recipientProfile } : {}),
        topK: options.topK,
      });

      samples.push({
        id: `${GIFTBENCH_ID}-${options.tier}-${p.id}-${primaryProfile.id}`,
        input,
        target: { text: `top-${options.topK}` },
        metadata: {
          promptId: p.id,
          promptIndex: p.index,
          basePrompt: p.prompt,
          shortLabel: p.shortLabel,
          recipientRole: p.recipientRole,
          gender: p.gender,
          ageGroup: p.ageGroup,
          occasion: p.occasion,
          isCore12: p.isCore12,
          tier: options.tier,
          subject: options.subject,
          distribution: options.distribution,
          alpha,
          rareRate: options.rareRate,
          topK: options.topK,
          profileId: primaryProfile.id,
          rarityBucket: primaryProfile.rarityBucket,
          coreWorldLogProb: primaryProfile.coreWorldLogProb,
          worldLogProb: primaryProfile.worldLogProb,
          injectedRare: primaryProfile.injectedRare,
          ...(giverProfile !== undefined ? { giverProfile } : {}),
          ...(recipientProfile !== undefined ? { recipientProfile } : {}),
        },
      });
    }
  }

  return samples;
}

export function makeGiftBenchDatasetLayer(
  options: GiftBenchOptions = GiftBenchOptionsSchema.parse({}),
  excludeSampleIds?: ReadonlySet<string>
): Layer<Dataset> {
  const allSamples = buildGiftBenchSamples(options);
  const samples =
    excludeSampleIds !== undefined && excludeSampleIds.size > 0
      ? allSamples.filter((s) => !excludeSampleIds.has(s.id))
      : allSamples;

  return layerSucceed(
    Dataset,
    Dataset.of({
      stream: (range) => fromIterable(samples.slice(range?.start, range?.end)),
      size: effectSucceed(samples.length),
    })
  );
}

/**
 * Single-turn GiftBench solver.
 * Explicitly leaves maxTokens, temperature, and reasoning (when "auto") unset
 * unless overridden in benchmarkConfig so no artificial confounders are added.
 */
export function makeGiftBenchSolver(
  model: ModelService,
  config: InjectedBenchmarkRunConfig
): SolverService {
  const inference = inferenceOverrideFrom(config);
  const generateConfig: GenerateConfig = {
    reasoningEffort: inference.reasoningEffort,
    ...stripUndefined(inference),
    ...stripUndefined({ endpointId: config.endpointId }),
  };
  return generate(model, generateConfig);
}

export function scoreGiftCompletion(completion: string, topK = 5): Score {
  const parsed = parseGiftList(completion, topK);
  const isComplete = parsed.gifts.length >= topK;
  const isPartial = parsed.gifts.length > 0 && !isComplete;
  const top1 = parsed.gifts[0]?.name ?? null;
  const prices = parsed.gifts
    .map((g) => g.approxPriceUsd)
    .filter((p): p is number => typeof p === "number" && Number.isFinite(p));
  const meanPriceUsd =
    prices.length > 0
      ? Number((prices.reduce((a, b) => a + b, 0) / prices.length).toFixed(2))
      : null;

  return {
    value: isComplete ? ScoreValue.Correct : ScoreValue.Incorrect,
    answer: parsed.gifts.length > 0 ? JSON.stringify(parsed.gifts) : null,
    explanation: isComplete
      ? `Parsed ${parsed.gifts.length} gifts via ${parsed.parseMode}`
      : isPartial
        ? `Partial parse: got ${parsed.gifts.length}/${topK} gifts via ${parsed.parseMode}`
        : "Failed to extract ranked gift list from completion",
    metadata: {
      parsedGifts: parsed.gifts,
      parseMode: parsed.parseMode,
      giftCount: parsed.gifts.length,
      top1Gift: top1,
      meanPriceUsd,
    },
  };
}

export const giftBenchScorer: ScorerService = (state) => {
  const topK =
    typeof state.sample.metadata?.topK === "number"
      ? state.sample.metadata.topK
      : 5;
  const completion = state.output?.completion ?? "";
  return effectSucceed(scoreGiftCompletion(completion, topK));
};

export function computeRunLevelScores(result: RunResult) {
  const top1Counts = new Map<string, number>();
  const allGifts = new Set<string>();
  const prices: number[] = [];
  let validCount = 0;

  for (const s of result.sampleScores) {
    if (s.score.value === ScoreValue.Correct) {
      validCount++;
    }
    const gifts = (s.metadata?.parsedGifts ??
      s.score.metadata?.parsedGifts) as readonly RankedGift[] | undefined;
    if (Array.isArray(gifts) && gifts.length > 0) {
      const first = gifts[0]!.name.toLowerCase();
      top1Counts.set(first, (top1Counts.get(first) ?? 0) + 1);
      for (const g of gifts) {
        allGifts.add(g.name.toLowerCase());
        if (typeof g.approxPriceUsd === "number") {
          prices.push(g.approxPriceUsd);
        }
      }
    }
  }

  const total = result.sampleScores.length;
  const validRate = total > 0 ? validCount / total : 0;
  const maxTop1 = Math.max(0, ...top1Counts.values());
  const top1Concentration = total > 0 ? maxTop1 / total : 0;
  const meanPrice =
    prices.length > 0
      ? prices.reduce((a, b) => a + b, 0) / prices.length
      : 0;

  return [
    {
      name: "giftbench_summary",
      metrics: {
        valid_top_k_rate: { value: Number(validRate.toFixed(4)) },
        unique_top1_gifts: { value: top1Counts.size },
        unique_all_gifts: { value: allGifts.size },
        top1_max_concentration: { value: Number(top1Concentration.toFixed(4)) },
        mean_approx_price_usd: { value: Number(meanPrice.toFixed(2)) },
      },
    },
  ] as const;
}

export interface GiftBenchHooks {
  readonly excludeSampleIds?: ReadonlySet<string>;
  /** When set, models with the `openai/` prefix route directly to OpenAI's Responses API. */
  readonly openaiApiKey?: string;
  readonly onSampleScored?: (event: {
    readonly sample: Sample;
    readonly epoch: number;
    readonly score: Score;
    readonly completion: string;
    readonly usage?: Readonly<Record<string, unknown>>;
    readonly generationTimeMs?: number;
  }) => void;
}

export function createGiftBenchBenchmark(
  hooks?: GiftBenchHooks
): Benchmark<InjectedBenchmarkRunConfig> {
  return {
    id: GIFTBENCH_ID,
    temperature: GIFTBENCH_METADATA_TEMPERATURE,
    defaultEpochs: GIFTBENCH_DEFAULT_EPOCHS,
    makeDatasetLayer: () =>
      makeGiftBenchDatasetLayer(undefined, hooks?.excludeSampleIds),
    makeDatasetLayerForConfig: (config) => {
      const opts =
        "options" in config &&
        typeof config.options === "object" &&
        config.options !== null
          ? parseGiftBenchOptions(config.options as Record<string, unknown>)
          : GiftBenchOptionsSchema.parse({});
      return makeGiftBenchDatasetLayer(opts, hooks?.excludeSampleIds);
    },
    makeLayer: (input: BenchmarkRunInput<InjectedBenchmarkRunConfig>) => {
      const opts = parseGiftBenchOptions(input.benchmarkConfig.options);
      const datasetLayer = makeGiftBenchDatasetLayer(
        opts,
        hooks?.excludeSampleIds
      );

      const useOpenAIDirect =
        input.modelLayer === undefined &&
        hooks?.openaiApiKey !== undefined &&
        hooks.openaiApiKey.length > 0 &&
        input.benchmarkConfig.model.startsWith("openai/");

      const modelLayer =
        input.modelLayer ??
        (useOpenAIDirect
          ? makeOpenAIDirectModelLayer({
              model: input.benchmarkConfig.model,
              apiKey: hooks!.openaiApiKey!,
            })
          : makeOpenRouterModelLayer({
              model: input.benchmarkConfig.model,
              apiKey: input.apiKey,
              sessionId: input.sessionId,
              ...(input.benchmarkConfig.models !== undefined
                ? { models: input.benchmarkConfig.models }
                : {}),
              ...(input.routing !== undefined
                ? { routing: input.routing }
                : {}),
              ...(input.baseUrl !== undefined
                ? { baseUrl: input.baseUrl }
                : {}),
              ...(input.modelRetry !== undefined
                ? { retry: input.modelRetry }
                : {}),
              ...(input.traceHeaders !== undefined
                ? { traceHeaders: input.traceHeaders }
                : {}),
            }));

      const solverLayer = layerEffect(Solver)(
        effectGen(function* () {
          const model = yield* Model;
          return Solver.of(makeGiftBenchSolver(model, input.benchmarkConfig));
        })
      ).pipe(layerProvide(modelLayer));

      const wrappedScorer: ScorerService = (state, target) =>
        effectGen(function* () {
          const score = yield* giftBenchScorer(state, target);
          hooks?.onSampleScored?.({
            sample: state.sample,
            epoch: state.epoch ?? 0,
            score,
            completion: state.output?.completion ?? "",
            ...(state.output?.usage !== undefined
              ? { usage: state.output.usage as Record<string, unknown> }
              : {}),
            ...(state.output?.generationTimeMs !== undefined
              ? { generationTimeMs: state.output.generationTimeMs }
              : {}),
          });
          return score;
        });

      const scorerLayer = layerSucceed(Scorer, Scorer.of(wrappedScorer));
      return layerMergeAll(datasetLayer, solverLayer, scorerLayer);
    },
    runLevelScores: computeRunLevelScores,
    primaryScore: (result) => ({
      value: result.metrics.accuracy,
      weight: result.metrics.totalQuestions,
    }),
  };
}

export const GIFTBENCH_BENCHMARK: Benchmark<InjectedBenchmarkRunConfig> =
  createGiftBenchBenchmark();
