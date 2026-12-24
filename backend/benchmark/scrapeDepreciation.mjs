#!/usr/bin/env node
/**
 * scrapeDepreciation.mjs
 * Monthly AutoTrader scraper for the homepage value-retention ranking.
 * For each ICE/hybrid car in depreciationMSRP.json:
 *   - Cohort: registrations from currentYear - 4 through currentYear - 2
 *   - Mileage: 20,000–50,000 miles
 *   - Trade listings only
 *   - Scrape multiple pages and auto-scroll before extracting prices
 * Output: backend/benchmark/depreciation-prices-{YYYY-MM-DD}.json
 *
 * Usage: node backend/benchmark/scrapeDepreciation.mjs
 */

import puppeteer from 'puppeteer';
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const MSRP_FILE   = join(__dirname, '..', 'data', 'depreciationMSRP.json');
const OUTPUT_DIR  = __dirname;
const DATE_STR    = new Date().toISOString().slice(0, 10);
const OUTPUT_FILE = join(OUTPUT_DIR, `depreciation-prices-${DATE_STR}.json`);

const CURRENT_YEAR = new Date().getFullYear();
const TARGET_MIN_REGISTRATION_AGE_YEARS = 2;
const TARGET_MAX_REGISTRATION_AGE_YEARS = 4;
const YEAR_FROM    = CURRENT_YEAR - TARGET_MAX_REGISTRATION_AGE_YEARS;
const YEAR_TO      = CURRENT_YEAR - TARGET_MIN_REGISTRATION_AGE_YEARS;
const MILEAGE_FROM = 20000;
const MILEAGE_TO   = 50000;
const MIN_LISTINGS = 15;
const MIN_EXTRACTED_PRICES = 30;
const LOCAL_BROWSER_RESTART_EVERY = 30;
const SCRAPE_LIMIT = Number(process.env.SCRAPE_LIMIT || 0);
const PAGE_SIZE = 100;
const MAX_PAGES = Number(process.env.DEPRECIATION_MAX_PAGES || 5);

const cars = JSON.parse(readFileSync(MSRP_FILE, 'utf8'))
  .filter(c => !c.needs_msrp);

// ── URL builder ───────────────────────────────────────────────────────────────
function buildUrl(car, page = 1) {
  const params = new URLSearchParams({
    make:           car.make,
    model:          car.atModel || car.model,
    'year-from':    YEAR_FROM,
    'year-to':      YEAR_TO,
    'mileage-from': MILEAGE_FROM,
    'mileage-to':   MILEAGE_TO,
    'seller-type':  'trade',
    postcode:       'SW1A1AA',
    radius:         '1500',
    sort:           'relevance',
    page:           String(page),
    'page-size':    String(PAGE_SIZE),
  });
  return `https://www.autotrader.co.uk/car-search?${params}`;
}

// ── Stats (IQR outlier removal) ───────────────────────────────────────────────
function percentile(sorted, p) {
  const idx = (p / 100) * (sorted.length - 1);
  const lo  = Math.floor(idx);
  const hi  = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function computeStats(prices) {
  if (!prices.length) return null;
  const sorted   = [...prices].sort((a, b) => a - b);
  const q1       = percentile(sorted, 25);
  const q3       = percentile(sorted, 75);
  const iqr      = q3 - q1;
  const filtered = sorted.filter(p => p >= q1 - 2 * iqr && p <= q3 + 2 * iqr);
  if (!filtered.length) return null;
  return {
    count:     prices.length,
    usedCount: filtered.length,
    median:    Math.round(percentile(filtered, 50)),
    p25:       Math.round(percentile(filtered, 25)),
    p75:       Math.round(percentile(filtered, 75)),
  };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

function launchBrowser() {
  const executablePath = process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : (process.env.CHROME_PATH || '/usr/bin/google-chrome-stable');

  return puppeteer.launch({
    headless: 'new',
    executablePath,
    protocolTimeout: 120000,
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--memory-pressure-off',
    ],
  });
}

// ── Extract prices from page ──────────────────────────────────────────────────
async function extractPrices(page) {
  return page.evaluate(() => {
    const seen   = new Set();
    const prices = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const text = node.nodeValue || '';
      const m = text.match(/^£([\d,]+)$/);
      if (m) {
        const val = parseInt(m[1].replace(/,/g, ''), 10);
        if (val >= 1500 && val <= 150000) {
          const path = node.parentElement?.className?.slice(0, 30) || '';
          const key  = val + '|' + path;
          if (!seen.has(key)) {
            seen.add(key);
            prices.push(val);
          }
        }
      }
    }
    return prices;
  });
}

