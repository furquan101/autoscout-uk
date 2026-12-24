import Browserbase from '@browserbasehq/sdk';
import puppeteer from 'puppeteer';

// Lazy-init: returns null if BROWSERBASE_API_KEY not set (allows code to load in test env)
let _bb = null;
function getBB() {
  if (!_bb) {
    if (!process.env.BROWSERBASE_API_KEY) return null;
    _bb = new Browserbase({ apiKey: process.env.BROWSERBASE_API_KEY });
  }
  return _bb;
}

/**
 * Create a Browserbase session and connect puppeteer to it.
 * Returns { browser, page } or throws on failure.
 */
async function openBrowserbasePage() {
  const bb = getBB();
  if (!bb) throw new Error('BROWSERBASE_API_KEY not set');
  // Retry up to 5 times — backs off 60s on 429 (concurrent session limit)
  let session;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      session = await bb.sessions.create({ projectId: process.env.BROWSERBASE_PROJECT_ID });
      break;
    } catch (err) {
      if (attempt < 5 && (err.message?.includes('429') || err.message?.includes('concurrent'))) {
        console.warn(`[priceScraper] Session limit hit, waiting 60s (attempt ${attempt}/5)...`);
        await sleep(60000);
      } else {
        throw err;
      }
    }
  }
  const browser = await puppeteer.connect({
    browserWSEndpoint: session.connectUrl,
    defaultViewport: null,
  });
  const page = (await browser.pages())[0] || await browser.newPage();
  return { browser, page };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * Dismiss cookie consent banner — clicks the first Accept/Agree/Consent button found.
 */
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

/**
 * DOM text-walker: find all standalone £N,NNN price strings.
 * Uses exact-match pattern `^£N,NNN$` (same as benchmark scraper) with deduplication
 * to avoid double-counting AutoTrader's main + mini card duplicate renders.
 */
async function extractPrices(page) {
  return page.evaluate(() => {
    const seen = new Set();
    const prices = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const text = (node.nodeValue || '').trim();
      const m = text.match(/^£([\d,]+)$/);
      if (m) {
        const val = parseInt(m[1].replace(/,/g, ''), 10);
        if (val >= 1500 && val <= 150000) {
          // Deduplicate using value + parent class prefix
          const path = node.parentElement?.className?.slice(0, 30) || '';
          const key = `${val}|${path}`;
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

/**
 * IQR-filtered median. Returns null if fewer than 3 prices.
 */
function computeMedian(prices) {
  if (!prices || prices.length < 3) return null;
  const sorted = [...prices].sort((a, b) => a - b);
  const q1 = sorted[Math.floor(sorted.length * 0.25)];
  const q3 = sorted[Math.floor(sorted.length * 0.75)];
  const iqr = q3 - q1;
  const filtered = sorted.filter(p => p >= q1 - 2 * iqr && p <= q3 + 2 * iqr);
  if (filtered.length < 3) return null;
  const mid = Math.floor(filtered.length / 2);
  return filtered.length % 2 !== 0
    ? filtered[mid]
    : Math.round((filtered[mid - 1] + filtered[mid]) / 2);
}

// ─── AutoTrader ───────────────────────────────────────────────────────────────

/**
 * Scrape AutoTrader for dealer listings.
 * @returns {number|null} IQR-filtered median price or null on failure
 */
export async function scrapeAutoTraderPrice(make, model, yearFrom, yearTo, mileFrom, mileTo) {
  let browser;
  try {
    const params = new URLSearchParams({
      make,
      model,
      'year-from':    String(yearFrom),
      'year-to':      String(yearTo),
      'mileage-from': String(mileFrom),
      'mileage-to':   String(mileTo),
      'seller-type':  'trade',
      postcode:       'SW1A1AA',
      radius:         '1500',
      sort:           'relevance',
      'page-size':    '100',
    });
    const url = `https://www.autotrader.co.uk/car-search?${params}`;
    console.log(`[priceScraper] AutoTrader: ${make} ${model} ${yearFrom}-${yearTo} ${mileFrom}-${mileTo}mi`);

    const { browser: b, page } = await openBrowserbasePage();
    browser = b;

    // networkidle2 waits for React/SPA to finish rendering listings
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 45000 }).catch(() => {});
    await sleep(1500);
    await dismissCookies(page);

    // Wait for listing articles to appear
    await page.waitForSelector('article, [data-testid], .search-page__result', { timeout: 8000 }).catch(() => {});
    await sleep(1500);

    const prices = await extractPrices(page);
    const median = computeMedian(prices);
    console.log(`[priceScraper] AutoTrader ${make} ${model}: ${prices.length} prices, median £${median ?? 'null'}`);
    return median;
  } catch (err) {
    console.warn(`[priceScraper] AutoTrader ${make} ${model} failed: ${err.message}`);
    return null;
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

// ─── Cinch ────────────────────────────────────────────────────────────────────

/**
 * Scrape Cinch for fixed-price retail listings.
 * @returns {number|null}
 */
export async function scrapeCinchPrice(cinchMake, cinchModel, yearFrom, yearTo, mileFrom, mileTo) {
  let browser;
  try {
    const params = new URLSearchParams({
      make:        cinchMake,
      model:       cinchModel,
      yearFrom:    String(yearFrom),
      yearTo:      String(yearTo),
      mileageFrom: String(mileFrom),
      mileageTo:   String(mileTo),
    });
    const url = `https://www.cinch.co.uk/used-cars?${params}`;
    console.log(`[priceScraper] Cinch: ${cinchMake} ${cinchModel}`);

    const { browser: b, page } = await openBrowserbasePage();
    browser = b;
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 45000 }).catch(() => {});
    await sleep(1500);
    await dismissCookies(page);
    await sleep(2000); // Cinch SPA needs extra time to render listings
    const prices = await extractPrices(page);
    const median = computeMedian(prices);
    console.log(`[priceScraper] Cinch ${cinchMake} ${cinchModel}: ${prices.length} prices, median £${median ?? 'null'}`);
    return median;
  } catch (err) {
    console.warn(`[priceScraper] Cinch ${cinchMake} ${cinchModel} failed: ${err.message}`);
    return null;
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

