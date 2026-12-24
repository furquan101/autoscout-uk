#!/usr/bin/env node
/**
 * Explore reliabilityindex.com structure before full scrape.
 * 1. Find all makes + models
 * 2. Scrape one model in detail to see available fields
 *
 * Run: node --env-file=backend/.env backend/scripts/testReliabilityIndex.mjs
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
    const accept = btns.find(b => /accept|agree|consent/i.test(b.innerText || b.textContent || ''));
    if (accept) accept.click();
  });
  await sleep(800);
}

// ─── Step 1: Discover makes list ─────────────────────────────────────────────
async function scrapeMakesList() {
  console.log('\n─── Step 1: Get all makes from reliabilityindex.com ───');
  let browser;
  try {
    const { browser: b, page } = await openPage();
    browser = b;

    await page.goto('https://www.reliabilityindex.com/makes/', { waitUntil: 'networkidle2', timeout: 45000 }).catch(() => {});
    await sleep(1500);
    await dismissCookies(page);
    await sleep(1000);

    const finalUrl = page.url();
    console.log('  Final URL:', finalUrl);

    const h1 = await page.evaluate(() => document.querySelector('h1')?.textContent?.trim());
    console.log('  H1:', h1);

    // Extract all make links
    const makes = await page.evaluate(() => {
      const links = [...document.querySelectorAll('a')];
      return links
        .filter(a => {
          const href = a.href || '';
          return href.includes('reliabilityindex.com') && href.match(/\/makes\/[a-z-]+\/?$/i);
        })
        .map(a => ({ name: a.textContent?.trim(), href: a.href }))
        .filter(m => m.name && m.name.length > 1);
    });

    console.log(`  Makes found: ${makes.length}`);
    console.log('  Sample:', makes.slice(0, 10).map(m => m.name).join(', '));
    return makes;
  } catch (err) {
    console.error('  ERROR:', err.message);
    return [];
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

// ─── Step 2: Get Ford models ──────────────────────────────────────────────────
async function scrapeModelsForMake(makeUrl, makeName) {
  console.log(`\n─── Step 2: Get models for ${makeName} ───`);
  let browser;
  try {
    const { browser: b, page } = await openPage();
    browser = b;

    await page.goto(makeUrl, { waitUntil: 'networkidle2', timeout: 45000 }).catch(() => {});
    await sleep(1500);
    await dismissCookies(page);
    await sleep(1000);

    const models = await page.evaluate(() => {
      const links = [...document.querySelectorAll('a')];
      return links
        .filter(a => {
          const href = a.href || '';
          return href.match(/\/makes\/[a-z-]+\/[a-z0-9-]+\/?$/i);
        })
        .map(a => ({ name: a.textContent?.trim(), href: a.href }))
        .filter(m => m.name);
    });

    console.log(`  Models for ${makeName}: ${models.length}`);
    console.log('  Sample:', models.slice(0, 8).map(m => m.name).join(', '));
    return models;
  } catch (err) {
    console.error('  ERROR:', err.message);
    return [];
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

// ─── Step 3: Scrape one model in detail ───────────────────────────────────────
async function scrapeModelDetail(modelUrl, modelName) {
  console.log(`\n─── Step 3: Detail scrape — ${modelName} ───`);
  let browser;
  try {
    const { browser: b, page } = await openPage();
    browser = b;

    await page.goto(modelUrl, { waitUntil: 'networkidle2', timeout: 45000 }).catch(() => {});
    await sleep(1500);
    await dismissCookies(page);
    await sleep(1000);

    console.log('  URL:', page.url());

    // Dump all visible text to understand the page structure
    const pageData = await page.evaluate(() => {
      // Get all text content organised by heading
      const result = {};

      // Page title and main heading
      result.title = document.title;
      result.h1 = document.querySelector('h1')?.textContent?.trim();

      // All headings and their nearby content
      const headings = [...document.querySelectorAll('h1, h2, h3, h4')];
      result.headings = headings.map(h => h.textContent?.trim()).filter(Boolean);

      // Look for reliability score / rating
      const scoreEls = [...document.querySelectorAll('[class*="score"], [class*="rating"], [class*="index"], [class*="reliability"]')];
      result.scoreElements = scoreEls.slice(0, 10).map(el => ({
        cls: el.className.slice(0, 60),
        text: el.textContent?.trim().slice(0, 100),
      }));

      // Look for stats/numbers
      const statEls = [...document.querySelectorAll('[class*="stat"], [class*="data"], table td, table th, .metric')];
      result.stats = statEls.slice(0, 20).map(el => el.textContent?.trim().slice(0, 80)).filter(Boolean);

      // Full page text (first 3000 chars)
      result.bodyText = document.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 3000);

      return result;
    });

    console.log('  Title:', pageData.title);
    console.log('  H1:', pageData.h1);
    console.log('  Headings:', pageData.headings);
    console.log('\n  Score elements:');
    for (const s of pageData.scoreElements) console.log(`    [${s.cls}] ${s.text}`);
    console.log('\n  Stats:', pageData.stats.slice(0, 10));
    console.log('\n  Body text (first 2000 chars):\n', pageData.bodyText.slice(0, 2000));

    return pageData;
  } catch (err) {
    console.error('  ERROR:', err.message);
    return null;
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

// ─── Run ──────────────────────────────────────────────────────────────────────
const makes = await scrapeMakesList();

if (makes.length > 0) {
  // Get Ford models
  const fordEntry = makes.find(m => m.name?.toLowerCase() === 'ford') || makes[0];
  const fordModels = await scrapeModelsForMake(fordEntry.href, fordEntry.name);

  if (fordModels.length > 0) {
    // Deep scrape Ford Focus
    const focusEntry = fordModels.find(m => m.name?.toLowerCase().includes('focus')) || fordModels[0];
    await scrapeModelDetail(focusEntry.href, focusEntry.name);
  }
}

console.log('\nTotal makes available:', makes.length);
console.log('Done.');
process.exit(0);
