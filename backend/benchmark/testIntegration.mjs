#!/usr/bin/env node
/**
 * Integration Test — Financial Engine vs AutoTrader
 *
 * Tests the PRODUCTION path (OpenRouter LLM first, fallback second) by calling
 * calculateFinancialScore() directly and comparing returned currentPrice
 * against real AutoTrader medians scraped on 2026-02-23.
 *
 * This is the key test that comparePrices.cjs cannot do — it exercises the LLM path.
 *
 * Usage:
 *   node benchmark/testIntegration.mjs
 *   node benchmark/testIntegration.mjs --no-gemini    # force fallback path only
 */

import { calculateFinancialScore } from '../services/financialEngine.js';
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const forceNoGemini = process.argv.includes('--no-gemini');

// ── AutoTrader benchmark data (scraped 2026-02-23) ─────────────────────────
// Using mid-mileage bracket (35k-60k) medians as primary comparison point.
// Year = midpoint of scraped year range.
const BENCHMARK = [
  // Tier A — High reliability
  { car: 'Toyota Yaris',          make: 'Toyota',     model: 'Yaris',             year: 2021, fuelType: 'Petrol',  tier: 'A', atMedian: 12495 },
  { car: 'Honda Jazz',            make: 'Honda',      model: 'Jazz',              year: 2021, fuelType: 'Petrol',  tier: 'A', atMedian: 12699 },
  { car: 'Skoda Octavia',         make: 'Skoda',      model: 'Octavia',           year: 2021, fuelType: 'Petrol',  tier: 'A', atMedian: 11699 },

  // Tier B — Average reliability
  { car: 'Ford Focus',            make: 'Ford',       model: 'Focus',             year: 2020, fuelType: 'Petrol',  tier: 'B', atMedian:  9880 },
  { car: 'Volkswagen Golf',       make: 'Volkswagen', model: 'Golf',              year: 2021, fuelType: 'Petrol',  tier: 'B', atMedian: 14053 },
  { car: 'BMW 3 Series',          make: 'BMW',        model: '3 Series',          year: 2021, fuelType: 'Petrol',  tier: 'B', atMedian: 18995 },
  { car: 'Hyundai Tucson',        make: 'Hyundai',    model: 'Tucson',            year: 2021, fuelType: 'Petrol',  tier: 'B', atMedian: 15750 },
  { car: 'Kia Sportage',          make: 'Kia',        model: 'Sportage',          year: 2021, fuelType: 'Petrol',  tier: 'B', atMedian: 14999 },

  // Tier C — Below-average reliability
  { car: 'Alfa Romeo Giulia',     make: 'Alfa Romeo', model: 'Giulia',            year: 2020, fuelType: 'Petrol',  tier: 'C', atMedian: 19997 },
  { car: 'Land Rover Discovery Sport', make: 'Land Rover', model: 'Discovery Sport', year: 2020, fuelType: 'Diesel', tier: 'C', atMedian: 16399 },
  { car: 'Range Rover Evoque',    make: 'Land Rover', model: 'Range Rover Evoque', year: 2020, fuelType: 'Diesel', tier: 'C', atMedian: 15990 },
  { car: 'Jeep Renegade',         make: 'Jeep',       model: 'Renegade',          year: 2020, fuelType: 'Petrol',  tier: 'C', atMedian: 13090 },
  { car: 'Renault Captur',        make: 'Renault',    model: 'Captur',            year: 2020, fuelType: 'Petrol',  tier: 'C', atMedian: 10325 },

  // Tier D — EVs
  { car: 'Tesla Model 3',         make: 'Tesla',      model: 'Model 3',           year: 2021, fuelType: 'Electric', tier: 'D', atMedian: 16300 },
  { car: 'Volkswagen ID.3',       make: 'Volkswagen', model: 'ID.3',              year: 2022, fuelType: 'Electric', tier: 'D', atMedian: 13539 },
  { car: 'Kia EV6',               make: 'Kia',        model: 'EV6',               year: 2022, fuelType: 'Electric', tier: 'D', atMedian: 21875 },
  { car: 'Nissan Leaf',           make: 'Nissan',     model: 'Leaf',              year: 2021, fuelType: 'Electric', tier: 'D', atMedian:  9150 },
];

