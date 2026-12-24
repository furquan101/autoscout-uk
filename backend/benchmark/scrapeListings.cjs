#!/usr/bin/env node
/**
 * AutoTrader listing-level scraper.
 *
 * Visits individual AT listing detail pages for the 23 benchmark cars and
 * pulls {price, mileage, year, fuel, previousOwners} per listing. AutoTrader
 * does not display the actual VRM, so we use listing year + mileage as the
 * MOT-equivalent inputs into the reg-aware pricing pipeline downstream.
 *
 * Usage:
 *   node backend/benchmark/scrapeListings.cjs                    # all 23 cars
 *   node backend/benchmark/scrapeListings.cjs --only "Toyota Yaris"
 *   node backend/benchmark/scrapeListings.cjs --max 5            # 5 listings/car
 *
 * Output: backend/benchmark/listings-{YYYY-MM-DD}.json
 */

const puppeteer = require('backend/node_modules/puppeteer');
const fs = require('fs');
const path = require('path');
const { BENCHMARK_CARS, buildUrl } = require('./scrapeAutoTrader.cjs');

const OUTPUT_DIR = __dirname;
const OUTPUT_FILE = path.join(OUTPUT_DIR, `listings-${new Date().toISOString().slice(0, 10)}.json`);

const args = process.argv.slice(2);
const ONLY_CAR = (() => { const i = args.indexOf('--only'); return i >= 0 ? args[i + 1] : null; })();
const MAX_LISTINGS_PER_CAR = (() => { const i = args.indexOf('--max'); return i >= 0 ? parseInt(args[i + 1], 10) : 10; })();
const RESUME = args.includes('--resume');

const MILEAGE_BRACKET = { label: 'mid', mileFrom: 15000, mileTo: 60000 };

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function dismissCookies(page) {
  await page.evaluate(() => {
    const btns = [...document.querySelectorAll('button, a')];
    const accept = btns.find(b => {
      const t = (b.innerText || b.textContent || '').toLowerCase();
      return t.includes('accept') || t.includes('agree') || t.includes('consent');
    });
    if (accept) accept.click();
  });
  await sleep(800);
}

async function launchBrowser() {
  return puppeteer.launch({
    headless: 'new',
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    protocolTimeout: 120000,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--memory-pressure-off'],
    timeout: 60000,
  });
}

async function collectListingUrls(browser, car, cookiesDismissed, max) {
  const url = buildUrl(car, MILEAGE_BRACKET);
  const page = await browser.newPage();
  try {
    await page.setUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    await page.setViewport({ width: 1440, height: 900 });
    await page.setExtraHTTPHeaders({ 'Accept-Language': 'en-GB,en;q=0.9' });
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
    await sleep(2000);
    if (!cookiesDismissed.done) { await dismissCookies(page); cookiesDismissed.done = true; }
    await page.waitForSelector('a[href*="/car-details/"]', { timeout: 8000 }).catch(() => {});
    const hrefs = await page.evaluate(() => {
      const anchors = [...document.querySelectorAll('a[href*="/car-details/"]')];
      const seen = new Set();
      const out = [];
      for (const a of anchors) {
        const href = a.href.split('?')[0];
        if (!seen.has(href)) { seen.add(href); out.push(href); }
      }
      return out;
    });
    await page.close();
    return hrefs.slice(0, max);
  } catch (err) {
    await page.close().catch(() => {});
    console.warn(`  ⚠ Failed to collect URLs for ${car.car}: ${err.message}`);
    return [];
  }
}

