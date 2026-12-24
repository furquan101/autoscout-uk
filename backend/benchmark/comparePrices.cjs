#!/usr/bin/env node
/**
 * AutoTrader Price Comparison
 * Compares our financial engine's predicted used prices against real AutoTrader medians.
 *
 * Usage: node benchmark/comparePrices.js [path-to-autotrader-prices.json]
 * Falls back to the most recent autotrader-prices-*.json in this directory.
 */

const fs   = require('fs');
const path = require('path');

// ── Locate the AutoTrader data file ──────────────────────────────────────────
function findLatestResults() {
  const dir = __dirname;
  const files = fs.readdirSync(dir)
    .filter(f => f.startsWith('autotrader-prices-') && f.endsWith('.json'))
    .sort()
    .reverse();
  if (!files.length) throw new Error('No autotrader-prices-*.json found. Run scrapeAutoTrader.js first.');
  return path.join(dir, files[0]);
}

const dataFile = process.argv[2] || findLatestResults();
console.log(`\n📊 Using data file: ${path.basename(dataFile)}\n`);
const atData = JSON.parse(fs.readFileSync(dataFile, 'utf8'));

// ── Load known faults for fault-penalty calculation ───────────────────────────
let knownFaults = [];
try {
  const kf = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'knownFaults.json'), 'utf8'));
  knownFaults = kf.faults || [];
} catch {}

// ── Replicate key financial engine logic (CommonJS mirror) ────────────────────
// Mirrors financialEngine.js for standalone use in the benchmark script.

const MSRP_TABLE = {
  // Toyota
  'toyota yaris':        20000,
  'toyota corolla':      24000,
  'toyota corolla hybrid': 25000,
  'honda jazz':          22000,
  'honda jazz hybrid':   24000,
  'mazda 3':             23000,
  'skoda octavia':       20000,
  // Ford
  'ford focus':          22000,
  'ford ranger':         32000,
  // VW
  'volkswagen golf':     24000,
  'vw golf':             24000,
  // BMW
  'bmw 3 series':        38000,
  // Hyundai / Kia
  'hyundai tucson':      29000,
  'kia sportage':        28000,
  // Land Rover
  'land rover discovery sport': 33000,
  'range rover evoque':  33000,
  // Alfa Romeo
  'alfa romeo giulia':   37000,
  // Jeep
  'jeep renegade':       25000,
  'jeep wrangler':       48000,
  // Renault
  'renault captur':      22000,
  // EV
  'tesla model 3':       40000,
  'volkswagen id.3':     30000,
  'kia ev6':             42000,
  'nissan leaf':         26000,
  'hyundai ioniq 5':     30000,
};

function getMSRP(carName, yearFrom) {
  const n = carName.toLowerCase();
  // Direct table lookup
  for (const [key, val] of Object.entries(MSRP_TABLE)) {
    if (n.includes(key)) return val;
  }
  // Rough defaults by segment if not found
  if (n.includes('range rover') || n.includes('land rover')) return 42000;
  if (n.includes('bmw') || n.includes('mercedes') || n.includes('audi')) return 42000;
  if (n.includes('porsche')) return 70000;
  return 25000; // Generic fallback
}

function baseDepreciation(ageYrs, fuel, carName) {
  const isEV = fuel === 'Electric';
  const n = (carName || '').toLowerCase();
  // Brand-specific adjustment (mirrors getBrandDepreciationAdjustment in financialEngine.js)
  let brandAdj = 0;
  if (n.includes('toyota') || n.includes('lexus'))  brandAdj = -5;
  else if (n.includes('honda') || n.includes('mazda')) brandAdj = -4;
  else if (n.includes('skoda') || n.includes('kia') || n.includes('hyundai')) brandAdj = -2;
  else if (n.includes('land rover') || n.includes('range rover') || n.includes('jaguar')) brandAdj = +3;
  else if (n.includes('alfa romeo') || n.includes('jeep')) brandAdj = +3;

  let base;
  if (isEV) {
    // EV base + ~12-18% EV-specific adjustments applied as combined estimate
    if (ageYrs <= 1)      base = 23;
    else if (ageYrs <= 2) base = 35;
    else if (ageYrs <= 3) base = 44;
    else if (ageYrs <= 4) base = 51;
    else if (ageYrs <= 5) base = 57;
    else if (ageYrs <= 7) base = 64;
    else                  base = 70;
  } else {
    // Calibrated ICE/Hybrid rates (Feb 2026 AutoTrader benchmark, 23 cars)
    if (ageYrs <= 1)      base = 14;
    else if (ageYrs <= 2) base = 23;
    else if (ageYrs <= 3) base = 30;
    else if (ageYrs <= 4) base = 36;
    else if (ageYrs <= 5) base = 40;
    else if (ageYrs <= 6) base = 46;
    else if (ageYrs <= 7) base = 50;
    else if (ageYrs <= 9) base = 55;
    else                  base = 60;
  }
  return Math.max(5, Math.min(85, base + brandAdj));
}

