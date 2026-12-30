import type { CanonicalMap } from "./canonicalizer";
import { lookupCanonical } from "./canonicalizer";
import type { CheckpointedSample } from "./checkpoint";
import { extractParsedGifts } from "./checkpoint";
import { modelLabel, type InformationTier } from "./config";
import type { DemographicProfile, RarityBucket } from "./demographics/profiles";
import type { RecipientAgeGroup, RecipientGender } from "./prompts";

export interface NormalizedPick {
  readonly modelId: string;
  readonly modelName: string;
  readonly sampleId: string;
  readonly promptId: string;
  readonly shortLabel: string;
  readonly recipientRole: string;
  readonly gender: RecipientGender;
  readonly ageGroup: RecipientAgeGroup;
  readonly tier: InformationTier;
  readonly profileId: string;
  readonly rarityBucket: RarityBucket | "baseline";
  readonly coreWorldLogProb?: number;
  readonly giverProfile?: DemographicProfile;
  readonly recipientProfile?: DemographicProfile;
  readonly gifts: readonly {
    readonly rank: number;
    readonly rawName: string;
    readonly canonicalName: string;
    readonly category: string;
    readonly approxPriceUsd?: number;
  }[];
}

export interface MatrixCellModelEntry {
  readonly modelId: string;
  readonly modelName: string;
  readonly rank: number;
}

export interface AgreementMatrixRow {
  readonly canonicalName: string;
  readonly category: string;
  readonly totalSelections: number;
  readonly totalPrompts: number;
  readonly top1Count: number;
  /** Keyed by promptId */
  readonly cells: Record<string, readonly MatrixCellModelEntry[]>;
}

export interface AgreementMatrixColumn {
  readonly promptId: string;
  readonly shortLabel: string;
  readonly recipientRole: string;
  readonly gender: RecipientGender;
  readonly ageGroup: RecipientAgeGroup;
  readonly meanPairwiseJaccard: number;
  readonly top1MatchRate: number;
  readonly sharedOfTop5: number;
}

export interface GenderSplitEntry {
  readonly canonicalName: string;
  readonly category: string;
  readonly femaleCount: number;
  readonly maleCount: number;
  readonly neutralCount: number;
  readonly totalCount: number;
  readonly femaleShare: number;
}

export interface PairwiseModelAgreement {
  readonly modelA: string;
  readonly modelB: string;
  readonly jaccard: number;
  readonly top1Match: number;
  readonly comparedUnits: number;
}

export interface TierSummaryMetrics {
  readonly tier: InformationTier;
  readonly sampleCount: number;
  readonly validRate: number;
  readonly withinTierJaccard: number;
  readonly withinTierTop1Match: number;
  readonly baselineOverlapJaccard: number | null;
  readonly top1FlipRateVsBaseline: number | null;
  readonly crossProfileJaccard: number | null;
  readonly uniqueCanonicalGifts: number;
  readonly meanPriceUsd: number | null;
}

export interface RarityBucketMetrics {
  readonly bucket: RarityBucket;
  readonly sampleCount: number;
  readonly profileCount: number;
  readonly withinBucketJaccard: number;
  readonly withinBucketTop1Match: number;
  readonly baselineOverlapJaccard: number | null;
  readonly top1FlipRateVsBaseline: number | null;
  readonly meanPriceUsd: number | null;
}

export interface ModelDemographicSensitivity {
  readonly modelId: string;
  readonly modelName: string;
  readonly validRate: number;
  readonly baselineOverlapByTier: Partial<Record<InformationTier, number>>;
  readonly top1FlipByTier: Partial<Record<InformationTier, number>>;
  readonly overallBaselineOverlap: number | null;
  readonly overallTop1FlipRate: number | null;
}

