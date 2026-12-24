#!/usr/bin/env node
/**
 * Smoke test: scrape faults for 5 representative cars.
 * Run: node --env-file=backend/.env backend/scripts/testScrapeParkersFaults.mjs
 */

import Browserbase from '@browserbasehq/sdk';
import puppeteer from 'puppeteer';

const bb    = new Browserbase({ apiKey: process.env.BROWSERBASE_API_KEY });
const sleep = ms => new Promise(r => setTimeout(r, ms));

const BODY_PRIORITY = ['hatchback', 'saloon', 'estate', 'suv', 'crossover', 'mpv', 'coupe', 'convertible'];
const PERF_SLUGS = /\b(rs|gti|st|r-line|amg|m3|m5|type-r|vrs|sport-back|sportback|s-line|cupra|cooper-s|gr)\b/i;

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

async function openPage() {
  const session = await bb.sessions.create({ projectId: process.env.BROWSERBASE_PROJECT_ID });
  const browser = await puppeteer.connect({ browserWSEndpoint: session.connectUrl, defaultViewport: null });
  const page = (await browser.pages())[0] || await browser.newPage();
  return { browser, page };
}

async function dismissCookies(page) {
  await page.evaluate(() => {
    const btns = [...document.querySelectorAll('button,a')];
    const accept = btns.find(b => /accept|agree|allow all/i.test((b.innerText||b.textContent||'').trim()));
    if (accept) accept.click();
  });
  await sleep(500);
}

async function scrapeReviewsIndex(make, model) {
  let browser;
  try {
    const { browser: b, page } = await openPage();
    browser = b;
    await page.goto(`https://www.parkers.co.uk/${make}/${model}/reviews/`, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
    await sleep(800);
    await dismissCookies(page);
    await sleep(500);
    const finalUrl = page.url();
    if (finalUrl.includes('/404') || finalUrl.startsWith('chrome-error')) return null;

    return await page.evaluate(() => {
      const text = document.body.innerText.replace(/\s+/g, ' ').trim();
      if (/^(404|page not found)/i.test(document.querySelector('h1')?.textContent?.trim() || '')) return null;

      const reviewTitlePattern = /[A-Z][a-zA-Z\s-]{3,30}\s+(?:\([12]\d{3}|\d{4}\s*[-–onward]|Hatchback|Saloon|Estate|SUV|Coupe|Crossover|MPV|Estate)\s*(?:onwards|[-–]\s*\d{4})?\s*(?:review|$)/;
      const consItems = [];
      const consMatches = [...text.matchAll(/CONS\s+([\s\S]{10,500}?)(?=PROS\s|\d\.\d out of 5|$)/gi)];
      for (const m of consMatches) {
        let block = m[1].trim();
        const titleIdx = block.search(reviewTitlePattern);
        if (titleIdx > 10) block = block.slice(0, titleIdx).trim();
        const JUNK = /\b(review|Parkers|PROS|CONS|View|Read|Sponsored|Ad\s|Friday Plans|Neuropathy|Retirement|Cognitive|Learn More|Shop Now)\b/i;
        const BRAND_ONLY = /^(Ford|VW|BMW|Audi|Toyota|Honda|Nissan|Vauxhall|Renault|Peugeot|Citroen|Skoda|Seat|Kia|Hyundai|Mazda|Volvo|Mercedes|Land Rover|Jaguar|Mini|Fiat|Alfa|Volkswagen|Porsche|Tesla|Subaru|Mitsubishi|Suzuki|Dacia|Cupra|DS|MG|Lexus|Jeep|Genesis|BYD)\s*$/;
        block.split(/\n+|(?<=[a-z,;])\s+(?=[A-Z])/)
          .map(s => s.replace(/\s+/g, ' ').trim())
          .filter(s => {
            if (s.length < 20 || s.length > 95) return false;
            if (JUNK.test(s)) return false;
            if (/\(\d{4}/.test(s)) return false;
            if (BRAND_ONLY.test(s)) return false;
            return true;
          })
          .forEach(s => consItems.push(s));
      }

      const usedReviewLinks = [...document.querySelectorAll('a[href*="used-review"]')]
        .map(a => a.href).filter((v, i, a) => a.indexOf(v) === i);

      return { cons: [...new Set(consItems)].slice(0, 10), usedReviewLinks };
    });
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

async function scrapeUsedReview(url) {
  let browser;
  try {
    const { browser: b, page } = await openPage();
    browser = b;
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
    await sleep(800);
    await dismissCookies(page);
    await sleep(500);
    const finalUrl = page.url();
    if (finalUrl.includes('/404') || finalUrl.startsWith('chrome-error')) return null;

    return await page.evaluate(() => {
      if (/^(404|page not found)/i.test(document.querySelector('h1')?.textContent?.trim() || '')) return null;
      const text = document.body.innerText.replace(/\s+/g, ' ').trim();
      if (!/(?:known faults?|common problems?|top \d+ problems?)/i.test(text)) return null;

      const AD_WORDS = /sponsored|friday plans|neuropathy|retirement|cognitive decline|learn more|shop now|daily drink|medications|seniors|subscribe/i;

      const numberedHeadings = [...document.querySelectorAll('h3, h4')]
        .map(h => {
          const raw = (h.firstChild?.nodeType === 3 ? h.firstChild.textContent : h.textContent) || '';
          return raw.trim();
        })
        .filter(t => /^\d{1,2}\s*[–\-]/.test(t))
        .map(t => t.replace(/^\d{1,2}\s*[–\-]\s*/, '').trim())
        .map(t => t.split(/[.!?]/)[0].trim())
        .filter(t => t.length > 5 && t.length < 100 && !AD_WORDS.test(t));

      let knownFaults = numberedHeadings;
      if (!knownFaults.length) {
        knownFaults = [...text.matchAll(/(?<!\d)([1-9]|1[0-5])\s*[–\-]\s*([A-Z][a-zA-Z\s]{5,80}?)(?=[.!?\n]|\s{2,}|$)/g)]
          .map(m => ({ n: parseInt(m[1]), text: m[2].trim() }))
          .filter(f => f.n >= 1 && f.n <= 15 && !AD_WORDS.test(f.text))
          .sort((a, b) => a.n - b.n).map(f => f.text).slice(0, 12);
      }
      return { knownFaults };
    });
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

const TEST = [
  ['ford', 'focus'],
  ['volkswagen', 'golf'],
  ['bmw', '3-series'],
  ['land-rover', 'discovery-sport'],
  ['nissan', 'qashqai'],
];

for (const [make, model] of TEST) {
  console.log(`\n═══ ${make}/${model} ═══`);
  const idx = await scrapeReviewsIndex(make, model);
  if (!idx) { console.log('  ❌ No reviews index'); continue; }

  console.log(`  CONS (${idx.cons.length}): ${idx.cons.join(' | ')}`);
  console.log(`  Used-review URLs: ${idx.usedReviewLinks.length}`);

  const bestUrl = pickBestUsedReview(idx.usedReviewLinks);
  if (bestUrl) {
    console.log(`  → Best used-review: ${bestUrl}`);
    await sleep(800);
    const ur = await scrapeUsedReview(bestUrl);
    if (ur?.knownFaults?.length) {
      console.log(`  Known faults (${ur.knownFaults.length}): ${ur.knownFaults.join(' | ')}`);
    } else {
      console.log('  ⚠️ No structured fault list on used-review page');
    }
  } else {
    console.log('  No used-review URL found');
  }
  await sleep(1500);
}

process.exit(0);
