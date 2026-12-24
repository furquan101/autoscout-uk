#!/usr/bin/env node
/**
 * AutoTrader Benchmark Scraper
 * Collects real listing prices for 25 benchmark cars across two mileage brackets.
 * Used to validate our financial engine predictions against the real UK used-car market.
 *
 * Usage: node benchmark/scrapeAutoTrader.js
 * Output: benchmark/autotrader-prices-{date}.json
 */

const puppeteer = require('backend/node_modules/puppeteer');
const fs = require('fs');
const path = require('path');

const OUTPUT_DIR = path.join(__dirname);
const OUTPUT_FILE = path.join(OUTPUT_DIR, `autotrader-prices-${new Date().toISOString().slice(0, 10)}.json`);

// ── Benchmark car set ────────────────────────────────────────────────────────
// Spread across reliability tiers. AT make/model values must match AutoTrader's
// exact search terms (URL encoded).
const BENCHMARK_CARS = [
  // ── Tier A: High reliability (ADAC top / low NHTSA penalty) ──────────────
  { car: 'Toyota Yaris',       make: 'Toyota',      model: 'Yaris',     fuel: 'Petrol',   yearFrom: 2020, yearTo: 2022, tier: 'A' },
  { car: 'Toyota Corolla',     make: 'Toyota',      model: 'Corolla',   fuel: 'Petrol',   yearFrom: 2020, yearTo: 2022, tier: 'A' },
  { car: 'Honda Jazz',         make: 'Honda',       model: 'Jazz',      fuel: 'Petrol',   yearFrom: 2020, yearTo: 2022, tier: 'A' },
  { car: 'Mazda 3',            make: 'Mazda',       model: '3',         fuel: 'Petrol',   yearFrom: 2019, yearTo: 2022, tier: 'A' },
  { car: 'Skoda Octavia',      make: 'Skoda',       model: 'Octavia',   fuel: 'Petrol',   yearFrom: 2020, yearTo: 2022, tier: 'A' },

  // ── Tier B: Average reliability ───────────────────────────────────────────
  { car: 'Ford Focus',         make: 'Ford',        model: 'Focus',     fuel: 'Petrol',   yearFrom: 2019, yearTo: 2021, tier: 'B' },
  { car: 'Volkswagen Golf',    make: 'Volkswagen',  model: 'Golf',      fuel: 'Petrol',   yearFrom: 2020, yearTo: 2022, tier: 'B' },
  { car: 'BMW 3 Series',       make: 'BMW',         model: '3 Series',  fuel: 'Petrol',   yearFrom: 2020, yearTo: 2022, tier: 'B' },
  { car: 'Hyundai Tucson',     make: 'Hyundai',     model: 'Tucson',    fuel: 'Petrol',   yearFrom: 2020, yearTo: 2022, tier: 'B' },
  { car: 'Kia Sportage',       make: 'Kia',         model: 'Sportage',  fuel: 'Petrol',   yearFrom: 2020, yearTo: 2022, tier: 'B' },

  // ── Tier C: Below average reliability (known faults / high NHTSA) ─────────
  { car: 'Alfa Romeo Giulia',  make: 'Alfa Romeo',  model: 'Giulia',    fuel: 'Petrol',   yearFrom: 2019, yearTo: 2021, tier: 'C' },
  { car: 'Land Rover Discovery Sport', make: 'Land Rover', model: 'Discovery Sport', fuel: 'Diesel', yearFrom: 2019, yearTo: 2021, tier: 'C' },
  { car: 'Range Rover Evoque', make: 'Land Rover',  model: 'Range Rover Evoque', fuel: 'Diesel', yearFrom: 2019, yearTo: 2021, tier: 'C' },
  { car: 'Jeep Renegade',      make: 'Jeep',        model: 'Renegade',  fuel: 'Petrol',   yearFrom: 2019, yearTo: 2021, tier: 'C' },
  { car: 'Renault Captur',     make: 'Renault',     model: 'Captur',    fuel: 'Petrol',   yearFrom: 2019, yearTo: 2021, tier: 'C' },

  // ── Tier D: EV comparison ─────────────────────────────────────────────────
  { car: 'Tesla Model 3',      make: 'Tesla',       model: 'Model 3',   fuel: 'Electric', yearFrom: 2020, yearTo: 2022, tier: 'D' },
  { car: 'Volkswagen ID.3',    make: 'Volkswagen',  model: 'ID.3',      fuel: 'Electric', yearFrom: 2021, yearTo: 2023, tier: 'D' },
  { car: 'Kia EV6',            make: 'Kia',         model: 'EV6',       fuel: 'Electric', yearFrom: 2022, yearTo: 2023, tier: 'D' },
  { car: 'Nissan Leaf',        make: 'Nissan',      model: 'Leaf',      fuel: 'Electric', yearFrom: 2020, yearTo: 2022, tier: 'D' },
  { car: 'Hyundai IONIQ 5',    make: 'Hyundai',     model: 'Ioniq 5',   fuel: 'Electric', yearFrom: 2022, yearTo: 2023, tier: 'D' },

  // ── Fault calibration pairs (same model, different year/engine) ───────────
  // VW Golf 1.4 TSI (DSG fault era 2016-2018) vs clean gen
  { car: 'Volkswagen Golf 2017', make: 'Volkswagen', model: 'Golf', fuel: 'Petrol', yearFrom: 2016, yearTo: 2018, tier: 'FAULT_TEST', note: 'DSG fault years' },
  { car: 'Volkswagen Golf 2021', make: 'Volkswagen', model: 'Golf', fuel: 'Petrol', yearFrom: 2020, yearTo: 2022, tier: 'FAULT_TEST', note: 'Clean gen' },
  // Ford Focus 1.0 EcoBoost (wet belt failure era) vs clean
  { car: 'Ford Focus 2015',    make: 'Ford',        model: 'Focus',  fuel: 'Petrol', yearFrom: 2014, yearTo: 2016, tier: 'FAULT_TEST', note: 'EcoBoost wet belt era' },
  { car: 'Ford Focus 2020',    make: 'Ford',        model: 'Focus',  fuel: 'Petrol', yearFrom: 2019, yearTo: 2021, tier: 'FAULT_TEST', note: 'Post-fix gen' },
];

