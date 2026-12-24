#!/usr/bin/env node
/**
 * scrapeUKRecalls.mjs — Build ukRecallData.json from check-vehicle-recalls.service.gov.uk
 *
 * Uses Browserbase (cloud browser) to bypass bot protection.
 * Iterates all makes → models → recall counts and descriptions.
 * Saves to backend/data/ukRecallData.json.
 *
 * Usage:
 *   node scripts/scrapeUKRecalls.mjs
 *   node scripts/scrapeUKRecalls.mjs --makes "FORD,VAUXHALL,BMW"   # specific makes only
 *
 * Requires: BROWSERBASE_API_KEY and BROWSERBASE_PROJECT_ID in backend/.env
 */

import Browserbase from '@browserbasehq/sdk';
import puppeteer from 'puppeteer';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '../.env') });

const OUTPUT_PATH = join(__dirname, '../data/ukRecallData.json');
const BASE_URL    = 'https://www.check-vehicle-recalls.service.gov.uk/recall-type/vehicle';
const SLEEP_MS    = 1200;   // polite delay between requests

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ── Browserbase session ───────────────────────────────────────────────────────

let _bb = null;
function getBB() {
  if (!_bb) {
    if (!process.env.BROWSERBASE_API_KEY) throw new Error('BROWSERBASE_API_KEY not set in .env');
    _bb = new Browserbase({ apiKey: process.env.BROWSERBASE_API_KEY });
  }
  return _bb;
}

async function openPage() {
  const bb = getBB();
  let session;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      session = await bb.sessions.create({ projectId: process.env.BROWSERBASE_PROJECT_ID });
      break;
    } catch (err) {
      if (attempt < 5 && (err.message?.includes('429') || err.message?.includes('concurrent'))) {
        console.warn(`Session limit, waiting 60s (attempt ${attempt}/5)...`);
        await sleep(60_000);
      } else throw err;
    }
  }
  const browser = await puppeteer.connect({
    browserWSEndpoint: session.connectUrl,
    defaultViewport: null,
  });
  const page = (await browser.pages())[0] || await browser.newPage();
  return { browser, page };
}

// ── Page helpers ──────────────────────────────────────────────────────────────

async function getSelectOptions(page, url) {
  await page.goto(url, { waitUntil: 'networkidle2', timeout: 30_000 });
  await sleep(500);
  return page.evaluate(() => {
    const sel = document.querySelector('select');
    if (!sel) return [];
    return Array.from(sel.options)
      .filter(o => o.value && o.value !== '')
      .map(o => ({ value: o.value, label: o.textContent.trim() }));
  });
}

async function getRecalls(page, make, model) {
  const url = `${BASE_URL}/make/${encodeURIComponent(make)}/model/${encodeURIComponent(model)}/recalls`;
  await page.goto(url, { waitUntil: 'networkidle2', timeout: 30_000 });
  await sleep(300);

  return page.evaluate(() => {
    const results = [];

    // Each recall is typically an <h2> or <h3> heading + description paragraphs
    // The service uses GOV.UK frontend — look for recall item patterns
    const headings = document.querySelectorAll('h2, h3, .govuk-heading-m, .govuk-heading-s');
    for (const h of headings) {
      const text = h.textContent.trim();
      // Skip navigation headings
      if (!text || text.length < 5 || /^(Make|Model|Year|Back|Continue|Home)$/i.test(text)) continue;
      results.push(text);
    }

    // Also look for recall reference numbers
    const refs = document.querySelectorAll('[class*="recall"], .govuk-summary-list__value');
    for (const r of refs) {
      const text = r.textContent.trim();
      if (text && text.length > 5 && !results.includes(text)) results.push(text);
    }

    // Check for "no recalls" message
    const body = document.body.innerText;
    if (/no recalls|no safety recalls|not been recalled/i.test(body)) return { count: 0, descriptions: [] };
    if (/recall/i.test(body) && results.length === 0) {
      // Try to count recall mentions as fallback
      const matches = body.match(/recall/gi) || [];
      return { count: matches.length > 2 ? 1 : 0, descriptions: [] };
    }

    return { count: results.length, descriptions: results.slice(0, 5) };
  });
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  const makesArg = args.find(a => a.startsWith('--makes='))?.split('=')[1]
    || args[args.indexOf('--makes') + 1];
  const targetMakes = makesArg
    ? makesArg.split(',').map(m => m.trim().toUpperCase())
    : null;

  // Load existing data to resume interrupted runs
  let existing = {};
  if (existsSync(OUTPUT_PATH)) {
    try {
      const raw = JSON.parse(readFileSync(OUTPUT_PATH, 'utf8'));
      existing = raw.data || {};
      console.log(`Resuming — ${Object.keys(existing).length} models already scraped`);
    } catch { /* fresh start */ }
  }

  console.log('Opening Browserbase session...');
  const { browser, page } = await openPage();

  try {
    // Step 1: Get all makes
    console.log('Fetching makes list...');
    const makes = await getSelectOptions(page, `${BASE_URL}/make`);
    const filteredMakes = targetMakes
      ? makes.filter(m => targetMakes.includes(m.value.toUpperCase()))
      : makes;
    console.log(`Found ${makes.length} makes, processing ${filteredMakes.length}`);

    let processed = 0;
    let totalRecalls = 0;

    for (const make of filteredMakes) {
      console.log(`\n[${++processed}/${filteredMakes.length}] ${make.label}`);
      await sleep(SLEEP_MS);

      // Step 2: Get models for this make
      let models;
      try {
        models = await getSelectOptions(page, `${BASE_URL}/make/${encodeURIComponent(make.value)}/model`);
      } catch (err) {
        console.warn(`  ✗ Failed to get models for ${make.label}: ${err.message}`);
        continue;
      }

      if (models.length === 0) {
        console.log(`  no models found`);
        continue;
      }
      console.log(`  ${models.length} model(s)`);

      for (const model of models) {
        const key = `${make.label.toLowerCase()} ${model.label.toLowerCase()}`;

        // Skip already scraped
        if (existing[key]) {
          process.stdout.write('.');
          continue;
        }

        await sleep(SLEEP_MS);

        try {
          const recallData = await getRecalls(page, make.value, model.value);
          existing[key] = {
            make: make.label,
            model: model.label,
            recalls: recallData.count || 0,
            descriptions: recallData.descriptions || [],
            lastChecked: new Date().toISOString().split('T')[0],
          };
          if (recallData.count > 0) {
            console.log(`\n  ✓ ${model.label}: ${recallData.count} recall(s)`);
            totalRecalls += recallData.count;
          } else {
            process.stdout.write('·');
          }
        } catch (err) {
          console.warn(`\n  ✗ ${model.label}: ${err.message}`);
        }

        // Save progress after each model in case of interruption
        saveOutput(existing);
      }
      console.log('');
    }

    console.log(`\nDone. ${Object.keys(existing).length} models, ${totalRecalls} total recalls.`);
    saveOutput(existing);
  } finally {
    await browser.close();
  }
}

function saveOutput(data) {
  const payload = {
    generatedAt: new Date().toISOString(),
    source: 'check-vehicle-recalls.service.gov.uk',
    totalModels: Object.keys(data).length,
    data,
  };
  writeFileSync(OUTPUT_PATH, JSON.stringify(payload, null, 2));
}

main().catch(err => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