async function autoScroll(page) {
  await page.evaluate(async () => {
    await new Promise(resolve => {
      let totalHeight = 0;
      const distance = 600;
      const timer = setInterval(() => {
        const { scrollHeight } = document.body;
        window.scrollBy(0, distance);
        totalHeight += distance;

        if (totalHeight >= scrollHeight) {
          clearInterval(timer);
          resolve();
        }
      }, 200);
    });
  }).catch(() => {});
  await sleep(800);
}

// ── Count total listings ──────────────────────────────────────────────────────
async function extractListingCount(page) {
  return page.evaluate(() => {
    const body = document.body.innerText;
    const patterns = [
      /(\d[\d,]*)\s+results?\b/i,
      /(\d[\d,]*)\s+(?:used\s+)?cars?\s+(?:found|available|for sale)/i,
      /(\d[\d,]*)\s+listings?\b/i,
    ];
    for (const re of patterns) {
      const m = body.match(re);
      if (m) return parseInt(m[1].replace(/,/g, ''), 10);
    }
    return null;
  });
}

// ── Dismiss cookie banner ─────────────────────────────────────────────────────
async function dismissCookies(page) {
  await page.evaluate(() => {
    const btns = [...document.querySelectorAll('button, a')];
    const accept = btns.find(b => {
      const t = (b.innerText || b.textContent || '').toLowerCase();
      return t.includes('accept') || t.includes('agree') || t.includes('consent');
    });
    if (accept) accept.click();
  });
  await sleep(1000);
}

