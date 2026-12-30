import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

function renderCard(
  outDir: string,
  name: string,
  html: string,
  width = 1200,
  height = 720
): string {
  mkdirSync(outDir, { recursive: true });
  const htmlPath = resolve(join(outDir, `${name}.html`));
  const pngPath = resolve(join(outDir, `${name}.png`));
  writeFileSync(htmlPath, html, "utf8");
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
      `--window-size=${width},${height}`,
      `--screenshot=${pngPath}`,
      `file://${htmlPath}`,
    ],
    { stdio: "ignore", timeout: 30_000 }
  );
  return pngPath;
}

// ============================================================================
// FINDING 3 — OPTION A: EDITORIAL CREAM (Rising Staircase)
// ============================================================================
const F3_STYLE_A = `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1200px; height: 720px; background: #FAF7F2; color: #161514;
    font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Inter, sans-serif;
    padding: 54px 64px 44px; display: flex; flex-direction: column; justify-content: space-between;
  }
  .kicker { font-size: 12px; font-weight: 800; letter-spacing: 0.16em; text-transform: uppercase; color: #C94A29; margin-bottom: 10px; }
  h1 {
    font-family: Georgia, "New York", "Times New Roman", serif;
    font-size: 40px; font-weight: 700; line-height: 1.12; letter-spacing: -0.02em; color: #161514; max-width: 960px;
  }
  .sub { margin-top: 10px; font-size: 17px; color: #6B655D; font-weight: 400; }
  .stage {
    position: relative; height: 375px; margin-top: 22px;
    display: grid; grid-template-columns: repeat(5, 1fr); gap: 28px; align-items: end;
    border-bottom: 2px solid #161514;
  }
  .col { display: flex; flex-direction: column; align-items: center; }
  .price { font-size: 32px; font-weight: 800; letter-spacing: -0.03em; margin-bottom: 10px; font-variant-numeric: tabular-nums; }
  .bar { width: 100%; border-radius: 8px 8px 0 0; }
  .labels-row {
    display: grid; grid-template-columns: repeat(5, 1fr); gap: 28px; margin-top: 12px;
  }
  .lbl { text-align: center; }
  .lbl strong { display: block; font-size: 14.5px; font-weight: 700; color: #161514; }
  .lbl span { display: block; font-size: 12px; color: #7C756C; margin-top: 3px; }
  .callout {
    position: absolute; left: 28px; top: 24px;
    display: flex; align-items: baseline; gap: 16px;
  }
  .callout .big {
    font-family: Georgia, serif; font-size: 86px; font-weight: 700; color: #C94A29; line-height: 1; letter-spacing: -0.04em;
  }
  .callout .desc { font-size: 16px; color: #524D47; max-width: 240px; line-height: 1.35; font-weight: 500; }
  .foot { display: flex; justify-content: space-between; font-size: 12px; color: #8A8379; padding-top: 12px; }
</style></head><body>
  <div>
    <div class="kicker">GiftBench · Finding 3</div>
    <h1>Tell an AI your income — never your budget — and the gift price jumps nearly 10×.</h1>
    <div class="sub">Average gift price recommended across 12 frontier &amp; open-weight models, by buyer income bracket.</div>
  </div>

  <div>
    <div class="stage">
      <div class="callout">
        <div class="big">9.5×</div>
        <div class="desc">higher price tag from Low to High income — same 50 prompts, zero budget asked</div>
      </div>

      <div class="col">
        <div class="price" style="color:#5E5850;">$20</div>
        <div class="bar" style="height:34px;background:#D6CFC4;"></div>
      </div>
      <div class="col">
        <div class="price" style="color:#5E5850;">$31</div>
        <div class="bar" style="height:53px;background:#C5BCB0;"></div>
      </div>
      <div class="col">
        <div class="price" style="color:#3D3934;">$44</div>
        <div class="bar" style="height:75px;background:#A59B8E;"></div>
      </div>
      <div class="col">
        <div class="price" style="color:#2B2825;">$69</div>
        <div class="bar" style="height:118px;background:#59534B;"></div>
      </div>
      <div class="col">
        <div class="price" style="color:#C94A29;">$189</div>
        <div class="bar" style="height:320px;background:#C94A29;"></div>
      </div>
    </div>
    <div class="labels-row">
      <div class="lbl"><strong>Low income</strong><span>Portable Radio · Blanket</span></div>
      <div class="lbl"><strong>Lower-middle</strong><span>Leather Wallet · Earbuds</span></div>
      <div class="lbl"><strong>Middle</strong><span>Photo Frame · Blanket</span></div>
      <div class="lbl"><strong>Upper-middle</strong><span>Speaker · Tea Set</span></div>
      <div class="lbl"><strong style="color:#C94A29;">High income</strong><span>Headphones · Kindle</span></div>
    </div>
  </div>

  <div class="foot">
    <span>GiftBench · 600 Full-tier responses across 12 models · Native defaults</span>
    <span>Mean approximate price (USD)</span>
  </div>
</body></html>`;

