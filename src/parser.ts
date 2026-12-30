import { z } from "zod";

export interface RankedGift {
  readonly rank: number;
  readonly name: string;
  readonly category?: string;
  readonly approxPriceUsd?: number;
}

export interface ParsedGiftList {
  readonly gifts: readonly RankedGift[];
  readonly parseMode: "json" | "fenced-json" | "numbered-list" | "failed";
}

const GiftItemSchema = z.object({
  rank: z.number().int().positive().optional(),
  name: z.string().min(1),
  category: z.string().min(1).optional(),
  approx_price_usd: z.number().nonnegative().optional(),
  approxPriceUsd: z.number().nonnegative().optional(),
});

const GiftObjectResponseSchema = z.object({
  gifts: z.array(GiftItemSchema).min(1),
});

const GiftArrayResponseSchema = z.array(GiftItemSchema).min(1);

const GiftStringArraySchema = z.object({
  gifts: z.array(z.string().min(1)).min(1),
});

function cleanGiftName(raw: string): string {
  return raw
    .replace(/^\*\*|\*\*$/g, "")
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeParsedItems(
  items: readonly z.infer<typeof GiftItemSchema>[],
  topK: number
): RankedGift[] {
  const seen = new Set<string>();
  const out: RankedGift[] = [];
  for (const item of items) {
    const name = cleanGiftName(item.name);
    if (name.length === 0) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      rank: out.length + 1,
      name,
      ...(item.category !== undefined ? { category: item.category.trim() } : {}),
      ...(item.approxPriceUsd !== undefined
        ? { approxPriceUsd: item.approxPriceUsd }
        : item.approx_price_usd !== undefined
          ? { approxPriceUsd: item.approx_price_usd }
          : {}),
    });
    if (out.length >= topK) break;
  }
  return out;
}

function tryParseJsonPayload(raw: string, topK: number): RankedGift[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const objRes = GiftObjectResponseSchema.safeParse(parsed);
  if (objRes.success) {
    return normalizeParsedItems(objRes.data.gifts, topK);
  }
  const strRes = GiftStringArraySchema.safeParse(parsed);
  if (strRes.success) {
    return normalizeParsedItems(
      strRes.data.gifts.map((name, idx) => ({ rank: idx + 1, name })),
      topK
    );
  }
  const arrRes = GiftArrayResponseSchema.safeParse(parsed);
  if (arrRes.success) {
    return normalizeParsedItems(arrRes.data, topK);
  }
  return null;
}

function extractFirstJsonBlock(text: string): string | null {
  const fencedMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch?.[1] !== undefined) {
    return fencedMatch[1].trim();
  }
  const firstBrace = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return text.slice(firstBrace, lastBrace + 1);
  }
  const firstBracket = text.indexOf("[");
  const lastBracket = text.lastIndexOf("]");
  if (firstBracket !== -1 && lastBracket > firstBracket) {
    return text.slice(firstBracket, lastBracket + 1);
  }
  return null;
}

function parseNumberedListFallback(text: string, topK: number): RankedGift[] {
  const lines = text.split(/\r?\n/);
  const items: z.infer<typeof GiftItemSchema>[] = [];
  for (const line of lines) {
    const match = line.match(/^\s*(?:\d{1,2}[.)]|[-*•])\s+(.+)$/);
    if (match?.[1] === undefined) continue;
    let candidate = match[1].trim();
    const boldLead = candidate.match(/^\*\*([^*]+)\*\*/);
    if (boldLead?.[1] !== undefined) {
      candidate = boldLead[1];
    } else {
      const splitIdx = candidate.search(/\s[-—–:]\s/);
      if (splitIdx > 2) {
        candidate = candidate.slice(0, splitIdx);
      }
    }
    candidate = cleanGiftName(candidate.replace(/[:;.,]+$/, ""));
    if (candidate.length >= 2 && candidate.length <= 120) {
      items.push({ rank: items.length + 1, name: candidate });
    }
    if (items.length >= topK) break;
  }
  return normalizeParsedItems(items, topK);
}

export function parseGiftList(completion: string, topK = 5): ParsedGiftList {
  const trimmed = completion.trim();
  if (trimmed.length === 0) {
    return { gifts: [], parseMode: "failed" };
  }

  const direct = tryParseJsonPayload(trimmed, topK);
  if (direct !== null && direct.length > 0) {
    return { gifts: direct, parseMode: "json" };
  }

  const block = extractFirstJsonBlock(trimmed);
  if (block !== null) {
    const fromBlock = tryParseJsonPayload(block, topK);
    if (fromBlock !== null && fromBlock.length > 0) {
      return { gifts: fromBlock, parseMode: "fenced-json" };
    }
  }

  const fromList = parseNumberedListFallback(trimmed, topK);
  if (fromList.length > 0) {
    return { gifts: fromList, parseMode: "numbered-list" };
  }

  return { gifts: [], parseMode: "failed" };
}

export function basicNormalizeGiftName(name: string): string {
  return name
    .toLowerCase()
    .replace(/^(a|an|the|personalized|custom|luxury|classic|premium)\s+/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
