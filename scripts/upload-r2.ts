#!/usr/bin/env bun
/**
 * Upload GiftBench results (reports, infographics, analytics, JSONL checkpoints,
 * and Parquet files) to Cloudflare R2 (S3-compatible), matching the env-var
 * contract used in decomposing-eval-awareness/eval/upload_atif_r2.py:
 *
 *   R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
 *   R2_BUCKET (default: eval-traces)
 *   R2_PREFIX (default: giftbench)
 *
 * Usage:
 *   bun run upload:r2
 *   bun run upload:r2 --run baseline-50 --run ladder-50-paired
 *   bun run upload:r2 --dry-run
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { S3Client } from "bun";

function loadEnvIfPresent(path: string): void {
  if (!existsSync(path)) return;
  for (const raw of readFileSync(path, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    let v = line.slice(eq + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    if (v && !process.env[k]) {
      process.env[k] = v;
    }
  }
}

loadEnvIfPresent(join(process.cwd(), ".env"));

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jsonl": "application/x-ndjson; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".parquet": "application/vnd.apache.parquet",
};

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === ".DS_Store") continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === "showcase") continue;
      out.push(...walkFiles(full));
    } else if (st.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function parseArgs(argv: readonly string[]) {
  const runs: string[] = [];
  let bucket = process.env.R2_BUCKET?.trim() || "eval-traces";
  let prefix = (process.env.R2_PREFIX?.trim() || "giftbench").replace(
    /^\/+|\/+$/g,
    ""
  );
  let concurrency = 16;
  let dryRun = false;

  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i]!;
    if (tok === "--run" && argv[i + 1]) {
      runs.push(argv[++i]!);
    } else if (tok === "--bucket" && argv[i + 1]) {
      bucket = argv[++i]!;
    } else if (tok === "--prefix" && argv[i + 1]) {
      prefix = argv[++i]!.replace(/^\/+|\/+$/g, "");
    } else if (tok === "--concurrency" && argv[i + 1]) {
      concurrency = Number(argv[++i]!);
    } else if (tok === "--dry-run") {
      dryRun = true;
    }
  }
  return { runs, bucket, prefix, concurrency, dryRun };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const resultsRoot = resolve(process.cwd(), "results");
  if (!existsSync(resultsRoot)) {
    console.error(`Missing results directory: ${resultsRoot}`);
    process.exit(1);
  }

  const runNames =
    args.runs.length > 0
      ? args.runs
      : readdirSync(resultsRoot).filter((name) => {
          if (name.startsWith(".") || name === "smoke-12") return false;
          return statSync(join(resultsRoot, name)).isDirectory();
        });

  const files: { readonly key: string; readonly absPath: string; readonly contentType: string }[] = [];
  for (const runName of runNames) {
    const runDir = join(resultsRoot, runName);
    if (!existsSync(runDir)) {
      console.error(`Run directory not found: ${runDir}`);
      process.exit(1);
    }
    for (const fp of walkFiles(runDir)) {
      const rel = relative(resultsRoot, fp).split("\\").join("/");
      const ext = extname(fp).toLowerCase();
      files.push({
        key: `${args.prefix}/${rel}`,
        absPath: fp,
        contentType: CONTENT_TYPES[ext] ?? "application/octet-stream",
      });
    }
  }

  const indexJson = JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      prefix: args.prefix,
      runs: runNames.map((run) => ({
        runId: run,
        report: `${args.prefix}/${run}/report.html`,
        analytics: `${args.prefix}/${run}/analytics.json`,
      })),
    },
    null,
    2
  );

  const totalBytes = files.reduce((s, f) => s + statSync(f.absPath).size, 0);
  console.log(
    `Prepared ${files.length} files (${(totalBytes / 1e6).toFixed(2)} MB) across runs [${runNames.join(", ")}] -> s3://${args.bucket}/${args.prefix}/`
  );

  if (args.dryRun) {
    for (const f of files.slice(0, 15)) {
      console.log(`  [dry-run] ${f.key} (${f.contentType})`);
    }
    if (files.length > 15) console.log(`  ... and ${files.length - 15} more`);
    return;
  }

  const endpoint = process.env.R2_ENDPOINT?.trim() ?? "";
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() ?? "";
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() ?? "";
  if (!endpoint || !accessKeyId || !secretAccessKey) {
    console.error(
      "ERROR: Set R2_ENDPOINT, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY in your environment (or .env)."
    );
    process.exit(1);
  }

  const s3 = new S3Client({
    endpoint,
    accessKeyId,
    secretAccessKey,
    bucket: args.bucket,
    region: "auto",
  });

  let idx = 0;
  let done = 0;
  let errs = 0;
  const t0 = performance.now();

  async function worker() {
    while (true) {
      const i = idx++;
      if (i >= files.length) return;
      const item = files[i]!;
      try {
        const bytes = readFileSync(item.absPath);
        await s3.write(item.key, bytes, { type: item.contentType });
        done++;
        if (done % 25 === 0 || done === files.length) {
          const secs = ((performance.now() - t0) / 1000).toFixed(1);
          console.log(`  [${secs}s] Uploaded ${done}/${files.length}`);
        }
      } catch (err) {
        errs++;
        console.error(
          `  ERROR uploading ${item.key}: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(args.concurrency, files.length) }, () =>
      worker()
    )
  );

  await s3.write(`${args.prefix}/index.json`, indexJson, {
    type: "application/json; charset=utf-8",
  });
  console.log(
    `Finished in ${((performance.now() - t0) / 1000).toFixed(1)}s | uploaded=${done}/${files.length} + index.json | errors=${errs}`
  );
  if (errs > 0) process.exit(1);
}

main();
