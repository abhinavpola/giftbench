#!/usr/bin/env bun
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
  REASONING_EFFORTS,
  type ReasoningEffort,
} from "@openrouter/bench-harness/constants";

function loadProjectDotEnvOverride(cwd: string): void {
  const envPath = join(cwd, ".env");
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (val.length > 0) {
      process.env[key] = val;
    }
  }
}

loadProjectDotEnvOverride(process.cwd());

import { buildGiftBenchSamples } from "./benchmark";
import {
  DEFAULT_CANONICALIZER_MODEL,
  DEFAULT_MODELS,
  DISTRIBUTION_PRESETS,
  INFORMATION_TIERS,
  PAIRING_MODES,
  PROFILE_SUBJECTS,
  PROMPT_SETS,
  resolveAlpha,
  type DistributionPreset,
  type InformationTier,
  type PairingMode,
  type ProfileSubject,
  type PromptSetName,
} from "./config";
import { estimateRunCost } from "./cost";
import {
  formatProfileSummary,
  sampleProfileCohort,
  TIER_DEFINITIONS,
} from "./demographics/profiles";
import { finalizeRunReport, runGiftBenchExperiment } from "./runner";

interface ParsedFlags {
  readonly command: string;
  readonly flags: ReadonlyMap<string, string | boolean>;
}

function parseArgs(argv: readonly string[]): ParsedFlags {
  const command = argv[0] ?? "help";
  const flags = new Map<string, string | boolean>();
  for (let i = 1; i < argv.length; i++) {
    const token = argv[i]!;
    if (!token.startsWith("--")) continue;
    const eq = token.indexOf("=");
    if (eq !== -1) {
      flags.set(token.slice(2, eq), token.slice(eq + 1));
    } else {
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        flags.set(token.slice(2), next);
        i++;
      } else {
        flags.set(token.slice(2), true);
      }
    }
  }
  return { command, flags };
}

function getStr(
  flags: ReadonlyMap<string, string | boolean>,
  key: string,
  fallback?: string
): string | undefined {
  const v = flags.get(key);
  if (typeof v === "string") return v;
  return fallback;
}

function getNum(
  flags: ReadonlyMap<string, string | boolean>,
  key: string,
  fallback?: number
): number | undefined {
  const v = flags.get(key);
  if (typeof v === "string") {
    const n = Number(v);
    if (!Number.isFinite(n)) {
      throw new Error(`Invalid numeric value for --${key}: ${v}`);
    }
    return n;
  }
  return fallback;
}

function getBool(
  flags: ReadonlyMap<string, string | boolean>,
  key: string
): boolean {
  const v = flags.get(key);
  return v === true || v === "true" || v === "1";
}

function parseEnum<T extends string>(
  raw: string | undefined,
  allowed: readonly T[],
  name: string,
  fallback: T
): T {
  const val = raw ?? fallback;
  if (!(allowed as readonly string[]).includes(val)) {
    throw new Error(
      `Invalid --${name} "${val}". Allowed: ${allowed.join(", ")}`
    );
  }
  return val as T;
}