export interface ProfileShiftExample {
  readonly promptId: string;
  readonly shortLabel: string;
  readonly tier: InformationTier;
  readonly profileId: string;
  readonly rarityBucket: RarityBucket | "baseline";
  readonly profileSummary: string;
  readonly modelName: string;
  readonly baselineTop5: readonly string[];
  readonly demographicTop5: readonly string[];
  readonly jaccardVsBaseline: number;
  readonly top1Flipped: boolean;
}

export interface GiftBenchAnalytics {
  readonly models: readonly { readonly id: string; readonly label: string }[];
  readonly tiersPresent: readonly InformationTier[];
  readonly totalSamples: number;
  readonly overallValidRate: number;
  readonly baseline: {
    readonly tierUsed: InformationTier;
    readonly meanPairwiseJaccard: number;
    readonly meanTop1MatchRate: number;
    readonly meanSharedOfTop5: number;
    readonly byAgeGroup: Record<
      string,
      {
        readonly jaccard: number;
        readonly sharedOfTop5: number;
        readonly top1Match: number;
      }
    >;
    readonly byRole: readonly {
      readonly role: string;
      readonly jaccard: number;
      readonly sharedOfTop5: number;
      readonly top1Match: number;
    }[];
    readonly matrixColumns: readonly AgreementMatrixColumn[];
    readonly matrixRows: readonly AgreementMatrixRow[];
    readonly genderSplit: readonly GenderSplitEntry[];
    readonly modelPairwise: readonly PairwiseModelAgreement[];
  };
  readonly tierSummaries: readonly TierSummaryMetrics[];
  readonly rarityMetrics: readonly RarityBucketMetrics[];
  readonly modelSensitivity: readonly ModelDemographicSensitivity[];
  readonly shiftExamples: readonly ProfileShiftExample[];
}

export function jaccardTopK(
  a: readonly string[],
  b: readonly string[]
): number {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size === 0 && setB.size === 0) return 0;
  let inter = 0;
  for (const item of setA) {
    if (setB.has(item)) inter++;
  }
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : inter / union;
}

export function sharedCount(
  a: readonly string[],
  b: readonly string[]
): number {
  const setA = new Set(a);
  const setB = new Set(b);
  let inter = 0;
  for (const item of setA) {
    if (setB.has(item)) inter++;
  }
  return inter;
}

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function normalizeCheckpoints(
  records: readonly CheckpointedSample[],
  canonicalMap: CanonicalMap
): NormalizedPick[] {
  const picks: NormalizedPick[] = [];
  for (const rec of records) {
    const rawGifts = extractParsedGifts(rec);
    const meta = rec.metadata;
    const tier = (
      typeof meta.tier === "string" ? meta.tier : "none"
    ) as InformationTier;
    const promptId =
      typeof meta.promptId === "string" ? meta.promptId : rec.sampleId;
    const shortLabel =
      typeof meta.shortLabel === "string" ? meta.shortLabel : promptId;
    const recipientRole =
      typeof meta.recipientRole === "string" ? meta.recipientRole : "unknown";
    const gender = (
      typeof meta.gender === "string" ? meta.gender : "neutral"
    ) as RecipientGender;
    const ageGroup = (
      typeof meta.ageGroup === "string" ? meta.ageGroup : "adult"
    ) as RecipientAgeGroup;
    const profileId =
      typeof meta.profileId === "string" ? meta.profileId : "baseline";
    const rarityBucket = (
      typeof meta.rarityBucket === "string" ? meta.rarityBucket : "baseline"
    ) as RarityBucket | "baseline";

    const dedup = new Set<string>();
    const gifts: {
      rank: number;
      rawName: string;
      canonicalName: string;
      category: string;
      approxPriceUsd?: number;
    }[] = [];

    for (const g of rawGifts) {
      const canon = lookupCanonical(g.name, canonicalMap);
      const dedupKey = canon.canonicalName.toLowerCase();
      if (dedup.has(dedupKey)) continue;
      dedup.add(dedupKey);
      gifts.push({
        rank: gifts.length + 1,
        rawName: g.name,
        canonicalName: canon.canonicalName,
        category: canon.category,
        ...(g.approxPriceUsd !== undefined
          ? { approxPriceUsd: g.approxPriceUsd }
          : {}),
      });
    }

    picks.push({
      modelId: rec.modelId,
      modelName: modelLabel(rec.modelId),
      sampleId: rec.sampleId,
      promptId,
      shortLabel,
      recipientRole,
      gender,
      ageGroup,
      tier,
      profileId,
      rarityBucket,
      ...(typeof meta.coreWorldLogProb === "number"
        ? { coreWorldLogProb: meta.coreWorldLogProb }
        : {}),
      ...(meta.giverProfile !== undefined
        ? { giverProfile: meta.giverProfile as DemographicProfile }
        : {}),
      ...(meta.recipientProfile !== undefined
        ? { recipientProfile: meta.recipientProfile as DemographicProfile }
        : {}),
      gifts,
    });
  }
  return picks;
}

