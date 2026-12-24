#!/usr/bin/env node
/**
 * Smoke test: scrape 5 representative cars from Parkers.
 * Run: node --env-file=backend/.env backend/scripts/testScrapeParkers.mjs
 */

import Browserbase from '@browserbasehq/sdk';
import puppeteer from 'puppeteer';

const bb = new Browserbase({ apiKey: process.env.BROWSERBASE_API_KEY });
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function openPage() {
  const session = await bb.sessions.create({ projectId: process.env.BROWSERBASE_PROJECT_ID });
  const browser = await puppeteer.connect({ browserWSEndpoint: session.connectUrl, defaultViewport: null });
  const page = (await browser.pages())[0] || await browser.newPage();
  return { browser, page };
}

async function scrapeModel(make, model) {
  const url = `https://www.parkers.co.uk/${make}/${model}/review/`;
  let browser;
  try {
    const { browser: b, page } = await openPage();
    browser = b;
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
    await sleep(1000);
    await page.evaluate(() => {
      const btns = [...document.querySelectorAll('button,a')];
      const accept = btns.find(b => /accept|agree|allow all/i.test((b.innerText||b.textContent||'').trim()));
      if (accept) accept.click();
    });
    await sleep(800);

    return await page.evaluate(() => {
      const text = document.body.innerText;
      const rating = text.match(/overall rating[:\s]+(\d+\.?\d*)/i);
      const tax    = text.match(/Road tax[^£]*£(\d+)/i);
      const ins    = text.match(/Insurance group[:\s]+(\d+)\s*[-–]\s*(\d+)/i)
                  || text.match(/Insurance group[:\s]+(\d+)/i);
      const mpg    = text.match(/(\d+\.?\d*)\s*mpg/i);
      return {
        expertRating:   rating ? parseFloat(rating[1]) : null,
        roadTax:        tax    ? parseInt(tax[1])      : null,
        insuranceGroup: ins    ? (ins[2] ? ins[1]+'-'+ins[2] : ins[1]) : null,
        mpg:            mpg    ? parseFloat(mpg[1])    : null,
      };
    });
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

const TEST_CARS = [
  ['ford',       'focus'],
  ['volkswagen', 'golf'],
  ['bmw',        '3-series'],
  ['nissan',     'qashqai'],
  ['toyota',     'yaris'],
];

console.log('Car'.padEnd(30), 'Rating  Tax    Ins Group  MPG');
console.log('─'.repeat(65));

for (const [make, model] of TEST_CARS) {
  const d = await scrapeModel(make, model);
  console.log(
    `${make}/${model}`.padEnd(30),
    String(d?.expertRating ?? '—').padEnd(8),
    `£${d?.roadTax ?? '—'}`.padEnd(7),
    String(d?.insuranceGroup ?? '—').padEnd(11),
    d?.mpg ? `${d.mpg}mpg` : '—'
  );
  await sleep(1500);
}

process.exit(0);