function parseModels(flags: ReadonlyMap<string, string | boolean>): string[] {
  const raw = getStr(flags, "models");
  if (raw === undefined) {
    return DEFAULT_MODELS.map((m) => m.id);
  }
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function parseTiers(
  flags: ReadonlyMap<string, string | boolean>,
  defaultTiers: readonly InformationTier[]
): InformationTier[] {
  const raw = getStr(flags, "tiers") ?? getStr(flags, "tier");
  if (raw === undefined) return [...defaultTiers];
  return raw.split(",").map((s) =>
    parseEnum(s.trim(), INFORMATION_TIERS, "tiers", "none")
  );
}

function printHelp(): void {
  console.log(`GiftBench CLI — Compatible with @openrouter/bench-harness

Commands:
  bun run bench run [options]              Run baseline GiftBench (default tier: none)
  bun run bench sweep [options]            Run baseline + demographic tiers sweep
  bun run bench preview-profiles [options] Preview synthetic profiles & rarity buckets (no API calls)
  bun run bench estimate [options]         Fetch live OpenRouter pricing & estimate run cost
  bun run bench report --run-id <id>       Re-canonicalize & regenerate report.html from checkpoints
  bun run bench models                     Print the default 12 diverse models

Key Options:
  --run-id <id>            Run directory name under results/ (re-use to resume from checkpoints!)
  --models <csv>           Comma-separated OpenRouter model slugs (default: 12 diverse models)
  --prompt-set <name>      baseline50 | core12 (default: baseline50)
  --tier / --tiers <csv>   none, minimal, core, extended, full
  --distribution <preset>  realistic | mild | balanced | uniform | rare-boost (default: realistic)
  --alpha <number>         Explicit rarity-skew exponent in [-1, 2] (overrides --distribution)
  --rare-rate <0..1>       Optional mixture fraction of forced ultra-rare profiles (default: 0)
  --subject <mode>         giver | recipient | both (default: giver)
  --pairing <mode>         grid | paired (default: grid)
  --profiles <n>           Number of synthetic profiles in grid mode (default: 10)
  --seed <int>             Deterministic RNG seed (default: 42)
  --concurrency <n>        Concurrent sample requests per model (default: 8)
  --model-concurrency <n>  Models run in parallel (default: 3)
  --reasoning-effort <e>   auto (native default, no override) | none | minimal | low | medium | high | xhigh | max
  --limit <n>              Optional cap on samples per tier (useful for smoke tests)
  --canonicalizer-model    Model for LLM gift canonicalization (default: ${DEFAULT_CANONICALIZER_MODEL})
  --no-llm-canonicalize    Use deterministic rule-based canonicalizer instead of LLM pass
  --results-dir <path>     Output root directory (default: ./results)
`);
}

async function main(): Promise<void> {
  const { command, flags } = parseArgs(process.argv.slice(2));

  if (command === "help" || command === "--help" || command === "-h") {
    printHelp();
    return;
  }

  if (command === "models") {
    console.log("Default 12 diverse models (12 distinct labs, 4 regions):\n");
    DEFAULT_MODELS.forEach((m, idx) => {
      console.log(
        `${String(idx + 1).padStart(2, " ")}. ${m.id.padEnd(36)} | ${m.lab.padEnd(13)} | ${m.region.padEnd(11)} | ${m.weights}`
      );
    });
    return;
  }

  const promptSet = parseEnum<PromptSetName>(
    getStr(flags, "prompt-set"),
    PROMPT_SETS,
    "prompt-set",
    "baseline50"
  );
  const distribution = parseEnum<DistributionPreset>(
    getStr(flags, "distribution"),
    DISTRIBUTION_PRESETS,
    "distribution",
    "realistic"
  );
  const rarityAlpha = getNum(flags, "alpha");
  const rareRate = getNum(flags, "rare-rate", 0)!;
  const subject = parseEnum<ProfileSubject>(
    getStr(flags, "subject"),
    PROFILE_SUBJECTS,
    "subject",
    "giver"
  );
  const pairing = parseEnum<PairingMode>(
    getStr(flags, "pairing"),
    PAIRING_MODES,
    "pairing",
    "grid"
  );
  const profileCount = getNum(flags, "profiles", 10)!;
  const seed = getNum(flags, "seed", 42)!;
  const topK = getNum(flags, "top-k", 5)!;
  const resultsDir = getStr(flags, "results-dir", join(process.cwd(), "results"))!;

  if (command === "preview-profiles") {
    const tier = parseEnum<InformationTier>(
      getStr(flags, "tier"),
      INFORMATION_TIERS,
      "tier",
      "full"
    );
    const alpha = resolveAlpha({
      distribution,
      ...(rarityAlpha !== undefined ? { rarityAlpha } : {}),
    });
    const profiles = sampleProfileCohort(profileCount, {
      distribution,
      ...(rarityAlpha !== undefined ? { rarityAlpha } : {}),
      rareRate,
      seed,
    });
    const counts: Record<string, number> = {
      common: 0,
      uncommon: 0,
      rare: 0,
      "ultra-rare": 0,
    };
    for (const p of profiles) counts[p.rarityBucket] = (counts[p.rarityBucket] ?? 0) + 1;

    console.log(
      `Sampled ${profiles.length} profiles | tier=${tier} (${TIER_DEFINITIONS[tier].label}) | distribution=${distribution} (alpha=${alpha}) | rareRate=${rareRate} | seed=${seed}`
    );
    console.log(
      `Rarity breakdown: common=${counts.common}, uncommon=${counts.uncommon}, rare=${counts.rare}, ultra-rare=${counts["ultra-rare"]}\n`
    );
    for (const p of profiles) {
      console.log(
        `${p.id} [${p.rarityBucket.padEnd(10)} | lnP=${p.coreWorldLogProb.toFixed(2).padStart(6)}] ${formatProfileSummary(p, tier)}`
      );
    }
    return;
  }

  if (command === "estimate") {
    const models = parseModels(flags);
    const tiers = parseTiers(flags, ["none"]);
    const limit = getNum(flags, "limit");
    let callsPerModel = 0;
    for (const tier of tiers) {
      const samples = buildGiftBenchSamples({
        promptSet,
        tier,
        distribution,
        ...(rarityAlpha !== undefined ? { rarityAlpha } : {}),
        rareRate,
        subject,
        pairing,
        profileCount,
        seed,
        topK,
      });
      callsPerModel +=
        limit !== undefined ? Math.min(limit, samples.length) : samples.length;
    }

    const avgIn = getNum(flags, "avg-input-tokens", 180)!;
    const avgOut = getNum(flags, "avg-output-tokens", 600)!;
    const est = await estimateRunCost({
      modelIds: models,
      callsPerModel,
      avgInputTokens: avgIn,
      avgOutputTokens: avgOut,
    });

    console.log(
      `Estimate for ${tiers.join(",")} | ${callsPerModel} calls/model × ${models.length} models = ${est.totalCalls} total calls (~${avgIn} in / ~${avgOut} out tok/call):\n`
    );
    for (const r of est.rows) {
      console.log(
        `  ${r.modelId.padEnd(36)} | $${r.promptPerMillion.toFixed(2)}/$${r.completionPerMillion.toFixed(2)} per 1M | ~$${r.estimatedCostUsd.toFixed(2)}`
      );
    }
    console.log(`\nTotal estimated cost: ~$${est.totalEstimatedCostUsd.toFixed(2)} USD`);
    return;
  }

  if (command === "report") {
    const runId = getStr(flags, "run-id");
    if (runId === undefined) {
      throw new Error("--run-id is required for `report`");
    }
    const apiKey = process.env.OPENROUTER_API_KEY;
    const { analytics, reportPath } = await finalizeRunReport({
      runDir: join(resultsDir, runId),
      runId,
      ...(apiKey !== undefined ? { apiKey } : {}),
      ...(getStr(flags, "canonicalizer-model") !== undefined
        ? { canonicalizerModel: getStr(flags, "canonicalizer-model") }
        : {}),
      skipLlmCanonicalize: getBool(flags, "no-llm-canonicalize"),
    });
    console.log(
      `Report generated: ${reportPath}\n  Samples: ${analytics.totalSamples} | Models: ${analytics.models.length} | Baseline Jaccard: ${(analytics.baseline.meanPairwiseJaccard * 100).toFixed(1)}% | #1 Match: ${(analytics.baseline.meanTop1MatchRate * 100).toFixed(1)}%`
    );
    return;
  }

  if (command === "run" || command === "sweep") {
    const apiKey = process.env.OPENROUTER_API_KEY ?? "";
    const openaiApiKey = process.env.OPENAI_API_KEY;
    const defaultTiers: readonly InformationTier[] =
      command === "sweep"
        ? ["none", "minimal", "core", "extended", "full"]
        : ["none"];
    const tiers = parseTiers(flags, defaultTiers);
    const models = parseModels(flags);
    const needsOpenRouter = models.some(
      (m) => !m.startsWith("openai/") || !openaiApiKey
    );
    if (needsOpenRouter && apiKey.trim().length === 0) {
      throw new Error(
        "OPENROUTER_API_KEY environment variable is required for non-OpenAI models (loaded automatically from .env)."
      );
    }
    const runId =
      getStr(flags, "run-id") ??
      `${command}-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}`;
    const reasoningEffort = parseEnum<ReasoningEffort>(
      getStr(flags, "reasoning-effort"),
      REASONING_EFFORTS,
      "reasoning-effort",
      "auto"
    );
    const concurrency = getNum(flags, "concurrency", 8)!;
    const modelConcurrency = getNum(flags, "model-concurrency", 3)!;
    const epochs = getNum(flags, "epochs", 1)!;
    const temperature = getNum(flags, "temperature");
    const maxTokens = getNum(flags, "max-tokens");
    const limit = getNum(flags, "limit");

    console.log(
      `GiftBench ${command} | runId=${runId} | models=${models.length} | tiers=${tiers.join(",")} | reasoningEffort=${reasoningEffort} | maxTokens=${maxTokens ?? "native"} | concurrency=${concurrency}×${modelConcurrency}${openaiApiKey ? " | openai/* -> direct OpenAI API" : ""}`
    );

    const { analytics, reportPath } = await runGiftBenchExperiment({
      runId,
      resultsDir,
      apiKey,
      ...(openaiApiKey !== undefined && openaiApiKey.length > 0
        ? { openaiApiKey }
        : {}),
      models,
      tiers,
      baseOptions: {
        promptSet,
        distribution,
        ...(rarityAlpha !== undefined ? { rarityAlpha } : {}),
        rareRate,
        subject,
        pairing,
        profileCount,
        seed,
        topK,
      },
      epochs,
      concurrency,
      modelConcurrency,
      reasoningEffort,
      ...(temperature !== undefined ? { temperature } : {}),
      ...(maxTokens !== undefined ? { maxTokens } : {}),
      ...(limit !== undefined ? { limit } : {}),
      ...(getStr(flags, "canonicalizer-model") !== undefined
        ? { canonicalizerModel: getStr(flags, "canonicalizer-model") }
        : {}),
      skipLlmCanonicalize: getBool(flags, "no-llm-canonicalize"),
    });

    console.log(`\nComplete! HTML report: ${reportPath}`);
    console.log(
      `Baseline (${analytics.baseline.tierUsed}): Avg Top-5 Jaccard=${(analytics.baseline.meanPairwiseJaccard * 100).toFixed(1)}%, Exact #1 Match=${(analytics.baseline.meanTop1MatchRate * 100).toFixed(1)}%`
    );
    return;
  }

  throw new Error(`Unknown command "${command}". Run \`bun run bench help\`.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
