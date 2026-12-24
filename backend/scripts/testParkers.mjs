#!/usr/bin/env node
/**
 * Deep test of Parkers.co.uk data available per car model.
 * Tests Ford Focus across: specs, insurance groups, owner reviews, reliability.
 * Also discovers the full makes list to estimate total car coverage.
 *
 * Run: node --env-file=backend/.env backend/scripts/testParkers.mjs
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

async function dismissCookies(page) {
  await page.evaluate(() => {
    const btns = [...document.querySelectorAll('button, a')];
    const accept = btns.find(b => /accept|agree|allow all|ok$/i.test((b.innerText || b.textContent || '').trim()));
    if (accept) accept.click();
  });
  await sleep(800);
}

async function scrapePage(url, label) {
  console.log(`\n─── ${label} ───`);
  console.log(`  ${url}`);
  let browser;
  try {
    const { browser: b, page } = await openPage();
    browser = b;
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
    await sleep(1500);
    await dismissCookies(page);
    await sleep(1000);

    const finalUrl = page.url();
    const is404 = finalUrl.includes('404') || (await page.evaluate(() => /not found|404|error/i.test(document.querySelector('h1')?.textContent || '')));
    console.log(`  ${is404 ? '❌ 404' : '✅'} ${finalUrl.slice(0, 100)}`);

    if (!is404) {
      const data = await page.evaluate(() => {
        const h1 = document.querySelector('h1')?.textContent?.trim();
        const body = document.body.innerText.replace(/\s+/g, ' ').trim();
        // Extract structured data points
        const tables = [...document.querySelectorAll('table')].map(t => t.innerText.replace(/\s+/g, ' ').trim().slice(0, 300));
        const dlItems = [...document.querySelectorAll('dl dt, dl dd, .spec-item, [class*="spec"]')]
          .map(el => el.textContent?.trim())
          .filter(Boolean)
          .slice(0, 30);
        return { h1, bodySnippet: body.slice(0, 800), tables: tables.slice(0, 3), dlItems };
      });
      console.log(`  H1: ${data.h1}`);
      console.log(`  Body: ${data.bodySnippet.slice(0, 400)}`);
      if (data.tables.length) { console.log(`  Tables (${data.tables.length}):`); data.tables.slice(0,2).forEach(t => console.log('    ' + t.slice(0, 200))); }
      if (data.dlItems.length) { console.log(`  Spec items: ${data.dlItems.slice(0, 15).join(' | ')}`); }
    }
    return !is404;
  } catch (err) {
    console.error(`  ❌ ERROR: ${err.message}`);
    return false;
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

// ─── Test all Parkers Ford Focus sections ────────────────────────────────────
await scrapePage('https://www.parkers.co.uk/ford/focus/', 'Parkers Ford Focus — overview');
await scrapePage('https://www.parkers.co.uk/ford/focus/specs/', 'Parkers Ford Focus — specs (MPG, CO2, insurance)');
await scrapePage('https://www.parkers.co.uk/ford/focus/owners-reviews/', 'Parkers Ford Focus — owner reviews');
await scrapePage('https://www.parkers.co.uk/ford/focus/running-costs/', 'Parkers Ford Focus — running costs');

// Test Parkers makes list to count total coverage
console.log('\n─── Parkers makes list ───');
let browser2;
try {
  const { browser: b, page } = await openPage();
  browser2 = b;
  await page.goto('https://www.parkers.co.uk/', { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
  await sleep(1500);
  await dismissCookies(page);
  await sleep(1000);

  // Find all make links from nav or makes section
  const makes = await page.evaluate(() => {
    const links = [...document.querySelectorAll('a')];
    return links
      .filter(a => {
        const href = a.href || '';
        return href.match(/parkers\.co\.uk\/[a-z-]+\/?$/) && !href.match(/parkers\.co\.uk\/(cars|vans|advice|news|best-cars|electric|hybrid|reviews|search|sell|leasing|finance|insurance|tax|specs|owners|company|commercial|van)/) && a.textContent?.trim().length > 1 && a.textContent?.trim().length < 30;
      })
      .map(a => ({ name: a.textContent?.trim(), href: a.href }))
      .filter((v, i, arr) => arr.findIndex(x => x.href === v.href) === i); // dedupe
  });

  console.log(`  Makes found in nav: ${makes.length}`);
  console.log('  Sample:', makes.slice(0, 15).map(m => m.name).join(', '));

  // Try the direct makes/brands page
  await page.goto('https://www.parkers.co.uk/cars/reviews/', { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
  await sleep(1500);
  const reviewMakes = await page.evaluate(() => {
    const links = [...document.querySelectorAll('a')];
    return links
      .filter(a => a.href?.match(/parkers\.co\.uk\/[a-z-]+\/[a-z0-9-]+\/(review|specs)\/?$/))
      .map(a => a.href.split('/').slice(-4, -1).join('/'))
      .filter((v, i, arr) => arr.indexOf(v) === i)
      .slice(0, 30);
  });
  console.log('  Review URLs sample:', reviewMakes.slice(0, 10));
} catch (err) {
  console.error('  ERROR:', err.message);
} finally {
  if (browser2) await browser2.close().catch(() => {});
}

console.log('\nDone.');
process.exit(0);