// Mileage brackets — we run each car twice
const MILEAGE_BRACKETS = [
  { label: 'low',  mileFrom: 15000, mileTo: 35000 },
  { label: 'mid',  mileFrom: 35000, mileTo: 60000 },
];

// ── AutoTrader URL builder ───────────────────────────────────────────────────
function buildUrl(car, bracket) {
  const base = 'https://www.autotrader.co.uk/car-search';
  const params = new URLSearchParams({
    make:           car.make,
    model:          car.model,
    'year-from':    car.yearFrom,
    'year-to':      car.yearTo,
    'mileage-from': bracket.mileFrom,
    'mileage-to':   bracket.mileTo,
    'fuel-type':    car.fuel,
    'seller-type':  'trade',    // dealer only — removes private seller price noise
    postcode:       'SW1A1AA',  // Central London — with radius=1500 gives national results
    radius:         '1500',
    sort:           'relevance',
    'page-size':    '100',
  });
  return `${base}?${params.toString()}`;
}

// ── Statistics helpers ───────────────────────────────────────────────────────
function percentile(sorted, p) {
  const idx = (p / 100) * (sorted.length - 1);
  const lo  = Math.floor(idx);
  const hi  = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function computeStats(prices) {
  if (!prices.length) return null;
  const sorted = [...prices].sort((a, b) => a - b);
  const mean = prices.reduce((a, b) => a + b, 0) / prices.length;
  const variance = prices.reduce((a, b) => a + (b - mean) ** 2, 0) / prices.length;
  // Remove outliers beyond 2× IQR for a robust median
  const q1 = percentile(sorted, 25);
  const q3 = percentile(sorted, 75);
  const iqr = q3 - q1;
  const filtered = sorted.filter(p => p >= q1 - 2 * iqr && p <= q3 + 2 * iqr);
  const filteredMean = filtered.reduce((a, b) => a + b, 0) / filtered.length;
  return {
    count:     prices.length,
    usedCount: filtered.length,
    p25:       Math.round(percentile(filtered, 25)),
    median:    Math.round(percentile(filtered, 50)),
    p75:       Math.round(percentile(filtered, 75)),
    mean:      Math.round(filteredMean),
    stddev:    Math.round(Math.sqrt(variance)),
    min:       sorted[0],
    max:       sorted[sorted.length - 1],
  };
}

// ── Sleep helper ─────────────────────────────────────────────────────────────
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ── Extract prices from loaded AutoTrader page ───────────────────────────────
// AutoTrader uses Styled Components with dynamic class names so we walk text
// nodes directly rather than relying on class/data-testid selectors.
async function extractPrices(page) {
  return page.evaluate(() => {
    const seen  = new Set();
    const prices = [];

    // Walk all text nodes — find ones matching £N,NNN or £NN,NNN
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const text = node.nodeValue || '';
      const m = text.match(/^£([\d,]+)$/);
      if (m) {
        const val = parseInt(m[1].replace(/,/g, ''), 10);
        if (val >= 1500 && val <= 150000 && !seen.has(val + '_' + text)) {
          // Deduplicate: AutoTrader renders each price twice (main + mini card)
          // Use parent path fingerprint to drop the duplicate
          const path = node.parentElement?.className?.slice(0, 30) || '';
          const key = val + '|' + path;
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

// ── Count total listings from page ───────────────────────────────────────────
async function extractListingCount(page) {
  return page.evaluate(() => {
    // AutoTrader 2025 renders "NNN results" near the filter bar
    const body = document.body.innerText;
    // Matches: "70 results", "1,234 results", "70 used cars"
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

// ── Scrape a single car + bracket combination ─────────────────────────────────
async function scrapeOne(browser, car, bracket, cookiesDismissed) {
  const url = buildUrl(car, bracket);
  const page = await browser.newPage();

  try {
    await page.setUserAgent(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    );
    await page.setViewport({ width: 1440, height: 900 });
    await page.setExtraHTTPHeaders({ 'Accept-Language': 'en-GB,en;q=0.9' });

    await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
    await sleep(2000);

    // Always try to dismiss cookies — banner may reappear on new pages
    await dismissCookies(page);
    cookiesDismissed.done = true;

    // Wait for listings to render
    await page.waitForSelector('article, [data-testid], .search-page__result', { timeout: 8000 }).catch(() => {});
    await sleep(1500);

    const listingCount = await extractListingCount(page);
    const prices       = await extractPrices(page);
    const stats        = computeStats(prices);

    console.log(
      `  ${car.car} [${bracket.label}] — ${prices.length} prices extracted` +
      (listingCount ? ` (${listingCount} total listings)` : '') +
      (stats ? ` → median £${stats.median.toLocaleString()}` : ' → no data')
    );

    await page.close();
    return {
      prices,
      stats,
      listingCount,
      url,
    };
  } catch (err) {
    await page.close().catch(() => {});
    console.warn(`  ⚠ Failed ${car.car} [${bracket.label}]: ${err.message}`);
    return { prices: [], stats: null, listingCount: null, url, error: err.message };
  }
}

// ── Launch a fresh browser (restart every N cars to avoid memory/timeout) ─────
async function launchBrowser() {
  return puppeteer.launch({
    headless: 'new',
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    protocolTimeout: 120000,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--memory-pressure-off'],
  });
}

const BROWSER_RESTART_EVERY = 8; // restart Chrome after this many cars

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  console.log(`\n🔍 AutoTrader Benchmark Scraper — ${new Date().toLocaleDateString('en-GB')}`);
  console.log(`   Scraping ${BENCHMARK_CARS.length} cars × ${MILEAGE_BRACKETS.length} mileage brackets\n`);

  let browser = await launchBrowser();
  const results = [];
  // Cookie banner: attempt dismiss on every page (not just once)
  const cookiesDismissed = { done: false };

  for (let i = 0; i < BENCHMARK_CARS.length; i++) {
    const car = BENCHMARK_CARS[i];

    // Restart browser every N cars to avoid accumulating tabs/memory
    if (i > 0 && i % BROWSER_RESTART_EVERY === 0) {
      console.log('\n♻  Restarting browser to clear memory...');
      await browser.close().catch(() => {});
      await sleep(2000);
      browser = await launchBrowser();
      cookiesDismissed.done = false; // need to re-accept cookies in new session
    }

    console.log(`\n[${car.tier}] ${car.car}${car.note ? ` (${car.note})` : ''}`);
    const brackets = {};

    for (const bracket of MILEAGE_BRACKETS) {
      const result = await scrapeOne(browser, car, bracket, cookiesDismissed);
      brackets[bracket.label] = result;
      await sleep(3000 + Math.random() * 2000);
    }

    const entry = {
      car: car.car,
      make: car.make,
      model: car.model,
      fuel: car.fuel,
      yearFrom: car.yearFrom,
      yearTo:   car.yearTo,
      tier: car.tier,
      note: car.note || null,
      brackets,
      primaryMedian: brackets.mid?.stats?.median || brackets.low?.stats?.median || null,
      primaryP25:    brackets.mid?.stats?.p25    || null,
      primaryP75:    brackets.mid?.stats?.p75    || null,
      listingCount:  brackets.mid?.listingCount  || null,
    };
    results.push(entry);

    // Incremental save after every car so a crash doesn't lose all progress
    const partial = {
      generated: new Date().toISOString(),
      source: 'AutoTrader UK trade listings (dealer only)',
      mileageBrackets: MILEAGE_BRACKETS,
      totalCars: BENCHMARK_CARS.length,
      completedCars: results.length,
      results,
    };
    fs.writeFileSync(OUTPUT_FILE, JSON.stringify(partial, null, 2));
  }

  await browser.close();

  const output = {
    generated:   new Date().toISOString(),
    source:      'AutoTrader UK trade listings (dealer only)',
    mileageBrackets: MILEAGE_BRACKETS,
    totalCars:   results.length,
    results,
  };

  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(output, null, 2));
  console.log(`\n✅ Saved to ${OUTPUT_FILE}`);

  // Quick summary
  console.log('\n── Summary ─────────────────────────────────────────────────────');
  const withData = results.filter(r => r.primaryMedian);
  console.log(`Cars with usable data: ${withData.length} / ${results.length}`);
  withData.forEach(r => {
    console.log(
      `  ${r.car.padEnd(30)} £${r.primaryMedian.toLocaleString().padStart(7)} ` +
      `(£${(r.primaryP25||0).toLocaleString()} – £${(r.primaryP75||0).toLocaleString()})`
    );
  });

  return OUTPUT_FILE;
}

module.exports = { BENCHMARK_CARS, MILEAGE_BRACKETS, buildUrl };

if (require.main === module) {
  main().catch(e => {
    console.error('Fatal error:', e);
    process.exit(1);
  });
}