async function extractListing(browser, listingUrl) {
  const page = await browser.newPage();
  try {
    await page.setUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    await page.setViewport({ width: 1440, height: 900 });
    await page.setExtraHTTPHeaders({ 'Accept-Language': 'en-GB,en;q=0.9' });
    await page.goto(listingUrl, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
    await sleep(1500);

    const data = await page.evaluate(() => {
      const out = {};
      const priceEl = document.querySelector('[data-testid="advert-price"]');
      if (priceEl) {
        const m = priceEl.innerText.match(/£\s?([\d,]+)/);
        out.price = m ? parseInt(m[1].replace(/,/g, ''), 10) : null;
      }

      const text = document.body ? document.body.innerText : '';

      const mileageM = text.match(/Mileage\s*\n+\s*([\d,]+)\s*miles?/i);
      out.mileage = mileageM ? parseInt(mileageM[1].replace(/,/g, ''), 10) : null;

      const regYearM = text.match(/Registration\s*\n+\s*(\d{4})/i);
      out.year = regYearM ? parseInt(regYearM[1], 10) : null;

      const fuelM = text.match(/Fuel type\s*\n+\s*([A-Za-z][A-Za-z\s/-]*?)(?:\n|$)/i);
      out.fuel = fuelM ? fuelM[1].trim() : null;

      const ownersM = text.match(/(\d+)\s*previous owners?/i)
                   || text.match(/(?:has had|with|owned by)\s*(\d+)\s*owners?/i);
      out.previousOwners = ownersM ? parseInt(ownersM[1], 10) : null;

      const titleEl = document.querySelector('h1');
      out.title = titleEl ? titleEl.innerText.trim() : null;

      return out;
    });

    await page.close();
    return { ...data, listingUrl };
  } catch (err) {
    await page.close().catch(() => {});
    return { listingUrl, error: err.message };
  }
}

async function main() {
  const carsToScrape = ONLY_CAR
    ? BENCHMARK_CARS.filter(c => c.car.toLowerCase() === ONLY_CAR.toLowerCase())
    : BENCHMARK_CARS;

  if (carsToScrape.length === 0) {
    console.error(`No cars matched --only "${ONLY_CAR}"`);
    process.exit(1);
  }

  console.log(`\n🔍 Listing-level scrape — ${new Date().toLocaleDateString('en-GB')}`);
  console.log(`   ${carsToScrape.length} cars × up to ${MAX_LISTINGS_PER_CAR} listings each\n`);

  let browser = await launchBrowser();
  const cookiesDismissed = { done: false };
  const byCarMake = {};
  let totalListings = 0;

  if (RESUME && fs.existsSync(OUTPUT_FILE)) {
    const prior = JSON.parse(fs.readFileSync(OUTPUT_FILE, 'utf8'));
    Object.assign(byCarMake, prior.byCarMake || {});
    totalListings = prior.totalListings || 0;
    const have = Object.keys(byCarMake).filter(k => byCarMake[k].length > 0);
    console.log(`   Resume: ${have.length} cars already scraped (${totalListings} listings). Skipping these.\n`);
  }

  for (let i = 0; i < carsToScrape.length; i++) {
    const car = carsToScrape[i];

    if (RESUME && byCarMake[car.car] && byCarMake[car.car].length > 0) {
      console.log(`\n[${car.tier}] ${car.car} — already scraped (${byCarMake[car.car].length} listings), skipping`);
      continue;
    }

    if (i > 0 && i % 6 === 0) {
      console.log('\n♻  Restarting browser to clear memory...');
      await browser.close().catch(() => {});
      await sleep(2000);
      browser = await launchBrowser();
      cookiesDismissed.done = false;
    }

    console.log(`\n[${car.tier}] ${car.car}${car.note ? ` (${car.note})` : ''}`);
    const urls = await collectListingUrls(browser, car, cookiesDismissed, MAX_LISTINGS_PER_CAR + 5);
    console.log(`  ${urls.length} listing URLs collected`);

    const carResults = [];
    for (const url of urls) {
      const entry = await extractListing(browser, url);
      if (entry.price && entry.mileage && entry.year) {
        carResults.push({ ...entry, car: car.car, tier: car.tier, fuelExpected: car.fuel });
        const o = entry.previousOwners ? `, ${entry.previousOwners} owners` : '';
        console.log(`  ✓ £${entry.price.toLocaleString()}  ${entry.mileage.toLocaleString()}mi  ${entry.year}${o}`);
        if (carResults.length >= MAX_LISTINGS_PER_CAR) break;
      } else {
        const missing = [
          !entry.price && 'price',
          !entry.mileage && 'mileage',
          !entry.year && 'year',
        ].filter(Boolean).join(',');
        console.log(`  ✗ skip (missing: ${missing})`);
      }
      await sleep(2000 + Math.random() * 1500);
    }

    byCarMake[car.car] = carResults;
    totalListings += carResults.length;

    const partial = {
      generated: new Date().toISOString(),
      source: 'AutoTrader UK listing pages',
      maxPerCar: MAX_LISTINGS_PER_CAR,
      mileageBracket: MILEAGE_BRACKET,
      totalListings,
      byCarMake,
    };
    fs.writeFileSync(OUTPUT_FILE, JSON.stringify(partial, null, 2));
    console.log(`  → ${carResults.length} valid listings for ${car.car} (running total ${totalListings})`);
  }

  await browser.close();

  console.log(`\n✅ Saved to ${OUTPUT_FILE}`);
  console.log(`   ${totalListings} total listings across ${Object.keys(byCarMake).length} cars`);
  const yields = Object.entries(byCarMake).map(([k, v]) => `${k}: ${v.length}`);
  console.log(`   Yields: ${yields.join(', ')}`);

  return OUTPUT_FILE;
}

if (require.main === module) {
  main().catch(e => { console.error('Fatal error:', e); process.exit(1); });
}

module.exports = { main };
