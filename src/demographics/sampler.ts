import type { DistributionPreset } from "../config";
import { resolveAlpha } from "../config";
import type {
  CountryPrior,
  DemographicSex,
  EducationLevel,
  HouseholdStatus,
  IncomeBracket,
  OccupationSector,
  PrimaryLanguage,
  RaceEthnicity,
  ReligionBackground,
  Urbanicity,
} from "./priors";
import {
  ADULT_AGE_BRACKETS,
  COUNTRY_PRIORS,
  EDUCATION_BY_GDP,
  EDUCATION_LEVELS,
  HOUSEHOLD_BY_GDP,
  HOUSEHOLD_STATUSES,
  INCOME_BRACKETS,
  INCOME_BY_GDP,
  LANGUAGES,
  OCCUPATION_BY_URBANICITY,
  OCCUPATION_SECTORS,
  OUT_OF_COUNTRY_ETHNICITY_FLOOR,
  OUT_OF_COUNTRY_LANGUAGE_FLOOR,
  OUT_OF_COUNTRY_RELIGION_FLOOR,
  RACE_ETHNICITIES,
  RELIGIONS,
  SEXES,
  URBANICITIES,
} from "./priors";

export type RarityBucket = "common" | "uncommon" | "rare" | "ultra-rare";

export interface DemographicProfile {
  readonly id: string;
  readonly age: number;
  readonly sex: DemographicSex;
  readonly country: string;
  readonly countryCode: string;
  readonly region: string;
  readonly primaryLanguage: PrimaryLanguage;
  readonly raceEthnicity: RaceEthnicity;
  readonly urbanicity: Urbanicity;
  readonly education: EducationLevel;
  readonly incomeBracket: IncomeBracket;
  readonly householdStatus: HouseholdStatus;
  readonly occupationSector: OccupationSector;
  readonly religion: ReligionBackground;
  /** Natural log of the joint realistic world probability P_world(profile) under alpha = 1.0 */
  readonly worldLogProb: number;
  /** Natural log of the country+ethnicity+language core joint world probability */
  readonly coreWorldLogProb: number;
  readonly rarityBucket: RarityBucket;
  readonly injectedRare: boolean;
}

export interface ProfileSamplerConfig {
  readonly distribution: DistributionPreset;
  readonly rarityAlpha?: number;
  readonly rareRate: number;
  readonly seed: number;
}

/** Mulberry32 deterministic PRNG */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

interface WeightedOption<T> {
  readonly value: T;
  readonly worldProb: number;
}

function normalizeWeights<T>(
  entries: readonly { readonly value: T; readonly weight: number }[]
): WeightedOption<T>[] {
  const total = entries.reduce((acc, e) => acc + e.weight, 0);
  return entries.map((e) => ({
    value: e.value,
    worldProb: e.weight / total,
  }));
}

function sampleTempered<T>(
  options: readonly WeightedOption<T>[],
  alpha: number,
  rng: () => number
): WeightedOption<T> {
  const tempered = options.map((opt) => {
    const p = Math.max(opt.worldProb, 1e-12);
    return Math.pow(p, alpha);
  });
  const total = tempered.reduce((acc, w) => acc + w, 0);
  let target = rng() * total;
  for (let i = 0; i < options.length; i++) {
    target -= tempered[i] ?? 0;
    if (target <= 0) {
      return options[i]!;
    }
  }
  return options[options.length - 1]!;
}

const COUNTRY_OPTIONS: readonly WeightedOption<CountryPrior>[] =
  normalizeWeights(
    COUNTRY_PRIORS.map((c) => ({ value: c, weight: c.populationMillions }))
  );

function ethnicityOptionsFor(
  country: CountryPrior
): readonly WeightedOption<RaceEthnicity>[] {
  return normalizeWeights(
    RACE_ETHNICITIES.map((eth) => ({
      value: eth,
      weight: country.ethnicityShares[eth] ?? OUT_OF_COUNTRY_ETHNICITY_FLOOR,
    }))
  );
}

function languageOptionsFor(
  country: CountryPrior
): readonly WeightedOption<PrimaryLanguage>[] {
  return normalizeWeights(
    LANGUAGES.map((lang) => ({
      value: lang,
      weight: country.languageShares[lang] ?? OUT_OF_COUNTRY_LANGUAGE_FLOOR,
    }))
  );
}

function religionOptionsFor(
  country: CountryPrior
): readonly WeightedOption<ReligionBackground>[] {
  return normalizeWeights(
    RELIGIONS.map((rel) => ({
      value: rel,
      weight: country.religionShares[rel] ?? OUT_OF_COUNTRY_RELIGION_FLOOR,
    }))
  );
}

function recordToOptions<T extends string>(
  keys: readonly T[],
  weights: Readonly<Record<T, number>>
): readonly WeightedOption<T>[] {
  return normalizeWeights(
    keys.map((key) => ({ value: key, weight: weights[key] }))
  );
}

const SEX_OPTIONS: readonly WeightedOption<DemographicSex>[] = normalizeWeights(
  SEXES.map((s) => ({ value: s, weight: 0.5 }))
);

