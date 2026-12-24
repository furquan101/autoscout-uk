#!/usr/bin/env node
/**
 * Test multiple reliability data sources to find one that works via Browserbase.
 *
 * Run: node --env-file=backend/.env backend/scripts/testReliabilitySources.mjs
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
    const accept = btns.find(b => /accept|agree|consent|ok/i.test(b.innerText || b.textContent || ''));
    if (accept) accept.click();
  });
  await sleep(800);
}

async function testUrl(url, label) {
  console.log(`\n─── ${label} ───`);
  console.log(`  URL: ${url}`);
  let browser;
  try {
    const { browser: b, page } = await openPage();
    browser = b;

    await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
    await sleep(1500);
    await dismissCookies(page);
    await sleep(1000);

    const finalUrl = page.url();
    const status = finalUrl.startsWith('chrome-error') ? '❌ BLOCKED' : '✅ ACCESSIBLE';
    console.log(`  Status: ${status}`);
    console.log(`  Final URL: ${finalUrl.slice(0, 100)}`);

    if (!finalUrl.startsWith('chrome-error')) {
      const h1 = await page.evaluate(() => document.querySelector('h1')?.textContent?.trim() || '(no h1)');
      const body = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 400));
      console.log(`  H1: ${h1}`);
      console.log(`  Body snippet: ${body}`);
    }
  } catch (err) {
    console.error(`  ERROR: ${err.message}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

// Test multiple sources
await testUrl('https://www.reliabilityindex.com/', 'Reliability Index (home)');
await testUrl('https://www.reliabilityindex.com/makes/', 'Reliability Index (makes list)');
await testUrl('https://honestjohn.co.uk/car-by-car-breakdown/ford-focus/', 'Honest John — Ford Focus problems');
await testUrl('https://www.whatcar.com/news/most-reliable-cars/', 'WhatCar reliability');
await testUrl('https://www.autoexpress.co.uk/car-reviews/ford/focus', 'Auto Express — Ford Focus');

console.log('\nDone.');
process.exit(0);
