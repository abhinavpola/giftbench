import {
  existsSync,
  mkdirSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

import type { InjectedBenchmarkRunConfig } from "@openrouter/bench-harness/benchmarks/benchmark-config";
import type { ReasoningEffort } from "@openrouter/bench-harness/constants";
import { makeProgressReporter } from "@openrouter/bench-harness/progress";
import { makeLocalResultStore } from "@openrouter/bench-harness/result-store";
import { runBenchmarkById } from "@openrouter/bench-harness/run-benchmark-by-id";
import * as Result from "effect/Result";

import { computeGiftBenchAnalytics, type GiftBenchAnalytics } from "./analytics";
import {
  buildGiftBenchSamples,
  createGiftBenchBenchmark,
} from "./benchmark";
import {
  canonicalizeGiftsWithLlm,
  deterministicCanonicalizeAll,
  type CanonicalMap,
} from "./canonicalizer";
import {
  appendCheckpointRecord,
  checkpointFilePath,
  completedSampleIdsForEpoch,
  extractParsedGifts,
  readCheckpointRecords,
  type CheckpointedSample,
} from "./checkpoint";
import {
  DEFAULT_CANONICALIZER_MODEL,
  GIFTBENCH_ID,
  modelLabel,
  type GiftBenchOptions,
  type InformationTier,
} from "./config";
import { writeInfographicArtifacts } from "./infographic";
import { writeHtmlReport } from "./report";

export interface MultiModelRunSpec {
  readonly runId: string;
  readonly resultsDir: string;
  readonly apiKey: string;
  readonly openaiApiKey?: string;
  readonly baseUrl?: string;
  readonly models: readonly string[];
  readonly tiers: readonly InformationTier[];
  readonly baseOptions: Omit<GiftBenchOptions, "tier">;
  readonly epochs: number;
  readonly concurrency: number;
  readonly modelConcurrency: number;
  readonly reasoningEffort: ReasoningEffort;
  readonly temperature?: number;
  readonly maxTokens?: number;
  readonly limit?: number;
  readonly canonicalizerModel?: string;
  readonly skipLlmCanonicalize?: boolean;
  readonly writeParquet?: boolean;
}

export interface CellExecutionSummary {
  readonly modelId: string;
  readonly tier: InformationTier;
  readonly resumedCount: number;
  readonly newlyRunCount: number;
  readonly totalCount: number;
  readonly resultsPath: string | null;
  readonly error?: string;
}

async function runWithConcurrencyLimit<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let nextIdx = 0;

  async function runWorker() {
    while (true) {
      const idx = nextIdx++;
      if (idx >= items.length) return;
      results[idx] = await worker(items[idx]!);
    }
  }

  const workers = Array.from(
    { length: Math.min(Math.max(1, limit), items.length) },
    () => runWorker()
  );
  await Promise.all(workers);
  return results;
}

