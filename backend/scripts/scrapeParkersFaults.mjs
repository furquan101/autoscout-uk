#!/usr/bin/env node
/**
 * Scrape Parkers.co.uk for known faults and weaknesses for all UK car models.
 *
 * Uses direct HTTP fetch + cheerio — no Browserbase or browser required.
 *
 * Two-pass per model:
 *   1. /{make}/{model}/reviews/  → extract CONS per generation + used-review URLs
 *   2. Most recent /{make}/{model}/{body-YYYY}/used-review/ → structured "Top N problems" list
 *
 * Redis key: parkers-faults:{make}-{model}  TTL: 30 days
 *
 * Run:    node --env-file=backend/.env backend/scripts/scrapeParkersFaults.mjs
 * Resume: node --env-file=backend/.env backend/scripts/scrapeParkersFaults.mjs --resume
 */

import { Redis } from '@upstash/redis';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import * as cheerio from 'cheerio';

const redis = new Redis({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const RESUME = process.argv.includes('--resume');
const PROGRESS_FILE = 'backend/data/parkersFaultsProgress.json';

const ALL_MODELS = JSON.parse(readFileSync('backend/data/parkersModels.json', 'utf8'));
const EXCLUDED = new Set(['bugatti','lamborghini','ferrari','mclaren','rolls-royce','bentley',
  'aston-martin','lotus','tvr','noble','morgan','caterham','maybach',
  'daewoo','saab','rover','hummer','dodge','cadillac','chevrolet','chrysler','corvette',
  'perodua','proton','changan','chery','gwm','gwm-ora','geely','skywell','lynk-co',
  'leapmotor','xpeng','kgm','omoda','jaecoo','ssangyong']);
const MODELS = ALL_MODELS.filter(m => !EXCLUDED.has(m.make));

// Body style priority — prefer standard variants over performance/special editions
const BODY_PRIORITY = ['hatchback', 'saloon', 'estate', 'suv', 'crossover', 'mpv', 'coupe', 'convertible'];
const PERF_SLUGS = /\b(rs|gti|gti-plus|st|r-line|amg|m3|m5|type-r|vrs|hot|sport-back|sportback|s-line|cupra|cooper-s|macan-s|gr|nurburgring)\b/i;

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
 * Extract all JSON-LD schema blocks from HTML.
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
 * Pick the best used-review URL from a list.
 * Prefer standard body styles, highest year, non-performance variants.
 */
function pickBestUsedReview(urls) {
  if (!urls.length) return null;

  const parsed = urls.map(url => {
    const m = url.match(/\/([a-z-]+)-(\d{4})\/used-review\//);
    if (!m) return null;
    return { url, body: m[1], year: parseInt(m[2]) };
  }).filter(Boolean);

  if (!parsed.length) return null;

  parsed.sort((a, b) => {
    const aPerfPenalty = PERF_SLUGS.test(a.body) ? 1 : 0;
    const bPerfPenalty = PERF_SLUGS.test(b.body) ? 1 : 0;
    if (aPerfPenalty !== bPerfPenalty) return aPerfPenalty - bPerfPenalty;

    const aBodyPrio = BODY_PRIORITY.findIndex(s => a.body.includes(s));
    const bBodyPrio = BODY_PRIORITY.findIndex(s => b.body.includes(s));
    const aP = aBodyPrio === -1 ? 99 : aBodyPrio;
    const bP = bBodyPrio === -1 ? 99 : bBodyPrio;
    if (aP !== bP) return aP - bP;

    return b.year - a.year;
  });

  return parsed[0].url;
}

/**
 * Scrape /{make}/{model}/review/ for CONS (negativeNotes in JSON-LD)
 * and /{make}/{model}/reviews/ for used-review links.
 */
/**
 * Extract cons from the HTML CONS section (div with text "CONS" followed by ul/p).
 * Parkers no longer populates JSON-LD negativeNotes, so this is the primary method.
 */
function extractHtmlCons($) {
  const items = new Set();
  $('div').each((_, el) => {
    if ($( el).text().trim() !== 'CONS') return;
    const parent = $(el).parent();
    // Modern format: <ul><li><strong>text</strong></li></ul>
    parent.find('ul li').each((_, li) => {
      const t = $(li).text().trim();
      if (t.length >= 5 && t.length <= 150) items.add(t);
    });
    // Older format: single <p> with comma-separated cons
    if (!items.size) {
      parent.find('p').each((_, p) => {
        const t = $(p).text().trim();
        if (t.length < 5) return;
        // If short enough to be a single con, add directly
        if (t.length <= 150 && !t.includes(',')) {
          items.add(t);
        } else {
          // Split by comma for older "Awkward looks, firm ride, poor economy" format
          t.split(',').map(s => s.trim()).filter(s => s.length >= 5 && s.length <= 120)
            .forEach(s => items.add(s.charAt(0).toUpperCase() + s.slice(1)));
        }
      });
    }
  });
  return [...items].slice(0, 12);
}

async function scrapeReviewsIndex(make, model) {
  // Fetch /review/ for cons and used-review links
  const reviewUrl = `https://www.parkers.co.uk/${make}/${model}/review/`;
  const reviewHtml = await fetchPage(reviewUrl);

  // Fetch /reviews/ for used-review links
  const reviewsUrl = `https://www.parkers.co.uk/${make}/${model}/reviews/`;
  const reviewsHtml = await fetchPage(reviewsUrl);

  if (!reviewHtml && !reviewsHtml) return null;

  const consItems = new Set();

  if (reviewHtml) {
    const $r = cheerio.load(reviewHtml);

    // ── Primary: HTML CONS section (div.--cons + ul li / p) ─────────────────
    extractHtmlCons($r).forEach(s => consItems.add(s));

    // ── Fallback: JSON-LD negativeNotes (older pages) ────────────────────────
    if (!consItems.size) {
      for (const schema of extractSchemaOrg(reviewHtml)) {
        const neg = schema?.negativeNotes;
        if (typeof neg === 'string' && neg.length > 5) {
          neg.split(/\n/).map(s => s.trim()).filter(s => s.length >= 10 && s.length <= 120)
            .forEach(s => consItems.add(s));
        }
      }
    }
  }

  // ── Collect used-review links from /reviews/ listing ──────────────────────
  const usedReviewLinks = [];
  for (const html of [reviewsHtml, reviewHtml].filter(Boolean)) {
    const $ = cheerio.load(html);
    const h1 = $('h1').first().text().trim();
    if (/page not found|404/i.test(h1)) continue;
    $('a[href*="used-review"]').each((_, el) => {
      const href = $(el).attr('href');
      if (href) {
        const full = href.startsWith('http') ? href : `https://www.parkers.co.uk${href}`;
        if (!usedReviewLinks.includes(full)) usedReviewLinks.push(full);
      }
    });
  }

  const cons = [...consItems].slice(0, 12);
  // Return only if we got something useful
  if (cons.length === 0 && usedReviewLinks.length === 0) return null;
  return { cons, usedReviewLinks };
}

/**
 * Scrape a used-review page for its structured "Top N problems" list.
 */
async function scrapeUsedReview(url) {
  const html = await fetchPage(url);
  if (!html) return null;

  const $ = cheerio.load(html);
  const h1 = $('h1').first().text().trim();
  if (/page not found|404/i.test(h1)) return null;

  const bodyText = $('body').text().replace(/\s+/g, ' ');
  const hasFaultSection = /(?:known faults?|common problems?|top \d+ problems?)/i.test(bodyText);
  if (!hasFaultSection) return null;

  const AD_WORDS = /sponsored|friday plans|neuropathy|retirement|cognitive decline|learn more|shop now|daily drink|medications|seniors|subscribe/i;
  const NUM_PREFIX = /^\d{1,2}\s*[.–\-]\s*/;

  // ── Strategy 1: h3/h4 numbered headings ("1 – Wet belt failure" / "1. Emission control problems") ──
  const numberedHeadings = $('h3, h4').map((_, el) => {
    return ($(el).contents().first().text() || $(el).text()).trim();
  }).get()
    .filter(t => NUM_PREFIX.test(t))
    .map(t => t.replace(NUM_PREFIX, '').trim())
    .map(t => t.split(/ [–\-] /)[0].trim())  // strip trailing " – especially on diesels"
    .map(t => t.split(/[!?]/)[0].trim())
    .filter(t => t.length >= 5 && t.length <= 100 && !AD_WORDS.test(t));

  if (numberedHeadings.length) return { knownFaults: numberedHeadings };

  // ── Strategy 2: <p>/<strong> numbered items inside the "known faults" h2 section ──
  // Parkers also uses: <p>1. KNOCKING FRONT SUSPENSION</p><strong>1. KNOCKING…</strong>
  const faultItems = new Map(); // key: number, value: text (dedup p+strong)
  let inFaultSection = false;
  $('h2, p, strong').each((_, el) => {
    const text = $(el).text().trim();
    if (el.name === 'h2') {
      inFaultSection = /known faults?|common problems?|top \d+ problems?/i.test(text);
      return;
    }
    if (!inFaultSection || !NUM_PREFIX.test(text)) return;
    const m = text.match(/^(\d{1,2})\s*[.–\-]\s*(.+)/);
    if (!m) return;
    const n = parseInt(m[1]);
    const raw = m[2].trim().split(/ [–\-] /)[0].split(/[!?]/)[0].trim();
    // Title-case if all-caps
    const clean = /^[A-Z\s\d()\-/]+$/.test(raw)
      ? raw.charAt(0) + raw.slice(1).toLowerCase()
      : raw;
    if (n >= 1 && n <= 15 && clean.length >= 5 && clean.length <= 100 && !AD_WORDS.test(clean)) {
      if (!faultItems.has(n)) faultItems.set(n, clean);
    }
  });

  if (faultItems.size) {
    const knownFaults = [...faultItems.entries()].sort((a, b) => a[0] - b[0]).map(e => e[1]).slice(0, 12);
    return { knownFaults };
  }

  // ── Strategy 3: body text regex fallback ──
  const knownFaults = [...bodyText.matchAll(/(?<!\d)([1-9]|1[0-5])\s*[.–\-]\s*([A-Z][a-zA-Z\s]{5,80}?)(?=[.!?\n]|\s{2,}|$)/g)]
    .map(m => ({ n: parseInt(m[1]), text: m[2].trim() }))
    .filter(f => f.n >= 1 && f.n <= 15 && !AD_WORDS.test(f.text))
    .sort((a, b) => a.n - b.n)
    .map(f => f.text)
    .slice(0, 12);

  return { knownFaults };
}

// ─── Main ─────────────────────────────────────────────────────────────────────
const progress = RESUME && existsSync(PROGRESS_FILE)
  ? JSON.parse(readFileSync(PROGRESS_FILE, 'utf8'))
  : { done: [], failed: [] };

const doneSet = new Set(progress.done);
const remaining = MODELS.filter(m => !doneSet.has(`${m.make}/${m.model}`));

console.log(`Parkers faults scraper: ${MODELS.length} models total`);
console.log(`Already done: ${progress.done.length}, remaining: ${remaining.length}`);
console.log(`Started: ${new Date().toLocaleTimeString('en-GB')}\n`);

let success = 0, withFaults = 0, withCons = 0, failed = 0;
const startTime = Date.now();

for (let i = 0; i < remaining.length; i++) {
  const { make, model } = remaining[i];
  const key = `${make}/${model}`;

  process.stdout.write(`[${i + 1}/${remaining.length}] ${key.padEnd(40)} `);

  // Step 1: scrape reviews index
  const reviewsData = await scrapeReviewsIndex(make, model);

  if (!reviewsData) {
    process.stdout.write(`❌  no reviews page\n`);
    progress.failed.push(key);
    failed++;
    if ((i + 1) % 10 === 0) writeFileSync(PROGRESS_FILE, JSON.stringify(progress, null, 2));
    if (i < remaining.length - 1) await sleep(1000 + Math.random() * 500);
    continue;
  }

  const { cons, usedReviewLinks } = reviewsData;
  let knownFaults = [];

  // Step 2: scrape best used-review page (if available)
  const bestUsedReview = pickBestUsedReview(usedReviewLinks);
  if (bestUsedReview) {
    await sleep(600 + Math.random() * 400);
    const usedData = await scrapeUsedReview(bestUsedReview);
    if (usedData) knownFaults = usedData.knownFaults || [];
  }

  const hasCons = cons.length > 0;
  const hasFaults = knownFaults.length > 0;

  if (!hasCons && !hasFaults) {
    process.stdout.write(`⚠️   no data\n`);
    progress.failed.push(key);
    failed++;
  } else {
    const redisKey = `parkers-faults:${make}-${model}`;
    await redis.set(redisKey, { cons, knownFaults, source: 'parkers', scrapedAt: new Date().toISOString() }, { ex: 30 * 24 * 60 * 60 });
    process.stdout.write(`✅   cons:${cons.length} faults:${knownFaults.length}\n`);
    progress.done.push(key);
    success++;
    if (hasCons) withCons++;
    if (hasFaults) withFaults++;
  }

  if ((i + 1) % 10 === 0) {
    writeFileSync(PROGRESS_FILE, JSON.stringify(progress, null, 2));
    const elapsed = ((Date.now() - startTime) / 60000).toFixed(1);
    const rate = (i + 1) / ((Date.now() - startTime) / 1000);
    const rem = Math.round((remaining.length - i - 1) / rate);
    console.log(`  [checkpoint] ${success} ok (${withCons} w/cons, ${withFaults} w/faults), ${failed} failed in ${elapsed}min — ~${Math.round(rem / 60)}min remaining`);
  }

  if (i < remaining.length - 1) await sleep(1000 + Math.random() * 500);
}

writeFileSync(PROGRESS_FILE, JSON.stringify(progress, null, 2));
const total = ((Date.now() - startTime) / 60000).toFixed(1);
console.log(`\nCompleted: ${new Date().toLocaleTimeString('en-GB')}`);
console.log(`Result: ${success} scraped (${withCons} with cons, ${withFaults} with fault lists), ${failed} failed in ${total}min`);
process.exit(0);
