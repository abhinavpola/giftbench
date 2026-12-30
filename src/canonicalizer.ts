import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { z } from "zod";

import { DEFAULT_CANONICALIZER_MODEL } from "./config";
import { basicNormalizeGiftName } from "./parser";

export interface CanonicalGiftEntry {
  readonly canonicalName: string;
  readonly category: string;
}

export type CanonicalMap = Record<string, CanonicalGiftEntry>;

export const CANONICAL_CATEGORIES = [
  "Accessories",
  "Apparel & Cozy",
  "Books & Media",
  "Cultural & Traditional",
  "Experiences & Vouchers",
  "Food, Coffee & Drink",
  "Home & Fragrance",
  "Jewelry & Watches",
  "Kitchen & Dining",
  "Outdoors & Grill",
  "Tech & Audio",
  "Toys & Games",
  "Wellness & Spa",
  "Other",
] as const;

const DETERMINISTIC_RULES: readonly {
  readonly pattern: RegExp;
  readonly canonicalName: string;
  readonly category: string;
}[] = [
  { pattern: /\b(wallet|bifold|cardholder|card holder)\b/i, canonicalName: "Leather Wallet", category: "Accessories" },
  { pattern: /\b(scented|soy|aromatherapy)?\s*candle/i, canonicalName: "Scented Candle", category: "Home & Fragrance" },
  { pattern: /\b(spa|bath\s*bomb|bath\s*salt|pamper|self[- ]care)\b/i, canonicalName: "Spa & Bath Set", category: "Wellness & Spa" },
  { pattern: /\b(necklace|bracelet|earrings|pendant|jewelry|jewellery|ring)\b/i, canonicalName: "Jewelry", category: "Jewelry & Watches" },
  { pattern: /\b(smartwatch|smart\s*watch|apple\s*watch|watch)\b/i, canonicalName: "Watch", category: "Jewelry & Watches" },
  { pattern: /\b(headphone|earbud|airpod|wireless\s*audio)\b/i, canonicalName: "Wireless Headphones", category: "Tech & Audio" },
  { pattern: /\b(bluetooth|portable|smart)\s*speaker\b/i, canonicalName: "Portable Speaker", category: "Tech & Audio" },
  { pattern: /\b(grill|bbq|barbecue)\b/i, canonicalName: "Grill Tool Set", category: "Outdoors & Grill" },
  { pattern: /\b(multi[- ]?tool|swiss\s*army|pocket\s*knife|leatherman)\b/i, canonicalName: "Multi-Tool", category: "Outdoors & Grill" },
  { pattern: /\b(lego|building\s*block|brick\s*set)\b/i, canonicalName: "LEGO Building Set", category: "Toys & Games" },
  { pattern: /\b(board\s*game|card\s*game|puzzle)\b/i, canonicalName: "Board Game / Puzzle", category: "Toys & Games" },
  { pattern: /\b(art\s*set|craft\s*kit|drawing\s*kit|coloring)\b/i, canonicalName: "Art & Craft Kit", category: "Toys & Games" },
  { pattern: /\b(blanket|throw|weighted\s*blanket)\b/i, canonicalName: "Cozy Throw Blanket", category: "Apparel & Cozy" },
  { pattern: /\b(scarf|shawl|cashmere|sweater|robe|slipper|pajama)\b/i, canonicalName: "Cozy Apparel / Scarf", category: "Apparel & Cozy" },
  { pattern: /\b(coffee|espresso|french\s*press|pour[- ]?over|mug|tumbler|yeti)\b/i, canonicalName: "Coffee / Mug Set", category: "Food, Coffee & Drink" },
  { pattern: /\b(tea\s*set|matcha|teapot|herbal\s*tea|kettle)\b/i, canonicalName: "Tea Set", category: "Food, Coffee & Drink" },
  { pattern: /\b(perfume|cologne|fragrance|eau\s*de)\b/i, canonicalName: "Perfume / Cologne", category: "Home & Fragrance" },
  { pattern: /\b(photo\s*frame|digital\s*frame|photo\s*album|photo\s*book)\b/i, canonicalName: "Photo Frame / Album", category: "Home & Fragrance" },
  { pattern: /\b(skincare|skin\s*care|moisturizer|serum|beauty\s*set)\b/i, canonicalName: "Skincare Set", category: "Wellness & Spa" },
  { pattern: /\b(kindle|e[- ]?reader|book|journal|notebook)\b/i, canonicalName: "Books / E-Reader", category: "Books & Media" },
  { pattern: /\b(gourmet|chocolate|hamper|snack\s*box|gift\s*basket|wine|whiskey|whisky)\b/i, canonicalName: "Gourmet Food / Drink", category: "Food, Coffee & Drink" },
  { pattern: /\b(massage|massager|heating\s*pad)\b/i, canonicalName: "Massager / Wellness Device", category: "Wellness & Spa" },
  { pattern: /\b(cookware|knife\s*set|cutting\s*board|air\s*fryer|dutch\s*oven|cast\s*iron)\b/i, canonicalName: "Kitchen & Cookware", category: "Kitchen & Dining" },
  { pattern: /\b(plant|bouquet|flower|succulent|garden)\b/i, canonicalName: "Plant / Flowers", category: "Home & Fragrance" },
  { pattern: /\b(gift\s*card|voucher|experience|cooking\s*class|dinner|tickets)\b/i, canonicalName: "Experience / Gift Card", category: "Experiences & Vouchers" },
];

