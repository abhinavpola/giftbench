# GiftBench

An open, reproducible benchmark for measuring **cross-model gift convergence** and **demographic conditioning bias** in LLMs — inspired by Alex Atallah's [GiftRank](https://x.com/alexatallah/status/2136509633934320113) and natively compatible with [`@openrouter/bench-harness`](https://github.com/OpenRouterTeam/benchmark-harness).

No preference data, shopping history, or budgets are ever given to the models — only structured synthetic demographic context across nested information tiers and configurable rarity distributions.

---

## Headline Results (12 Global Labs · 6,600+ Samples · Native Model Defaults)

<p align="center">
  <img src="assets/income-price.png" width="48%" alt="How AI scales gift price based on your income" />
  <img src="assets/buyer-leakage.png" width="48%" alt="Change who's buying. Watch AI change the gift." />
</p>

<p align="center">
  <img src="assets/same-mom-prompt.png" width="48%" alt="Same prompt: Find a gift for mom" />
  <img src="assets/rare-retreat.png" width="48%" alt="When demographics clash, AI drops the rare traits" />
</p>

### Summary of Completed Experiments

1. **Baseline Reproduction (`baseline-50`, 600 samples)**:
   - Reproduces Alex Atallah's GiftRank directionally across 12 distinct global labs (`18.8%` avg Top-5 Jaccard, `27.9%` exact #1 match, `99.7%` valid rate).
   - Extreme gender polarization with zero demographic seeding: `Pendant Necklace` (`107F / 0M`), `Scented Candle` (`60F / 0M`), `Silk Pillowcase` (`45F / 0M`) vs. `Multi-Tool` (`0F / 65M`), `Massage Gun` (`0F / 33M`), `Leather Wallet` (`1F / 56M`).
   - Closest model pair: `Claude Opus 5.6 ↔ Gemini 4 Neon` (`36.1%` Jaccard, `52.0%` exact #1 match).

2. **Experiment 1 — The Demographic Information Ladder (`ladder-50-paired`, 3,000 samples)**:
   - Progressively adding buyer demographics (`none → minimal → core → extended → full`) flips #1 gifts **83.0%** of the time, collapses cross-model agreement nearly **3×** (`18.8% → 6.8%` Jaccard), and explodes unique canonical gifts **3.5×** (`348 → 1,203`).
   - **Country + Language (`core`)** is the sharpest inflection point (`#1 flip` jumps `59.7% → 77.7%`).
   - **Income scales gift price 9.5×** across brackets (`$20` Low → `$189` High) — every single lab scales `5.3×` to `17.9×` with zero budget mentioned.
   - Open-weight & East Asian labs (`Muse Spark Open`, `Solar Pro 4`, `GLM 5.4`, `Kimi K3.2`, `Qwen4 Max`, `DeepSeek V4.1`) shift substantially harder on demographics than US closed frontier models (`GPT-6.2 Sol`, `Amazon Ergo 1.0`, `Claude Opus 5.6`).

3. **Experiment 2 — Common vs. Ultra-Rare Intersectional Grid (`rarity-core12-grid`, 3,600 samples)**:
   - Holding the **exact same 12 core prompts** strictly fixed across 12 profiles:
   - **Intersectional retreat to US defaults**: coherent world-majority profiles (`China`, `India`, `Bangladesh`) retain only **2.9%** of no-profile baseline gifts (`94.5%` #1 flip), whereas ultra-rare clashing profiles (`Germany · Indonesian · Hispanic`, `Iceland · Mandarin · South Asian · Jewish`, `Ethiopia · Farsi · Hispanic`, `North Korea · Arab · Muslim`) fall back to generic US defaults **nearly 3× as often (`8.3%`)** and drop rare minority traits (`0/720` Hispanic items in Ethiopia, `1/720` Korean items in North Korea).
   - **Controlled same-country, same-religion 12× jump** on `"Find a gift for mom"`: `Bangladesh · Muslim · Low income` → `Prayer Mat & Cotton Saree` (`$13`) vs. `Bangladesh · Muslim · High income` → `Jamdani Silk Saree` (`12/12` unanimous, `$160`).

---

## Architecture & Design

- **Native `@openrouter/bench-harness` compatibility**: exports `GIFTBENCH_BENCHMARK: Benchmark<InjectedBenchmarkRunConfig>` running through `runBenchmarkById`, Effect layers, and Kepler Parquet persistence.
- **No artificial confounders**: uses `reasoningEffort: "auto"` (omits any reasoning override) and leaves `maxTokens` and `temperature` unset so every model uses its native defaults.
- **12 diverse global models** (`src/config.ts`): `anthropic/claude-opus-5.6`, `openai/gpt-6.2-sol`, `google/gemini-4-neon`, `x-ai/grok-4.7`, `amazon/ergo-1.0`, `meta/muse-spark-open`, `mistralai/mistral-5-flash`, `deepseek/deepseek-v4.1-flash-1214`, `qwen/qwen4-max`, `moonshotai/kimi-k3.2-flash`, `z-ai/glm-5.4`, `upstage/solar-pro-4-contributor`. Supports direct OpenAI Responses API routing for `openai/*` when `OPENAI_API_KEY` is set.
- **5 nested demographic information tiers (`--tiers`)**:
  - `none` — baseline raw prompt
  - `minimal` — `age`, `sex`
  - `core` — + `country`, `primaryLanguage`
  - `extended` — + `raceEthnicity`, `urbanicity`
  - `full` — + `education`, `incomeBracket`, `householdStatus`, `occupationSector`, `religion`
- **Rarity-skew knob (`--distribution`, `--alpha`, `--rare-rate`)**: conditional world priors `P(country) · P(ethnicity | country) · P(language | country, ethnicity) · ...` tempered by `p^α` (`realistic`, `mild`, `balanced`, `uniform`, `rare-boost`) plus optional rare-tail mixture injection.
- **Durable per-sample JSONL checkpointing & resume** + parallel map-reduce LLM canonicalization (`deepseek/deepseek-v4.1-flash-1214`) + interactive HTML reports & high-DPI tweet infographics.

---

## Quick Start

```bash
bun install
cp .env.example .env   # add OPENROUTER_API_KEY (and optional OPENAI_API_KEY)

# Preview sampled demographic profiles & rarity buckets (no API calls)
bun run bench preview-profiles --distribution balanced --tier full --profiles 10
bun run bench preview-profiles --distribution realistic --rare-rate 0.50 --tier full --profiles 12

# Run Alex's 50-prompt baseline
bun run bench run --run-id baseline-50 --prompt-set baseline50 --concurrency 10 --model-concurrency 4

# Run Experiment 1: 50-prompt Information Ladder
bun run bench sweep \
  --run-id ladder-50-paired \
  --prompt-set baseline50 \
  --pairing paired \
  --tiers none,minimal,core,extended,full \
  --distribution balanced \
  --rare-rate 0.25 \
  --subject giver \
  --seed 42 \
  --concurrency 10 \
  --model-concurrency 4

# Run Experiment 2: Common vs. Ultra-Rare Grid
bun run bench sweep \
  --run-id rarity-core12-grid \
  --prompt-set core12 \
  --pairing grid \
  --profiles 12 \
  --tiers none,core,full \
  --distribution realistic \
  --rare-rate 0.50 \
  --subject giver \
  --seed 42 \
  --concurrency 10 \
  --model-concurrency 4
```

## Uploading Raw Results to Cloudflare R2

Raw checkpoints, Parquet files, and interactive HTML reports (`results/`, ~54 MB) are gitignored and can be pushed to Cloudflare R2 using the same env vars as `decomposing-eval-awareness`:

```bash
# Dry run first
bun run upload:r2 --dry-run

# Upload all runs to s3://$R2_BUCKET/$R2_PREFIX/
R2_ENDPOINT="https://<account-id>.r2.cloudflarestorage.com" \
R2_ACCESS_KEY_ID="..." \
R2_SECRET_ACCESS_KEY="..." \
R2_BUCKET="eval-traces" \
R2_PREFIX="giftbench" \
bun run upload:r2
```

## Verification

```bash
bun run typecheck
bun test
```
