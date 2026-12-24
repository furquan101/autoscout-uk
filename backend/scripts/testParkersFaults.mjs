#!/usr/bin/env node
/**
 * Test Parkers problems pages to see what fault data is available.
 * Run: node --env-file=backend/.env backend/scripts/testParkersFaults.mjs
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

async function testProblemsPage(make, model) {
  const url = `https://www.parkers.co.uk/${make}/${model}/problems/`;
  console.log(`\n─── ${make}/${model} ───`);
  console.log(`  URL: ${url}`);
  let browser;
  try {
    const { browser: b, page } = await openPage();
    browser = b;
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
    await sleep(1000);

    // Dismiss cookies
    await page.evaluate(() => {
      const btns = [...document.querySelectorAll('button,a')];
      const accept = btns.find(b => /accept|agree|allow all/i.test((b.innerText||b.textContent||'').trim()));
      if (accept) accept.click();
    });
    await sleep(800);

    const finalUrl = page.url();
    const is404 = finalUrl.includes('/404') || finalUrl.startsWith('chrome-error');
    console.log(`  ${is404 ? '❌ 404/Error' : '✅'} ${finalUrl}`);

    if (!is404) {
      const data = await page.evaluate(() => {
        const body = document.body.innerText;
        const h1 = document.querySelector('h1')?.textContent?.trim();

        // Try to find structured problem/fault sections
        const headings = [...document.querySelectorAll('h2,h3,h4')].map(h => h.textContent?.trim()).filter(Boolean);

        // Look for FAQ/problem items
        const faqItems = [...document.querySelectorAll('[class*="faq"], [class*="problem"], [class*="issue"], [class*="fault"], details, .accordion')]
          .map(el => el.textContent?.replace(/\s+/g, ' ').trim().slice(0, 200))
          .filter(Boolean)
          .slice(0, 10);

        // Raw body snippet
        const bodySnippet = body.replace(/\s+/g, ' ').trim().slice(0, 1500);

        return { h1, headings: headings.slice(0, 15), faqItems, bodySnippet };
      });

      console.log(`  H1: ${data.h1}`);
      console.log(`  Headings: ${data.headings.join(' | ')}`);
      if (data.faqItems.length) {
        console.log(`  FAQ/Problem items (${data.faqItems.length}):`);
        data.faqItems.forEach((item, i) => console.log(`    [${i+1}] ${item.slice(0, 150)}`));
      }
      console.log(`  Body snippet:\n${data.bodySnippet.slice(0, 800)}`);
    }
  } catch (err) {
    console.error(`  ERROR: ${err.message}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

const TEST_CARS = [
  ['ford', 'focus'],
  ['volkswagen', 'golf'],
  ['bmw', '3-series'],
  ['land-rover', 'discovery-sport'],
];

for (const [make, model] of TEST_CARS) {
  await testParkersFaults(make, model);
  await sleep(1500);
}

async function testParkersFaults(make, model) {
  await testProblemsPage(make, model);
}

process.exit(0);