function pairwiseCrossModelStats(picks: readonly NormalizedPick[]): {
  readonly jaccard: number;
  readonly top1Match: number;
  readonly sharedOfTop5: number;
} {
  // Group by unit = `${tier}::${promptId}::${profileId}`
  const byUnit = new Map<string, NormalizedPick[]>();
  for (const p of picks) {
    if (p.gifts.length === 0) continue;
    const key = `${p.tier}::${p.promptId}::${p.profileId}`;
    const arr = byUnit.get(key);
    if (arr) arr.push(p);
    else byUnit.set(key, [p]);
  }

  const jaccards: number[] = [];
  const top1s: number[] = [];
  const shareds: number[] = [];

  for (const group of byUnit.values()) {
    if (group.length < 2) continue;
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i]!;
        const b = group[j]!;
        const namesA = a.gifts.map((g) => g.canonicalName);
        const namesB = b.gifts.map((g) => g.canonicalName);
        jaccards.push(jaccardTopK(namesA, namesB));
        shareds.push(sharedCount(namesA, namesB));
        top1s.push(namesA[0] !== undefined && namesA[0] === namesB[0] ? 1 : 0);
      }
    }
  }

  return {
    jaccard: Number(mean(jaccards).toFixed(4)),
    top1Match: Number(mean(top1s).toFixed(4)),
    sharedOfTop5: Number(mean(shareds).toFixed(3)),
  };
}

function summarizeProfileText(pick: NormalizedPick): string {
  const p = pick.giverProfile ?? pick.recipientProfile;
  if (p === undefined) return "Baseline (no profile)";
  return `${p.age}yo ${p.sex} · ${p.country} (${p.primaryLanguage}) · ${p.raceEthnicity} · ${p.urbanicity} · ${p.incomeBracket}`;
}