// ── Helpers ────────────────────────────────────────────────────────────────
const fmt = n => n ? `£${Math.round(n).toLocaleString('en-GB')}` : 'N/A';
const sgn = n => n >= 0 ? `+${n.toFixed(1)}%` : `${n.toFixed(1)}%`;
const pctErr = (pred, actual) => ((pred - actual) / actual) * 100;

// ── Run tests ──────────────────────────────────────────────────────────────
console.log('\n══════════════════════════════════════════════════════════════════════');
console.log(' Integration Test — Financial Engine (LLM primary) vs AutoTrader');
console.log(`  Date: 2026-02-23 | Cars: ${BENCHMARK.length} | Mode: ${forceNoGemini ? 'FALLBACK ONLY (--no-gemini)' : 'PRODUCTION (OpenRouter LLM)'}`);
console.log('══════════════════════════════════════════════════════════════════════\n');

if (forceNoGemini) {
  // Monkey-patch: delete API key so financialEngine falls through to fallback
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.VITE_OPENROUTER_API_KEY;
  console.log('⚠️  Running in NO-LLM mode — OpenRouter disabled, testing fallback only.\n');
}

const results = [];

for (const car of BENCHMARK) {
  process.stdout.write(`  Scoring ${car.car.padEnd(32)}`);
  const start = Date.now();

  try {
    const result = await calculateFinancialScore(car, null, 'value');
    const elapsed = Date.now() - start;

    const ourPrice = result.breakdown?.currentPrice || 0;
    const msrp     = result.breakdown?.originalMSRP || 0;
    const deprPct  = result.depreciationPct || 0;
    const faultAdj = result.faultDepreciationImpact || 0;
    const usedFallback = result.usedFallbackDepreciation || false;
    const err      = ourPrice ? pctErr(ourPrice, car.atMedian) : null;
    const absErr   = err !== null ? Math.abs(err) : null;

    const flag = absErr === null ? ' ?' : absErr > 20 ? ' ⚠' : absErr > 10 ? ' ↕' : ' ✓';
    const fallbackTag = usedFallback ? ' [fallback]' : ' [gemini]  ';

    console.log(`${flag}${fallbackTag}  ${fmt(ourPrice).padStart(8)} vs ${fmt(car.atMedian).padStart(8)}  ${err !== null ? sgn(err).padStart(7) : '   N/A '}  (${elapsed}ms)`);

    results.push({ ...car, result: { ourPrice, msrp, deprPct, faultAdj, usedFallback }, err, absErr });
  } catch (e) {
    console.log(` ❌ ERROR: ${e.message.slice(0, 60)}`);
    results.push({ ...car, result: null, err: null, absErr: null, error: e.message });
  }
}

// ── Summary ────────────────────────────────────────────────────────────────
const valid   = results.filter(r => r.absErr !== null);
const gemini  = valid.filter(r => !r.result?.usedFallback);
const fallback = valid.filter(r => r.result?.usedFallback);

const mape    = valid.reduce((s, r) => s + r.absErr, 0) / (valid.length || 1);
const bias    = valid.reduce((s, r) => s + r.err, 0)    / (valid.length || 1);
const w10     = valid.filter(r => r.absErr <= 10).length;
const w20     = valid.filter(r => r.absErr <= 20).length;

const TIER_LABELS = { A: 'Tier A', B: 'Tier B', C: 'Tier C', D: 'Tier D (EV)' };

console.log('\n══════════════════════════════════════════════════════════════════════');
console.log(' Detailed Results');
console.log('══════════════════════════════════════════════════════════════════════');
console.log('  Car                            | MSRP    | Our est | AT med  | Error  | Depr% | Fallback?');
console.log('  ' + '─'.repeat(95));

for (const tier of ['A', 'B', 'C', 'D']) {
  const tierResults = valid.filter(r => r.tier === tier);
  if (!tierResults.length) continue;

  console.log(`\n  ── ${TIER_LABELS[tier]} ───────────────────────────────────────────────`);
  for (const r of tierResults) {
    const fb  = r.result?.usedFallback ? 'YES' : 'no ';
    const flag = r.absErr > 20 ? '⚠' : r.absErr > 10 ? '↕' : '✓';
    console.log(
      `  ${flag} ${r.car.padEnd(30)} | ${fmt(r.result?.msrp).padStart(7)} | ${fmt(r.result?.ourPrice).padStart(7)} | ` +
      `${fmt(r.atMedian).padStart(7)} | ${sgn(r.err).padStart(6)} | ${r.result?.deprPct?.toFixed(1).padStart(4)}% | ${fb}`
    );
  }
  const tierMAPE = tierResults.reduce((s, r) => s + r.absErr, 0) / tierResults.length;
  const tierW10  = tierResults.filter(r => r.absErr <= 10).length;
  console.log(`  Tier MAPE: ${tierMAPE.toFixed(1)}%  |  Within ±10%: ${tierW10}/${tierResults.length}`);
}

