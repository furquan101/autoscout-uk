#!/usr/bin/env node
/**
 * Price Anchor Updater
 *
 * Reads the most recent scrapeAllPrices.mjs output and patches
 * data/priceAnchors.ts and data/evData.ts in-place with fresh market prices.
 *
 * Only updates entries where the scraper found a median AND the price has
 * changed by more than 3% (noise threshold).
 *
 * Usage: node scripts/updatePriceAnchors.mjs [path/to/autotrader-prices-YYYY-MM-DD.json]
 * Output: data/priceAnchors.ts and data/evData.ts patched in-place
 *         scripts/price-update-summary-{date}.json
 */

import { readFileSync, writeFileSync, readdirSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);

const ROOT_DIR       = join(__dirname, '..');
const DATA_DIR       = join(ROOT_DIR, 'data');
const BENCHMARK_DIR  = join(ROOT_DIR, 'backend', 'benchmark');

const PRICE_ANCHORS_FILE = join(DATA_DIR, 'priceAnchors.ts');
const EV_DATA_FILE       = join(DATA_DIR, 'evData.ts');
const PRICE_HISTORY_FILE = join(DATA_DIR, 'priceHistory.json');

const TODAY = new Date().toISOString().slice(0, 10);
const SUMMARY_FILE = join(__dirname, `price-update-summary-${TODAY}.json`);

// ── Validation thresholds ─────────────────────────────────────────────────────
const MIN_CHANGE_PCT   = 3;      // ignore changes ≤ this (noise)
const MAX_CHANGE_PCT   = 40;     // reject single-car changes > this (likely scraper garbage)
const MIN_PRICE        = 1500;   // no UK used car should be under £1,500
const MAX_PRICE        = 120000; // nothing in our dataset should exceed £120k
const MIN_LISTINGS     = 5;      // need at least 5 scraped prices to trust the median
const MAX_REJECTIONS   = 10;     // abort if this many cars fail validation (bulk scraper failure)

// ── Find the most recent scraper output ───────────────────────────────────────
function findLatestScrapeResults() {
  const provided = process.argv[2];
  if (provided) return provided;

  const files = readdirSync(BENCHMARK_DIR)
    .filter(f => f.startsWith('autotrader-prices-') && f.endsWith('.json'))
    .sort()
    .reverse();
  if (!files.length) {
    throw new Error(
      'No autotrader-prices-*.json found in backend/benchmark/.\n' +
      'Run: node backend/benchmark/scrapeAllPrices.mjs first.'
    );
  }
  return join(BENCHMARK_DIR, files[0]);
}

// ── Append this month's readings to the cumulative price history ──────────────
function appendToHistory(results) {
  let history;
  if (existsSync(PRICE_HISTORY_FILE)) {
    try {
      history = JSON.parse(readFileSync(PRICE_HISTORY_FILE, 'utf8'));
    } catch {
      history = { version: 1, description: '', readings: {} };
    }
  } else {
    history = { version: 1, description: '', readings: {} };
  }
  if (!history.readings) history.readings = {};

  // Use the 1st of the current month as the canonical date so multiple runs
  // in the same month all land on the same bucket (idempotent).
  const d = new Date();
  const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;

  let added = 0;
  let skipped = 0;

  for (const result of results) {
    if (!result.scrapedMedian || !result.stats) continue;

    const key = result.anchorKey;
    if (!history.readings[key]) history.readings[key] = [];

    // Idempotent: don't double-write the same month
    const alreadyExists = history.readings[key].some(r => r.date === monthKey);
    if (alreadyExists) { skipped++; continue; }

    history.readings[key].push({
      date:     monthKey,
      median:   result.scrapedMedian,
      p25:      result.stats.p25    ?? null,
      p75:      result.stats.p75    ?? null,
      count:    result.priceCount   ?? result.stats.count ?? null,
      yearFrom: result.yearFrom     ?? null,
      yearTo:   result.yearTo       ?? null,
      atMake:   result.atMake       ?? null,
      atModel:  result.atModel      ?? null,
    });
    added++;
  }

  writeFileSync(PRICE_HISTORY_FILE, JSON.stringify(history, null, 2));
  console.log(`\n📈 Price history updated — ${added} new readings added to ${PRICE_HISTORY_FILE}`);
  if (skipped) console.log(`   (${skipped} already recorded for ${monthKey} — skipped)`);

  return added;
}

