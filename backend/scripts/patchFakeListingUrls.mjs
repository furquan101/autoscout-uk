#!/usr/bin/env node
/**
 * One-shot patch script: replace fake placeholder listing URLs in cached reports
 * with real AutoTrader search URLs.
 *
 * Fake pattern: /car-details/202001011234567 (or similar 15-digit placeholder)
 *
 * Usage: node backend/scripts/patchFakeListingUrls.mjs
 */

import { readdirSync, readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPORTS_DIR = join(__dirname, '..', '..', 'public', 'cache', 'reports');

const FAKE_URL_RE = /20200101\d+/;

function slugToMakeModel(slug) {
  // e.g. "mercedes-e-class" → make="mercedes", model="e class"
  const parts = slug.replace(/-gen\d+$/, '').replace(/-[a-z]\d+$/, '').split('-');
  const make = parts[0];
  const model = parts.slice(1).join(' ');
  return { make, model };
}

function buildAutoTraderUrl(make, model, year) {
  const params = new URLSearchParams();
  params.set('make', make);
  if (model) params.set('model', model);
  if (year) params.set('year-from', String(year));
  return `https://www.autotrader.co.uk/car-search?${params.toString()}`;
}

function buildSourceUrl(source, make, model, year) {
  const s = (source || '').toLowerCase();
  if (s.includes('motors')) {
    const params = new URLSearchParams();
    params.set('make', make);
    if (model) params.set('model', model);
    return `https://www.motors.co.uk/search/?${params.toString()}`;
  }
  if (s.includes('cargurus')) {
    const params = new URLSearchParams();
    params.set('make', make);
    if (model) params.set('model', model);
    return `https://www.cargurus.co.uk/Cars/inventorylisting/viewDetailsFilterViewInventoryListing.action?${params.toString()}`;
  }
  // Default: AutoTrader
  return buildAutoTraderUrl(make, model, year);
}

let patched = 0;
let skipped = 0;
const files = readdirSync(REPORTS_DIR).filter(f => f.endsWith('.json'));

for (const fname of files) {
  const fpath = join(REPORTS_DIR, fname);
  let data;
  try { data = JSON.parse(readFileSync(fpath, 'utf8')); } catch { continue; }

  const listings = data.data?.details?.listings;
  if (!listings?.length) { skipped++; continue; }

  const slug = data.slug || fname.replace('.json', '');
  const year = data.data?.verdict?.year;
  const { make, model } = slugToMakeModel(slug);

  let changed = false;
  data.data.details.listings = listings.map(l => {
    if (l.url && FAKE_URL_RE.test(l.url)) {
      const newUrl = buildSourceUrl(l.source, make, model, year);
      changed = true;
      return { ...l, url: newUrl };
    }
    return l;
  });

  if (changed) {
    writeFileSync(fpath, JSON.stringify(data, null, 2), 'utf8');
    console.log(`  [PATCH] ${fname}`);
    patched++;
  } else {
    skipped++;
  }
}

console.log(`\nDone. Patched: ${patched}  Skipped (clean): ${skipped}`);
