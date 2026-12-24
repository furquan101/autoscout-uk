#!/usr/bin/env node
/**
 * Live price reliability benchmark.
 * Scrapes 8 representative UK cars across different segments,
 * reports AT price, Cinch price, consensus, and variance between sources.
 *
 * Run: node --env-file=backend/.env backend/scripts/benchmarkLivePrices.mjs
 */

import { scrapeAutoTraderPrice, scrapeCinchPrice } from '../services/priceScraper.js';

// Representative cars across segments, with their known static price anchors
// (static = what we inject into Gemini today without live scraping)
const BENCHMARK_CARS = [
  // Budget hatchbacks
  {
    label: 'Ford Fiesta',
    make: 'Ford', model: 'Fiesta', cinchMake: 'ford', cinchModel: 'fiesta',
    yearFrom: 2020, yearTo: 2022, mileFrom: 15000, mileTo: 45000,
    staticAnchor: 10625,
  },
  {
    label: 'Toyota Yaris',
    make: 'Toyota', model: 'Yaris', cinchMake: 'toyota', cinchModel: 'yaris',
    yearFrom: 2020, yearTo: 2022, mileFrom: 15000, mileTo: 45000,
    staticAnchor: 13500, // from priceAnchors.ts toyota yaris
  },
  // Popular family cars
  {
    label: 'Volkswagen Golf',
    make: 'Volkswagen', model: 'Golf', cinchMake: 'volkswagen', cinchModel: 'golf',
    yearFrom: 2020, yearTo: 2022, mileFrom: 20000, mileTo: 50000,
    staticAnchor: 15489,
  },
  {
    label: 'Ford Focus',
    make: 'Ford', model: 'Focus', cinchMake: 'ford', cinchModel: 'focus',
    yearFrom: 2020, yearTo: 2022, mileFrom: 20000, mileTo: 50000,
    staticAnchor: 10725,
  },
  // SUVs
  {
    label: 'Nissan Qashqai',
    make: 'Nissan', model: 'Qashqai', cinchMake: 'nissan', cinchModel: 'qashqai',
    yearFrom: 2020, yearTo: 2022, mileFrom: 20000, mileTo: 50000,
    staticAnchor: 17399,
  },
  {
    label: 'Kia Sportage',
    make: 'Kia', model: 'Sportage', cinchMake: 'kia', cinchModel: 'sportage',
    yearFrom: 2020, yearTo: 2022, mileFrom: 20000, mileTo: 50000,
    staticAnchor: 19150,
  },
  // Premium
  {
    label: 'BMW 3 Series',
    make: 'BMW', model: '3 Series', cinchMake: 'bmw', cinchModel: '3-series',
    yearFrom: 2020, yearTo: 2022, mileFrom: 20000, mileTo: 50000,
    staticAnchor: 22990,
  },
  {
    label: 'Mercedes A-Class',
    make: 'Mercedes-Benz', model: 'A Class', cinchMake: 'mercedes-benz', cinchModel: 'a-class',
    yearFrom: 2020, yearTo: 2022, mileFrom: 20000, mileTo: 50000,
    staticAnchor: 19791,
  },
];

function fmt(n) {
  return n != null ? `£${n.toLocaleString('en-GB')}` : '—';
}

function pct(a, b) {
  if (!a || !b) return 'n/a';
  return `${((a - b) / b * 100).toFixed(1)}%`;
}

const results = [];
console.log('Scraping 8 cars via AutoTrader + Cinch (Browserbase)...\n');

for (const car of BENCHMARK_CARS) {
  process.stdout.write(`  ${car.label.padEnd(22)} ...`);
  const t0 = Date.now();

  const [at, cinch] = await Promise.all([
    scrapeAutoTraderPrice(car.make, car.model, car.yearFrom, car.yearTo, car.mileFrom, car.mileTo),
    scrapeCinchPrice(car.cinchMake, car.cinchModel, car.yearFrom, car.yearTo, car.mileFrom, car.mileTo),
  ]);

  // Consensus: median of non-null values
  const vals = [at, cinch].filter(v => v != null);
  const consensus = vals.length === 0 ? null
    : vals.length === 1 ? vals[0]
    : Math.round((vals[0] + vals[1]) / 2);

  // AT vs Cinch spread (how much do sources disagree?)
  const spread = at && cinch ? Math.abs(at - cinch) : null;
  const spreadPct = at && cinch ? Math.abs(at - cinch) / Math.min(at, cinch) * 100 : null;

  results.push({ ...car, at, cinch, consensus, spread, spreadPct });

  const elapsed = ((Date.now() - t0) / 1000).toFixed(0);
  console.log(` AT:${fmt(at)}  Cinch:${fmt(cinch)}  consensus:${fmt(consensus)}  (${elapsed}s)`);

  // Brief pause between cars
  await new Promise(r => setTimeout(r, 2000));
}

// ─── Summary table ────────────────────────────────────────────────────────────
console.log('\n');
console.log('═══════════════════════════════════════════════════════════════════════════════════════');
console.log('CAR                    AUTOTRADER   CINCH        CONSENSUS    STATIC       DIFF vs STATIC');
console.log('───────────────────────────────────────────────────────────────────────────────────────');

let totalAbsDiff = 0;
let countWithBoth = 0;

for (const r of results) {
  const diffVsStatic = r.consensus && r.staticAnchor
    ? ((r.consensus - r.staticAnchor) / r.staticAnchor * 100).toFixed(1) + '%'
    : 'n/a';
  const absDiff = r.consensus && r.staticAnchor ? Math.abs(r.consensus - r.staticAnchor) / r.staticAnchor * 100 : null;
  if (absDiff != null) { totalAbsDiff += absDiff; countWithBoth++; }

  const diffStr = diffVsStatic !== 'n/a'
    ? (parseFloat(diffVsStatic) >= 0 ? '+' : '') + diffVsStatic
    : 'n/a';

  console.log(
    r.label.padEnd(22) +
    fmt(r.at).padEnd(13) +
    fmt(r.cinch).padEnd(13) +
    fmt(r.consensus).padEnd(13) +
    fmt(r.staticAnchor).padEnd(13) +
    diffStr
  );
}

console.log('───────────────────────────────────────────────────────────────────────────────────────');
if (countWithBoth > 0) {
  console.log(`Mean absolute diff vs static anchors: ${(totalAbsDiff / countWithBoth).toFixed(1)}%`);
}

// Source agreement analysis
console.log('\n─── Source Agreement (AT vs Cinch spread) ───');
const spreadResults = results.filter(r => r.spread != null);
if (spreadResults.length > 0) {
  const avgSpread = spreadResults.reduce((s, r) => s + r.spreadPct, 0) / spreadResults.length;
  console.log(`Cars with both sources: ${spreadResults.length}/${results.length}`);
  for (const r of spreadResults) {
    console.log(`  ${r.label.padEnd(22)} AT:${fmt(r.at)}  Cinch:${fmt(r.cinch)}  spread:£${r.spread.toLocaleString()} (${r.spreadPct.toFixed(1)}%)`);
  }
  console.log(`\nAverage AT vs Cinch spread: ${avgSpread.toFixed(1)}%`);
  console.log('(Lower = sources agree better = more reliable consensus)');
}

// Cars where one source failed
const failedSome = results.filter(r => !r.at || !r.cinch);
if (failedSome.length > 0) {
  console.log('\n─── Single-source results ───');
  for (const r of failedSome) {
    console.log(`  ${r.label}: AT ${r.at ? '✅' : '❌'}  Cinch ${r.cinch ? '✅' : '❌'}`);
  }
}

process.exit(0);