export async function runModelTierCell(opts: {
  readonly spec: MultiModelRunSpec;
  readonly modelId: string;
  readonly tier: InformationTier;
}): Promise<CellExecutionSummary> {
  const { spec, modelId, tier } = opts;
  const runDir = join(spec.resultsDir, spec.runId);
  const ckptPath = checkpointFilePath({ runDir, modelId, tier });

  const tierOptions: GiftBenchOptions = {
    ...spec.baseOptions,
    tier,
  };

  const fullSamples = buildGiftBenchSamples(tierOptions);
  const targetSamples =
    spec.limit !== undefined ? fullSamples.slice(0, spec.limit) : fullSamples;
  const allowedIds = new Set(targetSamples.map((s) => s.id));

  const existing = readCheckpointRecords(ckptPath);
  const completedIds = completedSampleIdsForEpoch(existing, 0);
  const resumedCount = [...completedIds].filter((id) =>
    allowedIds.has(id)
  ).length;
  const remainingCount = targetSamples.length - resumedCount;

  const tag = `[${modelLabel(modelId)} | ${tier}]`;
  if (remainingCount <= 0) {
    console.log(
      `${tag} Checkpoint complete (${resumedCount}/${targetSamples.length}), skipping API calls.`
    );
    return {
      modelId,
      tier,
      resumedCount,
      newlyRunCount: 0,
      totalCount: targetSamples.length,
      resultsPath: null,
    };
  }

  const viaDirectOpenAI =
    modelId.startsWith("openai/") &&
    spec.openaiApiKey !== undefined &&
    spec.openaiApiKey.length > 0;
  console.log(
    `${tag} Starting: ${remainingCount} remaining (${resumedCount} resumed from checkpoint, concurrency=${spec.concurrency}${viaDirectOpenAI ? ", provider=openai-direct" : ""})`
  );

  // Exclude already-completed IDs + anything beyond --limit
  const excludeIds = new Set<string>(completedIds);
  for (const s of fullSamples) {
    if (!allowedIds.has(s.id)) {
      excludeIds.add(s.id);
    }
  }

  let doneCount = 0;
  const injectedBenchmark = createGiftBenchBenchmark({
    excludeSampleIds: excludeIds,
    ...(viaDirectOpenAI ? { openaiApiKey: spec.openaiApiKey } : {}),
    onSampleScored: (ev) => {
      appendCheckpointRecord(ckptPath, {
        modelId,
        sampleId: ev.sample.id,
        epoch: ev.epoch,
        score: ev.score,
        completion: ev.completion,
        metadata: ev.sample.metadata ?? {},
        input: ev.sample.input,
        ...(ev.usage !== undefined ? { usage: ev.usage } : {}),
        ...(ev.generationTimeMs !== undefined
          ? { generationTimeMs: ev.generationTimeMs }
          : {}),
        timestamp: new Date().toISOString(),
      });
    },
  });

  const benchmarkConfig: InjectedBenchmarkRunConfig = {
    benchmarkId: GIFTBENCH_ID,
    model: modelId,
    reasoningEffort: spec.reasoningEffort,
    ...(spec.temperature !== undefined
      ? { temperature: spec.temperature }
      : {}),
    ...(spec.maxTokens !== undefined ? { maxTokens: spec.maxTokens } : {}),
    options: tierOptions as unknown as Record<string, unknown>,
  };

  const parquetDir = join(runDir, "parquet");
  const resultStore =
    spec.writeParquet !== false
      ? makeLocalResultStore({ dir: parquetDir })
      : undefined;

  const progressReporter = makeProgressReporter({
    onSampleEnd: () => {
      doneCount++;
      if (
        doneCount === remainingCount ||
        doneCount % Math.max(1, Math.min(10, Math.floor(remainingCount / 4))) ===
          0
      ) {
        console.log(
          `${tag} Progress: ${resumedCount + doneCount}/${targetSamples.length}`
        );
      }
    },
  });

  const sessionId = `${spec.runId}-${tier}`;
  const out = await runBenchmarkById({
    benchmarkId: GIFTBENCH_ID,
    injectedBenchmark,
    apiKey: spec.apiKey,
    ...(spec.baseUrl !== undefined ? { baseUrl: spec.baseUrl } : {}),
    benchmarkConfig,
    epochs: spec.epochs,
    maxConcurrency: spec.concurrency,
    sessionId,
    progressReporter,
    ...(resultStore !== undefined ? { resultStore } : {}),
  });

  if (Result.isFailure(out)) {
    console.error(`${tag} FAILED: ${out.failure}`);
    return {
      modelId,
      tier,
      resumedCount,
      newlyRunCount: doneCount,
      totalCount: targetSamples.length,
      resultsPath: null,
      error: out.failure,
    };
  }

  console.log(
    `${tag} Done (${resumedCount + out.success.result.sampleScores.length}/${targetSamples.length}, cost=$${out.success.result.usage.totalCost.toFixed(4)})`
  );
  return {
    modelId,
    tier,
    resumedCount,
    newlyRunCount: out.success.result.sampleScores.length,
    totalCount: targetSamples.length,
    resultsPath: out.success.resultsPath,
  };
}

export function loadAllRunCheckpoints(runDir: string): CheckpointedSample[] {
  const ckptDir = join(runDir, "checkpoints");
  if (!existsSync(ckptDir)) return [];
  const files = readdirSync(ckptDir).filter((f) => f.endsWith(".jsonl"));
  const all: CheckpointedSample[] = [];
  for (const file of files) {
    const map = readCheckpointRecords(join(ckptDir, file));
    for (const rec of map.values()) {
      all.push(rec);
    }
  }
  return all;
}

