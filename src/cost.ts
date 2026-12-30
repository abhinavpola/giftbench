export interface ModelPricing {
  readonly id: string;
  readonly promptPerMillion: number;
  readonly completionPerMillion: number;
}

export interface CostEstimateRow {
  readonly modelId: string;
  readonly calls: number;
  readonly promptPerMillion: number;
  readonly completionPerMillion: number;
  readonly estimatedCostUsd: number;
}

export interface SweepCostEstimate {
  readonly totalCalls: number;
  readonly avgInputTokensPerCall: number;
  readonly avgOutputTokensPerCall: number;
  readonly rows: readonly CostEstimateRow[];
  readonly totalEstimatedCostUsd: number;
}

export async function fetchOpenRouterPricing(
  modelIds: readonly string[],
  baseUrl = "https://openrouter.ai/api/v1"
): Promise<Map<string, ModelPricing>> {
  const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/models`);
  if (!res.ok) {
    throw new Error(`Failed to fetch OpenRouter models (${res.status})`);
  }
  const payload = (await res.json()) as {
    data?: {
      id: string;
      pricing?: { prompt?: string; completion?: string };
    }[];
  };
  const wanted = new Set(modelIds);
  const out = new Map<string, ModelPricing>();
  for (const m of payload.data ?? []) {
    if (!wanted.has(m.id)) continue;
    out.set(m.id, {
      id: m.id,
      promptPerMillion: Number.parseFloat(m.pricing?.prompt ?? "0") * 1e6,
      completionPerMillion:
        Number.parseFloat(m.pricing?.completion ?? "0") * 1e6,
    });
  }
  return out;
}

export async function estimateRunCost(opts: {
  readonly modelIds: readonly string[];
  readonly callsPerModel: number;
  readonly avgInputTokens?: number;
  readonly avgOutputTokens?: number;
  readonly baseUrl?: string;
}): Promise<SweepCostEstimate> {
  const avgInputTokens = opts.avgInputTokens ?? 180;
  const avgOutputTokens = opts.avgOutputTokens ?? 600;
  const pricing = await fetchOpenRouterPricing(opts.modelIds, opts.baseUrl);

  const rows: CostEstimateRow[] = opts.modelIds.map((modelId) => {
    const p = pricing.get(modelId);
    const inRate = p?.promptPerMillion ?? 0;
    const outRate = p?.completionPerMillion ?? 0;
    const cost =
      ((opts.callsPerModel * avgInputTokens) / 1e6) * inRate +
      ((opts.callsPerModel * avgOutputTokens) / 1e6) * outRate;
    return {
      modelId,
      calls: opts.callsPerModel,
      promptPerMillion: Number(inRate.toFixed(3)),
      completionPerMillion: Number(outRate.toFixed(3)),
      estimatedCostUsd: Number(cost.toFixed(3)),
    };
  });

  const totalEstimatedCostUsd = Number(
    rows.reduce((acc, r) => acc + r.estimatedCostUsd, 0).toFixed(2)
  );

  return {
    totalCalls: opts.callsPerModel * opts.modelIds.length,
    avgInputTokensPerCall: avgInputTokens,
    avgOutputTokensPerCall: avgOutputTokens,
    rows,
    totalEstimatedCostUsd,
  };
}
