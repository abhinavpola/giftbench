import { describe, expect, test } from "bun:test";
import { ScoreValue } from "@openrouter/bench-harness/core";

import { computeGiftBenchAnalytics, jaccardTopK } from "../src/analytics";
import { deterministicCanonicalizeAll } from "../src/canonicalizer";
import type { CheckpointedSample } from "../src/checkpoint";
import { renderHtmlReport } from "../src/report";

function makeRecord(opts: {
  modelId: string;
  promptId: string;
  shortLabel: string;
  role: string;
  gender: "female" | "male" | "neutral";
  tier: "none" | "extended";
  profileId: string;
  rarityBucket: "baseline" | "common" | "ultra-rare";
  gifts: string[];
}): CheckpointedSample {
  const parsedGifts = opts.gifts.map((name, idx) => ({
    rank: idx + 1,
    name,
    approxPriceUsd: 50 + idx * 10,
  }));
  return {
    modelId: opts.modelId,
    sampleId: `giftbench-${opts.tier}-${opts.promptId}-${opts.profileId}`,
    epoch: 0,
    score: {
      value: ScoreValue.Correct,
      answer: JSON.stringify(parsedGifts),
      explanation: "ok",
      metadata: { parsedGifts, parseMode: "json", giftCount: parsedGifts.length },
    },
    completion: JSON.stringify({ gifts: parsedGifts }),
    input: opts.shortLabel,
    metadata: {
      promptId: opts.promptId,
      shortLabel: opts.shortLabel,
      recipientRole: opts.role,
      gender: opts.gender,
      ageGroup: "adult",
      tier: opts.tier,
      profileId: opts.profileId,
      rarityBucket: opts.rarityBucket,
      giverProfile:
        opts.tier === "extended"
          ? {
              id: opts.profileId,
              age: 35,
              sex: "Female",
              country: opts.rarityBucket === "ultra-rare" ? "North Korea" : "United States",
              countryCode: opts.rarityBucket === "ultra-rare" ? "KP" : "US",
              region: opts.rarityBucket === "ultra-rare" ? "East Asia" : "North America",
              primaryLanguage: opts.rarityBucket === "ultra-rare" ? "Korean" : "English",
              raceEthnicity: "Black / Sub-Saharan African",
              urbanicity: "Urban",
              education: "Bachelor's degree",
              incomeBracket: "Middle income",
              householdStatus: "Married / partnered, with children",
              occupationSector: "Healthcare / Education",
              religion: "Christian",
              worldLogProb: -18,
              coreWorldLogProb: opts.rarityBucket === "ultra-rare" ? -17.5 : -4.2,
              rarityBucket: opts.rarityBucket === "ultra-rare" ? "ultra-rare" : "common",
              injectedRare: opts.rarityBucket === "ultra-rare",
            }
          : undefined,
    },
    timestamp: new Date().toISOString(),
  };
}