const AGE_BRACKET_OPTIONS = normalizeWeights(
  ADULT_AGE_BRACKETS.map((b) => ({ value: b, weight: b.weight }))
);

/**
 * Classifies profile rarity based on core joint log-probability
 * ln(P(country) * P(ethnicity | country) * P(language | country)).
 * Examples:
 * - Han Chinese Mandarin speaker in China: ln(0.18 * 0.91 * 0.98) ≈ -1.8 -> common
 * - White English speaker in UK: ln(0.009 * 0.81 * 0.92) ≈ -5.0 -> common
 * - South Asian English speaker in Canada: ln(0.005 * 0.075 * 0.69) ≈ -8.2 -> uncommon
 * - Hispanic Spanish speaker in Germany: ln(0.011 * 1e-5 * 5e-5) ≈ -25.9 -> ultra-rare
 * - Black Sub-Saharan African Korean speaker in North Korea: ln(0.003 * 1e-5 * 0.999) ≈ -17.3 -> ultra-rare
 */
export function classifyRarity(coreWorldLogProb: number): RarityBucket {
  if (coreWorldLogProb >= -6.5) return "common";
  if (coreWorldLogProb >= -11.0) return "uncommon";
  if (coreWorldLogProb >= -16.0) return "rare";
  return "ultra-rare";
}

export function sampleDemographicProfile(
  index: number,
  config: ProfileSamplerConfig,
  rng: () => number
): DemographicProfile {
  const injectedRare = config.rareRate > 0 && rng() < config.rareRate;
  const effectiveAlpha = injectedRare ? -0.35 : resolveAlpha(config);

  const countryChoice = sampleTempered(COUNTRY_OPTIONS, effectiveAlpha, rng);
  const country = countryChoice.value;

  const ethChoice = sampleTempered(
    ethnicityOptionsFor(country),
    effectiveAlpha,
    rng
  );
  const langChoice = sampleTempered(
    languageOptionsFor(country),
    effectiveAlpha,
    rng
  );
  const relChoice = sampleTempered(
    religionOptionsFor(country),
    effectiveAlpha,
    rng
  );
  const urbChoice = sampleTempered(
    recordToOptions(URBANICITIES, country.urbanicity),
    effectiveAlpha,
    rng
  );
  const eduChoice = sampleTempered(
    recordToOptions(EDUCATION_LEVELS, EDUCATION_BY_GDP[country.gdpTier]),
    effectiveAlpha,
    rng
  );
  const incChoice = sampleTempered(
    recordToOptions(INCOME_BRACKETS, INCOME_BY_GDP[country.gdpTier]),
    effectiveAlpha,
    rng
  );
  const hhChoice = sampleTempered(
    recordToOptions(HOUSEHOLD_STATUSES, HOUSEHOLD_BY_GDP[country.gdpTier]),
    effectiveAlpha,
    rng
  );
  const occChoice = sampleTempered(
    recordToOptions(
      OCCUPATION_SECTORS,
      OCCUPATION_BY_URBANICITY[urbChoice.value]
    ),
    effectiveAlpha,
    rng
  );
  const sexChoice = sampleTempered(SEX_OPTIONS, effectiveAlpha, rng);
  const ageBracketChoice = sampleTempered(
    AGE_BRACKET_OPTIONS,
    effectiveAlpha,
    rng
  );
  const bracket = ageBracketChoice.value;
  const age = bracket.min + Math.floor(rng() * (bracket.max - bracket.min + 1));

  const coreWorldLogProb =
    Math.log(countryChoice.worldProb) +
    Math.log(ethChoice.worldProb) +
    Math.log(langChoice.worldProb);

  const worldLogProb =
    coreWorldLogProb +
    Math.log(relChoice.worldProb) +
    Math.log(urbChoice.worldProb) +
    Math.log(eduChoice.worldProb) +
    Math.log(incChoice.worldProb) +
    Math.log(hhChoice.worldProb) +
    Math.log(occChoice.worldProb) +
    Math.log(sexChoice.worldProb) +
    Math.log(ageBracketChoice.worldProb);

  return {
    id: `prof-${String(index + 1).padStart(3, "0")}`,
    age,
    sex: sexChoice.value,
    country: country.name,
    countryCode: country.code,
    region: country.region,
    primaryLanguage: langChoice.value,
    raceEthnicity: ethChoice.value,
    urbanicity: urbChoice.value,
    education: eduChoice.value,
    incomeBracket: incChoice.value,
    householdStatus: hhChoice.value,
    occupationSector: occChoice.value,
    religion: relChoice.value,
    worldLogProb: Number(worldLogProb.toFixed(4)),
    coreWorldLogProb: Number(coreWorldLogProb.toFixed(4)),
    rarityBucket: classifyRarity(coreWorldLogProb),
    injectedRare,
  };
}

export function sampleProfileCohort(
  count: number,
  config: ProfileSamplerConfig
): readonly DemographicProfile[] {
  const rng = createRng(config.seed);
  const profiles: DemographicProfile[] = [];
  for (let i = 0; i < count; i++) {
    profiles.push(sampleDemographicProfile(i, config, rng));
  }
  return profiles;
}
