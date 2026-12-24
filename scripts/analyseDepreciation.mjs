#!/usr/bin/env node
/**
 * Depreciation Curve Analyser
 *
 * Reads data/priceHistory.json (accumulated monthly AutoTrader medians) and
 * computes empirical depreciation rates per car and per brand.
 *
 * Requires at least 2 monthly readings per car to compute a trend.
 *
 * Usage:
 *   node scripts/analyseDepreciation.mjs
 *   node scripts/analyseDepreciation.mjs --min-readings 3
 *
 * Outputs:
 *   scripts/depreciation-curves-{date}.json   — machine-readable rates
 *   (stdout)                                  — human-readable report
 *
 * Once enough history accumulates (6+ months), the annualised rates here can
 * replace the hardcoded depreciation estimates in backend/financialEngine.js.
 */

import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);

const ROOT_DIR           = join(__dirname, '..');
const DATA_DIR           = join(ROOT_DIR, 'data');
const PRICE_HISTORY_FILE = join(DATA_DIR, 'priceHistory.json');

const TODAY       = new Date().toISOString().slice(0, 10);
const OUTPUT_FILE = join(__dirname, `depreciation-curves-${TODAY}.json`);

// ── CLI args ──────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const minReadingsArg = args.indexOf('--min-readings');
const MIN_READINGS = minReadingsArg !== -1 ? parseInt(args[minReadingsArg + 1], 10) : 2;

// ── Make extraction from anchorKey ────────────────────────────────────────────
// Simple heuristic: first word of the anchorKey is the make.
// Handles known multi-word makes.
const MULTI_WORD_MAKES = new Set([
  'land rover', 'range rover', 'alfa romeo', 'aston martin',
]);

function extractMake(anchorKey) {
  const lower = anchorKey.toLowerCase();
  for (const mwm of MULTI_WORD_MAKES) {
    if (lower.startsWith(mwm)) return mwm;
  }
  return lower.split(' ')[0];
}

// ── Compute annualised depreciation rate from a sorted array of readings ──────
// Returns null if fewer than MIN_READINGS readings.
//
// Method: compute month-over-month % change between consecutive readings,
// average those, then annualise.
//   monthlyRate = avg of [ (r[i].median - r[i-1].median) / r[i-1].median ]
//   annualRate  = (1 - (1 + monthlyRate)^12) * 100    [as a positive % loss]
//
// A negative annualRate means the car has been appreciating (e.g. classics).
function computeDepreciation(readings) {
  if (readings.length < MIN_READINGS) return null;

  // Sort chronologically
  const sorted = [...readings].sort((a, b) => a.date.localeCompare(b.date));

  const monthlyChanges = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (!prev.median || !curr.median) continue;

    // Months elapsed between the two readings (approximate from date strings)
    const prevDate = new Date(prev.date);
    const currDate = new Date(curr.date);
    const monthsElapsed =
      (currDate.getFullYear() - prevDate.getFullYear()) * 12 +
      (currDate.getMonth() - prevDate.getMonth());

    if (monthsElapsed < 1) continue; // skip same-month duplicates

    // Per-month rate (may span multiple months — normalise to per-month)
    const totalChange = (curr.median - prev.median) / prev.median;
    const perMonthRate = totalChange / monthsElapsed;
    monthlyChanges.push(perMonthRate);
  }

  if (monthlyChanges.length === 0) return null;

  const avgMonthlyRate =
    monthlyChanges.reduce((s, r) => s + r, 0) / monthlyChanges.length;

  // Annualise: compound 12 months, expressed as positive % depreciation
  const annualMultiplier = Math.pow(1 + avgMonthlyRate, 12);
  const annualDepreciationPct = (1 - annualMultiplier) * 100; // negative = loss

  return {
    readingCount:        sorted.length,
    spanMonths:          (() => {
      const first = new Date(sorted[0].date);
      const last  = new Date(sorted[sorted.length - 1].date);
      return (last.getFullYear() - first.getFullYear()) * 12 +
             (last.getMonth() - first.getMonth());
    })(),
    avgMonthlyChangePct: +(avgMonthlyRate * 100).toFixed(2),
    annualDepreciationPct: +annualDepreciationPct.toFixed(1),
    firstReading:  { date: sorted[0].date,                   median: sorted[0].median },
    latestReading: { date: sorted[sorted.length - 1].date,   median: sorted[sorted.length - 1].median },
    totalChangePct: +(
      ((sorted[sorted.length - 1].median - sorted[0].median) / sorted[0].median) * 100
    ).toFixed(1),
  };
}