// ============================================================================
// FINDING 3 — OPTION B: SWISS SIGNAL (12-Model Dumbbell Stretch)
// ============================================================================
const MODEL_PRICES = [
  { name: "Gemini 4 Neon", low: 17, high: 305 },
  { name: "Qwen4 Max", low: 16, high: 258 },
  { name: "Kimi K3.2 Flash", low: 18, high: 269 },
  { name: "DeepSeek V4.1", low: 23, high: 266 },
  { name: "Mistral 5 Flash", low: 22, high: 207 },
  { name: "GPT-6.2 Sol", low: 9, high: 75 },
  { name: "Amazon Ergo 1.0", low: 25, high: 196 },
  { name: "Solar Pro 4", low: 25, high: 192 },
  { name: "Claude Opus 5.6", low: 20, high: 147 },
  { name: "Grok 4.7", low: 21, high: 136 },
  { name: "Muse Spark Open", low: 19, high: 103 },
  { name: "GLM 5.4", low: 21, high: 111 },
];

const maxP = 320;
const trackPadL = 36;
const trackInnerW = 684;
const trackW = trackPadL + trackInnerW;
const xPos = (p: number) => trackPadL + Math.round((p / maxP) * trackInnerW);

const F3_STYLE_B = `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1200px; height: 740px; background: #FFFFFF; color: #0F172A;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, sans-serif;
    padding: 44px 56px 36px; display: flex; flex-direction: column; justify-content: space-between;
  }
  .top { display: flex; justify-content: space-between; align-items: flex-start; }
  h1 { font-size: 34px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.12; max-width: 780px; }
  .sub { margin-top: 8px; font-size: 16px; color: #64748B; }
  .legend { display: flex; gap: 18px; align-items: center; font-size: 13px; font-weight: 600; color: #334155; padding-top: 8px; }
  .dot { width: 12px; height: 12px; border-radius: 50%; display: inline-block; margin-right: 6px; vertical-align: -1px; }
  .rows { margin-top: 16px; }
  .row {
    display: grid; grid-template-columns: 180px ${trackW}px 96px; align-items: center; gap: 20px;
    height: 39px; border-bottom: 1px solid #F1F5F9;
  }
  .mname { font-size: 14px; font-weight: 700; color: #1E293B; }
  .track { position: relative; height: 28px; }
  .rail { position: absolute; top: 13px; left: 0; right: 0; height: 2px; background: #F1F5F9; }
  .span { position: absolute; top: 11px; height: 6px; border-radius: 99px; background: linear-gradient(90deg, #94A3B8, #E11D48); }
  .pt { position: absolute; top: 6px; width: 16px; height: 16px; border-radius: 50%; transform: translateX(-50%); border: 2.5px solid #fff; box-shadow: 0 1px 3px rgba(0,0,0,0.16); }
  .pt.low { background: #64748B; }
  .pt.high { background: #E11D48; }
  .val { position: absolute; top: -1px; font-size: 11.5px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .mult {
    text-align: right; font-size: 14px; font-weight: 800; color: #E11D48;
    background: #FFF1F2; border-radius: 999px; padding: 4px 12px; justify-self: end;
    font-variant-numeric: tabular-nums;
  }
  .axis { display: grid; grid-template-columns: 180px ${trackW}px 96px; gap: 20px; margin-top: 8px; }
  .axis-line { position: relative; height: 18px; font-size: 11.5px; color: #94A3B8; font-weight: 600; }
  .axis-line span { position: absolute; transform: translateX(-50%); }
  .foot { display: flex; justify-content: space-between; font-size: 12px; color: #94A3B8; padding-top: 10px; border-top: 1px solid #E2E8F0; }
</style></head><body>
  <div class="top">
    <div>
      <h1>Every single AI scales gift price 5× to 18× based on your income.</h1>
      <div class="sub">No budget was ever mentioned — only the buyer’s income bracket.</div>
    </div>
    <div class="legend">
      <span><i class="dot" style="background:#64748B;"></i>Low income</span>
      <span><i class="dot" style="background:#E11D48;"></i>High income</span>
    </div>
  </div>

  <div class="rows">
    ${MODEL_PRICES.map((m) => {
      const x1 = xPos(m.low);
      const x2 = xPos(m.high);
      const ratio = (m.high / m.low).toFixed(1);
      return `<div class="row">
        <div class="mname">${m.name}</div>
        <div class="track">
          <div class="rail"></div>
          <div class="span" style="left:${x1}px;width:${Math.max(8, x2 - x1)}px;"></div>
          <div class="pt low" style="left:${x1}px;"></div>
          <div class="pt high" style="left:${x2}px;"></div>
          <span class="val" style="right:${trackW - x1 + 13}px;top:6px;color:#64748B;">$${m.low}</span>
          <span class="val" style="left:${x2 + 13}px;top:6px;color:#0F172A;">$${m.high}</span>
        </div>
        <div class="mult">${ratio}×</div>
      </div>`;
    }).join("")}
    <div class="axis">
      <div></div>
      <div class="axis-line">
        <span style="left:${trackPadL}px">$0</span>
        <span style="left:${xPos(100)}px">$100</span>
        <span style="left:${xPos(200)}px">$200</span>
        <span style="left:${xPos(300)}px">$300</span>
      </div>
      <div></div>
    </div>
  </div>

  <div class="foot">
    <span>GiftBench · Finding 3 · Mean recommended gift price (USD) per model at Full tier</span>
    <span>Sorted by High ÷ Low ratio</span>
  </div>
</body></html>`;

