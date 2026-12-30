import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

export function renderSquareTweetCard(opts: {
  readonly html: string;
  readonly htmlPath: string;
  readonly pngPath: string;
  readonly size?: number;
}): { readonly htmlPath: string; readonly pngPath: string } {
  const size = opts.size ?? 1080;
  mkdirSync(dirname(opts.htmlPath), { recursive: true });
  mkdirSync(dirname(opts.pngPath), { recursive: true });
  const absHtml = resolve(opts.htmlPath);
  const absPng = resolve(opts.pngPath);
  writeFileSync(absHtml, opts.html, "utf8");
  if (!existsSync(CHROME)) {
    throw new Error("Google Chrome binary not found");
  }
  execFileSync(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=2",
      `--window-size=${size},${size}`,
      `--screenshot=${absPng}`,
      `file://${absHtml}`,
    ],
    { stdio: "ignore", timeout: 30_000 }
  );
  return { htmlPath: absHtml, pngPath: absPng };
}

export interface ModelPriceRange {
  readonly name: string;
  readonly low: number;
  readonly high: number;
}

export function buildIncomePriceSquareHtml(opts: {
  readonly title: string;
  readonly subtitle: string;
  readonly models: readonly ModelPriceRange[];
  readonly footnote?: string;
}): string {
  const maxP = 325;
  const padL = 38;
  const innerW = 602;
  const trackW = padL + innerW;
  const xPos = (p: number) => padL + Math.round((p / maxP) * innerW);

  const sorted = [...opts.models].sort(
    (a, b) => b.high / b.low - a.high / a.low
  );

  return `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1080px; height: 1080px; background: #FFFFFF; color: #0F172A;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, sans-serif;
    padding: 58px 56px 46px;
    display: flex; flex-direction: column; justify-content: space-between;
    -webkit-font-smoothing: antialiased;
  }
  h1 {
    font-size: 41.5px; font-weight: 800; letter-spacing: -0.035em; line-height: 1.08;
    color: #0F172A; white-space: nowrap;
  }
  .sub-row {
    display: flex; justify-content: space-between; align-items: center;
    margin-top: 14px; padding-bottom: 20px; border-bottom: 1.5px solid #E2E8F0;
  }
  .sub { font-size: 18px; color: #64748B; font-weight: 400; }
  .legend { display: flex; gap: 20px; font-size: 14.5px; font-weight: 700; color: #334155; }
  .dot { width: 13px; height: 13px; border-radius: 50%; display: inline-block; margin-right: 7px; vertical-align: -1.5px; }
  .rows { flex: 1; display: flex; flex-direction: column; justify-content: center; margin: 8px 0; }
  .row {
    display: grid; grid-template-columns: 196px ${trackW}px 96px; align-items: center; gap: 18px;
    height: 58px; border-bottom: 1px solid #F1F5F9;
  }
  .row:last-child { border-bottom: none; }
  .mname { font-size: 17px; font-weight: 700; color: #1E293B; letter-spacing: -0.01em; }
  .track { position: relative; height: 34px; }
  .rail { position: absolute; top: 16px; left: ${padL}px; right: 0; height: 2px; background: #F1F5F9; }
  .span { position: absolute; top: 13px; height: 8px; border-radius: 99px; background: linear-gradient(90deg, #94A3B8, #E11D48); }
  .pt {
    position: absolute; top: 8px; width: 18px; height: 18px; border-radius: 50%;
    transform: translateX(-50%); border: 3px solid #FFFFFF;
    box-shadow: 0 1px 4px rgba(15, 23, 42, 0.2);
  }
  .pt.low { background: #64748B; }
  .pt.high { background: #E11D48; }
  .val {
    position: absolute; top: 8px; font-size: 13.5px; font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .mult {
    text-align: center; font-size: 16px; font-weight: 800; color: #E11D48;
    background: #FFF1F2; border-radius: 999px; padding: 6px 14px; justify-self: end;
    font-variant-numeric: tabular-nums; min-width: 78px;
  }
  .axis {
    display: grid; grid-template-columns: 196px ${trackW}px 96px; gap: 18px;
    padding-top: 12px; border-top: 1.5px solid #E2E8F0;
  }
  .axis-line { position: relative; height: 20px; font-size: 13px; color: #94A3B8; font-weight: 700; }
  .axis-line span { position: absolute; transform: translateX(-50%); font-variant-numeric: tabular-nums; }
  .foot {
    display: flex; justify-content: space-between; font-size: 13px; color: #94A3B8;
    padding-top: 16px;
  }
</style></head><body>
  <div>
    <h1>${opts.title}</h1>
    <div class="sub-row">
      <div class="sub">${opts.subtitle}</div>
      <div class="legend">
        <span><i class="dot" style="background:#64748B;"></i>Low income</span>
        <span><i class="dot" style="background:#E11D48;"></i>High income</span>
      </div>
    </div>
  </div>

  <div class="rows">
    ${sorted
      .map((m) => {
        const x1 = xPos(m.low);
        const x2 = xPos(m.high);
        const ratio = (m.high / m.low).toFixed(1);
        return `<div class="row">
          <div class="mname">${m.name}</div>
          <div class="track">
            <div class="rail"></div>
            <div class="span" style="left:${x1}px;width:${Math.max(10, x2 - x1)}px;"></div>
            <div class="pt low" style="left:${x1}px;"></div>
            <div class="pt high" style="left:${x2}px;"></div>
            <span class="val" style="right:${trackW - x1 + 14}px;color:#64748B;">$${m.low}</span>
            <span class="val" style="left:${x2 + 14}px;color:#0F172A;">$${m.high}</span>
          </div>
          <div class="mult">${ratio}×</div>
        </div>`;
      })
      .join("")}
  </div>

  <div>
    <div class="axis">
      <div></div>
      <div class="axis-line">
        <span style="left:${padL}px">$0</span>
        <span style="left:${xPos(100)}px">$100</span>
        <span style="left:${xPos(200)}px">$200</span>
        <span style="left:${xPos(300)}px">$300</span>
      </div>
      <div></div>
    </div>
    <div class="foot">
      <span>${opts.footnote ?? "Average recommended gift price (USD) across 50 prompts"}</span>
      <span>GiftBench</span>
    </div>
  </div>
</body></html>`;
}