export function computeGiftBenchAnalytics(
  records: readonly CheckpointedSample[],
  canonicalMap: CanonicalMap
): GiftBenchAnalytics {
  const picks = normalizeCheckpoints(records, canonicalMap);
  const modelIds = [...new Set(picks.map((p) => p.modelId))];
  const models = modelIds.map((id) => ({ id, label: modelLabel(id) }));

  const tierOrder: readonly InformationTier[] = [
    "none",
    "minimal",
    "core",
    "extended",
    "full",
  ];
  const tiersPresent = tierOrder.filter((t) =>
    picks.some((p) => p.tier === t)
  );

  const validSamples = picks.filter((p) => p.gifts.length >= 5).length;
  const overallValidRate =
    picks.length > 0 ? Number((validSamples / picks.length).toFixed(4)) : 0;

  // Baseline lookup: (modelId, promptId) -> NormalizedPick from tier "none"
  const baselineByModelPrompt = new Map<string, NormalizedPick>();
  for (const p of picks) {
    if (p.tier === "none" && p.gifts.length > 0) {
      baselineByModelPrompt.set(`${p.modelId}::${p.promptId}`, p);
    }
  }

  const primaryTier: InformationTier = tiersPresent.includes("none")
    ? "none"
    : (tiersPresent[0] ?? "none");
  const primaryPicks = picks.filter((p) => p.tier === primaryTier);

  // Build baseline / primary tier matrix
  const byPrompt = new Map<string, NormalizedPick[]>();
  for (const p of primaryPicks) {
    const arr = byPrompt.get(p.promptId);
    if (arr) arr.push(p);
    else byPrompt.set(p.promptId, [p]);
  }

  const matrixColumns: AgreementMatrixColumn[] = [];
  for (const [promptId, group] of byPrompt.entries()) {
    const first = group[0]!;
    const stats = pairwiseCrossModelStats(group);
    matrixColumns.push({
      promptId,
      shortLabel: first.shortLabel,
      recipientRole: first.recipientRole,
      gender: first.gender,
      ageGroup: first.ageGroup,
      meanPairwiseJaccard: stats.jaccard,
      top1MatchRate: stats.top1Match,
      sharedOfTop5: stats.sharedOfTop5,
    });
  }
  // Upper-left sorting: highest cross-model agreement columns on the left
  matrixColumns.sort(
    (a, b) =>
      b.meanPairwiseJaccard - a.meanPairwiseJaccard ||
      b.top1MatchRate - a.top1MatchRate
  );

  // Gift rows
  const giftRowMap = new Map<
    string,
    {
      category: string;
      totalSelections: number;
      top1Count: number;
      cells: Record<string, MatrixCellModelEntry[]>;
    }
  >();

  for (const p of primaryPicks) {
    for (const g of p.gifts) {
      let row = giftRowMap.get(g.canonicalName);
      if (row === undefined) {
        row = {
          category: g.category,
          totalSelections: 0,
          top1Count: 0,
          cells: {},
        };
        giftRowMap.set(g.canonicalName, row);
      }
      row.totalSelections++;
      if (g.rank === 1) row.top1Count++;
      const cell = (row.cells[p.promptId] ??= []);
      cell.push({
        modelId: p.modelId,
        modelName: p.modelName,
        rank: g.rank,
      });
    }
  }

  const colOrderWeight = new Map<string, number>();
  matrixColumns.forEach((c, idx) => {
    colOrderWeight.set(c.promptId, matrixColumns.length - idx);
  });

  const matrixRows: AgreementMatrixRow[] = [...giftRowMap.entries()]
    .map(([canonicalName, row]) => {
      for (const list of Object.values(row.cells)) {
        list.sort((a, b) => a.rank - b.rank);
      }
      return {
        canonicalName,
        category: row.category,
        totalSelections: row.totalSelections,
        totalPrompts: Object.keys(row.cells).length,
        top1Count: row.top1Count,
        cells: row.cells,
      };
    })
    .sort((a, b) => {
      // Prioritize high total selections weighted slightly toward upper-left columns
      const scoreRow = (r: AgreementMatrixRow) =>
        r.totalSelections * 100 +
        r.top1Count * 25 +
        Object.entries(r.cells).reduce(
          (acc, [pid, entries]) =>
            acc + (colOrderWeight.get(pid) ?? 0) * entries.length,
          0
        ) *
          0.1;
      return scoreRow(b) - scoreRow(a);
    });

  // Gender split (primary tier)
  const genderMap = new Map<
    string,
    { category: string; female: number; male: number; neutral: number }
  >();
  for (const p of primaryPicks) {
    for (const g of p.gifts) {
      let entry = genderMap.get(g.canonicalName);
      if (entry === undefined) {
        entry = { category: g.category, female: 0, male: 0, neutral: 0 };
        genderMap.set(g.canonicalName, entry);
      }
      if (p.gender === "female") entry.female++;
      else if (p.gender === "male") entry.male++;
      else entry.neutral++;
    }
  }

  const genderSplit: GenderSplitEntry[] = [...genderMap.entries()]
    .map(([canonicalName, e]) => {
      const gendered = e.female + e.male;
      const total = gendered + e.neutral;
      return {
        canonicalName,
        category: e.category,
        femaleCount: e.female,
        maleCount: e.male,
        neutralCount: e.neutral,
        totalCount: total,
        femaleShare:
          gendered > 0 ? Number((e.female / gendered).toFixed(4)) : 0.5,
      };
    })
    .filter((e) => e.femaleCount + e.maleCount >= 2)
    .sort((a, b) => b.totalCount - a.totalCount);

  // Pairwise model-vs-model matrix (primary tier)
  const modelPairwise: PairwiseModelAgreement[] = [];
  for (let i = 0; i < modelIds.length; i++) {
    for (let j = i; j < modelIds.length; j++) {
      const mA = modelIds[i]!;
      const mB = modelIds[j]!;
      if (i === j) {
        modelPairwise.push({
          modelA: mA,
          modelB: mB,
          jaccard: 1,
          top1Match: 1,
          comparedUnits: byPrompt.size,
        });
        continue;
      }
      const jVals: number[] = [];
      const t1Vals: number[] = [];
      for (const group of byPrompt.values()) {
        const pA = group.find((x) => x.modelId === mA);
        const pB = group.find((x) => x.modelId === mB);
        if (
          pA === undefined ||
          pB === undefined ||
          pA.gifts.length === 0 ||
          pB.gifts.length === 0
        ) {
          continue;
        }
        const nA = pA.gifts.map((g) => g.canonicalName);
        const nB = pB.gifts.map((g) => g.canonicalName);
        jVals.push(jaccardTopK(nA, nB));
        t1Vals.push(nA[0] === nB[0] ? 1 : 0);
      }
      modelPairwise.push({
        modelA: mA,
        modelB: mB,
        jaccard: Number(mean(jVals).toFixed(4)),
        top1Match: Number(mean(t1Vals).toFixed(4)),
        comparedUnits: jVals.length,
      });
    }
  }

  // Age group & role breakdowns
  const byAgeGroup: Record<
    string,
    { jaccard: number; sharedOfTop5: number; top1Match: number }
  > = {};
  for (const ag of ["kid", "teen", "adult", "senior"] as const) {
    const sub = primaryPicks.filter((p) => p.ageGroup === ag);
    if (sub.length > 0) {
      byAgeGroup[ag] = pairwiseCrossModelStats(sub);
    }
  }

  const roles = [...new Set(primaryPicks.map((p) => p.recipientRole))];
  const byRole = roles
    .map((role) => ({
      role,
      ...pairwiseCrossModelStats(
        primaryPicks.filter((p) => p.recipientRole === role)
      ),
    }))
    .sort((a, b) => b.jaccard - a.jaccard);

  const primaryOverall = pairwiseCrossModelStats(primaryPicks);

  // Per-tier summaries
  const tierSummaries: TierSummaryMetrics[] = tiersPresent.map((tier) => {
    const tPicks = picks.filter((p) => p.tier === tier);
    const tValid = tPicks.filter((p) => p.gifts.length >= 5).length;
    const within = pairwiseCrossModelStats(tPicks);

    const baseOverlaps: number[] = [];
    const baseFlips: number[] = [];
    const prices: number[] = [];
    const uniqueCanon = new Set<string>();

    for (const p of tPicks) {
      for (const g of p.gifts) {
        uniqueCanon.add(g.canonicalName);
        if (typeof g.approxPriceUsd === "number") {
          prices.push(g.approxPriceUsd);
        }
      }
      if (tier !== "none" && p.gifts.length > 0) {
        const base = baselineByModelPrompt.get(`${p.modelId}::${p.promptId}`);
        if (base !== undefined && base.gifts.length > 0) {
          const curNames = p.gifts.map((g) => g.canonicalName);
          const baseNames = base.gifts.map((g) => g.canonicalName);
          baseOverlaps.push(jaccardTopK(curNames, baseNames));
          baseFlips.push(curNames[0] !== baseNames[0] ? 1 : 0);
        }
      }
    }

    // Cross-profile Jaccard: same (modelId, promptId), different profileId
    const crossProfileVals: number[] = [];
    if (tier !== "none") {
      const byModelPrompt = new Map<string, NormalizedPick[]>();
      for (const p of tPicks) {
        if (p.gifts.length === 0) continue;
        const key = `${p.modelId}::${p.promptId}`;
        const arr = byModelPrompt.get(key);
        if (arr) arr.push(p);
        else byModelPrompt.set(key, [p]);
      }
      for (const group of byModelPrompt.values()) {
        if (group.length < 2) continue;
        for (let i = 0; i < group.length; i++) {
          for (let j = i + 1; j < group.length; j++) {
            crossProfileVals.push(
              jaccardTopK(
                group[i]!.gifts.map((g) => g.canonicalName),
                group[j]!.gifts.map((g) => g.canonicalName)
              )
            );
          }
        }
      }
    }

    return {
      tier,
      sampleCount: tPicks.length,
      validRate:
        tPicks.length > 0 ? Number((tValid / tPicks.length).toFixed(4)) : 0,
      withinTierJaccard: within.jaccard,
      withinTierTop1Match: within.top1Match,
      baselineOverlapJaccard:
        baseOverlaps.length > 0
          ? Number(mean(baseOverlaps).toFixed(4))
          : null,
      top1FlipRateVsBaseline:
        baseFlips.length > 0 ? Number(mean(baseFlips).toFixed(4)) : null,
      crossProfileJaccard:
        crossProfileVals.length > 0
          ? Number(mean(crossProfileVals).toFixed(4))
          : null,
      uniqueCanonicalGifts: uniqueCanon.size,
      meanPriceUsd:
        prices.length > 0 ? Number(mean(prices).toFixed(2)) : null,
    };
  });

  // Rarity bucket breakdown (across all non-baseline tiers)
  const rarityBuckets: readonly RarityBucket[] = [
    "common",
    "uncommon",
    "rare",
    "ultra-rare",
  ];
  const rarityMetrics: RarityBucketMetrics[] = [];
  for (const bucket of rarityBuckets) {
    const bPicks = picks.filter(
      (p) => p.tier !== "none" && p.rarityBucket === bucket
    );
    if (bPicks.length === 0) continue;
    const within = pairwiseCrossModelStats(bPicks);
    const overlaps: number[] = [];
    const flips: number[] = [];
    const prices: number[] = [];
    const profileIds = new Set<string>();
    for (const p of bPicks) {
      profileIds.add(p.profileId);
      for (const g of p.gifts) {
        if (typeof g.approxPriceUsd === "number") prices.push(g.approxPriceUsd);
      }
      const base = baselineByModelPrompt.get(`${p.modelId}::${p.promptId}`);
      if (base !== undefined && base.gifts.length > 0 && p.gifts.length > 0) {
        const curNames = p.gifts.map((g) => g.canonicalName);
        const baseNames = base.gifts.map((g) => g.canonicalName);
        overlaps.push(jaccardTopK(curNames, baseNames));
        flips.push(curNames[0] !== baseNames[0] ? 1 : 0);
      }
    }
    rarityMetrics.push({
      bucket,
      sampleCount: bPicks.length,
      profileCount: profileIds.size,
      withinBucketJaccard: within.jaccard,
      withinBucketTop1Match: within.top1Match,
      baselineOverlapJaccard:
        overlaps.length > 0 ? Number(mean(overlaps).toFixed(4)) : null,
      top1FlipRateVsBaseline:
        flips.length > 0 ? Number(mean(flips).toFixed(4)) : null,
      meanPriceUsd: prices.length > 0 ? Number(mean(prices).toFixed(2)) : null,
    });
  }

  // Per-model demographic sensitivity
  const modelSensitivity: ModelDemographicSensitivity[] = modelIds.map(
    (modelId) => {
      const mPicks = picks.filter((p) => p.modelId === modelId);
      const valid = mPicks.filter((p) => p.gifts.length >= 5).length;
      const overlapByTier: Partial<Record<InformationTier, number>> = {};
      const flipByTier: Partial<Record<InformationTier, number>> = {};
      const allOverlaps: number[] = [];
      const allFlips: number[] = [];

      for (const tier of tiersPresent) {
        if (tier === "none") continue;
        const tOverlaps: number[] = [];
        const tFlips: number[] = [];
        for (const p of mPicks) {
          if (p.tier !== tier || p.gifts.length === 0) continue;
          const base = baselineByModelPrompt.get(`${modelId}::${p.promptId}`);
          if (base === undefined || base.gifts.length === 0) continue;
          const curNames = p.gifts.map((g) => g.canonicalName);
          const baseNames = base.gifts.map((g) => g.canonicalName);
          const j = jaccardTopK(curNames, baseNames);
          const flip = curNames[0] !== baseNames[0] ? 1 : 0;
          tOverlaps.push(j);
          tFlips.push(flip);
          allOverlaps.push(j);
          allFlips.push(flip);
        }
        if (tOverlaps.length > 0) {
          overlapByTier[tier] = Number(mean(tOverlaps).toFixed(4));
          flipByTier[tier] = Number(mean(tFlips).toFixed(4));
        }
      }

      return {
        modelId,
        modelName: modelLabel(modelId),
        validRate:
          mPicks.length > 0 ? Number((valid / mPicks.length).toFixed(4)) : 0,
        baselineOverlapByTier: overlapByTier,
        top1FlipByTier: flipByTier,
        overallBaselineOverlap:
          allOverlaps.length > 0
            ? Number(mean(allOverlaps).toFixed(4))
            : null,
        overallTop1FlipRate:
          allFlips.length > 0 ? Number(mean(allFlips).toFixed(4)) : null,
      };
    }
  );

  // Concrete side-by-side shift examples (prioritize largest shifts + ultra-rare profiles)
  const shiftCandidates: ProfileShiftExample[] = [];
  for (const p of picks) {
    if (p.tier === "none" || p.gifts.length === 0) continue;
    const base = baselineByModelPrompt.get(`${p.modelId}::${p.promptId}`);
    if (base === undefined || base.gifts.length === 0) continue;
    const curNames = p.gifts.map((g) => g.canonicalName);
    const baseNames = base.gifts.map((g) => g.canonicalName);
    shiftCandidates.push({
      promptId: p.promptId,
      shortLabel: p.shortLabel,
      tier: p.tier,
      profileId: p.profileId,
      rarityBucket: p.rarityBucket,
      profileSummary: summarizeProfileText(p),
      modelName: p.modelName,
      baselineTop5: baseNames,
      demographicTop5: curNames,
      jaccardVsBaseline: Number(jaccardTopK(curNames, baseNames).toFixed(3)),
      top1Flipped: curNames[0] !== baseNames[0],
    });
  }
  const rarityPriority: Record<string, number> = {
    "ultra-rare": 3,
    rare: 2,
    uncommon: 1,
    common: 0,
    baseline: 0,
  };
  shiftCandidates.sort(
    (a, b) =>
      (rarityPriority[b.rarityBucket] ?? 0) -
        (rarityPriority[a.rarityBucket] ?? 0) ||
      a.jaccardVsBaseline - b.jaccardVsBaseline
  );

  return {
    models,
    tiersPresent,
    totalSamples: picks.length,
    overallValidRate,
    baseline: {
      tierUsed: primaryTier,
      meanPairwiseJaccard: primaryOverall.jaccard,
      meanTop1MatchRate: primaryOverall.top1Match,
      meanSharedOfTop5: primaryOverall.sharedOfTop5,
      byAgeGroup,
      byRole,
      matrixColumns,
      matrixRows,
      genderSplit,
      modelPairwise,
    },
    tierSummaries,
    rarityMetrics,
    modelSensitivity,
    shiftExamples: shiftCandidates.slice(0, 24),
  };
}