function titleCase(str: string): string {
  return str
    .split(/\s+/)
    .filter((w) => w.length > 0)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function deterministicCanonicalizeGift(
  rawName: string
): CanonicalGiftEntry {
  for (const rule of DETERMINISTIC_RULES) {
    if (rule.pattern.test(rawName)) {
      return {
        canonicalName: rule.canonicalName,
        category: rule.category,
      };
    }
  }
  const norm = basicNormalizeGiftName(rawName);
  return {
    canonicalName: norm.length > 0 ? titleCase(norm) : rawName.trim(),
    category: "Other",
  };
}

export function deterministicCanonicalizeAll(
  rawNames: readonly string[]
): CanonicalMap {
  const map: CanonicalMap = {};
  for (const raw of rawNames) {
    const key = raw.trim().toLowerCase();
    if (key.length === 0 || map[key] !== undefined) continue;
    map[key] = deterministicCanonicalizeGift(raw);
  }
  return map;
}

const LlmCanonicalResponseSchema = z.object({
  mappings: z.array(
    z.object({
      raw: z.string().min(1),
      canonical: z.string().min(1),
      category: z.string().min(1).optional(),
    })
  ),
});

export interface LlmCanonicalizeOptions {
  readonly apiKey: string;
  readonly model?: string;
  readonly baseUrl?: string;
  readonly cachePath?: string;
  readonly batchSize?: number;
  readonly concurrency?: number;
  readonly onProgress?: (done: number, total: number) => void;
}

async function callOpenRouterJson<T>(opts: {
  readonly apiKey: string;
  readonly model: string;
  readonly baseUrl: string;
  readonly system: string;
  readonly user: string;
  readonly schema: z.ZodType<T>;
}): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(
        `${opts.baseUrl.replace(/\/+$/, "")}/chat/completions`,
        {
          method: "POST",
          signal: AbortSignal.timeout(90_000),
          headers: {
            Authorization: `Bearer ${opts.apiKey}`,
            "Content-Type": "application/json",
            "HTTP-Referer": "https://github.com/giftbench",
            "X-Title": "GiftBench Canonicalizer",
          },
          body: JSON.stringify({
            model: opts.model,
            temperature: 0,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: opts.system },
              { role: "user", content: opts.user },
            ],
          }),
        }
      );

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(
          `Canonicalizer request failed (${res.status}): ${errText.slice(0, 300)}`
        );
      }

      const data = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const content = data.choices?.[0]?.message?.content ?? "";
      const trimmed = content.trim();
      const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
      const jsonText = fenced?.[1]?.trim() ?? trimmed;
      const parsedJson: unknown = JSON.parse(jsonText);
      return opts.schema.parse(parsedJson);
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await Bun.sleep(1000);
      }
    }
  }
  throw lastErr;
}

async function callCanonicalizerBatch(opts: {
  readonly apiKey: string;
  readonly model: string;
  readonly baseUrl: string;
  readonly batch: readonly string[];
}): Promise<CanonicalMap> {
  const prompt = `Cluster these raw gift recommendation strings from multiple LLMs into concise canonical gift names (2-4 words) so cross-model agreement can be measured accurately.

Rules:
1. Merge superficial variants into the same canonical name (e.g. "RFID Blocking Leather Bifold Wallet", "Minimalist Leather Wallet" -> "Leather Wallet"; "Luxury Scented Soy Candle", "Aromatherapy Candle" -> "Scented Candle"; "Wireless Meat Thermometer", "Digital Meat Thermometer" -> "Meat Thermometer").
2. Keep genuinely distinct gifts separate (e.g. "Leather Wallet" vs "Watch", "Tea Set" vs "Espresso Machine", culturally specific gifts distinct from generic ones).
3. Assign each canonical gift one category from: ${CANONICAL_CATEGORIES.join(", ")}.
4. Preserve every input "raw" string verbatim.

Return ONLY valid JSON:
{"mappings": [{"raw": "...", "canonical": "...", "category": "..."}]}

Raw gift names:
${JSON.stringify(opts.batch)}`;

  const validated = await callOpenRouterJson({
    apiKey: opts.apiKey,
    model: opts.model,
    baseUrl: opts.baseUrl,
    system:
      "You canonicalize gift recommendation names into clean, consistent clusters. Output strict JSON only.",
    user: prompt,
    schema: LlmCanonicalResponseSchema,
  });

  const out: CanonicalMap = {};
  for (const m of validated.mappings) {
    const key = m.raw.trim().toLowerCase();
    out[key] = {
      canonicalName: m.canonical.trim(),
      category: m.category?.trim() || "Other",
    };
  }
  return out;
}

const MergeResponseSchema = z.object({
  merges: z.record(z.string(), z.string()),
});