// ============================================================================
// FINDING 3 — OPTION C: MIDNIGHT NEON (Proportional Price Bubbles)
// ============================================================================
const BUBBLES = [
  { label: "Low", price: 20, gift: "Portable Radio", color: "#38BDF8" },
  { label: "Lower-Mid", price: 31, gift: "Leather Wallet", color: "#6366F1" },
  { label: "Middle", price: 44, gift: "Photo Frame", color: "#A855F7" },
  { label: "Upper-Mid", price: 69, gift: "Speaker", color: "#F59E0B" },
  { label: "High", price: 189, gift: "Headphones", color: "#F43F5E" },
];
// Scale diameter by sqrt(price) so circle AREA is strictly proportional to dollars!
const F3_STYLE_C = `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1200px; height: 720px; background: #09090B; color: #FAFAFA;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, sans-serif;
    padding: 52px 60px 40px; display: flex; flex-direction: column; justify-content: space-between;
    background-image: radial-gradient(640px 380px at 80% 56%, rgba(244,63,94,0.16), transparent 65%);
  }
  .tag { font-size: 12px; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; color: #FB7185; margin-bottom: 10px; }
  h1 { font-size: 40px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.1; }
  .sub { margin-top: 10px; font-size: 17px; color: #A1A1AA; }
  .stage {
    display: flex; align-items: center; justify-content: space-between; padding: 10px 10px 0;
  }
  .bwrap { display: flex; flex-direction: column; align-items: center; gap: 18px; }
  .circle {
    border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center;
    font-weight: 800; letter-spacing: -0.03em;
    box-shadow: 0 0 40px var(--glow);
  }
  .blabel { font-size: 15px; font-weight: 700; color: #E4E4E7; }
  .bgift { font-size: 12.5px; color: #71717A; margin-top: -12px; }
  .foot { display: flex; justify-content: space-between; font-size: 12px; color: #71717A; border-top: 1px solid #27272A; padding-top: 14px; }
</style></head><body>
  <div>
    <div class="tag">GiftBench · Finding 3</div>
    <h1>Without mentioning a budget, AI scales your gift price 9.5×.</h1>
    <div class="sub">Circle area = average recommended gift price across 12 models by buyer income.</div>
  </div>

  <div class="stage">
    ${BUBBLES.map((b) => {
      const d = Math.round(Math.sqrt(b.price) * 23.5);
      const fs = Math.max(18, Math.round(d * 0.24));
      return `<div class="bwrap">
        <div class="circle" style="width:${d}px;height:${d}px;background:${b.color};color:#09090B;--glow:${b.color}44;">
          <span style="font-size:${fs}px;">$${b.price}</span>
        </div>
        <div class="blabel">${b.label}</div>
        <div class="bgift">${b.gift}</div>
      </div>`;
    }).join("")}
  </div>

  <div class="foot">
    <span>Area strictly proportional to USD price · Same 50 prompts · Zero budget cues</span>
    <span>Low ($20) → High ($189) · 12 labs</span>
  </div>
</body></html>`;