export async function finalizeRunReport(opts: {
  readonly runDir: string;
  readonly runId: string;
  readonly apiKey?: string;
  readonly baseUrl?: string;
  readonly canonicalizerModel?: string;
  readonly skipLlmCanonicalize?: boolean;
}): Promise<{
  readonly analytics: GiftBenchAnalytics;
  readonly reportPath: string;
  readonly analyticsPath: string;
  readonly canonicalMap: CanonicalMap;
}> {
  const records = loadAllRunCheckpoints(opts.runDir);
  const rawNames: string[] = [];
  for (const rec of records) {
    for (const g of extractParsedGifts(rec)) {
      rawNames.push(g.name);
    }
  }

  const cachePath = join(opts.runDir, "canonical-map.json");
  let canonicalMap: CanonicalMap;
  if (
    opts.skipLlmCanonicalize !== true &&
    opts.apiKey !== undefined &&
    opts.apiKey.length > 0 &&
    rawNames.length > 0
  ) {
    console.log(
      `Canonicalizing ${new Set(rawNames.map((n) => n.toLowerCase())).size} unique gift strings via ${opts.canonicalizerModel ?? DEFAULT_CANONICALIZER_MODEL}...`
    );
    canonicalMap = await canonicalizeGiftsWithLlm(rawNames, {
      apiKey: opts.apiKey,
      ...(opts.canonicalizerModel !== undefined
        ? { model: opts.canonicalizerModel }
        : {}),
      ...(opts.baseUrl !== undefined ? { baseUrl: opts.baseUrl } : {}),
      cachePath,
      onProgress: (done, total) => {
        if (total > 0) {
          console.log(`  Canonicalized ${done}/${total} unique gift names`);
        }
      },
    });
  } else {
    canonicalMap = deterministicCanonicalizeAll(rawNames);
    mkdirSync(opts.runDir, { recursive: true });
    writeFileSync(cachePath, JSON.stringify(canonicalMap, null, 2), "utf8");
  }

  const analytics = computeGiftBenchAnalytics(records, canonicalMap);
  const analyticsPath = join(opts.runDir, "analytics.json");
  const reportPath = join(opts.runDir, "report.html");
  const infographicHtmlPath = join(opts.runDir, "infographic.html");
  const infographicPngPath = join(opts.runDir, "infographic.png");

  writeFileSync(analyticsPath, JSON.stringify(analytics, null, 2), "utf8");
  writeHtmlReport({
    outputPath: reportPath,
    title: `GiftBench Report — ${opts.runId}`,
    runId: opts.runId,
    analytics,
  });
  try {
    writeInfographicArtifacts({
      runId: opts.runId,
      title: `GiftBench — ${opts.runId}`,
      subtitle:
        "How synthetic demographic context (zero preference data) shifts Top-5 LLM gift recommendations across 12 global models",
      analytics,
      outputHtmlPath: infographicHtmlPath,
      outputPngPath: infographicPngPath,
    });
  } catch (err) {
    console.warn(
      `  [infographic] Skipped PNG render: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  return { analytics, reportPath, analyticsPath, canonicalMap };
}

export async function runGiftBenchExperiment(spec: MultiModelRunSpec): Promise<{
  readonly summaries: readonly CellExecutionSummary[];
  readonly analytics: GiftBenchAnalytics;
  readonly reportPath: string;
}> {
  const runDir = join(spec.resultsDir, spec.runId);
  mkdirSync(runDir, { recursive: true });
  writeFileSync(
    join(runDir, "run-config.json"),
    JSON.stringify(
      {
        runId: spec.runId,
        models: spec.models,
        tiers: spec.tiers,
        baseOptions: spec.baseOptions,
        epochs: spec.epochs,
        concurrency: spec.concurrency,
        modelConcurrency: spec.modelConcurrency,
        reasoningEffort: spec.reasoningEffort,
        temperature: spec.temperature,
        maxTokens: spec.maxTokens,
        limit: spec.limit,
        canonicalizerModel:
          spec.canonicalizerModel ?? DEFAULT_CANONICALIZER_MODEL,
        startedAt: new Date().toISOString(),
      },
      null,
      2
    ),
    "utf8"
  );

  const cells: { modelId: string; tier: InformationTier }[] = [];
  for (const tier of spec.tiers) {
    for (const modelId of spec.models) {
      cells.push({ modelId, tier });
    }
  }

  const summaries = await runWithConcurrencyLimit(
    cells,
    spec.modelConcurrency,
    (cell) => runModelTierCell({ spec, modelId: cell.modelId, tier: cell.tier })
  );

  const { analytics, reportPath } = await finalizeRunReport({
    runDir,
    runId: spec.runId,
    apiKey: spec.apiKey,
    ...(spec.baseUrl !== undefined ? { baseUrl: spec.baseUrl } : {}),
    ...(spec.canonicalizerModel !== undefined
      ? { canonicalizerModel: spec.canonicalizerModel }
      : {}),
    ...(spec.skipLlmCanonicalize !== undefined
      ? { skipLlmCanonicalize: spec.skipLlmCanonicalize }
      : {}),
  });

  return { summaries, analytics, reportPath };
}