function faultDepreciationAdder(carName, year) {
  const n = carName.toLowerCase();
  const yearStr = year ? year.toString() : '';
  let totalImpact = 0;
  for (const fault of knownFaults) {
    const make  = (fault.make  || '').toLowerCase();
    const model = (fault.model || '').toLowerCase();
    if (make && !n.includes(make)) continue;
    if (model && !n.includes(model)) continue;
    // Year filtering — mirrors calculateFaultDepreciationImpact in financialEngine.js.
    // Prevents old-generation faults (e.g. Evoque turbo 2012-2017) from being applied
    // to newer model-year cars (e.g. 2020 Evoque) that don't have that issue.
    if (fault.years && fault.years.length > 0 && yearStr) {
      if (!fault.years.includes(yearStr)) continue;
    }
    // Parse depreciationImpact (mirrors financialEngine.js fix)
    const rawImpact = fault.depreciationImpact;
    let impact = 0;
    if (typeof rawImpact === 'number' && rawImpact > 0) {
      impact = rawImpact;
    } else if (typeof rawImpact === 'string') {
      const m = rawImpact.match(/\d+/);
      impact = m ? parseInt(m[0], 10) : 0;
    }
    if (!impact) impact = Math.min(8, Math.abs(fault.penalty || 0) * 0.6);
    totalImpact += impact;
  }
  return Math.min(10, totalImpact); // Cap at 10% (mirrors updated financialEngine.js)
}

function ourPredictedPrice(car) {
  const midYear  = Math.round((car.yearFrom + car.yearTo) / 2);
  const age      = 2026 - midYear;
  const msrp     = getMSRP(car.car, car.yearFrom);
  const baseDepr = baseDepreciation(age, car.fuel, car.car); // pass carName for brand adj
  const faultAdj = faultDepreciationAdder(car.car, midYear);  // year-filtered
  const totalDepr = Math.min(baseDepr + faultAdj, 85);
  const price    = Math.round(msrp * (1 - totalDepr / 100));
  return { msrp, age, baseDepr, faultAdj, totalDepr, price };
}

// ── Analysis helpers ──────────────────────────────────────────────────────────
function pctError(predicted, actual) {
  return ((predicted - actual) / actual) * 100;
}

function fmt(n) { return n ? `£${Math.round(n).toLocaleString('en-GB')}` : 'N/A'; }
function sgn(n) { return n >= 0 ? `+${n.toFixed(1)}%` : `${n.toFixed(1)}%`; }

// ── Run comparison ────────────────────────────────────────────────────────────
const TIERS = ['A', 'B', 'C', 'D', 'FAULT_TEST'];
const results  = [];
const byTier   = {};

for (const r of atData.results) {
  if (!r.primaryMedian) continue; // skip if AutoTrader returned no data

  const algo = ourPredictedPrice(r);
  const err  = pctError(algo.price, r.primaryMedian);
  const absErr = Math.abs(err);

  results.push({ ...r, algo, err, absErr });
  if (!byTier[r.tier]) byTier[r.tier] = [];
  byTier[r.tier].push({ ...r, algo, err, absErr });
}

// ── Print report ──────────────────────────────────────────────────────────────
console.log('══════════════════════════════════════════════════════════════════════');
console.log(' AutoTrader Price Validation Report');
console.log(`  Date: ${atData.generated?.slice(0,10)} | Cars: ${results.length}`);
console.log('══════════════════════════════════════════════════════════════════════\n');