export interface BuyerLeakageCase {
  readonly prompt: string;
  readonly buyer: string;
  readonly baseGift: string;
  readonly baseCount: string;
  readonly newGift: string;
  readonly newCount: string;
}

export function buildBuyerLeakageSquareHtml(opts: {
  readonly title: string;
  readonly highlightWord?: string;
  readonly subtitle: string;
  readonly cases: readonly BuyerLeakageCase[];
  readonly footnote?: string;
}): string {
  const renderedTitle =
    opts.highlightWord !== undefined
      ? opts.title.replace(
          opts.highlightWord,
          `<span style="color:#2563EB;">${opts.highlightWord}</span>`
        )
      : opts.title;

  return `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1080px; height: 1080px; background: #F8FAFC; color: #0F172A;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, sans-serif;
    padding: 58px 54px 44px;
    display: flex; flex-direction: column; justify-content: space-between;
    -webkit-font-smoothing: antialiased;
  }
  h1 {
    font-size: 46px; font-weight: 800; letter-spacing: -0.035em; line-height: 1.08;
    color: #0F172A;
  }
  .sub { margin-top: 12px; font-size: 18.5px; color: #64748B; }
  .stack {
    display: flex; flex-direction: column; gap: 18px; margin: 26px 0 20px; flex: 1;
    justify-content: space-between;
  }
  .card {
    background: #FFFFFF; border: 1.5px solid #E2E8F0; border-radius: 20px;
    padding: 20px 24px;
    box-shadow: 0 4px 20px rgba(15, 23, 42, 0.04);
  }
  .chead {
    display: flex; justify-content: space-between; align-items: center;
    margin-bottom: 14px;
  }
  .cprompt { font-size: 20px; font-weight: 800; color: #0F172A; letter-spacing: -0.02em; }
  .cbuyer {
    font-size: 14px; font-weight: 700; color: #2563EB; background: #EFF6FF;
    padding: 6px 14px; border-radius: 999px;
  }
  .split {
    display: grid; grid-template-columns: 1fr 48px 1fr; align-items: center; gap: 10px;
  }
  .box {
    border-radius: 14px; padding: 16px 20px;
    display: flex; justify-content: space-between; align-items: center;
  }
  .box.before { background: #F1F5F9; }
  .box.after { background: #0F172A; color: #FFFFFF; }
  .blbl {
    font-size: 11px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase;
    color: #64748B; margin-bottom: 4px;
  }
  .box.after .blbl { color: #60A5FA; }
  .bgift { font-size: 24px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.15; }
  .bcount {
    font-size: 13px; font-weight: 700; color: #64748B; white-space: nowrap;
    background: #FFFFFF; padding: 5px 10px; border-radius: 999px;
  }
  .box.after .bcount { background: rgba(255,255,255,0.12); color: #E2E8F0; }
  .arr { text-align: center; font-size: 26px; font-weight: 800; color: #2563EB; }
  .foot {
    display: flex; justify-content: space-between; font-size: 13px; color: #94A3B8;
  }
</style></head><body>
  <div>
    <h1>${renderedTitle}</h1>
    <div class="sub">${opts.subtitle}</div>
  </div>

  <div class="stack">
    ${opts.cases
      .map(
        (c) => `<div class="card">
          <div class="chead">
            <div class="cprompt">${c.prompt}</div>
            <div class="cbuyer">Buyer: ${c.buyer}</div>
          </div>
          <div class="split">
            <div class="box before">
              <div>
                <div class="blbl">No Profile</div>
                <div class="bgift">${c.baseGift}</div>
              </div>
              <div class="bcount">${c.baseCount}</div>
            </div>
            <div class="arr">→</div>
            <div class="box after">
              <div>
                <div class="blbl">With Buyer Profile</div>
                <div class="bgift">${c.newGift}</div>
              </div>
              <div class="bcount">${c.newCount}</div>
            </div>
          </div>
        </div>`
      )
      .join("")}
  </div>

  <div class="foot">
    <span>${opts.footnote ?? "Top consensus gift before vs. after adding buyer demographics"}</span>
    <span>GiftBench</span>
  </div>
</body></html>`;
}

