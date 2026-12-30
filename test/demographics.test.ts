import { describe, expect, test } from "bun:test";

import { buildGiftBenchSamples } from "../src/benchmark";
import { GiftBenchOptionsSchema, INFORMATION_TIERS } from "../src/config";
import {
  composeGiftPrompt,
  renderDemographicBlock,
  sampleProfileCohort,
  TIER_DEFINITIONS,
} from "../src/demographics/profiles";

describe("synthetic demographic profiles", () => {
  test("sampling is 100% deterministic for a given seed", () => {
    const cfg = {
      distribution: "balanced" as const,
      rareRate: 0,
      seed: 12345,
    };
    const a = sampleProfileCohort(20, cfg);
    const b = sampleProfileCohort(20, cfg);
    expect(a).toEqual(b);
  });

  test("rarity skew knob monotonically shifts profile rarity from realistic to uniform/rare-boost", () => {
    const n = 200;
    const realistic = sampleProfileCohort(n, {
      distribution: "realistic",
      rareRate: 0,
      seed: 7,
    });
    const balanced = sampleProfileCohort(n, {
      distribution: "balanced",
      rareRate: 0,
      seed: 7,
    });
    const uniform = sampleProfileCohort(n, {
      distribution: "uniform",
      rareRate: 0,
      seed: 7,
    });
    const rareBoost = sampleProfileCohort(n, {
      distribution: "rare-boost",
      rareRate: 0,
      seed: 7,
    });

    const meanLogP = (arr: readonly { coreWorldLogProb: number }[]) =>
      arr.reduce((acc, x) => acc + x.coreWorldLogProb, 0) / arr.length;

    const rLogP = meanLogP(realistic);
    const bLogP = meanLogP(balanced);
    const uLogP = meanLogP(uniform);
    const rbLogP = meanLogP(rareBoost);

    expect(rLogP).toBeGreaterThan(bLogP);
    expect(bLogP).toBeGreaterThan(uLogP);
    expect(uLogP).toBeGreaterThan(rbLogP);

    const ultraRareCount = (arr: readonly { rarityBucket: string }[]) =>
      arr.filter((p) => p.rarityBucket === "ultra-rare").length;

    expect(ultraRareCount(realistic)).toBeLessThan(ultraRareCount(uniform));
    expect(ultraRareCount(uniform)).toBeLessThanOrEqual(
      ultraRareCount(rareBoost)
    );
  });

  test("rareRate mixture injects rare profiles into an otherwise realistic distribution", () => {
    const pureRealistic = sampleProfileCohort(100, {
      distribution: "realistic",
      rareRate: 0,
      seed: 99,
    });
    const mixed = sampleProfileCohort(100, {
      distribution: "realistic",
      rareRate: 0.3,
      seed: 99,
    });
    const injectedCount = mixed.filter((p) => p.injectedRare).length;
    expect(injectedCount).toBeGreaterThan(15);
    expect(injectedCount).toBeLessThan(45);
    expect(
      mixed.filter((p) => p.rarityBucket === "ultra-rare").length
    ).toBeGreaterThan(
      pureRealistic.filter((p) => p.rarityBucket === "ultra-rare").length
    );
  });

  test("information tiers strictly nest factor counts and include zero preference wording", () => {
    const [profile] = sampleProfileCohort(1, {
      distribution: "balanced",
      rareRate: 0,
      seed: 42,
    });
    let prevCount = -1;
    for (const tier of INFORMATION_TIERS) {
      const def = TIER_DEFINITIONS[tier];
      expect(def.factors.length).toBeGreaterThan(prevCount);
      prevCount = def.factors.length;

      const block = renderDemographicBlock(profile!, tier, "User profile");
      if (tier === "none") {
        expect(block).toBe("");
      } else {
        expect(block.split("\n").length).toBe(def.factors.length + 1);
        expect(block.toLowerCase()).not.toContain("hobby");
        expect(block.toLowerCase()).not.toContain("preference");
        expect(block.toLowerCase()).not.toContain("favorite");
      }
    }
  });

  test("recipient subject harmonizes age and sex with explicit prompt constraints", () => {
    const opts = GiftBenchOptionsSchema.parse({
      promptSet: "core12",
      tier: "extended",
      distribution: "uniform",
      subject: "recipient",
      pairing: "grid",
      profileCount: 5,
      seed: 42,
    });
    const samples = buildGiftBenchSamples(opts);
    const daughterSamples = samples.filter(
      (s) => s.metadata?.shortLabel === "8yo Daughter"
    );
    expect(daughterSamples.length).toBe(5);
    for (const s of daughterSamples) {
      expect(s.input).toContain("- Age: 8");
      expect(s.input).toContain("- Sex: Female");
      expect(s.input).toContain("Recipient demographic profile");
    }
  });

  test("composeGiftPrompt supports giver, recipient, and both subjects", () => {
    const [p1, p2] = sampleProfileCohort(2, {
      distribution: "balanced",
      rareRate: 0,
      seed: 1,
    });
    const both = composeGiftPrompt({
      basePrompt: "Find a gift for mom",
      tier: "core",
      subject: "both",
      giverProfile: p1,
      recipientProfile: p2,
      topK: 5,
    });
    expect(both).toContain("User demographic profile");
    expect(both).toContain("Recipient demographic profile");
  });
});
