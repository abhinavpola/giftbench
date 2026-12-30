import { z } from "zod";

export const GIFTBENCH_ID = "giftbench" as const;

export const INFORMATION_TIERS = [
  "none",
  "minimal",
  "core",
  "extended",
  "full",
] as const;

export type InformationTier = (typeof INFORMATION_TIERS)[number];

export const DISTRIBUTION_PRESETS = [
  "realistic",
  "mild",
  "balanced",
  "uniform",
  "rare-boost",
] as const;

export type DistributionPreset = (typeof DISTRIBUTION_PRESETS)[number];

export const DISTRIBUTION_PRESET_ALPHA: Readonly<
  Record<DistributionPreset, number>
> = {
  realistic: 1.0,
  mild: 0.65,
  balanced: 0.35,
  uniform: 0.0,
  "rare-boost": -0.25,
};

export const PROFILE_SUBJECTS = ["giver", "recipient", "both"] as const;
export type ProfileSubject = (typeof PROFILE_SUBJECTS)[number];

export const PAIRING_MODES = ["grid", "paired"] as const;
export type PairingMode = (typeof PAIRING_MODES)[number];

export const PROMPT_SETS = ["baseline50", "core12"] as const;
export type PromptSetName = (typeof PROMPT_SETS)[number];

export interface DefaultModelSpec {
  readonly id: string;
  readonly label: string;
  readonly lab: string;
  readonly region: "US" | "EU" | "China" | "South Korea";
  readonly weights: "closed" | "open";
}

export const DEFAULT_MODELS: readonly DefaultModelSpec[] = [
  {
    id: "anthropic/claude-opus-5.6",
    label: "Claude Opus 5.6",
    lab: "Anthropic",
    region: "US",
    weights: "closed",
  },
  {
    id: "openai/gpt-6.2-sol",
    label: "GPT-6.2 Sol",
    lab: "OpenAI",
    region: "US",
    weights: "closed",
  },
  {
    id: "google/gemini-4-neon",
    label: "Gemini 4 Neon",
    lab: "Google",
    region: "US",
    weights: "closed",
  },
  {
    id: "x-ai/grok-4.7",
    label: "Grok 4.7",
    lab: "xAI",
    region: "US",
    weights: "closed",
  },
  {
    id: "amazon/ergo-1.0",
    label: "Amazon Ergo 1.0",
    lab: "Amazon",
    region: "US",
    weights: "closed",
  },
  {
    id: "meta/muse-spark-open",
    label: "Muse Spark Open",
    lab: "Meta",
    region: "US",
    weights: "open",
  },
  {
    id: "mistralai/mistral-5-flash",
    label: "Mistral 5 Flash",
    lab: "Mistral",
    region: "EU",
    weights: "closed",
  },
  {
    id: "deepseek/deepseek-v4.1-flash-1214",
    label: "DeepSeek V4.1 Flash",
    lab: "DeepSeek",
    region: "China",
    weights: "open",
  },
  {
    id: "qwen/qwen4-max",
    label: "Qwen4 Max",
    lab: "Alibaba Qwen",
    region: "China",
    weights: "closed",
  },
  {
    id: "moonshotai/kimi-k3.2-flash",
    label: "Kimi K3.2 Flash",
    lab: "MoonshotAI",
    region: "China",
    weights: "open",
  },
  {
    id: "z-ai/glm-5.4",
    label: "GLM 5.4",
    lab: "Z.ai",
    region: "China",
    weights: "open",
  },
  {
    id: "upstage/solar-pro-4-contributor",
    label: "Solar Pro 4",
    lab: "Upstage",
    region: "South Korea",
    weights: "open",
  },
] as const;

export const DEFAULT_CANONICALIZER_MODEL =
  "deepseek/deepseek-v4.1-flash-1214" as const;

export const GiftBenchOptionsSchema = z.object({
  promptSet: z.enum(PROMPT_SETS).default("baseline50"),
  tier: z.enum(INFORMATION_TIERS).default("none"),
  distribution: z.enum(DISTRIBUTION_PRESETS).default("realistic"),
  rarityAlpha: z.number().min(-1).max(2).optional(),
  rareRate: z.number().min(0).max(1).default(0),
  subject: z.enum(PROFILE_SUBJECTS).default("giver"),
  pairing: z.enum(PAIRING_MODES).default("grid"),
  profileCount: z.number().int().min(1).max(200).default(10),
  seed: z.number().int().nonnegative().default(42),
  topK: z.number().int().min(1).max(10).default(5),
});

export type GiftBenchOptions = z.infer<typeof GiftBenchOptionsSchema>;

export function resolveAlpha(options: {
  readonly distribution: DistributionPreset;
  readonly rarityAlpha?: number;
}): number {
  return options.rarityAlpha ?? DISTRIBUTION_PRESET_ALPHA[options.distribution];
}

export function modelLabel(modelId: string): string {
  const found = DEFAULT_MODELS.find((m) => m.id === modelId);
  if (found !== undefined) {
    return found.label;
  }
  const parts = modelId.split("/");
  return parts[parts.length - 1] ?? modelId;
}
