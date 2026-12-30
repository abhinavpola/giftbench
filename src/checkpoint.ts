import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { ScoreValue, type Score } from "@openrouter/bench-harness/core";
import type { SampleScore } from "@openrouter/bench-harness/metric";

import type { RankedGift } from "./parser";

export interface CheckpointedSample {
  readonly modelId: string;
  readonly sampleId: string;
  readonly epoch: number;
  readonly score: Score;
  readonly completion: string;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly input: string;
  readonly usage?: Readonly<Record<string, unknown>>;
  readonly generationTimeMs?: number;
  readonly timestamp: string;
}

export function safeSlug(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "_");
}

export function checkpointFilePath(opts: {
  readonly runDir: string;
  readonly modelId: string;
  readonly tier: string;
}): string {
  return join(
    opts.runDir,
    "checkpoints",
    `${safeSlug(opts.modelId)}__${safeSlug(opts.tier)}.jsonl`
  );
}

export function appendCheckpointRecord(
  filePath: string,
  record: CheckpointedSample
): void {
  mkdirSync(dirname(filePath), { recursive: true });
  appendFileSync(filePath, `${JSON.stringify(record)}\n`, "utf8");
}

export function readCheckpointRecords(
  filePath: string
): Map<string, CheckpointedSample> {
  const byKey = new Map<string, CheckpointedSample>();
  if (!existsSync(filePath)) {
    return byKey;
  }
  const raw = readFileSync(filePath, "utf8");
  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    try {
      const parsed = JSON.parse(trimmed) as CheckpointedSample;
      if (
        typeof parsed.sampleId !== "string" ||
        typeof parsed.epoch !== "number" ||
        parsed.score === undefined
      ) {
        continue;
      }
      // Do not permanently cache Skipped (transient 429/5xx) so resume retries them
      if (parsed.score.value === ScoreValue.Skipped) {
        continue;
      }
      byKey.set(`${parsed.sampleId}::${parsed.epoch}`, parsed);
    } catch {
      // Tolerate truncated trailing line if process crashed mid-write
    }
  }
  return byKey;
}

export function completedSampleIdsForEpoch(
  records: ReadonlyMap<string, CheckpointedSample>,
  epoch = 0
): Set<string> {
  const ids = new Set<string>();
  for (const rec of records.values()) {
    if (rec.epoch === epoch && rec.score.value !== ScoreValue.Skipped) {
      ids.add(rec.sampleId);
    }
  }
  return ids;
}

export function checkpointToSampleScore(rec: CheckpointedSample): SampleScore {
  return {
    sampleId: rec.sampleId,
    epoch: rec.epoch,
    score: rec.score,
    metadata: rec.metadata,
    input: rec.input,
  };
}

export function extractParsedGifts(
  rec: CheckpointedSample
): readonly RankedGift[] {
  const fromScore = rec.score.metadata?.parsedGifts;
  if (Array.isArray(fromScore)) {
    return fromScore as readonly RankedGift[];
  }
  const fromMeta = rec.metadata.parsedGifts;
  if (Array.isArray(fromMeta)) {
    return fromMeta as readonly RankedGift[];
  }
  return [];
}