const TIER_LABELS = { A: 'Tier A — High reliability', B: 'Tier B — Average', C: 'Tier C — Below average', D: 'Tier D — EVs', FAULT_TEST: 'Fault calibration pairs' };

for (const tier of TIERS) {
  const cars = byTier[tier];
  if (!cars || !cars.length) continue;

  console.log(`── ${TIER_LABELS[tier]} ──────────────────────────────────────────`);
  console.log('  Car                          | MSRP    | Our est | AT med  | Error  | ±P25/P75');
  console.log('  ' + '─'.repeat(90));

  for (const c of cars) {
    const bracket = c.brackets?.mid?.stats;
    const range   = bracket ? `  [${fmt(bracket.p25)} – ${fmt(bracket.p75)}]` : '';
    const flag    = c.absErr > 20 ? ' ⚠' : c.absErr > 10 ? ' ↕' : '';
    console.log(
      `  ${c.car.padEnd(28)} | ${fmt(c.algo.msrp).padStart(7)} | ${fmt(c.algo.price).padStart(7)} | ` +
      `${fmt(c.primaryMedian).padStart(7)} | ${sgn(c.err).padStart(6)}${flag}${range}`
    );
  }

  const mape = cars.reduce((s, c) => s + c.absErr, 0) / cars.length;
  const within10 = cars.filter(c => c.absErr <= 10).length;
  const within20 = cars.filter(c => c.absErr <= 20).length;
  console.log(`\n  Tier MAPE: ${mape.toFixed(1)}%  |  Within ±10%: ${within10}/${cars.length}  |  Within ±20%: ${within20}/${cars.length}\n`);
}

// ── Overall metrics ────────────────────────────────────────────────────────────
const mape    = results.reduce((s, c) => s + c.absErr, 0) / results.length;
const medErr  = [...results].sort((a, b) => a.absErr - b.absErr)[Math.floor(results.length / 2)]?.absErr;
const w10     = results.filter(c => c.absErr <= 10).length;
const w20     = results.filter(c => c.absErr <= 20).length;
const biasSum = results.reduce((s, c) => s + c.err, 0);
const bias    = biasSum / results.length; // +ve = we over-estimate, -ve = under-estimate

console.log('══════════════════════════════════════════════════════════════════════');
console.log(' Overall Accuracy Metrics');
console.log('══════════════════════════════════════════════════════════════════════');
console.log(`  MAPE (Mean Absolute % Error):  ${mape.toFixed(1)}%`);
console.log(`  Median absolute % error:       ${medErr?.toFixed(1)}%`);
console.log(`  Within ±10% of AT price:       ${w10}/${results.length} (${(w10/results.length*100).toFixed(0)}%)`);
console.log(`  Within ±20% of AT price:       ${w20}/${results.length} (${(w20/results.length*100).toFixed(0)}%)`);
console.log(`  Systematic bias:               ${sgn(bias)} (${bias > 3 ? 'OVER-estimating' : bias < -3 ? 'UNDER-estimating' : 'neutral'})`);

// ── Fault calibration analysis ────────────────────────────────────────────────
const faultPairs = {
  vwGolf: {
    fault: byTier.FAULT_TEST?.find(c => c.note?.includes('DSG fault')),
    clean: byTier.FAULT_TEST?.find(c => c.note?.includes('Clean gen') && c.car.includes('Golf')),
  },
  fordFocus: {
    fault: byTier.FAULT_TEST?.find(c => c.note?.includes('wet belt')),
    clean: byTier.FAULT_TEST?.find(c => c.note?.includes('Post-fix') && c.car.includes('Focus')),
  },
};

