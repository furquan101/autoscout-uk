#!/usr/bin/env node
/**
 * Get the complete list of car model URLs from Parkers.co.uk via sitemap.
 * Outputs a JSON list of { make, model, url } for all ~500 car models.
 *
 * Run: node --env-file=backend/.env backend/scripts/getParkersModels.mjs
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
  await sleep(500);
}

// ─── Try sitemap first ────────────────────────────────────────────────────────
async function trySitemap() {
  console.log('\n─── Trying Parkers sitemap ───');
  let browser;
  try {
    const { browser: b, page } = await openPage();
    browser = b;

    // Try main sitemap
    await page.goto('https://www.parkers.co.uk/sitemap.xml', { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
    await sleep(1000);

    const sitemapContent = await page.evaluate(() => document.body.innerText);
    console.log('  Sitemap length:', sitemapContent.length);
    console.log('  Snippet:', sitemapContent.slice(0, 300));

    // Extract model URLs from sitemap
    const urls = [...sitemapContent.matchAll(/https:\/\/www\.parkers\.co\.uk\/([a-z-]+)\/([a-z0-9-]+)\//g)]
      .map(m => ({ make: m[1], model: m[2], url: m[0] }))
      .filter(u =>
        !['cars', 'vans', 'advice', 'news', 'best-cars', 'electric', 'hybrid',
          'reviews', 'search', 'sell', 'leasing', 'finance', 'insurance', 'tax',
          'specs', 'owners', 'company', 'commercial', 'van', 'content', 'sitemap',
          'tags', 'author', 'page'].includes(u.make)
      )
      .filter((v, i, arr) => arr.findIndex(x => x.make === v.make && x.model === v.model) === i);

    console.log(`  Model URLs in sitemap: ${urls.length}`);
    console.log('  Sample:', urls.slice(0, 10).map(u => `${u.make}/${u.model}`).join(', '));
    return urls;
  } catch (err) {
    console.error('  ERROR:', err.message);
    return null;
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

// ─── Crawl the cars/reviews page ─────────────────────────────────────────────
async function crawlReviewsPage() {
  console.log('\n─── Crawling Parkers cars/reviews page ───');
  let browser;
  try {
    const { browser: b, page } = await openPage();
    browser = b;

    await page.goto('https://www.parkers.co.uk/cars/reviews/', { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
    await sleep(1500);
    await dismissCookies(page);
    await sleep(1000);

    const h1 = await page.evaluate(() => document.querySelector('h1')?.textContent?.trim());
    console.log('  H1:', h1);
    console.log('  URL:', page.url());

    // Get all car model links
    const modelLinks = await page.evaluate(() => {
      const links = [...document.querySelectorAll('a[href]')];
      const modelPattern = /^https?:\/\/www\.parkers\.co\.uk\/([a-z-]+)\/([a-z0-9-]+)\/?$/;
      const excluded = ['cars', 'vans', 'advice', 'news', 'best-cars', 'electric', 'hybrid',
        'reviews', 'search', 'sell', 'leasing', 'finance', 'insurance', 'tax',
        'specs', 'owners', 'company', 'commercial', 'van', 'content', 'sitemap'];

      return links
        .map(a => a.href)
        .filter(href => {
          const m = href.match(modelPattern);
          return m && !excluded.includes(m[1]);
        })
        .filter((v, i, arr) => arr.indexOf(v) === i)
        .map(href => {
          const m = href.match(modelPattern);
          return { make: m[1], model: m[2], url: href };
        });
    });

    console.log(`  Model links on page: ${modelLinks.length}`);
    console.log('  Sample:', modelLinks.slice(0, 10).map(u => `${u.make}/${u.model}`).join(', '));

    // Also try to load all makes by scrolling / pagination
    // Look for "load more" or alphabet navigation
    const alphaLinks = await page.evaluate(() => {
      return [...document.querySelectorAll('a')].filter(a => /^[A-Z]$/.test(a.textContent?.trim() || '')).map(a => ({ letter: a.textContent.trim(), href: a.href }));
    });
    console.log('  Alphabet nav links:', alphaLinks.slice(0, 5));

    return modelLinks;
  } catch (err) {
    console.error('  ERROR:', err.message);
    return [];
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

// ─── Get all makes from Parkers A-Z ──────────────────────────────────────────
async function getAllMakes() {
  console.log('\n─── Getting all makes from Parkers ───');
  let browser;
  try {
    const { browser: b, page } = await openPage();
    browser = b;

    // Try the A-Z makes page
    for (const path of ['/cars/', '/cars/reviews/a-z/']) {
      await page.goto(`https://www.parkers.co.uk${path}`, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
      await sleep(1500);
      await dismissCookies(page);

      const makes = await page.evaluate(() => {
        const links = [...document.querySelectorAll('a[href]')];
        const makePattern = /^https?:\/\/www\.parkers\.co\.uk\/([a-z-]{2,30})\/?$/;
        const excluded = new Set(['cars', 'vans', 'advice', 'news', 'best-cars', 'electric', 'hybrid',
          'reviews', 'search', 'sell', 'leasing', 'finance', 'insurance', 'tax',
          'specs', 'owners', 'company', 'commercial', 'van', 'content']);
        return links
          .map(a => a.href)
          .filter(href => {
            const m = href.match(makePattern);
            return m && !excluded.has(m[1]);
          })
          .filter((v, i, arr) => arr.indexOf(v) === i)
          .map(href => ({ make: href.match(makePattern)[1], url: href }));
      });

      console.log(`  Path ${path}: ${makes.length} makes — ${makes.slice(0, 8).map(m => m.make).join(', ')}`);
      if (makes.length > 20) return makes;
    }
    return [];
  } catch (err) {
    console.error('  ERROR:', err.message);
    return [];
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

// ─── Get models for a specific make ──────────────────────────────────────────
async function getModelsForMake(makeSlug) {
  let browser;
  try {
    const { browser: b, page } = await openPage();
    browser = b;

    await page.goto(`https://www.parkers.co.uk/${makeSlug}/`, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
    await sleep(1500);
    await dismissCookies(page);

    const models = await page.evaluate((make) => {
      const links = [...document.querySelectorAll('a[href]')];
      const modelPattern = new RegExp(`parkers\\.co\\.uk\\/${make}\\/([a-z0-9-]+)\\/?$`);
      return links
        .map(a => a.href)
        .filter(href => modelPattern.test(href))
        .filter((v, i, arr) => arr.indexOf(v) === i)
        .map(href => {
          const m = href.match(modelPattern);
          return { make, model: m[1], url: href };
        });
    }, makeSlug);

    return models;
  } catch (err) {
    return [];
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

// ─── Run ──────────────────────────────────────────────────────────────────────

// Try sitemap first
const sitemapUrls = await trySitemap();

// Crawl reviews page
const reviewPageModels = await crawlReviewsPage();

// Get all makes
const makes = await getAllMakes();
console.log(`\nMakes found: ${makes.length}`);
if (makes.length > 0) {
  // Test getting models for Ford
  const fordModels = await getModelsForMake('ford');
  console.log(`\nFord models: ${fordModels.length}`);
  console.log('Ford models:', fordModels.map(m => m.model).join(', '));

  // Test VW
  const vwModels = await getModelsForMake('volkswagen');
  console.log(`\nVW models: ${vwModels.length}`);
  console.log('VW models:', vwModels.map(m => m.model).join(', '));
}

process.exit(0);