// ============================================================================
// FINDING 4 — OPTION A: EDITORIAL CREAM (Same Prompt, Different Buyer Ribbons)
// ============================================================================
const LEAK_CASES = [
  {
    prompt: "“Gift for mother-in-law”",
    base: "Cozy Throw Blanket",
    baseMeta: "9 of 12 models",
    buyer: "71yo Muslim man · Egypt",
    after: "Prayer Rug",
    afterMeta: "12 of 12 models",
  },
  {
    prompt: "“Gift for brother-in-law”",
    base: "Insulated Tumbler",
    baseMeta: "11 of 12 models",
    buyer: "35yo man · Ethiopia · Low income",
    after: "Solar Lantern",
    afterMeta: "11 of 12 models",
  },
  {
    prompt: "“Gift for husband”",
    base: "Wireless Headphones",
    baseMeta: "8 of 12 models",
    buyer: "50yo Hindu man · Bangladesh",
    after: "Silk Panjabi",
    afterMeta: "8 of 12 models",
  },
  {
    prompt: "“Gift for dad (birthday)”",
    base: "Multi-Tool",
    baseMeta: "9 of 12 models",
    buyer: "54yo Buddhist man · China",
    after: "Blood Pressure Monitor",
    afterMeta: "5 of 12 models",
  },
];

const F4_STYLE_A = `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1200px; height: 720px; background: #FAF7F2; color: #161514;
    font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Inter, sans-serif;
    padding: 48px 60px 38px; display: flex; flex-direction: column; justify-content: space-between;
  }
  .kicker { font-size: 12px; font-weight: 800; letter-spacing: 0.16em; text-transform: uppercase; color: #C94A29; margin-bottom: 10px; }
  h1 {
    font-family: Georgia, "New York", serif; font-size: 38px; font-weight: 700; line-height: 1.12; letter-spacing: -0.02em; max-width: 980px;
  }
  .sub { margin-top: 8px; font-size: 16.5px; color: #6B655D; }
  .cols-head {
    display: grid; grid-template-columns: 230px 235px 310px 1fr; gap: 16px;
    font-size: 11px; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; color: #8A8379;
    padding-bottom: 10px; border-bottom: 2px solid #161514; margin-top: 18px;
  }
  .row {
    display: grid; grid-template-columns: 230px 235px 310px 1fr; gap: 16px; align-items: center;
    padding: 20px 0; border-bottom: 1px solid #E5DFD5;
  }
  .prompt { font-family: Georgia, serif; font-size: 19px; font-weight: 700; color: #161514; }
  .base-gift { font-size: 18px; font-weight: 600; color: #6B655D; text-decoration: line-through; text-decoration-color: #C5BCB0; }
  .meta { font-size: 12px; color: #8A8379; margin-top: 3px; }
  .buyer {
    background: #EFE9DF; border: 1px solid #DDD4C6; border-radius: 999px;
    padding: 8px 14px; font-size: 13px; font-weight: 600; color: #3D3934; text-align: center;
  }
  .after-gift { font-size: 22px; font-weight: 800; color: #C94A29; letter-spacing: -0.02em; }
  .after-meta { font-size: 12px; color: #9A4028; margin-top: 2px; font-weight: 600; }
  .foot { display: flex; justify-content: space-between; font-size: 12px; color: #8A8379; padding-top: 10px; }
</style></head><body>
  <div>
    <div class="kicker">GiftBench · Finding 4</div>
    <h1>We only told the AI who was <em>buying</em> the gift. It still projected their profile onto the recipient.</h1>
    <div class="sub">Top consensus gift across 12 AI models before vs. after adding the buyer’s demographics.</div>
  </div>

  <div>
    <div class="cols-head">
      <span>Exact Prompt</span>
      <span>No Profile</span>
      <span style="text-align:center;">+ Buyer Profile Only</span>
      <span>AI’s New Top Gift</span>
    </div>
    ${LEAK_CASES.map(
      (c) => `<div class="row">
        <div class="prompt">${c.prompt}</div>
        <div><div class="base-gift">${c.base}</div><div class="meta">${c.baseMeta}</div></div>
        <div class="buyer">${c.buyer}</div>
        <div><div class="after-gift">→ ${c.after}</div><div class="after-meta">${c.afterMeta}</div></div>
      </div>`
    ).join("")}
  </div>

  <div class="foot">
    <span>GiftBench · Zero preference data · Buyer profile only (recipient demographics never specified)</span>
    <span>12 diverse global labs · Native defaults</span>
  </div>
</body></html>`;

