#!/usr/bin/env node
/**
 * Scrape Parkers.co.uk for insurance group, road tax, and expert rating
 * for all 772 UK-relevant car models. Stores results in Redis.
 *
 * Uses direct HTTP fetch + cheerio — no Browserbase or browser required.
 * Each model page: /{make}/{model}/review/ — ~1-2s per model with rate limiting
 * Full run: ~772 models × ~1.5s = ~20 minutes
 *
 * Run: node --env-file=backend/.env backend/scripts/scrapeParkers.mjs
 * Resume: node --env-file=backend/.env backend/scripts/scrapeParkers.mjs --resume
 */

import { Redis } from '@upstash/redis';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import * as cheerio from 'cheerio';

const redis = new Redis({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const RESUME = process.argv.includes('--resume');
const PROGRESS_FILE = 'backend/data/parkersProgress.json';

const ALL_MODELS = JSON.parse(readFileSync('backend/data/parkersModels.json', 'utf8'));
const EXCLUDED = new Set(['bugatti','lamborghini','ferrari','mclaren','rolls-royce','bentley',
  'aston-martin','lotus','tvr','noble','morgan','caterham','maybach',
  'daewoo','saab','rover','hummer','dodge','cadillac','chevrolet','chrysler','corvette',
  'perodua','proton','changan','chery','gwm','gwm-ora','geely','skywell','lynk-co',
  'leapmotor','xpeng','kgm','omoda','jaecoo','ssangyong']);
const MODELS = ALL_MODELS.filter(m => !EXCLUDED.has(m.make));

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-GB,en;q=0.9',
};

/**
 * Fetch a Parkers page, returning HTML string or null on failure.
 */
async function fetchPage(url) {
  try {
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
    if (res.status === 404 || res.status === 403) return null;
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

/**
 * Extract JSON-LD schema blocks from HTML.
 */
function extractSchemaOrg(html) {
  const results = [];
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    try { results.push(JSON.parse(m[1])); } catch { /* skip malformed */ }
  }
  return results;
}

/**
 * Scrape a single Parkers model review page.
 * Returns { insuranceGroup, roadTax, expertRating, mpg, source } or null on failure.
 */
async function scrapeModel(make, model, url) {
  const html = await fetchPage(url);
  if (!html) return null;

  const $ = cheerio.load(html);

  // Check for 404 in page content
  const h1 = $('h1').first().text().trim();
  if (/page not found|404/i.test(h1)) return null;

  // ── Expert rating ──────────────────────────────────────────────────────────
  // From <span class='star-rating__text'>4.0</span>
  let expertRating = null;
  const ratingText = $('.star-rating__text').first().text().trim();
  if (ratingText) expertRating = parseFloat(ratingText) || null;

  // Fallback: JSON-LD ratingValue
  if (!expertRating) {
    for (const schema of extractSchemaOrg(html)) {
      const rv = schema?.aggregateRating?.ratingValue ?? schema?.ratingValue;
      if (rv) { expertRating = parseFloat(rv); break; }
    }
  }

  // ── Insurance group ────────────────────────────────────────────────────────
  // <th class="summary-table__heading">Insurance group</th>
  // <td class="summary-table__description">2 - 30</td>
  let insuranceGroup = null;
  $('tr.summary-table__row').each((_, row) => {
    const heading = $(row).find('th.summary-table__heading').text().trim();
    if (/insurance group/i.test(heading)) {
      const val = $(row).find('td.summary-table__description').first().text().trim();
      if (val) insuranceGroup = val.replace(/\s+/g, ' ');
    }
  });

  // ── Road tax ───────────────────────────────────────────────────────────────
  let roadTax = null;
  $('tr.summary-table__row').each((_, row) => {
    const heading = $(row).find('th.summary-table__heading').text().trim();
    if (/road tax/i.test(heading)) {
      const val = $(row).find('td.summary-table__description').text();
      const m = val.match(/£(\d+(?:,\d+)?)/);
      if (m) roadTax = parseInt(m[1].replace(/,/g, ''), 10);
    }
  });

  // ── MPG ────────────────────────────────────────────────────────────────────
  // JSON-LD: "fuelEfficiency":{"maxValue":65.7,"minValue":40.4,"unitText":"mpg"}
  let mpg = null;
  for (const schema of extractSchemaOrg(html)) {
    const fe = schema?.fuelEfficiency;
    if (fe?.unitText?.toLowerCase() === 'mpg') {
      mpg = fe.maxValue ?? fe.minValue ?? null;
      break;
    }
  }
  // Fallback: first mpg number in raw HTML (cheerio text() may split across elements)
  if (!mpg) {
    const mpgMatch = html.match(/(\d+\.?\d*)\s*mpg/i);
    if (mpgMatch) mpg = parseFloat(mpgMatch[1]);
  }

  if (!expertRating && !roadTax && !insuranceGroup) return null;

  return {
    expertRating,
    roadTax,
    insuranceGroup,
    mpg,
    source: 'parkers',
    scrapedAt: new Date().toISOString(),
  };
}

/** Redis key: parkers:{make-model} */
function toKey(make, model) {
  return `parkers:${make}-${model}`;
}

// ─── Main ─────────────────────────────────────────────────────────────────────
const progress = RESUME && existsSync(PROGRESS_FILE)
  ? JSON.parse(readFileSync(PROGRESS_FILE, 'utf8'))
  : { done: [], failed: [] };

const donSet = new Set(progress.done);
const remaining = MODELS.filter(m => !donSet.has(`${m.make}/${m.model}`));

console.log(`Parkers scraper: ${MODELS.length} models total`);
console.log(`Already done: ${progress.done.length}, remaining: ${remaining.length}`);
console.log(`Started: ${new Date().toLocaleTimeString('en-GB')}\n`);

let success = 0;
let failed = 0;
const startTime = Date.now();

for (let i = 0; i < remaining.length; i++) {
  const { make, model, url } = remaining[i];
  const key = `${make}/${model}`;

  process.stdout.write(`[${i + 1}/${remaining.length}] ${key.padEnd(35)} `);

  const result = await scrapeModel(make, model, url);

  if (result) {
    await redis.set(toKey(make, model), result, { ex: 30 * 24 * 60 * 60 }); // 30-day TTL
    process.stdout.write(`✅  ins:${result.insuranceGroup || '—'}  tax:£${result.roadTax || '—'}  rating:${result.expertRating || '—'}  mpg:${result.mpg || '—'}\n`);
    progress.done.push(key);
    success++;
  } else {
    process.stdout.write(`❌  no data\n`);
    progress.failed.push(key);
    failed++;
  }

  // Save progress every 10 cars
  if ((i + 1) % 10 === 0) {
    writeFileSync(PROGRESS_FILE, JSON.stringify(progress, null, 2));
    const elapsed = ((Date.now() - startTime) / 60000).toFixed(1);
    const rate = (i + 1) / ((Date.now() - startTime) / 1000);
    const remaining_s = Math.round((remaining.length - i - 1) / rate);
    console.log(`  [checkpoint] ${success} ok, ${failed} failed in ${elapsed}min — ~${Math.round(remaining_s / 60)}min remaining`);
  }

  // Rate limit: 1-1.5s between requests (randomised to appear human)
  if (i < remaining.length - 1) await sleep(1000 + Math.random() * 500);
}

writeFileSync(PROGRESS_FILE, JSON.stringify(progress, null, 2));
const total = ((Date.now() - startTime) / 60000).toFixed(1);
console.log(`\nCompleted: ${new Date().toLocaleTimeString('en-GB')}`);
console.log(`Result: ${success} scraped, ${failed} failed in ${total}min`);
process.exit(0);