const hasFaultData = Object.values(faultPairs).some(p => p.fault?.primaryMedian && p.clean?.primaryMedian);
if (hasFaultData) {
  console.log('\n── Fault Calibration: Does AutoTrader price in known faults? ─────────────');
  for (const [name, { fault, clean }] of Object.entries(faultPairs)) {
    if (!fault?.primaryMedian || !clean?.primaryMedian) continue;
    const atGap   = clean.primaryMedian - fault.primaryMedian;
    const algoGap = clean.algo.price   - fault.algo.price;
    const verdict = Math.abs(atGap - algoGap) < 500 ? '✅ Well calibrated'
                  : atGap > algoGap             ? '⬆  We UNDER-penalise the fault'
                  :                               '⬇  We OVER-penalise the fault';
    console.log(`\n  ${name.toUpperCase()}`);
    console.log(`    Fault years   — AT: ${fmt(fault.primaryMedian)}  |  Ours: ${fmt(fault.algo.price)}`);
    console.log(`    Clean years   — AT: ${fmt(clean.primaryMedian)}  |  Ours: ${fmt(clean.algo.price)}`);
    console.log(`    AT price gap:    ${fmt(atGap)}    Algo gap: ${fmt(algoGap)}`);
    console.log(`    Verdict: ${verdict}`);
  }
}

// ── Biggest mismatches ────────────────────────────────────────────────────────
const worst = [...results]
  .filter(c => c.tier !== 'FAULT_TEST')
  .sort((a, b) => b.absErr - a.absErr)
  .slice(0, 5);

if (worst.length) {
  console.log('\n── Largest Pricing Gaps (investigate these) ─────────────────────────────');
  worst.forEach(c => {
    const dir = c.err > 0 ? 'over-estimates' : 'under-estimates';
    console.log(
      `  ${c.car.padEnd(30)} — we ${dir} by ${fmt(Math.abs(c.algo.price - c.primaryMedian))} ` +
      `(${sgn(c.err)}) | Depr: ${c.algo.totalDepr}% | Fault adj: +${c.algo.faultAdj}%`
    );
  });
}

// ── Reliability tier vs depreciation correlation ──────────────────────────────
const tierCars = results.filter(c => ['A','B','C'].includes(c.tier) && c.primaryMedian);
if (tierCars.length >= 6) {
  console.log('\n── Reliability Tier → Real Depreciation (AutoTrader) ─────────────────────');
  for (const tier of ['A', 'B', 'C']) {
    const tc = tierCars.filter(c => c.tier === tier);
    if (!tc.length) continue;
    const avgDepr = tc.reduce((s, c) => {
      const msrp  = c.algo.msrp;
      const depr  = ((msrp - c.primaryMedian) / msrp) * 100;
      return s + depr;
    }, 0) / tc.length;
    console.log(`  Tier ${tier}: avg real depreciation = ${avgDepr.toFixed(1)}%  (${tc.length} cars)`);
  }
  const tierADepr = tierCars.filter(c=>c.tier==='A').reduce((s,c)=>s+((c.algo.msrp-c.primaryMedian)/c.algo.msrp*100),0) / (tierCars.filter(c=>c.tier==='A').length||1);
  const tierCDepr = tierCars.filter(c=>c.tier==='C').reduce((s,c)=>s+((c.algo.msrp-c.primaryMedian)/c.algo.msrp*100),0) / (tierCars.filter(c=>c.tier==='C').length||1);
  const delta = tierCDepr - tierADepr;
  console.log(`\n  ➜ Tier C depreciates ${delta.toFixed(1)}pp more than Tier A`);
  console.log(`    ${delta > 5 ? '✅ Reliability premium confirmed in market data' : delta > 0 ? '↕  Weak signal — may need larger sample' : '⚠  No reliable premium detected — check MSRP assumptions'}`);
}

// ── Save output ───────────────────────────────────────────────────────────────
const outFile = path.join(__dirname, `comparison-${new Date().toISOString().slice(0,10)}.json`);
fs.writeFileSync(outFile, JSON.stringify({
  generated: new Date().toISOString(),
  source: path.basename(dataFile),
  metrics: { mape, medianAbsErr: medErr, within10pct: w10, within20pct: w20, bias, totalCars: results.length },
  byTier: Object.fromEntries(Object.entries(byTier).map(([t, cars]) => [t, cars.map(c => ({
    car: c.car, tier: c.tier, note: c.note,
    algoPrice: c.algo.price, msrp: c.algo.msrp, deprPct: c.algo.totalDepr, faultAdj: c.algo.faultAdj,
    atMedian: c.primaryMedian, atP25: c.primaryP25, atP75: c.primaryP75,
    errPct: Math.round(c.err * 10) / 10,
  }))])),
}, null, 2));
console.log(`\n✅ Full comparison saved → ${path.basename(outFile)}`);