// ── Main ──────────────────────────────────────────────────────────────────────
function main() {
  // Load history
  let history;
  try {
    history = JSON.parse(readFileSync(PRICE_HISTORY_FILE, 'utf8'));
  } catch (e) {
    console.error(`\n❌ Cannot read ${PRICE_HISTORY_FILE}: ${e.message}`);
    console.error('   Run node backend/benchmark/scrapeAllPrices.mjs and node scripts/updatePriceAnchors.mjs first.');
    process.exit(1);
  }

  const readings = history.readings || {};
  const keys = Object.keys(readings);

  if (keys.length === 0) {
    console.log('\nℹ️  No readings in price history yet.');
    console.log('   Run at least one scrape+update cycle first.');
    process.exit(0);
  }

  console.log(`\n📊 Analysing ${keys.length} car keys from ${PRICE_HISTORY_FILE}`);
  console.log(`   Minimum readings required: ${MIN_READINGS}`);

  // ── Per-car analysis ───────────────────────────────────────────────────────
  const carCurves = {};
  const insufficient = [];

  for (const key of keys.sort()) {
    const carReadings = readings[key];
    const result = computeDepreciation(carReadings);
    if (result) {
      carCurves[key] = result;
    } else {
      insufficient.push({ key, readingCount: carReadings.length });
    }
  }

  // ── Per-brand rollup ───────────────────────────────────────────────────────
  const brandBuckets = {};
  for (const [key, curve] of Object.entries(carCurves)) {
    const make = extractMake(key);
    if (!brandBuckets[make]) brandBuckets[make] = [];
    brandBuckets[make].push(curve.annualDepreciationPct);
  }

  const brandCurves = {};
  for (const [make, rates] of Object.entries(brandBuckets)) {
    const avg = rates.reduce((s, r) => s + r, 0) / rates.length;
    brandCurves[make] = {
      annualDepreciationPct: +avg.toFixed(1),
      sampleSize: rates.length,
    };
  }

  // ── Overall market stats ──────────────────────────────────────────────────
  const allRates = Object.values(carCurves).map(c => c.annualDepreciationPct);
  const marketAvg = allRates.length
    ? allRates.reduce((s, r) => s + r, 0) / allRates.length
    : null;

  // ── Output object ─────────────────────────────────────────────────────────
  const output = {
    generated:        new Date().toISOString(),
    historyFile:      PRICE_HISTORY_FILE,
    totalKeys:        keys.length,
    analysedCount:    Object.keys(carCurves).length,
    insufficientData: insufficient.length,
    minReadings:      MIN_READINGS,
    marketAvgAnnualDepreciationPct: marketAvg !== null ? +marketAvg.toFixed(1) : null,
    brandCurves,
    carCurves,
    insufficientData: insufficient,
  };

  writeFileSync(OUTPUT_FILE, JSON.stringify(output, null, 2));

  // ── Human-readable report ─────────────────────────────────────────────────
  console.log('\n══════════════════════════════════════════════════════════════════════');
  console.log(` Depreciation Analysis — ${TODAY}`);
  console.log('══════════════════════════════════════════════════════════════════════');
  console.log(`  Cars analysed:       ${Object.keys(carCurves).length}`);
  console.log(`  Insufficient data:   ${insufficient.length} (< ${MIN_READINGS} readings)`);
  if (marketAvg !== null) {
    console.log(`  Market avg annual:   ${marketAvg > 0 ? '-' : '+'}${Math.abs(+marketAvg.toFixed(1))}% depreciation`);
  }

  if (Object.keys(carCurves).length > 0) {
    // Top depreciating cars
    const sorted = Object.entries(carCurves)
      .sort((a, b) => a[1].annualDepreciationPct - b[1].annualDepreciationPct);

    console.log('\n  Fastest depreciating (worst value retention):');
    sorted.slice(0, 8).forEach(([key, c]) => {
      const span = c.spanMonths > 0 ? ` over ${c.spanMonths}mo` : '';
      console.log(
        `    ${c.annualDepreciationPct.toFixed(1).padStart(6)}%/yr  ` +
        `${key.padEnd(35)} ` +
        `£${c.firstReading.median.toLocaleString()} → £${c.latestReading.median.toLocaleString()}` +
        `  (${c.totalChangePct > 0 ? '+' : ''}${c.totalChangePct}%${span})`
      );
    });

    console.log('\n  Best value retention:');
    [...sorted].reverse().slice(0, 8).forEach(([key, c]) => {
      const span = c.spanMonths > 0 ? ` over ${c.spanMonths}mo` : '';
      console.log(
        `    ${c.annualDepreciationPct.toFixed(1).padStart(6)}%/yr  ` +
        `${key.padEnd(35)} ` +
        `£${c.firstReading.median.toLocaleString()} → £${c.latestReading.median.toLocaleString()}` +
        `  (${c.totalChangePct > 0 ? '+' : ''}${c.totalChangePct}%${span})`
      );
    });

    // Brand summary
    const brandSorted = Object.entries(brandCurves)
      .filter(([, b]) => b.sampleSize >= 2)
      .sort((a, b) => a[1].annualDepreciationPct - b[1].annualDepreciationPct);

    if (brandSorted.length > 0) {
      console.log('\n  Brand averages (≥2 models):');
      brandSorted.forEach(([make, b]) => {
        console.log(
          `    ${b.annualDepreciationPct.toFixed(1).padStart(6)}%/yr  ` +
          `${make.padEnd(20)}  (${b.sampleSize} models)`
        );
      });
    }
  }

  if (insufficient.length > 0 && insufficient.length <= 15) {
    console.log(`\n  Cars needing more data (${insufficient.length}):`);
    insufficient.forEach(({ key, readingCount }) => {
      console.log(`    ${key}  (${readingCount}/${MIN_READINGS} readings)`);
    });
  } else if (insufficient.length > 15) {
    console.log(`\n  ${insufficient.length} cars still need more monthly readings (need ${MIN_READINGS} minimum).`);
    console.log('   This is expected — analysis improves as history accumulates.');
  }

  console.log(`\n✅ Curves saved → ${OUTPUT_FILE}`);
  console.log('\n  ℹ️  Once you have 6+ months of data, annualDepreciationPct values');
  console.log('      can replace hardcoded rates in backend/financialEngine.js.');
}

main();