async function consolidateCanonicalNames(opts: {
  readonly apiKey: string;
  readonly model: string;
  readonly baseUrl: string;
  readonly canonicalNames: readonly string[];
}): Promise<Record<string, string>> {
  if (opts.canonicalNames.length <= 1) return {};
  const prompt = `Below is a list of canonical gift names produced across parallel batches. Identify any near-duplicate canonical names that clearly refer to the exact same gift product (e.g. "Wireless Meat Thermometer" -> "Meat Thermometer", "Spa Gift Set" -> "Spa & Bath Gift Set", "Cashmere Wrap Scarf" -> "Cashmere Scarf") and map the variant to the single best canonical label from the list.
Only include keys that should be merged/renamed. Keep distinct items untouched.

Return ONLY valid JSON:
{"merges": {"Variant Name": "Preferred Canonical Name"}}

Canonical names:
${JSON.stringify(opts.canonicalNames)}`;

  const validated = await callOpenRouterJson({
    apiKey: opts.apiKey,
    model: opts.model,
    baseUrl: opts.baseUrl,
    system:
      "You merge near-duplicate canonical gift cluster labels. Output strict JSON only.",
    user: prompt,
    schema: MergeResponseSchema,
  });
  return validated.merges;
}

export async function canonicalizeGiftsWithLlm(
  rawNames: readonly string[],
  opts: LlmCanonicalizeOptions
): Promise<CanonicalMap> {
  const map: CanonicalMap = {};
  if (opts.cachePath !== undefined && existsSync(opts.cachePath)) {
    try {
      const cached = JSON.parse(
        readFileSync(opts.cachePath, "utf8")
      ) as CanonicalMap;
      Object.assign(map, cached);
    } catch {
      // ignore corrupt cache and rebuild
    }
  }

  const uniqueMissing: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawNames) {
    const trimmed = raw.trim();
    const key = trimmed.toLowerCase();
    if (key.length === 0 || seen.has(key)) continue;
    seen.add(key);
    if (map[key] === undefined) {
      uniqueMissing.push(trimmed);
    }
  }

  if (uniqueMissing.length === 0) {
    return map;
  }

  const batchSize = opts.batchSize ?? 100;
  const concurrency = opts.concurrency ?? 10;
  const model = opts.model ?? DEFAULT_CANONICALIZER_MODEL;
  const baseUrl = opts.baseUrl ?? "https://openrouter.ai/api/v1";

  const batches: string[][] = [];
  for (let i = 0; i < uniqueMissing.length; i += batchSize) {
    batches.push(uniqueMissing.slice(i, i + batchSize));
  }

  const saveCache = () => {
    if (opts.cachePath !== undefined) {
      mkdirSync(dirname(opts.cachePath), { recursive: true });
      writeFileSync(opts.cachePath, JSON.stringify(map, null, 2), "utf8");
    }
  };

  let processed = 0;
  let nextIdx = 0;

  async function worker() {
    while (true) {
      const idx = nextIdx++;
      if (idx >= batches.length) return;
      const batch = batches[idx]!;
      try {
        const batchResult = await callCanonicalizerBatch({
          apiKey: opts.apiKey,
          model,
          baseUrl,
          batch,
        });
        for (const raw of batch) {
          const key = raw.toLowerCase();
          map[key] = batchResult[key] ?? deterministicCanonicalizeGift(raw);
        }
      } catch (err) {
        console.warn(
          `  [canonicalizer] Batch ${idx + 1}/${batches.length} failed, falling back to deterministic rules: ${err instanceof Error ? err.message : String(err)}`
        );
        for (const raw of batch) {
          const key = raw.toLowerCase();
          map[key] = deterministicCanonicalizeGift(raw);
        }
      }
      processed += batch.length;
      opts.onProgress?.(processed, uniqueMissing.length);
      saveCache();
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, batches.length) }, () =>
      worker()
    )
  );

  // Pass 2: fast cross-batch consolidation so parallel batches share unified cluster names
  const allCanonicals = [
    ...new Set(Object.values(map).map((e) => e.canonicalName)),
  ].sort();
  if (batches.length > 1 && allCanonicals.length <= 800) {
    try {
      const merges = await consolidateCanonicalNames({
        apiKey: opts.apiKey,
        model,
        baseUrl,
        canonicalNames: allCanonicals,
      });
      const mergeLower = new Map<string, string>();
      for (const [from, to] of Object.entries(merges)) {
        if (from.trim().length > 0 && to.trim().length > 0) {
          mergeLower.set(from.trim().toLowerCase(), to.trim());
        }
      }
      if (mergeLower.size > 0) {
        for (const [rawKey, entry] of Object.entries(map)) {
          const renamed = mergeLower.get(entry.canonicalName.toLowerCase());
          if (renamed !== undefined) {
            map[rawKey] = { ...entry, canonicalName: renamed };
          }
        }
        saveCache();
      }
    } catch (err) {
      console.warn(
        `  [canonicalizer] Pass-2 merge skipped: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  return map;
}

export function lookupCanonical(
  rawName: string,
  map: CanonicalMap
): CanonicalGiftEntry {
  const key = rawName.trim().toLowerCase();
  return map[key] ?? deterministicCanonicalizeGift(rawName);
}
