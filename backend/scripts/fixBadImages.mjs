#!/usr/bin/env node
/**
 * fixBadImages.mjs
 * Re-scrape specific images that have bad angles (boot shots, interiors, etc.)
 *
 * Usage:
 *   node backend/scripts/fixBadImages.mjs bmw_3_series_g20.webp audi_a4_b9.webp
 *   node backend/scripts/fixBadImages.mjs --dry-run bmw_3_series_g20.webp
 */

import axios from 'axios';
import sharp from 'sharp';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import 'dotenv/config';

const __dirname = dirname(fileURLToPath(import.meta.url));

const DRY_RUN = process.argv.includes('--dry-run');
const FILES   = process.argv.slice(2).filter(a => !a.startsWith('--'));

if (!FILES.length) {
  console.error('Usage: node backend/scripts/fixBadImages.mjs <file1.webp> [file2.webp ...]');
  process.exit(1);
}

const r2 = new S3Client({
  region: 'auto',
  endpoint: process.env.R2_ENDPOINT,
  credentials: {
    accessKeyId:     process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});
const BUCKET = process.env.R2_BUCKET || 'autoscout-car-images';

// Load carGenerations for year lookup
let carGenerations = {};
try {
  carGenerations = JSON.parse(readFileSync(resolve(__dirname, '../../data/carGenerations.json'), 'utf8'));
} catch { /* optional */ }

// Build a flat map: slug → { modelName, code, startYear }
const genMap = new Map();
for (const [modelName, genList] of Object.entries(carGenerations)) {
  for (const gen of genList) {
    // mirror simplify+toSlug from generationImageScraper
    const slug = toSlugBasic(modelName) + '_' + gen.code;
    genMap.set(slug, { modelName, code: gen.code, startYear: gen.startYear });
  }
}

function toSlugBasic(name) {
  return name.toLowerCase()
    .replace(/vauxhall\/opel/gi, 'vauxhall')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/[!#.+]/g, '')
    .trim();
}

// Convert slug back to human-readable name for search queries.
// Uses carGenerations.json to look up the exact model name and start year.
function slugToName(slug) {
  const base = slug.replace(/\.webp$/, '');
  const genInfo = genMap.get(base);
  if (genInfo) {
    return { name: genInfo.modelName, code: genInfo.code, startYear: genInfo.startYear };
  }
  // Fallback: parse slug manually
  // e.g. "bmw_3_series_g20.webp" → name="bmw 3 series", code="g20"
  const match = base.match(/^(.+)_([a-z]{1,4}\d*[a-z]?\d*)$/i);
  if (match) {
    return { name: match[1].replace(/_/g, ' '), code: match[2], startYear: null };
  }
  return { name: base.replace(/_/g, ' '), code: '', startYear: null };
}

async function searchHtml(query, size = 'large') {
  // size: 'large' (800px+) or 'wallpaper' (1920px+ forced)
  const filters = `filterui:imagesize-${size}+filterui:photo-photo+filterui:aspect-wide`;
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
  const urls = [];
  for (const m of decoded.matchAll(/"murl":"(https?:[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/gi)) {
    urls.push(m[1]);
    if (urls.length >= 15) break;
  }
  return urls;
}

async function tryUrl(url, relaxAspect = false) {
  if (url.match(/\.(svg|gif)(\?|$)/i)) return null;
  if (url.includes('placeholder') || url.includes('logo')) return null;
  try {
    const raw = Buffer.from((await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: 15000,
      headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://www.bing.com/' },
      maxContentLength: 15 * 1024 * 1024,
    })).data);

    const meta = await sharp(raw).metadata();
    const { width = 0, height = 1 } = meta;
    if (width < 900) {
      console.log(`    ⚠ Too low-res (${width}×${height})`);
      return null;
    }
    if (!relaxAspect) {
      const ratio = width / height;
      if (ratio < 1.2 || ratio > 2.8) {
        console.log(`    ⚠ Bad aspect ${ratio.toFixed(2)} (${width}×${height})`);
        return null;
      }
    }
    const webp = await sharp(raw)
      .resize(1400, null, { withoutEnlargement: true })
      .webp({ quality: 88 })
      .toBuffer();
    if (webp.length < 40 * 1024) {
      console.log(`    ⚠ Too small output (${Math.round(webp.length / 1024)}KB)`);
      return null;
    }
    return webp;
  } catch (e) {
    console.log(`    ⚠ Failed: ${e.message.slice(0, 80)}`);
    return null;
  }
}

async function fixFile(filename) {
  const { name, code, startYear } = slugToName(filename);
  const yearPrefix = startYear ? `${startYear} ` : '';

  // Each query is { q, size, relax } — try wallpaper size first (1920px+), then large
  const queries = [
    { q: `${yearPrefix}${name} front three quarter exterior`,    size: 'wallpaper', relax: false },
    { q: `${yearPrefix}${name} front three quarter exterior`,    size: 'large',     relax: false },
    { q: `${yearPrefix}${name} front exterior car`,              size: 'large',     relax: false },
    { q: `${name} exterior car`,                                  size: 'large',     relax: true  },
  ];

  console.log(`\n[${filename}] → name: "${name}", code: "${code}", year: ${startYear || 'unknown'}`);

  for (let qi = 0; qi < queries.length; qi++) {
    const { q, size, relax } = queries[qi];
    const relaxAspect = relax;
    console.log(`  Trying (${qi + 1}/${queries.length}): "${q}" [${size}]${relaxAspect ? ' [relaxed aspect]' : ''}`);

    let urls;
    try {
      urls = await searchHtml(q, size);
    } catch (e) {
      console.log(`    ⚠ Search failed: ${e.message}`);
      continue;
    }

    for (const url of urls) {
      const webp = await tryUrl(url, relaxAspect);
      if (!webp) continue;

      console.log(`    ✓ Found good image (${Math.round(webp.length / 1024)}KB)`);

      if (DRY_RUN) {
        console.log(`    [DRY RUN] Would upload ${filename}`);
        return true;
      }

      await r2.send(new PutObjectCommand({
        Bucket: BUCKET,
        Key: filename,
        Body: webp,
        ContentType: 'image/webp',
        CacheControl: 'public, max-age=31536000, immutable',
      }));
      console.log(`    ✓ Uploaded ${filename}`);
      return true;
    }

    await new Promise(r => setTimeout(r, 500));
  }

  console.log(`  ✗ Could not find a good replacement for ${filename}`);
  return false;
}

let fixed = 0, failed = 0;
for (const file of FILES) {
  const ok = await fixFile(file.endsWith('.webp') ? file : file + '.webp');
  if (ok) fixed++; else failed++;
  await new Promise(r => setTimeout(r, 700));
}

console.log(`\nDone — fixed: ${fixed}, failed: ${failed}`);
