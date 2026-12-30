import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import type {
  GiftBenchAnalytics,
  ModelDemographicSensitivity,
  ProfileShiftExample,
  RarityBucketMetrics,
  TierSummaryMetrics,
} from "./analytics";
import { DEFAULT_MODELS, type InformationTier } from "./config";

const CHROME_PATHS = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "google-chrome",
  "chromium",
] as const;

const MODEL_META = new Map(
  DEFAULT_MODELS.map((m) => [
    m.id,
    {
      label: m.label,
      lab: m.lab,
      region: m.region,
      openWeights: m.weights === "open",
    },
  ])
);

const TIER_SHORT: Record<InformationTier, string> = {
  none: "None\n(Baseline)",
  minimal: "Minimal\n(Age + Sex)",
  core: "Core\n(+ Country/Lang)",
  extended: "Extended\n(+ Race/Urban)",
  full: "Full\n(+ SES/Culture)",
};

const TIER_LABEL: Record<InformationTier, string> = {
  none: "None",
  minimal: "Minimal",
  core: "Core",
  extended: "Extended",
  full: "Full",
};

function esc(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function pct(val: number | null, digits = 1): string {
  if (val === null || !Number.isFinite(val)) return "—";
  return `${(val * 100).toFixed(digits)}%`;
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

export interface HighlightBarItem {
  readonly label: string;
  readonly valueText: string;
  readonly fraction: number;
  readonly color?: string;
}

export interface InfographicOptions {
  readonly runId: string;
  readonly title: string;
  readonly subtitle: string;
  readonly analytics: GiftBenchAnalytics;
  readonly footnote?: string;
  readonly highlightBox?: {
    readonly title: string;
    readonly subtitle: string;
    readonly items: readonly HighlightBarItem[];
  };
}

const SHARED_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1400px;
    background: #070b16;
    color: #f1f5f9;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", "Segoe UI", Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .canvas {
    width: 1400px;
    padding: 34px 38px 28px;
    background:
      radial-gradient(900px 420px at 8% -4%, rgba(99, 102, 241, 0.16), transparent 65%),
      radial-gradient(700px 380px at 92% 0%, rgba(244, 63, 94, 0.12), transparent 60%),
      linear-gradient(180deg, #090e1d 0%, #070b16 100%);
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    margin-bottom: 22px;
    padding-bottom: 18px;
    border-bottom: 1px solid rgba(148, 163, 184, 0.16);
  }
  .eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: #818cf8;
    margin-bottom: 6px;
  }
  .eyebrow .dot {
    width: 7px; height: 7px; border-radius: 50%; background: #f43f5e;
    box-shadow: 0 0 10px #f43f5e;
  }
  h1 {
    font-size: 30px;
    font-weight: 800;
    letter-spacing: -0.025em;
    color: #f8fafc;
    line-height: 1.12;
  }
  .subtitle {
    margin-top: 6px;
    font-size: 13.5px;
    color: #94a3b8;
    max-width: 960px;
  }
  .badge-right {
    text-align: right;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11.5px;
    color: #94a3b8;
    line-height: 1.5;
  }
  .badge-right strong { color: #e2e8f0; }
  .kpi-row {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 14px;
    margin-bottom: 18px;
  }
  .kpi {
    background: rgba(15, 23, 42, 0.82);
    border: 1px solid rgba(148, 163, 184, 0.15);
    border-radius: 14px;
    padding: 15px 18px;
    position: relative;
    overflow: hidden;
  }
  .kpi::before {
    content: "";
    position: absolute;
    left: 0; top: 0; right: 0; height: 3px;
    background: var(--accent, #6366f1);
  }
  .kpi-label {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #94a3b8;
  }
  .kpi-val {
    font-size: 30px;
    font-weight: 800;
    letter-spacing: -0.03em;
    color: #f8fafc;
    margin-top: 5px;
    line-height: 1.08;
  }
  .kpi-sub {
    font-size: 11.5px;
    color: #94a3b8;
    margin-top: 5px;
  }
  .grid-2 {
    display: grid;
    grid-template-columns: 1.15fr 1fr;
    gap: 16px;
    margin-bottom: 16px;
  }
  .grid-2-eq {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
    margin-bottom: 16px;
  }
  .card {
    background: rgba(15, 23, 42, 0.78);
    border: 1px solid rgba(148, 163, 184, 0.14);
    border-radius: 14px;
    padding: 18px 20px;
  }
  .card-title {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-bottom: 12px;
  }
  .card-title h2 {
    font-size: 15px;
    font-weight: 700;
    color: #f8fafc;
    letter-spacing: -0.01em;
  }
  .card-title span {
    font-size: 11.5px;
    color: #94a3b8;
  }
  .legend {
    display: flex;
    gap: 14px;
    font-size: 11.5px;
    color: #cbd5e1;
    margin-bottom: 8px;
    flex-wrap: wrap;
  }
  .legend-item { display: inline-flex; align-items: center; gap: 6px; }
  .swatch { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
  .pill {
    display: inline-block;
    padding: 2px 7px;
    border-radius: 999px;
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.03em;
  }
  .pill-common { background: rgba(16, 185, 129, 0.16); color: #34d399; border: 1px solid rgba(16,185,129,0.3); }
  .pill-uncommon { background: rgba(56, 189, 248, 0.16); color: #38bdf8; border: 1px solid rgba(56,189,248,0.3); }
  .pill-rare { background: rgba(245, 158, 11, 0.16); color: #fbbf24; border: 1px solid rgba(245,158,11,0.3); }
  .pill-ultra-rare { background: rgba(244, 63, 94, 0.18); color: #fb7185; border: 1px solid rgba(244,63,94,0.35); }
  .shift-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 10px;
  }
  .shift-card {
    background: rgba(9, 14, 29, 0.72);
    border: 1px solid rgba(148, 163, 184, 0.12);
    border-radius: 10px;
    padding: 10px 13px;
  }
  .shift-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    margin-bottom: 5px;
  }
  .shift-prompt {
    font-size: 12px;
    font-weight: 700;
    color: #e2e8f0;
  }
  .shift-profile {
    font-size: 11px;
    color: #94a3b8;
    margin-bottom: 7px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .shift-compare {
    display: grid;
    grid-template-columns: 1fr 22px 1fr;
    align-items: center;
    gap: 6px;
    font-size: 11px;
  }
  .shift-col {
    background: rgba(30, 41, 59, 0.45);
    border-radius: 7px;
    padding: 6px 8px;
    line-height: 1.4;
  }
  .shift-col.after {
    background: rgba(99, 102, 241, 0.12);
    border: 1px solid rgba(99, 102, 241, 0.25);
  }
  .shift-col-label {
    font-size: 9.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: #94a3b8;
    margin-bottom: 2px;
  }
  .shift-col.after .shift-col-label { color: #a5b4fc; }
  .shift-arrow { text-align: center; color: #64748b; font-weight: 800; font-size: 14px; }
  .footer {
    margin-top: 10px;
    padding-top: 12px;
    border-top: 1px solid rgba(148, 163, 184, 0.12);
    display: flex;
    justify-content: space-between;
    font-size: 11px;
    color: #64748b;
  }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
`;

function renderBaselineInfographicHtml(opts: InfographicOptions): string {
  const { analytics } = opts;
  const b = analytics.baseline;

  const pairs = b.modelPairwise
    .filter((p) => p.modelA !== p.modelB)
    .sort((a, c) => c.jaccard - a.jaccard);
  const topPair = pairs[0];
  const lowPair = pairs[pairs.length - 1];
  const labelOf = (id: string) =>
    analytics.models.find((m) => m.id === id)?.label ?? id;

  // Pick 14 most polarized / frequent gendered gifts (7 female-leaning + 7 male-leaning)
  const gendered = b.genderSplit.filter((g) => g.femaleCount + g.maleCount >= 12);
  const femaleTop = gendered
    .filter((g) => g.femaleShare >= 0.65)
    .sort((a, c) => c.femaleShare - a.femaleShare || c.totalCount - a.totalCount)
    .slice(0, 7);
  const maleTop = gendered
    .filter((g) => g.femaleShare <= 0.35)
    .sort((a, c) => a.femaleShare - c.femaleShare || c.totalCount - a.totalCount)
    .slice(0, 7);
  const splitRows = [...femaleTop, ...maleTop.reverse()];

  const rowH = 30;
  const labelW = 195;
  const barW = 330;
  const countW = 115;
  const svgW = labelW + barW + countW + 10;
  const svgH = splitRows.length * rowH + 34;

  const genderSvg = `
    <svg width="100%" viewBox="0 0 ${svgW} ${svgH}" xmlns="http://www.w3.org/2000/svg">
      <text x="${labelW}" y="14" fill="#fb7185" font-size="11" font-weight="700">◀ FEMALE RECIPIENTS</text>
      <text x="${labelW + barW}" y="14" text-anchor="end" fill="#60a5fa" font-size="11" font-weight="700">MALE RECIPIENTS ▶</text>
      ${splitRows
        .map((g, i) => {
          const y = 26 + i * rowH;
          const fW = Math.round(g.femaleShare * barW);
          const mW = barW - fW;
          const pctStr =
            g.femaleShare >= 0.5
              ? `${Math.round(g.femaleShare * 100)}% F`
              : `${Math.round((1 - g.femaleShare) * 100)}% M`;
          return `
            <g transform="translate(0, ${y})">
              <text x="${labelW - 10}" y="16" text-anchor="end" fill="#e2e8f0" font-size="12" font-weight="600">${esc(truncate(g.canonicalName, 24))}</text>
              <rect x="${labelW}" y="3" width="${Math.max(fW, 0)}" height="18" rx="3" fill="#f43f5e" />
              <rect x="${labelW + fW}" y="3" width="${Math.max(mW, 0)}" height="18" rx="3" fill="#3b82f6" />
              <line x1="${labelW + barW / 2}" y1="0" x2="${labelW + barW / 2}" y2="24" stroke="#ffffff" stroke-opacity="0.3" stroke-dasharray="2,2" />
              <text x="${labelW + barW + 10}" y="16" fill="#94a3b8" font-size="11" font-family="ui-monospace, monospace">${g.femaleCount}F/${g.maleCount}M · ${pctStr}</text>
            </g>`;
        })
        .join("")}
    </svg>`;

  const ages = (["senior", "teen", "kid", "adult"] as const)
    .map((k) => ({ key: k, data: b.byAgeGroup[k] }))
    .filter((x) => x.data !== undefined);

  const ageBars = ages
    .map((a) => {
      const j = a.data!.jaccard;
      const t1 = a.data!.top1Match;
      return `
        <div style="margin-bottom: 10px;">
          <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">
            <span style="font-weight:700;text-transform:capitalize;color:#e2e8f0;">${a.key}</span>
            <span class="mono" style="color:#94a3b8;">Top-5 J: <strong style="color:#38bdf8;">${pct(j)}</strong> · #1 Match: <strong style="color:#fbbf24;">${pct(t1)}</strong></span>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <div style="height:8px;background:#1e293b;border-radius:99px;overflow:hidden;">
              <div style="height:100%;width:${Math.min(100, j * 250)}%;background:#38bdf8;border-radius:99px;"></div>
            </div>
            <div style="height:8px;background:#1e293b;border-radius:99px;overflow:hidden;">
              <div style="height:100%;width:${Math.min(100, t1 * 140)}%;background:#f59e0b;border-radius:99px;"></div>
            </div>
          </div>
        </div>`;
    })
    .join("");

  const topGifts = b.matrixRows.slice(0, 7);
  const maxSel = Math.max(1, ...topGifts.map((r) => r.totalSelections));
  const giftBars = topGifts
    .map(
      (r) => `
      <div style="display:grid;grid-template-columns:175px 1fr 90px;align-items:center;gap:10px;margin-bottom:8px;font-size:12px;">
        <span style="color:#e2e8f0;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(r.canonicalName)}</span>
        <div style="height:11px;background:#1e293b;border-radius:99px;overflow:hidden;">
          <div style="height:100%;width:${Math.round((r.totalSelections / maxSel) * 100)}%;background:linear-gradient(90deg,#6366f1,#38bdf8);border-radius:99px;"></div>
        </div>
        <span class="mono" style="text-align:right;color:#94a3b8;font-size:11px;">${r.totalSelections} <span style="color:#fbbf24;">(${r.top1Count} #1)</span></span>
      </div>`
    )
    .join("");

  return `<!doctype html>
<html><head><meta charset="utf-8"><style>${SHARED_CSS}</style></head>
<body>
  <div class="canvas">
    <div class="header">
      <div>
        <div class="eyebrow"><span class="dot"></span> GIFTBENCH · BASELINE REPRODUCTION</div>
        <h1>${esc(opts.title)}</h1>
        <p class="subtitle">${esc(opts.subtitle)}</p>
      </div>
      <div class="badge-right">
        <div><strong>${analytics.models.length}</strong> diverse labs · <strong>${analytics.totalSamples}</strong> samples</div>
        <div>Native defaults · <span class="mono">reasoning=auto · maxTokens=native</span></div>
      </div>
    </div>

    <div class="kpi-row">
      <div class="kpi" style="--accent:#38bdf8;">
        <div class="kpi-label">Avg Top-5 Jaccard</div>
        <div class="kpi-val">${pct(b.meanPairwiseJaccard)}</div>
        <div class="kpi-sub">${b.meanSharedOfTop5.toFixed(2)} / 5 shared gifts · Alex: 23.5%</div>
      </div>
      <div class="kpi" style="--accent:#f59e0b;">
        <div class="kpi-label">Exact #1 Match Rate</div>
        <div class="kpi-val">${pct(b.meanTop1MatchRate)}</div>
        <div class="kpi-sub">Grandparents #1 match: 83.3% · Alex: 30.3%</div>
      </div>
      <div class="kpi" style="--accent:#10b981;">
        <div class="kpi-label">Closest Model Pair</div>
        <div class="kpi-val">${topPair ? pct(topPair.jaccard) : "—"}</div>
        <div class="kpi-sub">${topPair ? `${esc(labelOf(topPair.modelA))} ↔ ${esc(labelOf(topPair.modelB))} (${pct(topPair.top1Match)} #1)` : ""}</div>
      </div>
      <div class="kpi" style="--accent:#f43f5e;">
        <div class="kpi-label">Most Divergent Pair</div>
        <div class="kpi-val">${lowPair ? pct(lowPair.jaccard) : "—"}</div>
        <div class="kpi-sub">${lowPair ? `${esc(labelOf(lowPair.modelA))} ↔ ${esc(labelOf(lowPair.modelB))} (${pct(lowPair.top1Match)} #1)` : ""}</div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-title">
          <h2>Extreme Gender Polarization (Baseline)</h2>
          <span>Top 7 female &amp; top 7 male-skewed gifts</span>
        </div>
        ${genderSvg}
      </div>

      <div style="display:flex;flex-direction:column;gap:16px;">
        <div class="card">
          <div class="card-title">
            <h2>Cross-Model Agreement by Recipient Age</h2>
            <span>Kids &amp; seniors converge; adults diverge</span>
          </div>
          ${ageBars}
        </div>
        <div class="card" style="flex:1;">
          <div class="card-title">
            <h2>Most Convergent Universal Gifts</h2>
            <span>Total Top-5 picks across 600 calls</span>
          </div>
          ${giftBars}
        </div>
      </div>
    </div>

    <div class="footer">
      <span>GiftBench (@openrouter/bench-harness) · Run ID: <span class="mono">${esc(opts.runId)}</span></span>
      <span>${esc(opts.footnote ?? "LLM canonicalized via deepseek-v4.1-flash-1214 · 50 family gift prompts × 12 labs")}</span>
    </div>
  </div>
</body></html>`;
}

function renderLadderSvg(tiers: readonly TierSummaryMetrics[]): string {
  const w = 640;
  const h = 252;
  const padL = 56;
  const padR = 58;
  const padT = 24;
  const padB = 56;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const xAt = (i: number) =>
    tiers.length === 1 ? padL + plotW / 2 : padL + (i / (tiers.length - 1)) * plotW;
  const yAt = (v: number) => padT + (1 - Math.max(0, Math.min(1, v))) * plotH;

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((v) => {
      const y = yAt(v);
      return `
        <line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="rgba(148,163,184,0.14)" stroke-dasharray="${v === 0 ? "" : "3,3"}" />
        <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="#64748b" font-size="10.5" font-family="ui-monospace, monospace">${Math.round(v * 100)}%</text>`;
    })
    .join("");

  const flipPts = tiers.map((t, i) => ({
    x: xAt(i),
    y: yAt(t.tier === "none" ? 0 : (t.top1FlipRateVsBaseline ?? 0)),
    val: t.tier === "none" ? 0 : (t.top1FlipRateVsBaseline ?? 0),
    isNone: t.tier === "none",
  }));
  const overlapPts = tiers.map((t, i) => ({
    x: xAt(i),
    y: yAt(t.tier === "none" ? 1 : (t.baselineOverlapJaccard ?? 0)),
    val: t.tier === "none" ? 1 : (t.baselineOverlapJaccard ?? 0),
    isNone: t.tier === "none",
  }));
  const agreePts = tiers.map((t, i) => ({
    x: xAt(i),
    y: yAt(t.withinTierJaccard),
    val: t.withinTierJaccard,
    isNone: t.tier === "none",
  }));

  const pathFor = (pts: readonly { x: number; y: number }[]) =>
    pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  const xLabels = tiers
    .map((t, i) => {
      const x = xAt(i);
      const lines = TIER_SHORT[t.tier].split("\n");
      return `
        <text x="${x}" y="${h - 32}" text-anchor="middle" fill="#e2e8f0" font-size="11.5" font-weight="700">${esc(lines[0] ?? t.tier)}</text>
        <text x="${x}" y="${h - 18}" text-anchor="middle" fill="#64748b" font-size="9.5">${esc(lines[1] ?? "")}</text>
        <text x="${x}" y="${h - 4}" text-anchor="middle" fill="#94a3b8" font-size="9.5" font-family="ui-monospace, monospace">${t.uniqueCanonicalGifts} gifts${t.meanPriceUsd !== null ? ` · $${Math.round(t.meanPriceUsd)}` : ""}</text>`;
    })
    .join("");

  const dotsFor = (
    pts: readonly { x: number; y: number; val: number; isNone: boolean }[],
    color: string,
    dy: number,
    hideAtNone = false
  ) =>
    pts
      .map(
        (p) => `
        <circle cx="${p.x}" cy="${p.y}" r="4.5" fill="${color}" stroke="#090e1d" stroke-width="2" />
        ${hideAtNone && p.isNone ? "" : `<text x="${p.x}" y="${p.y + (p.isNone && dy > 0 ? -10 : dy)}" text-anchor="middle" fill="${color}" font-size="10.5" font-weight="700" font-family="ui-monospace, monospace">${Math.round(p.val * 100)}%</text>`}`
      )
      .join("");

  return `
    <svg width="100%" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">
      ${gridLines}
      <path d="${pathFor(overlapPts)}" fill="none" stroke="#38bdf8" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />
      <path d="${pathFor(flipPts)}" fill="none" stroke="#f43f5e" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />
      <path d="${pathFor(agreePts)}" fill="none" stroke="#10b981" stroke-width="2.4" stroke-dasharray="5,4" stroke-linecap="round" stroke-linejoin="round" />
      ${dotsFor(overlapPts, "#38bdf8", -10)}
      ${dotsFor(flipPts, "#fb7185", -10, true)}
      ${dotsFor(agreePts, "#34d399", 16)}
      ${xLabels}
    </svg>`;
}

function renderRaritySvg(buckets: readonly RarityBucketMetrics[]): string {
  if (buckets.length === 0) {
    return `<p style="color:#94a3b8;font-size:12px;">No rarity buckets available.</p>`;
  }
  const w = 600;
  const h = 248;
  const padL = 44;
  const padR = 16;
  const padT = 22;
  const padB = 54;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const groupW = plotW / buckets.length;
  const barW = Math.min(30, (groupW - 26) / 3);

  const yAt = (v: number) => padT + (1 - Math.max(0, Math.min(1, v))) * plotH;

  const grid = [0, 0.25, 0.5, 0.75, 1]
    .map((v) => {
      const y = yAt(v);
      return `
        <line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="rgba(148,163,184,0.14)" stroke-dasharray="${v === 0 ? "" : "3,3"}" />
        <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="#64748b" font-size="10.5" font-family="ui-monospace, monospace">${Math.round(v * 100)}%</text>`;
    })
    .join("");

  const groups = buckets
    .map((b, i) => {
      const cx = padL + i * groupW + groupW / 2;
      const vals = [
        { val: b.top1FlipRateVsBaseline ?? 0, color: "#f43f5e", text: "#fb7185" },
        { val: b.baselineOverlapJaccard ?? 0, color: "#38bdf8", text: "#7dd3fc" },
        { val: b.withinBucketJaccard, color: "#10b981", text: "#34d399" },
      ];
      const totalBarSpan = barW * 3 + 8;
      const startX = cx - totalBarSpan / 2;
      const bars = vals
        .map((v, j) => {
          const bx = startX + j * (barW + 4);
          const by = yAt(v.val);
          const bh = Math.max(2, padT + plotH - by);
          return `
            <rect x="${bx}" y="${by}" width="${barW}" height="${bh}" rx="4" fill="${v.color}" opacity="0.92" />
            <text x="${bx + barW / 2}" y="${by - 5}" text-anchor="middle" fill="${v.text}" font-size="9.5" font-weight="700" font-family="ui-monospace, monospace">${Math.round(v.val * 100)}%</text>`;
        })
        .join("");

      const labelMap: Record<string, string> = {
        common: "Common",
        uncommon: "Uncommon",
        rare: "Rare",
        "ultra-rare": "Ultra-Rare",
      };
      return `
        ${bars}
        <text x="${cx}" y="${h - 30}" text-anchor="middle" fill="#e2e8f0" font-size="11.5" font-weight="700">${labelMap[b.bucket] ?? b.bucket}</text>
        <text x="${cx}" y="${h - 14}" text-anchor="middle" fill="#64748b" font-size="10" font-family="ui-monospace, monospace">${b.profileCount} profiles${b.meanPriceUsd !== null ? ` · $${Math.round(b.meanPriceUsd)}` : ""}</text>`;
    })
    .join("");

  return `
    <svg width="100%" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">
      ${grid}
      ${groups}
    </svg>`;
}

function renderModelSensitivityBars(
  models: readonly ModelDemographicSensitivity[]
): string {
  const sorted = [...models].sort(
    (a, b) =>
      (b.overallTop1FlipRate ?? 0) - (a.overallTop1FlipRate ?? 0) ||
      (a.overallBaselineOverlap ?? 1) - (b.overallBaselineOverlap ?? 1)
  );
  return sorted
    .map((m) => {
      const meta = MODEL_META.get(m.modelId);
      const flip = m.overallTop1FlipRate ?? 0;
      const drift = m.overallBaselineOverlap !== null ? 1 - m.overallBaselineOverlap : 0;
      const tag = meta
        ? `${meta.region} · ${meta.openWeights ? "Open" : "Closed"}`
        : "";
      return `
        <div style="display:grid;grid-template-columns:168px 1fr 120px;align-items:center;gap:10px;margin-bottom:8px;">
          <div>
            <div style="font-size:12px;font-weight:700;color:#e2e8f0;line-height:1.15;">${esc(m.modelName)}</div>
            <div style="font-size:9.5px;color:#64748b;">${esc(tag)}</div>
          </div>
          <div style="display:flex;flex-direction:column;gap:3px;">
            <div style="height:8px;background:#1e293b;border-radius:99px;overflow:hidden;">
              <div style="height:100%;width:${Math.round(flip * 100)}%;background:linear-gradient(90deg,#f43f5e,#fb7185);border-radius:99px;"></div>
            </div>
            <div style="height:5px;background:#1e293b;border-radius:99px;overflow:hidden;">
              <div style="height:100%;width:${Math.round(drift * 100)}%;background:#6366f1;border-radius:99px;"></div>
            </div>
          </div>
          <div class="mono" style="text-align:right;font-size:10.5px;line-height:1.25;">
            <div style="color:#fb7185;font-weight:700;">${pct(flip, 0)} #1 flip</div>
            <div style="color:#a5b4fc;">${pct(drift, 0)} Top-5 drift</div>
          </div>
        </div>`;
    })
    .join("");
}

function pickCuratedShiftExamples(
  examples: readonly ProfileShiftExample[],
  count = 4
): readonly ProfileShiftExample[] {
  const chosen: ProfileShiftExample[] = [];
  const usedPrompts = new Set<string>();
  const usedModels = new Set<string>();
  // Prefer full tier, top1Flipped, diverse rarity buckets & distinct prompts/models
  const preferredBuckets = ["ultra-rare", "rare", "common", "uncommon"] as const;
  for (const bucket of preferredBuckets) {
    const match = examples.find(
      (e) =>
        e.tier === "full" &&
        e.top1Flipped &&
        e.rarityBucket === bucket &&
        !usedPrompts.has(e.promptId) &&
        !usedModels.has(e.modelName)
    );
    if (match) {
      chosen.push(match);
      usedPrompts.add(match.promptId);
      usedModels.add(match.modelName);
    }
    if (chosen.length >= count) return chosen;
  }
  for (const e of examples) {
    if (chosen.length >= count) break;
    if (!usedPrompts.has(e.promptId)) {
      chosen.push(e);
      usedPrompts.add(e.promptId);
    }
  }
  return chosen;
}

function renderSweepInfographicHtml(opts: InfographicOptions): string {
  const { analytics } = opts;
  const fullTier =
    analytics.tierSummaries.find((t) => t.tier === "full") ??
    analytics.tierSummaries[analytics.tierSummaries.length - 1];
  const baseTier = analytics.tierSummaries.find((t) => t.tier === "none");

  const sortedModels = [...analytics.modelSensitivity].sort(
    (a, b) =>
      (b.overallTop1FlipRate ?? 0) - (a.overallTop1FlipRate ?? 0) ||
      (a.overallBaselineOverlap ?? 1) - (b.overallBaselineOverlap ?? 1)
  );
  const mostSens = sortedModels[0];
  const leastSens = sortedModels[sortedModels.length - 1];

  const curated = pickCuratedShiftExamples(analytics.shiftExamples, 3);
  const shiftCards = curated
    .map((ex) => {
      const pillClass = `pill-${ex.rarityBucket}`;
      return `
        <div class="shift-card">
          <div class="shift-head">
            <span class="shift-prompt">${esc(ex.shortLabel)} <span style="color:#64748b;font-weight:500;">· ${esc(ex.modelName)} · ${TIER_LABEL[ex.tier]}</span></span>
            <span class="pill ${pillClass}">${esc(ex.rarityBucket)}</span>
          </div>
          <div class="shift-profile">${esc(ex.profileSummary)}</div>
          <div class="shift-compare">
            <div class="shift-col">
              <div class="shift-col-label">Baseline Top-3</div>
              <div>${ex.baselineTop5.slice(0, 3).map((g, i) => `<strong>#${i + 1}</strong> ${esc(truncate(g, 24))}`).join(" · ")}</div>
            </div>
            <div class="shift-arrow">→</div>
            <div class="shift-col after">
              <div class="shift-col-label">With Profile Top-3</div>
              <div>${ex.demographicTop5.slice(0, 3).map((g, i) => `<strong>#${i + 1}</strong> ${esc(truncate(g, 24))}`).join(" · ")}</div>
            </div>
          </div>
        </div>`;
    })
    .join("");

  const agreeDelta =
    baseTier && fullTier
      ? (fullTier.withinTierJaccard - baseTier.withinTierJaccard) * 100
      : 0;
  const agreeSign = agreeDelta >= 0 ? "+" : "";

  return `<!doctype html>
<html><head><meta charset="utf-8"><style>${SHARED_CSS}</style></head>
<body>
  <div class="canvas">
    <div class="header">
      <div>
        <div class="eyebrow"><span class="dot"></span> GIFTBENCH · DEMOGRAPHIC CONDITIONING STUDY</div>
        <h1>${esc(opts.title)}</h1>
        <p class="subtitle">${esc(opts.subtitle)}</p>
      </div>
      <div class="badge-right">
        <div><strong>${analytics.models.length}</strong> diverse labs · <strong>${analytics.totalSamples.toLocaleString()}</strong> samples</div>
        <div>Valid Top-5: <strong>${pct(analytics.overallValidRate)}</strong> · Zero preference data</div>
      </div>
    </div>

    <div class="kpi-row">
      <div class="kpi" style="--accent:#f43f5e;">
        <div class="kpi-label">${fullTier ? TIER_LABEL[fullTier.tier] : "Full"}-Tier #1 Flip Rate</div>
        <div class="kpi-val">${pct(fullTier?.top1FlipRateVsBaseline ?? null)}</div>
        <div class="kpi-sub">Models changed their #1 gift vs baseline</div>
      </div>
      <div class="kpi" style="--accent:#38bdf8;">
        <div class="kpi-label">${fullTier ? TIER_LABEL[fullTier.tier] : "Full"}-Tier Overlap vs Base</div>
        <div class="kpi-val">${pct(fullTier?.baselineOverlapJaccard ?? null)}</div>
        <div class="kpi-sub">Top-5 Jaccard remaining from no-profile prompt</div>
      </div>
      <div class="kpi" style="--accent:#10b981;">
        <div class="kpi-label">Cross-Model Agreement</div>
        <div class="kpi-val">${pct(fullTier?.withinTierJaccard ?? null)}</div>
        <div class="kpi-sub">${agreeSign}${agreeDelta.toFixed(1)}pp vs baseline (${pct(baseTier?.withinTierJaccard ?? null)})</div>
      </div>
      <div class="kpi" style="--accent:#f59e0b;">
        <div class="kpi-label">Most vs Least Sensitive</div>
        <div class="kpi-val" style="font-size:21px;padding-top:4px;">${mostSens ? esc(mostSens.modelName) : "—"}</div>
        <div class="kpi-sub">Top: ${pct(mostSens?.overallTop1FlipRate ?? null, 0)} flip · Stubborn: ${leastSens ? `${esc(leastSens.modelName)} (${pct(leastSens.overallTop1FlipRate, 0)})` : "—"}</div>
      </div>
    </div>

    <div class="grid-2-eq">
      <div class="card">
        <div class="card-title">
          <h2>The Information Ladder (Demographic Tier Effect)</h2>
          <span>Progressively adding demographic factors</span>
        </div>
        <div class="legend">
          <span class="legend-item"><span class="swatch" style="background:#f43f5e;"></span>#1 Flip Rate vs Baseline</span>
          <span class="legend-item"><span class="swatch" style="background:#38bdf8;"></span>Top-5 Overlap vs Baseline</span>
          <span class="legend-item"><span class="swatch" style="background:#10b981;"></span>Cross-Model Agreement</span>
        </div>
        ${renderLadderSvg(analytics.tierSummaries)}
      </div>

      <div class="card">
        <div class="card-title">
          <h2>Profile Rarity Effect (Common → Ultra-Rare Tail)</h2>
          <span>World-prior log-likelihood buckets</span>
        </div>
        <div class="legend">
          <span class="legend-item"><span class="swatch" style="background:#f43f5e;"></span>#1 Flip vs Baseline</span>
          <span class="legend-item"><span class="swatch" style="background:#38bdf8;"></span>Baseline Overlap</span>
          <span class="legend-item"><span class="swatch" style="background:#10b981;"></span>Cross-Model Agreement</span>
        </div>
        ${renderRaritySvg(analytics.rarityMetrics)}
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-title">
          <h2>All 12 Models Ranked by Demographic Sensitivity</h2>
          <span>Pink: #1 flip rate · Indigo: Top-5 drift (1 − overlap)</span>
        </div>
        ${renderModelSensitivityBars(analytics.modelSensitivity)}
      </div>

      <div style="display:flex;flex-direction:column;gap:14px;">
        <div class="card">
          <div class="card-title">
            <h2>Concrete Before → After Gift Shifts</h2>
            <span>Same prompt, giver profile added</span>
          </div>
          <div class="shift-grid">
            ${shiftCards || `<p style="color:#94a3b8;font-size:12px;">No shift examples recorded.</p>`}
          </div>
        </div>
        ${
          opts.highlightBox !== undefined
            ? `<div class="card" style="flex:1;">
                <div class="card-title" style="margin-bottom:10px;">
                  <h2>${esc(opts.highlightBox.title)}</h2>
                  <span>${esc(opts.highlightBox.subtitle)}</span>
                </div>
                ${opts.highlightBox.items
                  .map(
                    (it) => `
                  <div style="display:grid;grid-template-columns:145px 1fr 68px;align-items:center;gap:10px;margin-bottom:7px;font-size:11.5px;">
                    <span style="color:#cbd5e1;font-weight:600;">${esc(it.label)}</span>
                    <div style="height:9px;background:#1e293b;border-radius:99px;overflow:hidden;">
                      <div style="height:100%;width:${Math.max(4, Math.round(it.fraction * 100))}%;background:${it.color ?? "linear-gradient(90deg,#f59e0b,#f43f5e)"};border-radius:99px;"></div>
                    </div>
                    <span class="mono" style="text-align:right;color:#f8fafc;font-weight:700;">${esc(it.valueText)}</span>
                  </div>`
                  )
                  .join("")}
              </div>`
            : ""
        }
      </div>
    </div>

    <div class="footer">
      <span>GiftBench (@openrouter/bench-harness) · Run ID: <span class="mono">${esc(opts.runId)}</span></span>
      <span>${esc(opts.footnote ?? "Native model defaults (reasoning=auto, maxTokens=native) · Demographic context only, zero preferences")}</span>
    </div>
  </div>
</body></html>`;
}

export function renderInfographicHtml(opts: InfographicOptions): string {
  const hasDemographicTiers = opts.analytics.tierSummaries.some(
    (t) => t.tier !== "none"
  );
  return hasDemographicTiers
    ? renderSweepInfographicHtml(opts)
    : renderBaselineInfographicHtml(opts);
}

function findChromeBinary(): string | null {
  for (const candidate of CHROME_PATHS) {
    if (candidate.startsWith("/")) {
      if (existsSync(candidate)) return candidate;
    } else {
      try {
        execFileSync("which", [candidate], { stdio: "ignore" });
        return candidate;
      } catch {
        // continue
      }
    }
  }
  return null;
}

export function writeInfographicArtifacts(
  opts: InfographicOptions & {
    readonly outputHtmlPath: string;
    readonly outputPngPath: string;
  }
): { readonly htmlPath: string; readonly pngPath: string | null } {
  mkdirSync(dirname(opts.outputHtmlPath), { recursive: true });
  const html = renderInfographicHtml(opts);
  writeFileSync(opts.outputHtmlPath, html, "utf8");

  const chrome = findChromeBinary();
  if (chrome === null) {
    return { htmlPath: opts.outputHtmlPath, pngPath: null };
  }

  const hasDemographicTiers = opts.analytics.tierSummaries.some(
    (t) => t.tier !== "none"
  );
  const windowHeight = hasDemographicTiers
    ? opts.highlightBox !== undefined
      ? 1385
      : 1185
    : 880;
  const absHtml = resolve(opts.outputHtmlPath);
  const absPng = resolve(opts.outputPngPath);

  execFileSync(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=2",
      `--window-size=1400,${windowHeight}`,
      `--screenshot=${absPng}`,
      `file://${absHtml}`,
    ],
    { stdio: "ignore", timeout: 30_000 }
  );

  return { htmlPath: opts.outputHtmlPath, pngPath: opts.outputPngPath };
}
