#!/usr/bin/env node
/**
 * generationImageScraper.mjs
 * Fetches generation-specific car images from Bing, uploads to Cloudflare R2.
 *
 * Usage:
 *   node backend/scripts/generationImageScraper.mjs
 *   node backend/scripts/generationImageScraper.mjs --dry-run
 *   node backend/scripts/generationImageScraper.mjs --limit 20
 *   node backend/scripts/generationImageScraper.mjs --chinese-ev-only
 *
 * Env vars (from .env):
 *   R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ENDPOINT, R2_BUCKET
 *   BING_SEARCH_KEY (optional — falls back to HTML scraping without it)
 */

import axios from 'axios';
import sharp from 'sharp';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import { S3Client, PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import 'dotenv/config';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ── Config ────────────────────────────────────────────────────────────────────
const BING_KEY        = process.env.BING_SEARCH_KEY;
const DRY_RUN         = process.argv.includes('--dry-run');
const CHINESE_EV_ONLY = process.argv.includes('--chinese-ev-only');
const LIMIT_ARG       = process.argv.indexOf('--limit');
const LIMIT           = LIMIT_ARG !== -1 ? parseInt(process.argv[LIMIT_ARG + 1]) : Infinity;
const WEBP_QUALITY    = 88;
const RESIZE_WIDTH    = 1400;
const DELAY_MS        = 700;

// Chinese EV brands — re-scrape their generic images with explicit exterior search terms
const CHINESE_EV_BRANDS = ['BYD', 'MG', 'Xpeng', 'Omoda', 'Jaecoo', 'Deepal', 'Leapmotor', 'Chery'];

// ── R2 client ─────────────────────────────────────────────────────────────────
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

// ── Car name → storage slug (mirrors imageService.ts simplify logic) ──────────
function simplify(carName) {
  let s = carName;
  s = s.replace(/Vauxhall\/Opel/gi, 'Vauxhall');
  s = s.replace(/\s*\([^)]*\)\s*/g, ' ');
  s = s.replace(/\s+Mk\d+\b/gi, '');
  s = s.replace(/\be[\s]+tron\b/gi, 'e-tron');
  s = s.replace(/\be[\s]+c4\b/gi, 'e-c4');
  s = s.replace(/\be[\s]+niro\b/gi, 'e-niro');
  s = s.replace(/\be[\s]+pace\b/gi, 'e-pace');
  s = s.replace(/\bf[\s]+pace\b/gi, 'f-pace');
  s = s.replace(/\bf[\s]+type\b/gi, 'f-type');
  s = s.replace(/\bi[\s]+pace\b/gi, 'i-pace');
  s = s.replace(/\be[\s]+tech\b/gi, 'e-tech');
  s = s.replace(/\be[\s]+tense\b/gi, 'e-tense');
  s = s.replace(/\bmach[\s]+e\b/gi, 'mach-e');
  s = s.replace(/\bcorsa[\s]+e\b/gi, 'corsa-e');
  s = s.replace(/\bcr[\s]+v\b/gi, 'cr-v');
  s = s.replace(/\bhr[\s]+v\b/gi, 'hr-v');
  s = s.replace(/\bzr[\s]+v\b/gi, 'zr-v');
  s = s.replace(/\bc[\s]+hr\b/gi, 'c-hr');
  s = s.replace(/\bx[\s]+trail\b/gi, 'x-trail');
  s = s.replace(/\bgt[\s]+r\b/gi, 'gt-r');
  s = s.replace(/\bs[\s]+max\b/gi, 's-max');
  s = s.replace(/\bt[\s]+cross\b/gi, 't-cross');
  s = s.replace(/\bt[\s]+roc\b/gi, 't-roc');
  s = s.replace(/\bs[\s]+cross\b/gi, 's-cross');
  const hasEtronGT = /\be-tron\s+gt\b/i.test(s);
  s = s.replace(/\bGT-R\b/gi, '__GTR__');
  s = s.replace(/\bGT86\b/gi, '__GT86__');
  s = s.replace(/\bAMG\s+GT\b/gi, '__AMGGT__');
  s = s.replace(/\s+(GT|GTI|GTE|GTD|ST|RS|R|M Sport|S-Line|AMG|Type R)\b/gi, '');
  s = s.replace(/__GTR__/gi, 'GT-R');
  s = s.replace(/__GT86__/gi, 'GT86');
  s = s.replace(/__AMGGT__/gi, 'AMG GT');
  if (hasEtronGT) s = s.replace(/\be-tron\b/i, 'e-tron GT');
  s = s.replace(/\s+(\d+\.\d+[A-Z]?)\b/gi, '');
  s = s.replace(/\s+(EcoBoost|TDI|TSI|HDi|BlueHDi|VTEC|PureTech|VTi|VVT-i|CDTI|CDTi|i-VTEC|dCi|CRDi|SCe|TCe|Turbo|Hybrid|EV|e-Tech|MHEV|Electrified|e-Power|eHEV|Electric\s+Drive)\b/gi, '');
  s = s.replace(/\s+\d{4}[+\-]\d*$/, '');
  s = s.replace(/\s+Cactus$/gi, '');
  s = s.replace(/\s+iV\b/g, '');
  s = s.replace(/\s+Plug-In\b/gi, '');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

function toSlug(carName) {
  return simplify(carName)
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[!#.+]/g, '');
}

// ── Bing search ───────────────────────────────────────────────────────────────
async function searchBingApi(query) {
  const resp = await axios.get('https://api.bing.microsoft.com/v7.0/images/search', {
    headers: { 'Ocp-Apim-Subscription-Key': BING_KEY },
    params: { q: query, count: 10, safeSearch: 'Moderate', imageType: 'Photo', size: 'Large' },
    timeout: 10000,
  });
  return resp.data?.value || [];
}

async function searchBingHtml(query) {
  // filterui:imagesize-large → only large images (mirrors Bing API size:Large)
  // filterui:photo-photo     → photos only, no illustrations/clipart
  // filterui:aspect-wide     → landscape orientation
  const filters = 'filterui:imagesize-large+filterui:photo-photo+filterui:aspect-wide';
  const resp = await axios.get(
    `https://www.bing.com/images/search?q=${encodeURIComponent(query)}&first=1&count=15&qft=+${filters}`,
    {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-GB,en;q=0.9',
      },
      timeout: 15000,
    }
  );
  const decoded = resp.data.replace(/&quot;/g, '"').replace(/&#34;/g, '"');
  const matches = [];
  for (const m of decoded.matchAll(/"murl":"(https?:[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/gi)) {
    matches.push({ contentUrl: m[1] });
    if (matches.length >= 10) break;
  }
  return matches;
}

async function search(query) {
  return BING_KEY ? searchBingApi(query) : searchBingHtml(query);
}

// ── Download + convert ────────────────────────────────────────────────────────
async function downloadImage(url) {
  const resp = await axios.get(url, {
    responseType: 'arraybuffer',
    timeout: 15000,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
      'Referer': 'https://www.bing.com/',
    },
    maxContentLength: 10 * 1024 * 1024,
  });
  return Buffer.from(resp.data);
}

async function toWebP(buffer) {
  return sharp(buffer)
    .resize(RESIZE_WIDTH, null, { withoutEnlargement: true })
    .webp({ quality: WEBP_QUALITY })
    .toBuffer();
}

/**
 * Check if image dimensions look like an exterior car shot.
 * Rejects: portrait images (interior), near-square crops (tyre/detail close-ups).
 * Accepts: landscape images with ratio 1.2–2.8 (standard automotive press ratios).
 */
async function isExteriorShot(buffer) {
  const meta = await sharp(buffer).metadata();
  const { width, height } = meta;
  if (!width || !height) return false;
  const ratio = width / height;
  if (ratio < 1.2) {
    console.log(`    ⚠ Rejected: portrait/square (${width}×${height}, ratio ${ratio.toFixed(2)}) — likely interior`);
    return false;
  }
  if (ratio > 2.8) {
    console.log(`    ⚠ Rejected: too wide (${width}×${height}, ratio ${ratio.toFixed(2)}) — likely banner/strip`);
    return false;
  }
  if (width < 900) {
    console.log(`    ⚠ Rejected: source too low-res (${width}×${height}) — need ≥900px`);
    return false;
  }
  return true;
}

// ── Try candidates until one downloads and passes validation ──────────────────
async function fetchBestImage(candidates, relaxAspect = false) {
  for (let i = 0; i < Math.min(candidates.length, 15); i++) {
    const imgUrl = candidates[i].contentUrl;
    if (!imgUrl) continue;
    if (imgUrl.match(/\.(svg|gif)(\?|$)/i)) continue;
    if (imgUrl.includes('placeholder') || imgUrl.includes('logo')) continue;
    try {
      const raw = await downloadImage(imgUrl);
      // isExteriorShot checks resolution (≥900px) + aspect ratio
      // On relaxed pass, skip aspect ratio but still enforce resolution
      const meta = await sharp(raw).metadata();
      const { width = 0, height = 1 } = meta;
      if (width < 900) {
        console.log(`    ⚠ Rejected: source too low-res (${width}×${height})`);
        continue;
      }
      if (!relaxAspect) {
        const ratio = width / height;
        if (ratio < 1.2 || ratio > 2.8) {
          console.log(`    ⚠ Rejected: bad aspect ratio ${ratio.toFixed(2)} (${width}×${height})`);
          continue;
        }
      }
      const webp = await toWebP(raw);
      if (webp.length < 40 * 1024) {
        console.log(`    ⚠ Too small (${Math.round(webp.length / 1024)}KB), trying next…`);
        continue;
      }
      return webp;
    } catch (e) {
      console.log(`    ⚠ Candidate ${i + 1} failed: ${e.message.slice(0, 80)}`);
    }
  }
  return null;
}

// ── Process one generation entry ──────────────────────────────────────────────
async function processGeneration(modelName, genCode, startYear, isChineseEV) {
  const slug     = toSlug(modelName);
  const filename = `${slug}_${genCode}.webp`;

  const exteriorHint = isChineseEV
    ? 'front three quarter exterior outdoor photography'
    : 'front three quarter exterior press photo';
  const query = `${startYear} ${modelName} ${exteriorHint}`;

  console.log(`\n  Query: "${query}" → ${filename}`);

  let candidates = [];
  try {
    candidates = await search(query);
  } catch (e) {
    console.log(`    ⚠ Search failed: ${e.message}`);
    return 'search_failed';
  }

  if (!candidates.length) { console.log('    ✗ No results'); return 'no_results'; }

  // First pass: strict aspect ratio check
  let webp = await fetchBestImage(candidates);

  // Second pass: try broader query with relaxed aspect check
  if (!webp) {
    const fallbackQuery = `${modelName} exterior car`;
    console.log(`    ↩ Retrying with: "${fallbackQuery}"`);
    try {
      const fallbackCandidates = await search(fallbackQuery);
      await new Promise(r => setTimeout(r, 400));
      webp = await fetchBestImage(fallbackCandidates, true);
    } catch { /* ignore */ }
  }

  if (!webp) { console.log('    ✗ All candidates failed'); return 'all_failed'; }

  if (DRY_RUN) {
    console.log(`    ✓ [DRY RUN] Would upload ${filename} (${Math.round(webp.length / 1024)}KB)`);
    return 'dry_run';
  }

  await uploadToR2(filename, webp);
  console.log(`    ✓ Uploaded ${filename} (${Math.round(webp.length / 1024)}KB)`);
  return 'uploaded';
}

// ── Re-scrape Chinese EV generic image (overwrites bad interior shot) ─────────
async function processChineseEVGeneric(modelName) {
  const filename = `${toSlug(modelName)}.webp`;
  const query    = `${modelName} front three quarter exterior press photo`;

  console.log(`\n  [EV exterior] "${query}" → ${filename}`);

  let candidates = [];
  try {
    candidates = await search(query);
  } catch (e) {
    console.log(`    ⚠ Search failed: ${e.message}`);
    return 'search_failed';
  }

  if (!candidates.length) { console.log('    ✗ No results'); return 'no_results'; }

  let webp = await fetchBestImage(candidates);

  if (!webp) {
    const fallbackQuery = `${modelName} exterior car`;
    console.log(`    ↩ Retrying with: "${fallbackQuery}"`);
    try {
      const fallbackCandidates = await search(fallbackQuery);
      await new Promise(r => setTimeout(r, 400));
      webp = await fetchBestImage(fallbackCandidates, true);
    } catch { /* ignore */ }
  }

  if (!webp) { console.log('    ✗ All candidates failed'); return 'all_failed'; }

  if (DRY_RUN) {
    console.log(`    ✓ [DRY RUN] Would overwrite ${filename} (${Math.round(webp.length / 1024)}KB)`);
    return 'dry_run';
  }

  await uploadToR2(filename, webp);
  console.log(`    ✓ Overwrote ${filename} (${Math.round(webp.length / 1024)}KB)`);
  return 'uploaded';
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  console.log('═'.repeat(60));
  console.log('Generation Image Scraper → Cloudflare R2');
  console.log('═'.repeat(60));
  if (DRY_RUN)         console.log('⚠  DRY RUN — no uploads will happen\n');
  if (!BING_KEY)       console.log('ℹ  No BING_SEARCH_KEY — using HTML fallback\n');
  if (CHINESE_EV_ONLY) console.log('ℹ  --chinese-ev-only: skipping generation images\n');

  const generationsPath = resolve(__dirname, '../../data/carGenerations.json');
  const generations     = JSON.parse(readFileSync(generationsPath, 'utf8'));

  // Build generation task list
  const tasks = [];
  for (const [modelName, gens] of Object.entries(generations)) {
    const brand       = modelName.split(' ')[0];
    const isChineseEV = CHINESE_EV_BRANDS.includes(brand);
    for (const gen of gens) {
      tasks.push({ modelName, genCode: gen.code, startYear: gen.startYear, isChineseEV });
    }
  }

  // Chinese EV models for generic re-scrape
  const chineseEVModels = Object.keys(generations).filter(name =>
    CHINESE_EV_BRANDS.includes(name.split(' ')[0])
  );

  const stats = { uploaded: 0, skipped: 0, dry_run: 0, no_results: 0, search_failed: 0, all_failed: 0 };

  // ── Step 1: Generation images ──────────────────────────────────────────────
  if (!CHINESE_EV_ONLY) {
    const toProcess = tasks.slice(0, LIMIT);
    console.log(`Processing ${toProcess.length} generation images…\n`);

    for (let i = 0; i < toProcess.length; i++) {
      const { modelName, genCode, startYear, isChineseEV } = toProcess[i];
      process.stdout.write(`[${i + 1}/${toProcess.length}] ${modelName} (${genCode})`);
      const result = await processGeneration(modelName, genCode, startYear, isChineseEV);
      stats[result] = (stats[result] || 0) + 1;
      if (i < toProcess.length - 1) await new Promise(r => setTimeout(r, DELAY_MS));
    }
  }

  // ── Step 2: Chinese EV exterior fix ───────────────────────────────────────
  console.log(`\n\nRe-scraping ${chineseEVModels.length} Chinese EV generic images (exterior fix)…\n`);
  for (let i = 0; i < chineseEVModels.length; i++) {
    process.stdout.write(`[${i + 1}/${chineseEVModels.length}] ${chineseEVModels[i]}`);
    const result = await processChineseEVGeneric(chineseEVModels[i]);
    stats[result] = (stats[result] || 0) + 1;
    await new Promise(r => setTimeout(r, DELAY_MS));
  }

  console.log('\n\n' + '═'.repeat(60));
  console.log('Done!');
  console.log('─'.repeat(60));
  for (const [k, v] of Object.entries(stats)) {
    if (v > 0) console.log(`${k.padEnd(16)}: ${v}`);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