// ── Scrape one car using the shared local Puppeteer browser ───────────────────
async function scrapeOne(browser, car) {
  const firstPageUrl = buildUrl(car, 1);
  let page;
  try {
    page = await browser.newPage();
    await page.setViewport({ width: 1365, height: 900 });
    await page.goto(firstPageUrl, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
    await sleep(2000);
    await dismissCookies(page);
    await page.waitForSelector('article, [data-testid], .search-page__result', { timeout: 8000 }).catch(() => {});
    await autoScroll(page);

    const listingCount = await extractListingCount(page);
    const pageLimit = listingCount ? Math.min(MAX_PAGES, Math.max(1, Math.ceil(listingCount / PAGE_SIZE))) : MAX_PAGES;
    const allPrices = [];
    const visitedPages = [];

    for (let pageNumber = 1; pageNumber <= pageLimit; pageNumber++) {
      const pageUrl = buildUrl(car, pageNumber);
      if (pageNumber > 1) {
        await page.goto(pageUrl, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
        await sleep(1500);
        await dismissCookies(page);
        await page.waitForSelector('article, [data-testid], .search-page__result', { timeout: 8000 }).catch(() => {});
        await autoScroll(page);
      }

      const pagePrices = await extractPrices(page);
      if (pagePrices.length === 0) break;
      allPrices.push(...pagePrices);
      visitedPages.push(pageNumber);
    }

    const stats = computeStats(allPrices);
    const extractedPriceCount = allPrices.length;
    const lowConfidence = (listingCount !== null && listingCount < MIN_LISTINGS) ||
      (listingCount === null && extractedPriceCount < MIN_EXTRACTED_PRICES) ||
      (stats !== null && stats.usedCount < MIN_EXTRACTED_PRICES);

    console.log(
      `  ${car.car} — ${extractedPriceCount} prices extracted` +
      (listingCount ? ` (${listingCount} total listings)` : '') +
      (visitedPages.length ? ` across ${visitedPages.length} page${visitedPages.length === 1 ? '' : 's'}` : '') +
      (stats ? ` → median £${stats.median.toLocaleString()}` : ' → no data') +
      (lowConfidence ? ' ⚠ low confidence' : '')
    );

    return {
      prices: allPrices,
      stats,
      listingCount,
      extractedPriceCount,
      sampledPages: visitedPages.length,
      lowConfidence,
      url: firstPageUrl,
    };
  } catch (err) {
    console.warn(`  ⚠ Failed ${car.car}: ${err.message}`);
    return {
      prices: [],
      stats: null,
      listingCount: null,
      extractedPriceCount: 0,
      sampledPages: 0,
      lowConfidence: true,
      url: firstPageUrl,
      error: err.message,
    };
  } finally {
    if (page) await page.close().catch(() => {});
  }
}

// ── Load existing partial results for today ───────────────────────────────────
function loadPartialResults() {
  try {
    const existing = JSON.parse(readFileSync(OUTPUT_FILE, 'utf8'));
    if (existing.results && existing.results.length > 0) {
      console.log(`   Resuming from partial file: ${existing.results.length} cars already done`);
      return existing.results;
    }
  } catch {
    // No partial file — start fresh
  }
  return [];
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  console.log(`\n🔍 AutoTrader Depreciation Scraper — ${DATE_STR}`);
  console.log(
    `   Cohort: registrations ${YEAR_FROM}–${YEAR_TO}` +
    ` | Mileage: ${MILEAGE_FROM.toLocaleString()}–${MILEAGE_TO.toLocaleString()} miles | Trade only`
  );
  console.log(`   Scraping ${cars.length} cars\n`);

  // Resume support: skip already-scraped cars
  const results = loadPartialResults();
  const doneSet = new Set(results.map(r => r.car));
  const allRemaining = cars.filter(c => !doneSet.has(c.car));
  const remaining = SCRAPE_LIMIT > 0 ? allRemaining.slice(0, SCRAPE_LIMIT) : allRemaining;
  if (remaining.length < cars.length) {
    console.log(`   Skipping ${cars.length - remaining.length} already scraped, ${remaining.length} remaining\n`);
  }

  let browser = await launchBrowser();
  try {
    for (let i = 0; i < remaining.length; i++) {
      if (i > 0 && i % LOCAL_BROWSER_RESTART_EVERY === 0) {
        await browser.close().catch(() => {});
        browser = await launchBrowser();
      }

      const car = remaining[i];

      console.log(`\n[${results.length + 1}/${cars.length}] ${car.car}`);
      const result = await scrapeOne(browser, car);

      results.push({
        car:           car.car,
        make:          car.make,
        model:         car.model,
        atMedian:      result.stats?.median ?? null,
        atP25:         result.stats?.p25 ?? null,
        atP75:         result.stats?.p75 ?? null,
        rawPriceCount: result.extractedPriceCount,
        priceCount:    result.extractedPriceCount,
        filteredPriceCount: result.stats?.usedCount ?? null,
        sampledPages:  result.sampledPages,
        listingCount:  result.listingCount,
        sourceStatus:  result.error ? 'failed' : result.lowConfidence ? 'low-confidence' : 'ok',
        lowConfidence: result.lowConfidence,
        url:           result.url,
        error:         result.error ?? null,
      });

      // Incremental save after every car
      writeFileSync(OUTPUT_FILE, JSON.stringify({
        scrapedAt:     new Date().toISOString(),
        ageWindow:     {
          yearFrom: YEAR_FROM,
          yearTo: YEAR_TO,
          centeredAgeYears: 3,
          minRegistrationAgeYears: TARGET_MIN_REGISTRATION_AGE_YEARS,
          maxRegistrationAgeYears: TARGET_MAX_REGISTRATION_AGE_YEARS,
        },
        mileage:       { from: MILEAGE_FROM, to: MILEAGE_TO },
        sellerType:    'trade',
        maxPages:      MAX_PAGES,
        minListings:   MIN_LISTINGS,
        minExtractedPrices: MIN_EXTRACTED_PRICES,
        status:        results.length >= cars.length ? 'complete' : 'partial',
        completedCars: results.length,
        totalCars:     cars.length,
        results,
      }, null, 2));

      await sleep(2000 + Math.random() * 1500);
    }
  } finally {
    await browser.close().catch(() => {});
  }

  console.log(`\n✅ Scrape complete. Output: ${OUTPUT_FILE}`);
  console.log(`   ${results.filter(r => !r.lowConfidence && r.atMedian).length} cars with sufficient data`);
  console.log(`   ${results.filter(r => r.lowConfidence).length} low-confidence (< ${MIN_LISTINGS} listings)`);
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