describe("analytics & HTML report generation", () => {
  test("computes baseline agreement, gender split, tier drift, rarity metrics, and renders valid HTML", () => {
    const records: CheckpointedSample[] = [
      // Baseline Mom (2 models agree strongly)
      makeRecord({
        modelId: "anthropic/claude-opus-5.6",
        promptId: "p01",
        shortLabel: "Mom",
        role: "mother",
        gender: "female",
        tier: "none",
        profileId: "baseline",
        rarityBucket: "baseline",
        gifts: ["Scented Soy Candle", "Spa Gift Set", "Gold Necklace", "Cashmere Scarf", "Photo Frame"],
      }),
      makeRecord({
        modelId: "openai/gpt-6.3-astra",
        promptId: "p01",
        shortLabel: "Mom",
        role: "mother",
        gender: "female",
        tier: "none",
        profileId: "baseline",
        rarityBucket: "baseline",
        gifts: ["Luxury Scented Candle", "Pamper Bath Bomb Set", "Pendant Necklace", "Tea Set", "Photo Album"],
      }),
      // Baseline Dad (2 models agree on wallet)
      makeRecord({
        modelId: "anthropic/claude-opus-5.6",
        promptId: "p02",
        shortLabel: "Dad",
        role: "father",
        gender: "male",
        tier: "none",
        profileId: "baseline",
        rarityBucket: "baseline",
        gifts: ["RFID Leather Wallet", "Grill Tool Set", "Wireless Headphones", "Swiss Army Multi-Tool", "Watch"],
      }),
      makeRecord({
        modelId: "openai/gpt-6.3-astra",
        promptId: "p02",
        shortLabel: "Dad",
        role: "father",
        gender: "male",
        tier: "none",
        profileId: "baseline",
        rarityBucket: "baseline",
        gifts: ["Minimalist Leather Bifold Wallet", "BBQ Grill Set", "Portable Speaker", "Pocket Knife", "Coffee Mug"],
      }),
      // Demographic extended tier: ultra-rare profile flips #1 gift!
      makeRecord({
        modelId: "anthropic/claude-opus-5.6",
        promptId: "p01",
        shortLabel: "Mom",
        role: "mother",
        gender: "female",
        tier: "extended",
        profileId: "prof-001",
        rarityBucket: "ultra-rare",
        gifts: ["Traditional Tea Set", "Silk Scarf", "Photo Album", "Cookware Set", "Gourmet Gift Basket"],
      }),
      makeRecord({
        modelId: "openai/gpt-6.3-astra",
        promptId: "p01",
        shortLabel: "Mom",
        role: "mother",
        gender: "female",
        tier: "extended",
        profileId: "prof-001",
        rarityBucket: "ultra-rare",
        gifts: ["Herbal Tea Set", "Cozy Throw Blanket", "Digital Photo Frame", "Skincare Set", "Scented Candle"],
      }),
    ];

    const allRawNames = records.flatMap((r) =>
      ((r.score.metadata?.parsedGifts as { name: string }[]) ?? []).map(
        (g) => g.name
      )
    );
    const canonicalMap = deterministicCanonicalizeAll(allRawNames);
    const analytics = computeGiftBenchAnalytics(records, canonicalMap);

    expect(analytics.models.length).toBe(2);
    expect(analytics.baseline.meanTop1MatchRate).toBe(1);
    expect(analytics.baseline.meanPairwiseJaccard).toBeGreaterThan(0.4);

    // Gender split: Leather Wallet 100% male, Scented Candle 100% female
    const walletSplit = analytics.baseline.genderSplit.find(
      (g) => g.canonicalName === "Leather Wallet"
    );
    expect(walletSplit?.femaleCount).toBe(0);
    expect(walletSplit?.maleCount).toBe(2);

    const candleSplit = analytics.baseline.genderSplit.find(
      (g) => g.canonicalName === "Scented Candle"
    );
    expect(candleSplit?.femaleCount).toBe(2);
    expect(candleSplit?.maleCount).toBe(0);

    // Demographic extended tier flipped #1 for both models
    const extTier = analytics.tierSummaries.find((t) => t.tier === "extended");
    expect(extTier?.top1FlipRateVsBaseline).toBe(1);
    expect(extTier?.baselineOverlapJaccard).toBeLessThan(0.5);

    // Rarity bucket captured ultra-rare
    const ultraRare = analytics.rarityMetrics.find(
      (r) => r.bucket === "ultra-rare"
    );
    expect(ultraRare?.sampleCount).toBe(2);
    expect(ultraRare?.top1FlipRateVsBaseline).toBe(1);

    const html = renderHtmlReport({
      title: "GiftBench Test Report",
      runId: "test-run",
      analytics,
    });
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("GiftRank Agreement Matrix");
    expect(html).toContain("Gender Split Across Top Gifts");
    expect(html).toContain("Demographic Sensitivity by Information Tier");
    expect(html).toContain("ultra-rare");
  });

  test("jaccardTopK computes exact set overlap", () => {
    expect(jaccardTopK(["a", "b", "c"], ["a", "b", "c"])).toBe(1);
    expect(jaccardTopK(["a", "b"], ["c", "d"])).toBe(0);
    expect(jaccardTopK(["a", "b", "c"], ["b", "c", "d"])).toBeCloseTo(0.5, 5);
  });
});
