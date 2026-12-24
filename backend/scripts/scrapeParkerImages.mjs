#!/usr/bin/env node
/**
 * scrapeParkerImages.mjs
 * Fetches the og:image from each Parkers model review page and uploads to R2.
 *
 * R2 key: {make}_{model}_parkers.webp  (hyphens → underscores)
 * e.g. ford_fiesta_parkers.webp, mercedes_benz_a_class_parkers.webp
 *
 * Usage:
 *   node --env-file=backend/.env backend/scripts/scrapeParkerImages.mjs
 *   node --env-file=backend/.env backend/scripts/scrapeParkerImages.mjs --dry-run --limit 5
 *   node --env-file=backend/.env backend/scripts/scrapeParkerImages.mjs --resume
 *   node --env-file=backend/.env backend/scripts/scrapeParkerImages.mjs --force
 *
 * Env vars: R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ENDPOINT, R2_BUCKET
 */

import sharp from 'sharp';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { S3Client, PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { createRequire } from 'node:module';

const __dirname   = dirname(fileURLToPath(import.meta.url));
const require     = createRequire(import.meta.url);
const cheerio     = require('backend/node_modules/cheerio');

// ── CLI flags ─────────────────────────────────────────────────────────────────
const DRY_RUN     = process.argv.includes('--dry-run');
const RESUME      = process.argv.includes('--resume');
const FORCE       = process.argv.includes('--force');
const LIMIT_IDX   = process.argv.indexOf('--limit');
const LIMIT       = LIMIT_IDX !== -1 ? (parseInt(process.argv[LIMIT_IDX + 1], 10) || Infinity) : Infinity;

// ── Config ────────────────────────────────────────────────────────────────────
const WEBP_QUALITY  = 85;
const RESIZE_WIDTH  = 900;
const MIN_WIDTH_PX  = 600;
const MIN_FILE_BYTES = 30 * 1024;  // 30 KB
const PROGRESS_FILE = resolve(__dirname, '../data/parkersImagesProgress.json');

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-GB,en;q=0.9',
};

const EXCLUDED = new Set([
  'bugatti','lamborghini','ferrari','mclaren','rolls-royce','bentley',
  'aston-martin','lotus','tvr','noble','morgan','caterham','maybach',
  'daewoo','saab','rover','hummer','dodge','cadillac','chevrolet','chrysler','corvette',
  'perodua','proton','changan','chery','gwm','gwm-ora','geely','skywell','lynk-co',
  'leapmotor','xpeng','kgm','omoda','jaecoo','ssangyong',
]);

