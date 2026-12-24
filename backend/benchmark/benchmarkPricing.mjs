#!/usr/bin/env node
/**
 * MOT-flow pricing benchmark.
 *
 * For each scraped listing, runs two pricing paths and compares to the actual
 * asking price:
 *   1. Grok base — calculateFinancialScore(car) → breakdown.currentPrice
 *   2. Reg-adjusted — Grok base × mileageFactor × keeperFactor (the MOT-flow
 *      adjustment the user sees on Overview after entering a reg).
 *
 * AutoTrader doesn't expose VRMs, so we use listing year + mileage as the
 * MOT-equivalent inputs (what the DVSA API would return for this car). The
 * keeper-centres signal isn't available so keeperAdj defaults to 1.0; a
 * 'previousOwners' proxy can be derived if needed (currently not used).
 *
 * Usage:
 *   npx tsx backend/benchmark/benchmarkPricing.mjs
 *   BENCHMARK_LOG_RAW=1 npx tsx backend/benchmark/benchmarkPricing.mjs --limit 3
 *   npx tsx backend/benchmark/benchmarkPricing.mjs --input listings-2026-04-25.json
 *
 * Output: backend/benchmark/reg-pricing-results-{date}.json
 */

import { calculateFinancialScore } from '../services/financialEngine.js';
import { mileageFactor, keeperFactor, normaliseFuel } from '../../utils/carDepreciation.ts';
import { readFileSync, writeFileSync, readdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const args = process.argv.slice(2);
const argInput = (() => { const i = args.indexOf('--input'); return i >= 0 ? args[i + 1] : null; })();
const argLimit = (() => { const i = args.indexOf('--limit'); return i >= 0 ? parseInt(args[i + 1], 10) : Infinity; })();
const argTag = (() => { const i = args.indexOf('--tag'); return i >= 0 ? args[i + 1] : null; })();

const TODAY_YEAR = new Date().getFullYear();
const tagSuffix = argTag ? `-${argTag}` : '';
const OUTPUT_FILE = join(__dirname, `reg-pricing-results-${new Date().toISOString().slice(0, 10)}${tagSuffix}.json`);

const sleep = ms => new Promise(r => setTimeout(r, ms));

function findLatestListingsFile() {
  const files = readdirSync(__dirname).filter(f => /^listings-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  return files.length ? join(__dirname, files[files.length - 1]) : null;
}

function flattenListings(byCarMake) {
  const out = [];
  for (const [carName, listings] of Object.entries(byCarMake)) {
    for (const l of listings) out.push({ carName, ...l });
  }
  return out;
}

function carRowFromBenchmark(carName, scrapedFuel) {
  const tierMap = {
    'Toyota Yaris':              { make: 'Toyota',     model: 'Yaris' },
    'Toyota Corolla':            { make: 'Toyota',     model: 'Corolla' },
    'Honda Jazz':                { make: 'Honda',      model: 'Jazz' },
    'Mazda 3':                   { make: 'Mazda',      model: '3' },
    'Skoda Octavia':             { make: 'Skoda',      model: 'Octavia' },
    'Ford Focus':                { make: 'Ford',       model: 'Focus' },
    'Volkswagen Golf':           { make: 'Volkswagen', model: 'Golf' },
    'BMW 3 Series':              { make: 'BMW',        model: '3 Series' },
    'Hyundai Tucson':            { make: 'Hyundai',    model: 'Tucson' },
    'Kia Sportage':              { make: 'Kia',        model: 'Sportage' },
    'Alfa Romeo Giulia':         { make: 'Alfa Romeo', model: 'Giulia' },
    'Land Rover Discovery Sport':{ make: 'Land Rover', model: 'Discovery Sport' },
    'Range Rover Evoque':        { make: 'Land Rover', model: 'Range Rover Evoque' },
    'Jeep Renegade':             { make: 'Jeep',       model: 'Renegade' },
    'Renault Captur':            { make: 'Renault',    model: 'Captur' },
    'Tesla Model 3':             { make: 'Tesla',      model: 'Model 3' },
    'Volkswagen ID.3':           { make: 'Volkswagen', model: 'ID.3' },
    'Kia EV6':                   { make: 'Kia',        model: 'EV6' },
    'Nissan Leaf':               { make: 'Nissan',     model: 'Leaf' },
    'Hyundai IONIQ 5':           { make: 'Hyundai',    model: 'Ioniq 5' },
    'Volkswagen Golf 2017':      { make: 'Volkswagen', model: 'Golf' },
    'Volkswagen Golf 2021':      { make: 'Volkswagen', model: 'Golf' },
    'Ford Focus 2015':           { make: 'Ford',       model: 'Focus' },
    'Ford Focus 2020':           { make: 'Ford',       model: 'Focus' },
  };
  const m = tierMap[carName] || { make: '', model: '' };
  return { car: carName, make: m.make, model: m.model, fuelType: scrapedFuel || 'Petrol' };
}

async function runOne(listing) {
  const carMeta = carRowFromBenchmark(listing.carName, listing.fuel || listing.fuelExpected);
  const carInput = { ...carMeta, year: listing.year, mileage: listing.mileage, fuelType: carMeta.fuelType };

  let result;
  try {
    result = await calculateFinancialScore(carInput, null, 'value');
  } catch (e) {
    return { ...listing, error: `calculateFinancialScore: ${e.message}` };
  }

  const grokBase = result.breakdown?.currentPrice || 0;
  const usedFallback = !!result.usedFallbackDepreciation;
  const msrp = result.breakdown?.originalMSRP || 0;
  const deprPct = result.depreciationPct || 0;

  const fuel = normaliseFuel(carMeta.fuelType);
  // LLM now receives mileage directly, so the post-multiplier would double-discount.
  // Keep mileageFactor for diagnostics only — set to 1 in the regAdjusted output.
  const mAdjResult = mileageFactor(listing.mileage, listing.year, TODAY_YEAR);
  const mileageAdjDiag = mAdjResult ? mAdjResult.factor : 1;
  const mileageAdj = 1;
  const keeperAdj = 1; // no DVSA centre data via listing scrape; default no-op
  const combinedAdj = mileageAdj * keeperAdj;
  const regAdjusted = Math.round(grokBase * combinedAdj);

  const actual = listing.price;
  const grokBaseErrorPct = grokBase ? ((grokBase - actual) / actual) * 100 : null;
  const regAdjustedErrorPct = regAdjusted ? ((regAdjusted - actual) / actual) * 100 : null;

  return {
    car: listing.carName,
    tier: listing.tier,
    listingUrl: listing.listingUrl,
    actual,
    year: listing.year,
    mileage: listing.mileage,
    previousOwners: listing.previousOwners ?? null,
    fuel,
    grokBase,
    grokBaseErrorPct,
    regAdjusted,
    regAdjustedErrorPct,
    mileageAdj,
    mileageAdjDiag,
    keeperAdj,
    combinedAdj,
    usedFallback,
    msrp,
    deprPct,
  };
}

async function main() {
  const inputPath = argInput
    ? (argInput.startsWith('/') ? argInput : join(__dirname, argInput))
    : findLatestListingsFile();
  if (!inputPath) {
    console.error('No listings file found. Run scrapeListings.cjs first.');
    process.exit(1);
  }
  console.log(`\n📥 Loading listings from ${inputPath}`);

  const data = JSON.parse(readFileSync(inputPath, 'utf8'));
  const flat = flattenListings(data.byCarMake);
  const todo = flat.slice(0, argLimit);
  console.log(`   ${todo.length} listings to score (out of ${flat.length} total)\n`);

  const results = [];
  let i = 0;
  for (const listing of todo) {
    i++;
    process.stdout.write(`  [${i}/${todo.length}] ${listing.carName.padEnd(28)} ${listing.year} ${String(listing.mileage).padStart(6)}mi  £${String(listing.price).padStart(6)}  → `);
    const row = await runOne(listing);
    if (row.error) {
      console.log(`ERROR: ${row.error.slice(0, 60)}`);
    } else {
      const f = row.usedFallback ? '[fallback]' : '[grok]    ';
      const g = row.grokBaseErrorPct === null ? '   N/A' : `${row.grokBaseErrorPct >= 0 ? '+' : ''}${row.grokBaseErrorPct.toFixed(1)}%`;
      const r = row.regAdjustedErrorPct === null ? '   N/A' : `${row.regAdjustedErrorPct >= 0 ? '+' : ''}${row.regAdjustedErrorPct.toFixed(1)}%`;
      console.log(`${f} grok £${String(row.grokBase).padStart(6)} (${g.padStart(7)})  reg £${String(row.regAdjusted).padStart(6)} (${r.padStart(7)})`);
    }
    results.push(row);

    const partial = {
      generated: new Date().toISOString(),
      inputFile: inputPath,
      total: results.length,
      results,
    };
    writeFileSync(OUTPUT_FILE, JSON.stringify(partial, null, 2));

    await sleep(400);
  }

  console.log(`\n✅ Saved to ${OUTPUT_FILE}`);
  console.log(`   ${results.length} listings scored, ${results.filter(r => !r.error).length} successful`);

  return OUTPUT_FILE;
}

main().catch(e => { console.error('Fatal error:', e); process.exit(1); });
