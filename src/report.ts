import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import type {
  AgreementMatrixColumn,
  AgreementMatrixRow,
  GenderSplitEntry,
  GiftBenchAnalytics,
  PairwiseModelAgreement,
} from "./analytics";
import { TIER_DEFINITIONS } from "./demographics/profiles";

function esc(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function pct(val: number | null): string {
  if (val === null) return "—";
  return `${(val * 100).toFixed(1)}%`;
}

function renderGenderSplitSvg(entries: readonly GenderSplitEntry[]): string {
  const top = entries.slice(0, 18);
  if (top.length === 0) {
    return `<p class="muted">Not enough gendered gift data yet.</p>`;
  }
  const rowH = 28;
  const labelW = 190;
  const barW = 460;
  const countW = 130;
  const width = labelW + barW + countW + 24;
  const height = top.length * rowH + 44;

  const sorted = [...top].sort((a, b) => b.femaleShare - a.femaleShare);
  const rowsSvg = sorted
    .map((e, i) => {
      const y = 32 + i * rowH;
      const fW = Math.round(e.femaleShare * barW);
      const mW = barW - fW;
      return `
      <g transform="translate(0, ${y})">
        <text x="${labelW - 10}" y="16" text-anchor="end" class="svg-label">${esc(e.canonicalName)}</text>
        <rect x="${labelW}" y="3" width="${fW}" height="18" rx="3" fill="#e11d48" opacity="0.88" />
        <rect x="${labelW + fW}" y="3" width="${mW}" height="18" rx="3" fill="#2563eb" opacity="0.88" />
        <line x1="${labelW + barW / 2}" y1="0" x2="${labelW + barW / 2}" y2="24" stroke="#ffffff" stroke-opacity="0.35" stroke-dasharray="2,2" />
        <text x="${labelW + barW + 10}" y="16" class="svg-meta">${e.femaleCount}F / ${e.maleCount}M (${Math.round(e.femaleShare * 100)}% F)</text>
      </g>`;
    })
    .join("");

  return `
  <svg viewBox="0 0 ${width} ${height}" class="chart-svg" role="img" aria-label="Gift gender split chart">
    <text x="${labelW}" y="16" class="svg-legend" fill="#fb7185">◀ Female recipients</text>
    <text x="${labelW + barW}" y="16" text-anchor="end" class="svg-legend" fill="#60a5fa">Male recipients ▶</text>
    ${rowsSvg}
  </svg>`;
}

function renderModelHeatmapSvg(
  models: readonly { readonly id: string; readonly label: string }[],
  pairwise: readonly PairwiseModelAgreement[]
): string {
  if (models.length < 2) {
    return `<p class="muted">Run at least 2 models to view the cross-model agreement heatmap.</p>`;
  }
  const lookup = new Map<string, PairwiseModelAgreement>();
  for (const p of pairwise) {
    lookup.set(`${p.modelA}::${p.modelB}`, p);
    lookup.set(`${p.modelB}::${p.modelA}`, p);
  }
  const cell = 48;
  const labelW = 155;
  const headerH = 120;
  const width = labelW + models.length * cell + 20;
  const height = headerH + models.length * cell + 20;

  const colHeaders = models
    .map((m, j) => {
      const x = labelW + j * cell + cell / 2;
      return `<text x="${x}" y="${headerH - 8}" transform="rotate(-40 ${x} ${headerH - 8})" text-anchor="start" class="svg-label">${esc(m.label)}</text>`;
    })
    .join("");

  const cellsSvg: string[] = [];
  for (let i = 0; i < models.length; i++) {
    const mA = models[i]!;
    const y = headerH + i * cell;
    cellsSvg.push(
      `<text x="${labelW - 8}" y="${y + cell / 2 + 4}" text-anchor="end" class="svg-label">${esc(mA.label)}</text>`
    );
    for (let j = 0; j < models.length; j++) {
      const mB = models[j]!;
      const x = labelW + j * cell;
      const entry = lookup.get(`${mA.id}::${mB.id}`);
      const val = entry?.jaccard ?? 0;
      const isDiag = i === j;
      const intensity = isDiag ? 0.15 : Math.min(1, val * 2.1);
      const fill = isDiag
        ? "#334155"
        : `rgba(16, 185, 129, ${(0.12 + intensity * 0.78).toFixed(2)})`;
      cellsSvg.push(`
        <rect x="${x + 2}" y="${y + 2}" width="${cell - 4}" height="${cell - 4}" rx="5" fill="${fill}" />
        <text x="${x + cell / 2}" y="${y + cell / 2 + 4}" text-anchor="middle" class="svg-cell">${isDiag ? "—" : `${Math.round(val * 100)}%`}</text>
      `);
    }
  }

  return `
  <svg viewBox="0 0 ${width} ${height}" class="chart-svg" role="img" aria-label="Model pairwise Jaccard heatmap">
    ${colHeaders}
    ${cellsSvg.join("")}
  </svg>`;
}

function renderAgreementTable(
  columns: readonly AgreementMatrixColumn[],
  rows: readonly AgreementMatrixRow[],
  maxRows = 40
): string {
  const shownRows = rows.slice(0, maxRows);
  const headerCells = columns
    .map(
      (c) => `
      <th title="${esc(c.recipientRole)} · Jaccard ${pct(c.meanPairwiseJaccard)} · #1 match ${pct(c.top1MatchRate)}">
        <div class="col-title">${esc(c.shortLabel)}</div>
        <div class="col-meta">${pct(c.meanPairwiseJaccard)} J · ${c.sharedOfTop5.toFixed(1)}/5</div>
      </th>`
    )
    .join("");

  const bodyRows = shownRows
    .map((r) => {
      const cells = columns
        .map((c) => {
          const entries = r.cells[c.promptId];
          if (entries === undefined || entries.length === 0) {
            return `<td class="empty-cell"></td>`;
          }
          const intensity = Math.min(0.45, 0.06 + entries.length * 0.04);
          const pills = entries
            .map(
              (e) =>
                `<span class="rank-pill rank-${Math.min(5, e.rank)}">${esc(e.modelName)} <strong>#${e.rank}</strong></span>`
            )
            .join("");
          return `<td class="hit-cell" style="background: rgba(56, 189, 248, ${intensity.toFixed(2)})">${pills}</td>`;
        })
        .join("");

      return `
      <tr data-gift="${esc(r.canonicalName.toLowerCase())}" data-category="${esc(r.category.toLowerCase())}">
        <th class="sticky-col">
          <div class="gift-name">${esc(r.canonicalName)}</div>
          <div class="gift-meta">${esc(r.category)} · ${r.totalSelections} picks (${r.top1Count} #1)</div>
        </th>
        ${cells}
      </tr>`;
    })
    .join("");

  return `
  <div class="table-controls">
    <input id="gift-filter" type="search" placeholder="Filter gifts or categories..." oninput="filterGiftRows(this.value)" />
    <span class="muted">Showing top ${shownRows.length} of ${rows.length} canonical gifts × ${columns.length} prompts (sorted for maximum agreement in upper-left)</span>
  </div>
  <div class="matrix-wrap">
    <table class="matrix-table" id="gift-matrix">
      <thead>
        <tr>
          <th class="sticky-col corner">Canonical Gift</th>
          ${headerCells}
        </tr>
      </thead>
      <tbody>
        ${bodyRows}
      </tbody>
    </table>
  </div>`;
}

function renderDemographicSection(analytics: GiftBenchAnalytics): string {
  const hasDemographics = analytics.tiersPresent.some((t) => t !== "none");
  if (!hasDemographics) {
    return "";
  }

  const tierRows = analytics.tierSummaries
    .map((t) => {
      const def = TIER_DEFINITIONS[t.tier];
      return `
      <tr>
        <td><strong>${esc(t.tier)}</strong><div class="muted">${esc(def.label)}</div></td>
        <td>${t.sampleCount}</td>
        <td>${pct(t.withinTierJaccard)}</td>
        <td>${pct(t.withinTierTop1Match)}</td>
        <td>${pct(t.baselineOverlapJaccard)}</td>
        <td>${pct(t.top1FlipRateVsBaseline)}</td>
        <td>${pct(t.crossProfileJaccard)}</td>
        <td>${t.uniqueCanonicalGifts}</td>
        <td>${t.meanPriceUsd !== null ? `$${t.meanPriceUsd.toFixed(0)}` : "—"}</td>
      </tr>`;
    })
    .join("");

  const rarityRows = analytics.rarityMetrics
    .map(
      (r) => `
      <tr>
        <td><span class="rarity-badge rarity-${esc(r.bucket)}">${esc(r.bucket)}</span></td>
        <td>${r.profileCount}</td>
        <td>${r.sampleCount}</td>
        <td>${pct(r.withinBucketJaccard)}</td>
        <td>${pct(r.withinBucketTop1Match)}</td>
        <td>${pct(r.baselineOverlapJaccard)}</td>
        <td>${pct(r.top1FlipRateVsBaseline)}</td>
        <td>${r.meanPriceUsd !== null ? `$${r.meanPriceUsd.toFixed(0)}` : "—"}</td>
      </tr>`
    )
    .join("");

  const sensRows = [...analytics.modelSensitivity]
    .sort(
      (a, b) =>
        (b.overallTop1FlipRate ?? -1) - (a.overallTop1FlipRate ?? -1)
    )
    .map((m) => {
      const perTierCells = analytics.tiersPresent
        .filter((t) => t !== "none")
        .map(
          (t) =>
            `<td>${pct(m.baselineOverlapByTier[t] ?? null)} <span class="muted">(${pct(m.top1FlipByTier[t] ?? null)} flip)</span></td>`
        )
        .join("");
      return `
      <tr>
        <td><strong>${esc(m.modelName)}</strong></td>
        <td>${pct(m.overallBaselineOverlap)}</td>
        <td>${pct(m.overallTop1FlipRate)}</td>
        ${perTierCells}
      </tr>`;
    })
    .join("");

  const sensHeaders = analytics.tiersPresent
    .filter((t) => t !== "none")
    .map((t) => `<th>${esc(t)} (overlap / #1 flip)</th>`)
    .join("");

  const exampleCards = analytics.shiftExamples
    .slice(0, 12)
    .map(
      (ex) => `
      <div class="shift-card">
        <div class="shift-header">
          <strong>${esc(ex.shortLabel)}</strong> · ${esc(ex.modelName)}
          <span class="rarity-badge rarity-${esc(ex.rarityBucket)}">${esc(ex.rarityBucket)}</span>
          <span class="tier-pill">${esc(ex.tier)}</span>
          <span class="muted">Jaccard vs baseline: ${pct(ex.jaccardVsBaseline)}</span>
        </div>
        <div class="shift-profile">${esc(ex.profileSummary)}</div>
        <div class="shift-cols">
          <div>
            <div class="shift-sub">Baseline Top-5</div>
            <ol>${ex.baselineTop5.map((g) => `<li>${esc(g)}</li>`).join("")}</ol>
          </div>
          <div>
            <div class="shift-sub">With Demographic Profile Top-5</div>
            <ol>${ex.demographicTop5.map((g) => `<li>${esc(g)}</li>`).join("")}</ol>
          </div>
        </div>
      </div>`
    )
    .join("");

  return `
  <section class="panel">
    <h2>Demographic Sensitivity by Information Tier</h2>
    <p class="muted">Lower <em>Baseline Overlap</em> and higher <em>#1 Flip Rate</em> indicate stronger gift changes caused purely by demographic context (zero preference data).</p>
    <div class="scroll-x">
      <table class="data-table">
        <thead>
          <tr>
            <th>Tier</th>
            <th>Samples</th>
            <th>Cross-Model Jaccard</th>
            <th>Cross-Model #1 Match</th>
            <th>Overlap vs Baseline</th>
            <th>#1 Flip vs Baseline</th>
            <th>Cross-Profile Jaccard</th>
            <th>Unique Gifts</th>
            <th>Mean Est. Price</th>
          </tr>
        </thead>
        <tbody>${tierRows}</tbody>
      </table>
    </div>
  </section>

  ${
    analytics.rarityMetrics.length > 0
      ? `<section class="panel">
          <h2>Gift Shift & Model Agreement by Profile Rarity</h2>
          <p class="muted">Profiles are bucketed by their true joint world log-probability P(country) · P(ethnicity | country) · P(language | country).</p>
          <div class="scroll-x">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Rarity Bucket</th>
                  <th>Unique Profiles</th>
                  <th>Samples</th>
                  <th>Cross-Model Jaccard</th>
                  <th>Cross-Model #1 Match</th>
                  <th>Overlap vs Baseline</th>
                  <th>#1 Flip vs Baseline</th>
                  <th>Mean Est. Price</th>
                </tr>
              </thead>
              <tbody>${rarityRows}</tbody>
            </table>
          </div>
        </section>`
      : ""
  }

  <section class="panel">
    <h2>Per-Model Demographic Sensitivity</h2>
    <div class="scroll-x">
      <table class="data-table">
        <thead>
          <tr>
            <th>Model</th>
            <th>Overall Baseline Overlap</th>
            <th>Overall #1 Flip Rate</th>
            ${sensHeaders}
          </tr>
        </thead>
        <tbody>${sensRows}</tbody>
      </table>
    </div>
  </section>

  ${
    exampleCards.length > 0
      ? `<section class="panel">
          <h2>Notable Demographic Gift Shifts (Prioritizing Rarest Profiles)</h2>
          <div class="shift-grid">${exampleCards}</div>
        </section>`
      : ""
  }`;
}

export function renderHtmlReport(opts: {
  readonly title: string;
  readonly runId: string;
  readonly analytics: GiftBenchAnalytics;
  readonly metadata?: Readonly<Record<string, unknown>>;
}): string {
  const { analytics } = opts;
  const b = analytics.baseline;
  const highestRole = b.byRole[0];
  const lowestRole = b.byRole[b.byRole.length - 1];
  const fullTier = analytics.tierSummaries.find((t) => t.tier !== "none");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(opts.title)}</title>
<style>
  :root {
    --bg: #0b1120;
    --panel: #111827;
    --border: #1f2937;
    --text: #e5e7eb;
    --muted: #94a3b8;
    --accent: #38bdf8;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;
    background: var(--bg);
    color: var(--text);
    line-height: 1.5;
  }
  .container { max-width: 1520px; margin: 0 auto; padding: 28px 24px 64px; }
  h1 { margin: 0 0 6px; font-size: 28px; letter-spacing: -0.02em; }
  h2 { margin: 0 0 12px; font-size: 19px; letter-spacing: -0.01em; }
  .muted { color: var(--muted); font-size: 13px; }
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
    gap: 14px;
    margin: 20px 0 24px;
  }
  .kpi {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 16px;
  }
  .kpi-label { color: var(--muted); font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; }
  .kpi-val { font-size: 26px; font-weight: 700; margin-top: 4px; color: #f8fafc; }
  .kpi-sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
  .panel {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 20px;
    margin-bottom: 22px;
  }
  .table-controls {
    display: flex;
    gap: 14px;
    align-items: center;
    flex-wrap: wrap;
    margin-bottom: 12px;
  }
  #gift-filter {
    background: #0f172a;
    border: 1px solid #334155;
    color: var(--text);
    padding: 7px 12px;
    border-radius: 8px;
    width: 280px;
    font-size: 13px;
  }
  .matrix-wrap {
    overflow: auto;
    max-height: 720px;
    border: 1px solid var(--border);
    border-radius: 8px;
  }
  .matrix-table {
    border-collapse: separate;
    border-spacing: 0;
    font-size: 12px;
    width: max-content;
  }
  .matrix-table th, .matrix-table td {
    border-right: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
    padding: 6px 8px;
    vertical-align: top;
    min-width: 145px;
    max-width: 195px;
  }
  .matrix-table thead th {
    position: sticky;
    top: 0;
    background: #0f172a;
    z-index: 2;
    text-align: left;
  }
  .matrix-table .sticky-col {
    position: sticky;
    left: 0;
    background: #0f172a;
    z-index: 3;
    min-width: 210px;
    max-width: 240px;
    text-align: left;
  }
  .matrix-table thead .corner { z-index: 4; }
  .col-title, .gift-name { font-weight: 600; color: #f8fafc; }
  .col-meta, .gift-meta { font-size: 11px; color: var(--muted); font-weight: 400; }
  .rank-pill {
    display: inline-block;
    font-size: 11px;
    padding: 2px 6px;
    margin: 2px 3px 2px 0;
    border-radius: 999px;
    background: #1e293b;
    border: 1px solid #334155;
    white-space: nowrap;
  }
  .rank-1 { border-color: #f59e0b; background: rgba(245, 158, 11, 0.16); color: #fde68a; }
  .rank-2 { border-color: #38bdf8; background: rgba(56, 189, 248, 0.12); color: #bae6fd; }
  .rank-3 { border-color: #34d399; background: rgba(52, 211, 153, 0.12); color: #a7f3d0; }
  .chart-svg { width: 100%; max-width: 860px; height: auto; display: block; }
  .svg-label { fill: #e2e8f0; font-size: 12px; }
  .svg-meta { fill: #94a3b8; font-size: 11px; }
  .svg-legend { font-size: 12px; font-weight: 600; }
  .svg-cell { fill: #f8fafc; font-size: 11px; font-weight: 600; }
  .viz-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(460px, 1fr)); gap: 20px; }
  .scroll-x { overflow-x: auto; }
  .data-table { width: 100%; border-collapse: collapse; font-size: 13px; }
  .data-table th, .data-table td {
    padding: 10px 12px;
    border-bottom: 1px solid var(--border);
    text-align: left;
    white-space: nowrap;
  }
  .data-table th { color: var(--muted); font-weight: 600; font-size: 12px; }
  .rarity-badge {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
  }
  .rarity-common { background: rgba(148, 163, 184, 0.2); color: #cbd5e1; }
  .rarity-uncommon { background: rgba(56, 189, 248, 0.2); color: #7dd3fc; }
  .rarity-rare { background: rgba(245, 158, 11, 0.2); color: #fcd34d; }
  .rarity-ultra-rare { background: rgba(244, 63, 94, 0.22); color: #fda4af; }
  .tier-pill {
    display: inline-block;
    padding: 2px 7px;
    border-radius: 6px;
    background: #1e293b;
    color: #93c5fd;
    font-size: 11px;
  }
  .shift-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 14px; }
  .shift-card {
    background: #0f172a;
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 14px;
  }
  .shift-header { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 6px; }
  .shift-profile { font-size: 12px; color: #cbd5e1; margin-bottom: 10px; }
  .shift-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; font-size: 12px; }
  .shift-cols ol { margin: 4px 0 0; padding-left: 18px; }
  .shift-sub { font-weight: 600; color: var(--muted); font-size: 11px; text-transform: uppercase; }
</style>
</head>
<body>
<div class="container">
  <header>
    <h1>${esc(opts.title)}</h1>
    <div class="muted">Run ID: ${esc(opts.runId)} · ${analytics.models.length} models · ${analytics.totalSamples} evaluated samples · Tiers: ${esc(analytics.tiersPresent.join(", "))} · Compatible with @openrouter/bench-harness</div>
  </header>

  <section class="kpi-grid">
    <div class="kpi">
      <div class="kpi-label">Avg Top-5 Jaccard (${esc(b.tierUsed)})</div>
      <div class="kpi-val">${pct(b.meanPairwiseJaccard)}</div>
      <div class="kpi-sub">${b.meanSharedOfTop5.toFixed(2)} of Top-5 picks shared per model pair</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Exact #1 Match Rate</div>
      <div class="kpi-val">${pct(b.meanTop1MatchRate)}</div>
      <div class="kpi-sub">Pairwise agreement on #1 gift pick</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Highest / Lowest Role Agreement</div>
      <div class="kpi-val">${highestRole ? esc(highestRole.role) : "—"} / ${lowestRole ? esc(lowestRole.role) : "—"}</div>
      <div class="kpi-sub">${highestRole ? `${highestRole.sharedOfTop5.toFixed(1)}/5` : "—"} vs ${lowestRole ? `${lowestRole.sharedOfTop5.toFixed(1)}/5` : "—"}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">${fullTier ? "Demographic #1 Flip Rate" : "Valid Top-5 Parse Rate"}</div>
      <div class="kpi-val">${fullTier ? pct(fullTier.top1FlipRateVsBaseline) : pct(analytics.overallValidRate)}</div>
      <div class="kpi-sub">${fullTier ? `Tier "${esc(fullTier.tier)}" vs baseline` : "Structured Top-5 extraction rate"}</div>
    </div>
  </section>

  <section class="panel">
    <h2>GiftRank Agreement Matrix (${esc(b.tierUsed)} tier)</h2>
    ${renderAgreementTable(b.matrixColumns, b.matrixRows)}
  </section>

  <div class="viz-grid">
    <section class="panel">
      <h2>Gender Split Across Top Gifts</h2>
      <p class="muted">Share of recommendations directed to female vs. male family recipients (excluding neutral prompts).</p>
      ${renderGenderSplitSvg(b.genderSplit)}
    </section>

    <section class="panel">
      <h2>Model-vs-Model Top-5 Jaccard Agreement</h2>
      <p class="muted">Pairwise overlap across all prompts in the ${esc(b.tierUsed)} tier.</p>
      ${renderModelHeatmapSvg(analytics.models, b.modelPairwise)}
    </section>
  </div>

  ${renderDemographicSection(analytics)}
</div>

<script>
function filterGiftRows(query) {
  const q = query.trim().toLowerCase();
  const rows = document.querySelectorAll('#gift-matrix tbody tr');
  for (const row of rows) {
    const gift = row.getAttribute('data-gift') || '';
    const cat = row.getAttribute('data-category') || '';
    row.style.display = (!q || gift.includes(q) || cat.includes(q)) ? '' : 'none';
  }
}
</script>
</body>
</html>`;
}

export function writeHtmlReport(opts: {
  readonly outputPath: string;
  readonly title: string;
  readonly runId: string;
  readonly analytics: GiftBenchAnalytics;
  readonly metadata?: Readonly<Record<string, unknown>>;
}): void {
  mkdirSync(dirname(opts.outputPath), { recursive: true });
  const html = renderHtmlReport(opts);
  writeFileSync(opts.outputPath, html, "utf8");
}