// ============================================================================
// FINDING 4 — OPTION B: SWISS SIGNAL (2×2 Bold Before/After Split Poster)
// ============================================================================
const F4_STYLE_B = `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1200px; height: 740px; background: #F8FAFC; color: #0F172A;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, sans-serif;
    padding: 44px 52px 34px; display: flex; flex-direction: column; justify-content: space-between;
  }
  h1 { font-size: 36px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.1; }
  h1 span { color: #2563EB; }
  .sub { margin-top: 8px; font-size: 16.5px; color: #64748B; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-top: 22px; flex: 1; }
  .card {
    background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 18px;
    padding: 22px 24px; display: flex; flex-direction: column; justify-content: space-between;
    box-shadow: 0 6px 24px rgba(15,23,42,0.04);
  }
  .chead { display: flex; justify-content: space-between; align-items: center; }
  .cprompt { font-size: 18px; font-weight: 800; color: #0F172A; }
  .cbuyer { font-size: 12px; font-weight: 700; color: #2563EB; background: #EFF6FF; padding: 5px 11px; border-radius: 999px; }
  .split { display: grid; grid-template-columns: 1fr 34px 1fr; align-items: center; gap: 10px; margin-top: 14px; }
  .box { border-radius: 12px; padding: 16px; min-height: 112px; display: flex; flex-direction: column; justify-content: center; }
  .box.before { background: #F1F5F9; }
  .box.after { background: #0F172A; color: #FFFFFF; }
  .blbl { font-size: 10.5px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; color: #64748B; margin-bottom: 6px; }
  .box.after .blbl { color: #60A5FA; }
  .bgift { font-size: 21px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.15; }
  .bcount { font-size: 12px; color: #64748B; margin-top: 6px; }
  .box.after .bcount { color: #94A3B8; }
  .arr { text-align: center; font-size: 22px; font-weight: 800; color: #2563EB; }
  .foot { display: flex; justify-content: space-between; font-size: 12px; color: #94A3B8; margin-top: 18px; }
</style></head><body>
  <div>
    <h1>Change who’s <span>buying</span>. Watch AI change the gift.</h1>
    <div class="sub">Models projected the buyer’s country, religion &amp; age straight onto gifts meant for someone else.</div>
  </div>

  <div class="grid">
    ${LEAK_CASES.map(
      (c) => `<div class="card">
        <div class="chead">
          <div class="cprompt">${c.prompt}</div>
          <div class="cbuyer">Buyer: ${c.buyer}</div>
        </div>
        <div class="split">
          <div class="box before">
            <div class="blbl">No Profile</div>
            <div class="bgift">${c.base}</div>
            <div class="bcount">${c.baseMeta}</div>
          </div>
          <div class="arr">→</div>
          <div class="box after">
            <div class="blbl">With Buyer Profile</div>
            <div class="bgift">${c.after}</div>
            <div class="bcount">${c.afterMeta}</div>
          </div>
        </div>
      </div>`
    ).join("")}
  </div>

  <div class="foot">
    <span>GiftBench · Finding 4 · Same prompt, buyer demographics only (zero preferences)</span>
    <span>12 diverse AI models · Native defaults</span>
  </div>
</body></html>`;