// ── R2 ────────────────────────────────────────────────────────────────────────
const r2 = new S3Client({
  region: 'auto',
  endpoint: process.env.R2_ENDPOINT,
  credentials: {
    accessKeyId:     process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});
const R2_BUCKET = process.env.R2_BUCKET || 'autoscout-car-images';

async function existsInR2(key) {
  try {
    await r2.send(new HeadObjectCommand({ Bucket: R2_BUCKET, Key: key }));
    return true;
  } catch { return false; }
}

async function uploadToR2(key, buffer) {
  await r2.send(new PutObjectCommand({
    Bucket:       R2_BUCKET,
    Key:          key,
    Body:         buffer,
    ContentType:  'image/webp',
    CacheControl: 'public, max-age=31536000, immutable',
  }));
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function toR2Key(make, model) {
  return `${make.replace(/-/g, '_')}_${model.replace(/-/g, '_')}_parkers.webp`;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ── Fetch + parse ─────────────────────────────────────────────────────────────
async function fetchOgImage(url) {
  let res;
  try {
    res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  } catch { return null; }
  if (!res.ok) return null;

  const html = await res.text();
  const $    = cheerio.load(html);

  // Primary: og:image meta tag
  const ogImage = $('meta[property="og:image"]').attr('content');
  if (ogImage && ogImage.startsWith('http')) return ogImage;

  // Fallback: first large img in the article/review body
  let fallback = null;
  $('article img, .review__content img, main img').each((_, el) => {
    const src = $(el).attr('src') || $(el).attr('data-src');
    if (src && src.startsWith('http') && !src.includes('logo') && !src.includes('icon')) {
      fallback = src;
      return false; // break
    }
  });
  return fallback;
}

// ── Download + validate + convert ─────────────────────────────────────────────
async function downloadAndConvert(imageUrl) {
  let res;
  try {
    res = await fetch(imageUrl, {
      headers: { ...HEADERS, Referer: 'https://www.parkers.co.uk/' },
      signal: AbortSignal.timeout(20000),
    });
  } catch { return null; }
  if (!res.ok) return null;

  const raw = Buffer.from(await res.arrayBuffer());
  if (raw.length < MIN_FILE_BYTES) return null;

  // Validate dimensions before heavy conversion
  let meta;
  try { meta = await sharp(raw).metadata(); } catch { return null; }
  if (!meta.width || meta.width < MIN_WIDTH_PX) return null;

  // Convert to WebP
  try {
    return await sharp(raw)
      .resize(RESIZE_WIDTH, null, { withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer();
  } catch { return null; }
}

// ── Process one model ─────────────────────────────────────────────────────────
async function processModel(make, model, url) {
  const key = toR2Key(make, model);

  if (!FORCE && !DRY_RUN) {
    if (await existsInR2(key)) {
      process.stdout.write(` ↷ exists\n`);
      return 'skipped';
    }
  }

  const imageUrl = await fetchOgImage(url);
  if (!imageUrl) {
    process.stdout.write(` ✗ no og:image\n`);
    return 'no_image';
  }

  // Reject obvious non-car images
  if (/placeholder|logo|default|fallback|icon/i.test(imageUrl)) {
    process.stdout.write(` ✗ placeholder URL\n`);
    return 'placeholder';
  }

  const webp = await downloadAndConvert(imageUrl);
  if (!webp) {
    process.stdout.write(` ✗ download/validate failed\n`);
    return 'failed';
  }

  if (DRY_RUN) {
    process.stdout.write(` ✓ [DRY RUN] would upload ${key} (${Math.round(webp.length / 1024)}KB)\n`);
    return 'dry_run';
  }

  await uploadToR2(key, webp);
  process.stdout.write(` ✓ uploaded ${key} (${Math.round(webp.length / 1024)}KB)\n`);
  return 'uploaded';
}

// ── Main ──────────────────────────────────────────────────────────────────────
const ALL_MODELS = JSON.parse(
  readFileSync(resolve(__dirname, '../data/parkersModels.json'), 'utf8')
);
const MODELS = ALL_MODELS.filter(m => !EXCLUDED.has(m.make));

const progress = RESUME && existsSync(PROGRESS_FILE)
  ? JSON.parse(readFileSync(PROGRESS_FILE, 'utf8'))
  : { done: [], failed: [] };

const doneSet   = new Set(progress.done);
const remaining = MODELS.filter(m => !doneSet.has(`${m.make}/${m.model}`)).slice(0, LIMIT);

console.log('═'.repeat(60));
console.log('Parkers Image Scraper → Cloudflare R2');
console.log('═'.repeat(60));
if (DRY_RUN) console.log('⚠  DRY RUN — no uploads');
if (FORCE)   console.log('⚠  FORCE — overwriting existing R2 objects');
console.log(`Models to process: ${remaining.length} (${MODELS.length - remaining.length} already done)\n`);

const stats = { uploaded: 0, skipped: 0, dry_run: 0, no_image: 0, placeholder: 0, failed: 0 };
const startTime = Date.now();

for (let i = 0; i < remaining.length; i++) {
  const { make, model, url } = remaining[i];
  const key = `${make}/${model}`;
  process.stdout.write(`[${i + 1}/${remaining.length}] ${key.padEnd(40)}`);

  const result = await processModel(make, model, url);
  stats[result] = (stats[result] || 0) + 1;

  if (result === 'uploaded' || result === 'dry_run') {
    progress.done.push(key);
  } else if (result === 'failed' || result === 'no_image' || result === 'placeholder') {
    progress.failed.push(key);
  }

  if ((i + 1) % 20 === 0) {
    writeFileSync(PROGRESS_FILE, JSON.stringify(progress, null, 2));
    const elapsed = ((Date.now() - startTime) / 60000).toFixed(1);
    const rate    = (i + 1) / ((Date.now() - startTime) / 1000);
    const eta     = Math.round((remaining.length - i - 1) / rate / 60);
    console.log(`  [checkpoint] ${elapsed}min elapsed, ~${eta}min remaining`);
  }

  if (i < remaining.length - 1) await sleep(1000 + Math.random() * 500);
}

writeFileSync(PROGRESS_FILE, JSON.stringify(progress, null, 2));
console.log('\n' + '═'.repeat(60));
console.log('Done! ' + new Date().toLocaleTimeString('en-GB'));
console.log('─'.repeat(60));
Object.entries(stats).forEach(([k, v]) => v > 0 && console.log(`${k.padEnd(14)}: ${v}`));