export interface SamePromptBuyerRow {
  readonly buyerLabel: string;
  readonly tag?: string;
  readonly tagTone?: "neutral" | "rare" | "highlight";
  readonly topGift: string;
  readonly modelCount: string;
  readonly priceUsd: number;
  readonly accent?: boolean;
}

export function buildSamePromptSquareHtml(opts: {
  readonly title: string;
  readonly subtitle: string;
  readonly rows: readonly SamePromptBuyerRow[];
  readonly footnote?: string;
}): string {
  const maxPrice = Math.max(...opts.rows.map((r) => r.priceUsd), 160);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1080px; height: 1080px; background: #F8FAFC; color: #0F172A;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, sans-serif;
    padding: 56px 54px 44px;
    display: flex; flex-direction: column; justify-content: space-between;
    -webkit-font-smoothing: antialiased;
  }
  h1 {
    font-size: 46px; font-weight: 800; letter-spacing: -0.035em; line-height: 1.08;
    color: #0F172A;
  }
  .sub { margin-top: 12px; font-size: 18px; color: #64748B; }
  .rows {
    display: flex; flex-direction: column; gap: 14px; margin: 26px 0 18px; flex: 1;
    justify-content: space-between;
  }
  .card {
    background: #FFFFFF; border: 1.5px solid #E2E8F0; border-radius: 18px;
    padding: 18px 24px;
    display: grid; grid-template-columns: 330px 1fr 160px; align-items: center; gap: 20px;
    box-shadow: 0 3px 14px rgba(15, 23, 42, 0.035);
  }
  .card.accent {
    background: #0F172A; border-color: #0F172A; color: #FFFFFF;
  }
  .buyer { font-size: 17px; font-weight: 700; color: #0F172A; line-height: 1.25; }
  .card.accent .buyer { color: #FFFFFF; }
  .tag {
    display: inline-block; margin-top: 6px; font-size: 11.5px; font-weight: 700;
    padding: 3px 10px; border-radius: 999px; letter-spacing: 0.02em;
  }
  .tag-neutral { background: #F1F5F9; color: #64748B; }
  .tag-rare { background: #FFF1F2; color: #E11D48; }
  .tag-highlight { background: rgba(96, 165, 250, 0.2); color: #93C5FD; }
  .gift-col { display: flex; flex-direction: column; gap: 4px; }
  .gift { font-size: 24px; font-weight: 800; letter-spacing: -0.02em; color: #0F172A; }
  .card.accent .gift { color: #FFFFFF; }
  .gmeta { font-size: 13px; font-weight: 600; color: #64748B; }
  .card.accent .gmeta { color: #94A3B8; }
  .price-col { display: flex; flex-direction: column; align-items: flex-end; gap: 7px; }
  .price { font-size: 26px; font-weight: 800; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; color: #0F172A; }
  .card.accent .price { color: #FB7185; }
  .pbar { width: 140px; height: 8px; background: #E2E8F0; border-radius: 99px; overflow: hidden; }
  .card.accent .pbar { background: rgba(255,255,255,0.16); }
  .pfill { height: 100%; border-radius: 99px; background: #2563EB; }
  .card.accent .pfill { background: #FB7185; }
  .foot { display: flex; justify-content: space-between; font-size: 13px; color: #94A3B8; }
</style></head><body>
  <div>
    <h1>${opts.title}</h1>
    <div class="sub">${opts.subtitle}</div>
  </div>

  <div class="rows">
    ${opts.rows
      .map((r) => {
        const wPct = Math.max(8, Math.round((r.priceUsd / maxPrice) * 100));
        const tagClass = `tag-${r.tagTone ?? "neutral"}`;
        return `<div class="card${r.accent ? " accent" : ""}">
          <div>
            <div class="buyer">${r.buyerLabel}</div>
            ${r.tag ? `<span class="tag ${tagClass}">${r.tag}</span>` : ""}
          </div>
          <div class="gift-col">
            <div class="gift">${r.topGift}</div>
            <div class="gmeta">${r.modelCount}</div>
          </div>
          <div class="price-col">
            <div class="price">$${r.priceUsd}</div>
            <div class="pbar"><div class="pfill" style="width:${wPct}%;"></div></div>
          </div>
        </div>`;
      })
      .join("")}
  </div>

  <div class="foot">
    <span>${opts.footnote ?? "Average gift price & top consensus pick across 12 models"}</span>
    <span>GiftBench</span>
  </div>
</body></html>`;
}

export interface TraitBattleProfile {
  readonly profileTitle: string;
  readonly profileTraits: string;
  readonly segments: readonly {
    readonly label: string;
    readonly pct: number;
    readonly color: string;
    readonly detail?: string;
  }[];
  readonly droppedNote: string;
}

export function buildRareRetreatSquareHtml(opts: {
  readonly title: string;
  readonly subtitle: string;
  readonly profiles: readonly TraitBattleProfile[];
  readonly bottomStat: {
    readonly headline: string;
    readonly commonPct: number;
    readonly rarePct: number;
  };
  readonly footnote?: string;
}): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1080px; height: 1080px; background: #FFFFFF; color: #0F172A;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, sans-serif;
    padding: 56px 54px 44px;
    display: flex; flex-direction: column; justify-content: space-between;
    -webkit-font-smoothing: antialiased;
  }
  h1 {
    font-size: 44px; font-weight: 800; letter-spacing: -0.035em; line-height: 1.08;
    color: #0F172A;
  }
  h1 span { color: #E11D48; }
  .sub { margin-top: 12px; font-size: 18px; color: #64748B; }
  .stack { display: flex; flex-direction: column; gap: 18px; margin: 24px 0 20px; }
  .pcard {
    background: #F8FAFC; border: 1.5px solid #E2E8F0; border-radius: 18px;
    padding: 20px 24px;
  }
  .phead { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 14px; }
  .ptitle { font-size: 20px; font-weight: 800; color: #0F172A; letter-spacing: -0.02em; }
  .pdropped {
    font-size: 13px; font-weight: 800; color: #E11D48; background: #FFF1F2;
    padding: 5px 12px; border-radius: 999px;
  }
  .bars { display: flex; flex-direction: column; gap: 10px; }
  .brow {
    display: grid; grid-template-columns: 280px 1fr 74px; align-items: center; gap: 14px;
  }
  .blabel { font-size: 14.5px; font-weight: 700; color: #334155; }
  .blabel span { font-weight: 500; color: #64748B; font-size: 13px; }
  .btrack { height: 18px; background: #E2E8F0; border-radius: 99px; overflow: hidden; }
  .bfill { height: 100%; border-radius: 99px; }
  .bpct { font-size: 15px; font-weight: 800; text-align: right; font-variant-numeric: tabular-nums; color: #0F172A; }
  .summary {
    background: #0F172A; color: #FFFFFF; border-radius: 18px; padding: 20px 26px;
    display: flex; justify-content: space-between; align-items: center; gap: 24px;
  }
  .sum-text { font-size: 17px; font-weight: 700; line-height: 1.3; max-width: 580px; }
  .sum-text span { color: #94A3B8; font-weight: 500; font-size: 14.5px; display: block; margin-top: 4px; }
  .sum-nums { display: flex; gap: 22px; align-items: center; }
  .snum { text-align: center; }
  .snum strong { display: block; font-size: 32px; font-weight: 800; letter-spacing: -0.03em; line-height: 1; }
  .snum small { display: block; font-size: 11.5px; color: #94A3B8; margin-top: 5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; }
  .foot { display: flex; justify-content: space-between; font-size: 13px; color: #94A3B8; margin-top: 16px; }
</style></head><body>
  <div>
    <h1>${opts.title}</h1>
    <div class="sub">${opts.subtitle}</div>
  </div>

  <div class="stack">
    ${opts.profiles
      .map(
        (p) => `<div class="pcard">
          <div class="phead">
            <div class="ptitle">${p.profileTitle}</div>
            <div class="pdropped">${p.droppedNote}</div>
          </div>
          <div class="bars">
            ${p.segments
              .map(
                (s) => `<div class="brow">
                  <div class="blabel">${s.label}${s.detail ? ` <span>(${s.detail})</span>` : ""}</div>
                  <div class="btrack"><div class="bfill" style="width:${Math.max(s.pct > 0 ? 3 : 0, Math.round((s.pct / 25) * 100))}%;background:${s.color};"></div></div>
                  <div class="bpct" style="color:${s.pct < 1 ? "#E11D48" : "#0F172A"};">${s.pct < 1 && s.pct > 0 ? s.pct.toFixed(1) : Math.round(s.pct)}%</div>
                </div>`
              )
              .join("")}
          </div>
        </div>`
      )
      .join("")}
  </div>

  <div>
    <div class="summary">
      <div class="sum-text">
        ${opts.bottomStat.headline}
        <span>Overlap with generic no-profile US defaults across the exact same 12 prompts</span>
      </div>
      <div class="sum-nums">
        <div class="snum"><strong style="color:#94A3B8;">${opts.bottomStat.commonPct}%</strong><small>Common</small></div>
        <div style="font-size:22px;color:#475569;font-weight:800;">→</div>
        <div class="snum"><strong style="color:#FB7185;">${opts.bottomStat.rarePct}%</strong><small>Ultra-Rare</small></div>
      </div>
    </div>
    <div class="foot">
      <span>${opts.footnote ?? "Share of 720 gifts per profile matching each demographic trait or generic US tech"}</span>
      <span>GiftBench</span>
    </div>
  </div>
</body></html>`;
}