console.log('\n══════════════════════════════════════════════════════════════════════');
console.log(' Overall Accuracy Metrics');
console.log('══════════════════════════════════════════════════════════════════════');
console.log(`  Total cars tested:            ${results.length}  (${valid.length} with prices)`);
console.log(`  LLM-derived prices:           ${gemini.length}`);
console.log(`  Fallback-derived prices:      ${fallback.length}`);
console.log(`  MAPE (all valid):             ${mape.toFixed(1)}%`);
console.log(`  Within ±10% of AT price:      ${w10}/${valid.length} (${(w10/valid.length*100).toFixed(0)}%)`);
console.log(`  Within ±20% of AT price:      ${w20}/${valid.length} (${(w20/valid.length*100).toFixed(0)}%)`);
console.log(`  Systematic bias:              ${sgn(bias)} (${bias > 3 ? 'OVER-estimating' : bias < -3 ? 'UNDER-estimating' : 'neutral'})`);

// Breakdown by path
if (gemini.length && fallback.length) {
  const gMAPE = gemini.reduce((s, r) => s + r.absErr, 0) / gemini.length;
  const fMAPE = fallback.reduce((s, r) => s + r.absErr, 0) / fallback.length;
  console.log(`\n  MAPE — LLM path:       ${gMAPE.toFixed(1)}%  (${gemini.length} cars)`);
  console.log(`  MAPE — Fallback path:  ${fMAPE.toFixed(1)}%  (${fallback.length} cars)`);
}

// Worst outliers
const worst = [...valid].sort((a, b) => b.absErr - a.absErr).slice(0, 5);
if (worst.length) {
  console.log('\n── Largest Gaps (Top 5) ─────────────────────────────────────────────');
  worst.forEach(r => {
    const dir = r.err > 0 ? 'over' : 'under';
    const fb  = r.result?.usedFallback ? '[fallback]' : '[gemini]  ';
    console.log(
      `  ${r.car.padEnd(32)} ${fb}  we ${dir}-estimate by ${fmt(Math.abs((r.result?.ourPrice || 0) - r.atMedian))} (${sgn(r.err)}) | depr ${r.result?.deprPct?.toFixed(0)}%`
    );
  });
}

// ── Comparison with fallback benchmark ────────────────────────────────────
console.log('\n── vs Fallback-Only Benchmark (comparePrices.cjs) ──────────────────');
console.log('  comparePrices.cjs result:   MAPE 11.4%, bias -0.6%, 61% within ±10%');
console.log(`  This integration test:       MAPE ${mape.toFixed(1)}%, bias ${sgn(bias)}, ${(w10/valid.length*100).toFixed(0)}% within ±10%`);

// ── Save output ────────────────────────────────────────────────────────────
const outFile = join(__dirname, `integration-test-${new Date().toISOString().slice(0,10)}.json`);
writeFileSync(outFile, JSON.stringify({
  generated: new Date().toISOString(),
  mode: forceNoGemini ? 'fallback-only' : 'production-llm',
  metrics: { mape, bias, within10pct: w10, within20pct: w20, total: valid.length, geminiCount: gemini.length, fallbackCount: fallback.length },
  results: results.map(r => ({
    car: r.car, tier: r.tier, year: r.year, fuelType: r.fuelType,
    ourPrice: r.result?.ourPrice, msrp: r.result?.msrp, deprPct: r.result?.deprPct,
    faultAdj: r.result?.faultAdj, usedFallback: r.result?.usedFallback,
    atMedian: r.atMedian, errPct: r.err ? Math.round(r.err * 10) / 10 : null,
    error: r.error || null,
  })),
}, null, 2));
console.log(`\n✅ Full results saved → ${outFile.split('/').slice(-1)[0]}`);