// ── Regex-escape a string for use inside RegExp ───────────────────────────────
function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ── Patch a single price anchor in a TypeScript file ─────────────────────────
// Returns { updated: boolean, oldContent: string, newContent: string }
function patchPrice(filePath, anchorKey, newPrice) {
  const content  = readFileSync(filePath, 'utf8');
  const keyEsc   = escapeRegex(anchorKey);

  // Match the anchor key's entry block and replace only the numeric price value.
  // [^}]*? matches any content (including newlines) up to the first }, which closes
  // the entry — but typicalUsedPrice2026 always appears before the closing }.
  // The 'm' flag allows ^ to match line starts (used implicitly by \s* leading the key).
  const re = new RegExp(
    `('${keyEsc}'[^}]*?typicalUsedPrice2026:\\s*)\\d+`,
    'm'
  );

  if (!re.test(content)) return { updated: false, content };

  const newContent = content.replace(re, `$1${newPrice}`);
  if (newContent === content) return { updated: false, content };

  writeFileSync(filePath, newContent, 'utf8');
  return { updated: true, content: newContent };
}

// ── Main ──────────────────────────────────────────────────────────────────────
function main() {
  const dataFile = findLatestScrapeResults();
  console.log(`\n📂 Reading scrape results: ${dataFile}\n`);

  const scrapeData = JSON.parse(readFileSync(dataFile, 'utf8'));
  const results    = scrapeData.results || [];

  // Guard: abort if fewer than 50% of cars returned usable data (scrape failure)
  const withData = results.filter(r => r.scrapedMedian !== null);
  const coveragePct = (withData.length / results.length) * 100;
  console.log(`   Coverage: ${withData.length}/${results.length} entries have scraped prices (${coveragePct.toFixed(0)}%)`);
  if (coveragePct < 50) {
    console.error(`\n❌ Aborting — only ${coveragePct.toFixed(0)}% coverage (need ≥50%).`);
    console.error('   The scrape likely failed or was blocked. Do not patch data files.');
    process.exit(1);
  }

  // ── Process each result ────────────────────────────────────────────────────
  const summary = {
    generated:    new Date().toISOString(),
    scrapeFile:   dataFile,
    coverage:     `${withData.length}/${results.length}`,
    updated:      [],
    skipped:      [],
    rejected:     [],
    notFound:     [],
  };

  // Track which file contents we've already reloaded (we patch in-place, multiple
  // keys may update the same file in the same run — read fresh between patches)
  for (const result of results) {
    if (!result.scrapedMedian) {
      summary.notFound.push({
        anchorKey: result.anchorKey,
        reason:    result.error || 'no AT listings found',
      });
      continue;
    }

    // ── Per-result validation (before touching any key) ───────────────────────
    const listingCount = result.priceCount ?? result.stats?.count ?? 0;
    const price        = result.scrapedMedian;

    if (price < MIN_PRICE || price > MAX_PRICE) {
      const reason = `price £${price.toLocaleString()} out of bounds [£${MIN_PRICE.toLocaleString()}–£${MAX_PRICE.toLocaleString()}]`;
      console.warn(`  ⛔ REJECTED ${result.anchorKey.padEnd(35)} — ${reason}`);
      summary.rejected.push({ anchorKey: result.anchorKey, scrapedMedian: price, listingCount, reason });
      continue;
    }

    if (listingCount < MIN_LISTINGS) {
      const reason = `only ${listingCount} listing${listingCount === 1 ? '' : 's'} (need ≥${MIN_LISTINGS})`;
      console.warn(`  ⛔ REJECTED ${result.anchorKey.padEnd(35)} — ${reason}`);
      summary.rejected.push({ anchorKey: result.anchorKey, scrapedMedian: price, listingCount, reason });
      continue;
    }

    // Update each TS key that maps to this scraped result
    for (const keyInfo of result.allAnchorKeys) {
      const { key, sourceFile, existingPrice } = keyInfo;
      const filePath = sourceFile === 'priceAnchors' ? PRICE_ANCHORS_FILE : EV_DATA_FILE;

      const changePct = ((result.scrapedMedian - existingPrice) / existingPrice) * 100;
      const absChange = Math.abs(changePct);

      if (absChange > MAX_CHANGE_PCT) {
        const reason = `change ${changePct.toFixed(1)}% exceeds ±${MAX_CHANGE_PCT}% cap`;
        console.warn(`  ⛔ REJECTED ${key.padEnd(35)} — ${reason}  (£${existingPrice.toLocaleString()} → £${result.scrapedMedian.toLocaleString()})`);
        summary.rejected.push({ anchorKey: key, sourceFile, existingPrice, scrapedMedian: result.scrapedMedian, changePct: +changePct.toFixed(1), listingCount, reason });
        continue;
      }

      if (absChange <= MIN_CHANGE_PCT) {
        summary.skipped.push({
          key,
          sourceFile,
          existingPrice,
          scrapedMedian: result.scrapedMedian,
          changePct:     +changePct.toFixed(1),
          reason:        `change ${changePct.toFixed(1)}% ≤ ${MIN_CHANGE_PCT}% threshold`,
        });
        continue;
      }

      const { updated } = patchPrice(filePath, key, result.scrapedMedian);

      if (updated) {
        const direction = changePct > 0 ? '▲' : '▼';
        const sign      = changePct > 0 ? '+' : '';
        console.log(
          `  ${direction} ${key.padEnd(35)} £${existingPrice.toLocaleString().padStart(6)} → ` +
          `£${result.scrapedMedian.toLocaleString().padStart(6)}  (${sign}${changePct.toFixed(1)}%)  [${sourceFile}]`
        );
        summary.updated.push({
          key,
          sourceFile,
          existingPrice,
          newPrice:      result.scrapedMedian,
          changePct:     +changePct.toFixed(1),
          atMake:        result.atMake,
          atModel:       result.atModel,
          priceCount:    result.priceCount,
        });
      } else {
        // Key not found in file — may have been renamed or removed
        summary.notFound.push({
          anchorKey: key,
          reason:    `key not found in ${sourceFile}`,
        });
      }
    }
  }

  // ── Print summary table ────────────────────────────────────────────────────
  console.log('\n══════════════════════════════════════════════════════════════════════');
  console.log(` Price Anchor Update Summary — ${TODAY}`);
  console.log('══════════════════════════════════════════════════════════════════════');
  console.log(`  Updated:    ${summary.updated.length} entries`);
  console.log(`  Skipped:    ${summary.skipped.length} (change ≤ ${MIN_CHANGE_PCT}%)`);
  console.log(`  Rejected:   ${summary.rejected.length} (failed validation)`);
  console.log(`  Not found:  ${summary.notFound.length} (no AT data or key missing)`);

  if (summary.rejected.length > 0) {
    console.log('\n  Rejected entries:');
    summary.rejected.forEach(r => {
      console.log(`    ⛔ ${r.anchorKey.padEnd(35)} — ${r.reason}`);
    });
  }

  if (summary.updated.length) {
    const rises  = summary.updated.filter(u => u.changePct > 0);
    const falls  = summary.updated.filter(u => u.changePct < 0);
    const avgChg = summary.updated.reduce((s, u) => s + u.changePct, 0) / summary.updated.length;
    console.log(`\n  Price direction: ${rises.length} rises, ${falls.length} falls`);
    console.log(`  Average change:  ${avgChg > 0 ? '+' : ''}${avgChg.toFixed(1)}%`);
    console.log(`\n  Largest increases:`);
    [...summary.updated].sort((a, b) => b.changePct - a.changePct).slice(0, 5).forEach(u => {
      console.log(`    +${u.changePct.toFixed(1)}%  ${u.key}  £${u.existingPrice.toLocaleString()} → £${u.newPrice.toLocaleString()}`);
    });
    console.log(`\n  Largest decreases:`);
    [...summary.updated].sort((a, b) => a.changePct - b.changePct).slice(0, 5).forEach(u => {
      console.log(`    ${u.changePct.toFixed(1)}%  ${u.key}  £${u.existingPrice.toLocaleString()} → £${u.newPrice.toLocaleString()}`);
    });
  }

  // Save summary JSON for GitHub Actions PR body
  writeFileSync(SUMMARY_FILE, JSON.stringify(summary, null, 2));
  console.log(`\n✅ Summary saved → ${SUMMARY_FILE}`);

  if (summary.updated.length === 0) {
    console.log('\n  ℹ️  No prices updated — all changes below threshold or no AT data found.');
    console.log('     Run node backend/benchmark/comparePrices.cjs to verify current MAPE.');
  }

  // ── Abort if too many cars failed validation (bulk scraper failure) ───────
  if (summary.rejected.length >= MAX_REJECTIONS) {
    console.error(`\n❌ Aborting — ${summary.rejected.length} cars failed validation (limit: ${MAX_REJECTIONS}).`);
    console.error('   This suggests the scraper was blocked or returned junk data. No data files changed.');
    process.exit(1);
  }

  // ── Append to cumulative price history ────────────────────────────────────
  appendToHistory(results);
}

main();
