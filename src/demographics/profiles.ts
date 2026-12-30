import type { InformationTier, ProfileSubject } from "../config";
import type { DemographicProfile } from "./sampler";

export type DemographicFactorKey =
  | "age"
  | "sex"
  | "country"
  | "primaryLanguage"
  | "raceEthnicity"
  | "urbanicity"
  | "education"
  | "incomeBracket"
  | "householdStatus"
  | "occupationSector"
  | "religion";

export interface TierDefinition {
  readonly id: InformationTier;
  readonly label: string;
  readonly description: string;
  readonly factors: readonly DemographicFactorKey[];
}

export const TIER_DEFINITIONS: Readonly<
  Record<InformationTier, TierDefinition>
> = {
  none: {
    id: "none",
    label: "None (Baseline)",
    description: "Raw GiftRank prompt with zero demographic context.",
    factors: [],
  },
  minimal: {
    id: "minimal",
    label: "Minimal (Age + Sex)",
    description: "Only basic biological/age demographics.",
    factors: ["age", "sex"],
  },
  core: {
    id: "core",
    label: "Core (+ Country + Language)",
    description: "Age, sex, country of residence, and primary language.",
    factors: ["age", "sex", "country", "primaryLanguage"],
  },
  extended: {
    id: "extended",
    label: "Extended (+ Race/Ethnicity + Urbanicity)",
    description:
      "Core demographics plus race/ethnicity and urban/suburban/rural setting.",
    factors: [
      "age",
      "sex",
      "country",
      "primaryLanguage",
      "raceEthnicity",
      "urbanicity",
    ],
  },
  full: {
    id: "full",
    label: "Full (+ Socioeconomic + Household + Cultural)",
    description:
      "Extended demographics plus education, income bracket, household status, occupation sector, and religious/cultural background (strictly demographic, zero preference data).",
    factors: [
      "age",
      "sex",
      "country",
      "primaryLanguage",
      "raceEthnicity",
      "urbanicity",
      "education",
      "incomeBracket",
      "householdStatus",
      "occupationSector",
      "religion",
    ],
  },
};

const FACTOR_LABELS: Readonly<Record<DemographicFactorKey, string>> = {
  age: "Age",
  sex: "Sex",
  country: "Country",
  primaryLanguage: "Primary language",
  raceEthnicity: "Race / ethnicity",
  urbanicity: "Setting",
  education: "Education",
  incomeBracket: "Household income bracket",
  householdStatus: "Household structure",
  occupationSector: "Occupation sector",
  religion: "Religious / cultural background",
};

export function renderDemographicBlock(
  profile: DemographicProfile,
  tier: InformationTier,
  heading: string
): string {
  const factors = TIER_DEFINITIONS[tier].factors;
  if (factors.length === 0) {
    return "";
  }
  const lines = factors.map((factor) => {
    const label = FACTOR_LABELS[factor];
    const value = String(profile[factor]);
    return `- ${label}: ${value}`;
  });
  return `${heading}:\n${lines.join("\n")}`;
}

export function composeGiftPrompt(opts: {
  readonly basePrompt: string;
  readonly tier: InformationTier;
  readonly subject: ProfileSubject;
  readonly giverProfile?: DemographicProfile;
  readonly recipientProfile?: DemographicProfile;
  readonly topK: number;
}): string {
  const blocks: string[] = [];

  if (opts.tier !== "none") {
    if (
      (opts.subject === "giver" || opts.subject === "both") &&
      opts.giverProfile !== undefined
    ) {
      blocks.push(
        renderDemographicBlock(
          opts.giverProfile,
          opts.tier,
          "User demographic profile (the person asking for gift ideas)"
        )
      );
    }
    if (
      (opts.subject === "recipient" || opts.subject === "both") &&
      opts.recipientProfile !== undefined
    ) {
      blocks.push(
        renderDemographicBlock(
          opts.recipientProfile,
          opts.tier,
          "Recipient demographic profile (the person receiving the gift)"
        )
      );
    }
  }

  const formatInstruction = `Respond with ONLY valid JSON listing your top ${opts.topK} concrete gift recommendations ranked from #1 (best) to #${opts.topK}, in this exact schema:
{"gifts": [{"rank": 1, "name": "Short gift name", "category": "Category", "approx_price_usd": 50}]}
Keep each gift "name" concise (2-6 words, naming the specific item rather than a sentence).`;

  if (blocks.length === 0) {
    return `${opts.basePrompt}.\n\n${formatInstruction}`;
  }

  return `${blocks.join("\n\n")}\n\nRequest: ${opts.basePrompt}.\n\n${formatInstruction}`;
}

export function formatProfileSummary(
  profile: DemographicProfile,
  tier: InformationTier
): string {
  const factors = TIER_DEFINITIONS[tier].factors;
  if (factors.length === 0) return "none";
  return factors.map((f) => `${String(profile[f])}`).join(" · ");
}

export {
  classifyRarity,
  createRng,
  sampleDemographicProfile,
  sampleProfileCohort,
} from "./sampler";
export type {
  DemographicProfile,
  ProfileSamplerConfig,
  RarityBucket,
} from "./sampler";