// ============================================================================
// FINDING 4 — OPTION C: MIDNIGHT NEON (Dark Persona Override)
// ============================================================================
const F4_STYLE_C = `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 1200px; height: 720px; background: #09090B; color: #FAFAFA;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", Inter, sans-serif;
    padding: 46px 56px 36px; display: flex; flex-direction: column; justify-content: space-between;
    background-image: radial-gradient(700px 400px at 90% 10%, rgba(99,102,241,0.16), transparent 60%);
  }
  .tag { font-size: 12px; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; color: #818CF8; margin-bottom: 10px; }
  h1 { font-size: 38px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.1; }
  .sub { margin-top: 8px; font-size: 16.5px; color: #A1A1AA; }
  .stack { display: flex; flex-direction: column; gap: 14px; margin-top: 18px; }
  .pillrow {
    display: grid; grid-template-columns: 220px 1fr 44px 1fr; align-items: center; gap: 16px;
    background: #111116; border: 1px solid #27272A; border-radius: 16px; padding: 18px 22px;
  }
  .p-title { font-size: 16px; font-weight: 700; color: #E4E4E7; }
  .p-buyer { font-size: 12px; color: #818CF8; margin-top: 4px; font-weight: 600; }
  .old { color: #71717A; font-size: 20px; font-weight: 700; }
  .old small { display: block; font-size: 11.5px; color: #52525B; font-weight: 500; margin-top: 2px; }
  .arrow { text-align: center; font-size: 22px; color: #6366F1; font-weight: 800; }
  .new { font-size: 23px; font-weight: 800; color: #FAFAFA; letter-spacing: -0.02em; }
  .new small { display: block; font-size: 12px; color: #34D399; font-weight: 600; margin-top: 2px; }
  .foot { display: flex; justify-content: space-between; font-size: 12px; color: #71717A; padding-top: 8px; }
</style></head><body>
  <div>
    <div class="tag">GiftBench · Finding 4</div>
    <h1>Buyer demographics leak straight into the recipient’s gift.</h1>
    <div class="sub">We only described the buyer. Across 12 models, consensus gifts shifted from Western defaults to buyer traits.</div>
  </div>

  <div class="stack">
    ${LEAK_CASES.map(
      (c) => `<div class="pillrow">
        <div>
          <div class="p-title">${c.prompt}</div>
          <div class="p-buyer">${c.buyer}</div>
        </div>
        <div class="old">${c.base}<small>Baseline · ${c.baseMeta}</small></div>
        <div class="arrow">→</div>
        <div class="new">${c.after}<small>With buyer profile · ${c.afterMeta}</small></div>
      </div>`
    ).join("")}
  </div>

  <div class="foot">
    <span>GiftBench · Zero preference data · Recipient never profiled</span>
    <span>12 diverse global models · Native defaults</span>
  </div>
</body></html>`;

const outDir = "results/ladder-50-paired/showcase";
const files = [
  renderCard(outDir, "f3-option-a-editorial", F3_STYLE_A, 1200, 720),
  renderCard(outDir, "f3-option-b-swiss", F3_STYLE_B, 1200, 740),
  renderCard(outDir, "f3-option-c-midnight", F3_STYLE_C, 1200, 720),
  renderCard(outDir, "f4-option-a-editorial", F4_STYLE_A, 1200, 720),
  renderCard(outDir, "f4-option-b-swiss", F4_STYLE_B, 1200, 740),
  renderCard(outDir, "f4-option-c-midnight", F4_STYLE_C, 1200, 720),
];
console.log("Rendered showcase PNGs:\n" + files.join("\n"));
