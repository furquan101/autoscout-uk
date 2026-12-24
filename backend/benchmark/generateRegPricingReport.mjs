#!/usr/bin/env node
/**
 * Read the latest reg-pricing-results-*.json and write a Markdown report
 * comparing Grok base vs reg-adjusted vs real listings.
 *
 * Usage:
 *   npx tsx backend/benchmark/generateRegPricingReport.mjs
 *   npx tsx backend/benchmark/generateRegPricingReport.mjs --input reg-pricing-results-2026-04-25.json
 *
 * Output: backend/benchmark/reports/reg-pricing-{date}.md
 */

import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const args = process.argv.slice(2);
const argInput = (() => { const i = args.indexOf('--input'); return i >= 0 ? args[i + 1] : null; })();

function findLatest() {
  const files = readdirSync(__dirname).filter(f => /^reg-pricing-results-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  return files.length ? join(__dirname, files[files.length - 1]) : null;
}

function fmt(n) { return n == null || Number.isNaN(n) ? 'N/A' : `£${Math.round(n).toLocaleString('en-GB')}`; }
function pct(n) { return n == null || Number.isNaN(n) ? 'N/A' : `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`; }

function metricsFor(rows, key) {
  const valid = rows.filter(r => r[key] != null && !Number.isNaN(r[key]));
  if (!valid.length) return { mape: null, bias: null, w10: null, w20: null, n: 0 };
  const errs = valid.map(r => r[key]);
  const mape = errs.reduce((s, e) => s + Math.abs(e), 0) / valid.length;
  const bias = errs.reduce((s, e) => s + e, 0) / valid.length;
  const w10 = (valid.filter(r => Math.abs(r[key]) <= 10).length / valid.length) * 100;
  const w20 = (valid.filter(r => Math.abs(r[key]) <= 20).length / valid.length) * 100;
  return { mape, bias, w10, w20, n: valid.length };
}

function table(headers, rows) {
  const head = `| ${headers.join(' | ')} |`;
  const sep = `| ${headers.map(() => '---').join(' | ')} |`;
  const body = rows.map(r => `| ${r.join(' | ')} |`).join('\n');
  return [head, sep, body].join('\n');
}

function main() {
  const inputPath = argInput
    ? (argInput.startsWith('/') ? argInput : join(__dirname, argInput))
    : findLatest();
  if (!inputPath) { console.error('No reg-pricing-results-*.json found.'); process.exit(1); }

  const data = JSON.parse(readFileSync(inputPath, 'utf8'));
  const rows = data.results.filter(r => !r.error);

  const grokMetrics = metricsFor(rows, 'grokBaseErrorPct');
  const regMetrics = metricsFor(rows, 'regAdjustedErrorPct');

  const tiers = [...new Set(rows.map(r => r.tier))].filter(Boolean).sort();
  const tierTable = tiers.map(t => {
    const tr = rows.filter(r => r.tier === t);
    const g = metricsFor(tr, 'grokBaseErrorPct');
    const rg = metricsFor(tr, 'regAdjustedErrorPct');
    return [
      t,
      g.n,
      g.mape != null ? g.mape.toFixed(1) + '%' : 'N/A',
      g.bias != null ? pct(g.bias) : 'N/A',
      rg.mape != null ? rg.mape.toFixed(1) + '%' : 'N/A',
      rg.bias != null ? pct(rg.bias) : 'N/A',
    ];
  });

  const cars = [...new Set(rows.map(r => r.car))].sort();
  const carTable = cars.map(c => {
    const cr = rows.filter(r => r.car === c);
    const g = metricsFor(cr, 'grokBaseErrorPct');
    const rg = metricsFor(cr, 'regAdjustedErrorPct');
    return [
      c, cr.length,
      g.mape != null ? g.mape.toFixed(1) + '%' : 'N/A',
      g.bias != null ? pct(g.bias) : 'N/A',
      rg.mape != null ? rg.mape.toFixed(1) + '%' : 'N/A',
      rg.bias != null ? pct(rg.bias) : 'N/A',
    ];
  });

  const fallbackCount = rows.filter(r => r.usedFallback).length;
  const fallbackPct = (fallbackCount / rows.length) * 100;

  const sortedByAbs = [...rows].sort((a, b) => Math.abs(b.regAdjustedErrorPct ?? 0) - Math.abs(a.regAdjustedErrorPct ?? 0));
  const worst = sortedByAbs.slice(0, 10);

  const today = new Date().toISOString().slice(0, 10);
  const md = [];
  md.push(`# MOT-Flow Pricing Benchmark — ${today}`);
  md.push('');
  md.push(`Comparing **Grok base** and **reg-adjusted** price estimates against real AutoTrader listing asking prices.`);
  md.push('');
  md.push(`- **Source**: ${data.inputFile.split('/').pop()}`);
  md.push(`- **Listings scored**: ${rows.length}`);
  md.push(`- **Cars covered**: ${cars.length}`);
  md.push(`- **Fallback rate**: ${fallbackCount}/${rows.length} (${fallbackPct.toFixed(0)}%) listings hit the scrape-history / calibrated-curve fallback instead of using Grok directly`);
  md.push('');

  md.push('## Headline metrics');
  md.push('');
  md.push(table(
    ['Path', 'MAPE', 'Within ±10%', 'Within ±20%', 'Bias', 'n'],
    [
      ['Grok base only', grokMetrics.mape?.toFixed(1) + '%', grokMetrics.w10?.toFixed(0) + '%', grokMetrics.w20?.toFixed(0) + '%', pct(grokMetrics.bias), grokMetrics.n],
      ['Reg-adjusted', regMetrics.mape?.toFixed(1) + '%', regMetrics.w10?.toFixed(0) + '%', regMetrics.w20?.toFixed(0) + '%', pct(regMetrics.bias), regMetrics.n],
    ],
  ));
  md.push('');
  md.push(`MAPE = mean absolute percentage error vs listing asking price. Bias > 0 means we overestimate.`);
  md.push('');

  md.push('## Per-tier breakdown');
  md.push('');
  md.push(table(
    ['Tier', 'n', 'Grok MAPE', 'Grok bias', 'Reg-adj MAPE', 'Reg-adj bias'],
    tierTable,
  ));
  md.push('');
  md.push(`Tiers: A=high reliability, B=average, C=fault-prone, D=EVs, FAULT_TEST=year-pair fault calibration.`);
  md.push('');

  md.push('## Per-car breakdown');
  md.push('');
  md.push(table(
    ['Car', 'n', 'Grok MAPE', 'Grok bias', 'Reg-adj MAPE', 'Reg-adj bias'],
    carTable,
  ));
  md.push('');

  md.push('## Attribution: Grok vs reg adjustment');
  md.push('');
  md.push('How much of the error sits in Grok vs the mileage/keeper adjustments. `grok→listing` is what Grok itself contributes; `reg→listing` is the final delta after mileage adjustment.');
  md.push('');
  const attrTable = cars.map(c => {
    const cr = rows.filter(r => r.car === c);
    const meanGrok = cr.reduce((s, r) => s + (r.grokBaseErrorPct || 0), 0) / cr.length;
    const meanReg = cr.reduce((s, r) => s + (r.regAdjustedErrorPct || 0), 0) / cr.length;
    const meanAdj = cr.reduce((s, r) => s + (r.combinedAdj || 1), 0) / cr.length;
    return [c, cr.length, pct(meanGrok), pct(meanReg), meanAdj.toFixed(3)];
  });
  md.push(table(
    ['Car', 'n', 'Grok→listing (mean err)', 'Reg→listing (mean err)', 'Mean adj factor'],
    attrTable,
  ));
  md.push('');

  md.push('## Worst 10 offenders (by reg-adjusted error)');
  md.push('');
  md.push(table(
    ['Car', 'Year', 'Mileage', 'Listing £', 'Grok £', 'Reg-adj £', 'Grok err', 'Reg err', 'Adj factor', 'Fallback?', 'URL'],
    worst.map(r => [
      r.car, r.year, r.mileage?.toLocaleString() ?? 'N/A',
      fmt(r.actual), fmt(r.grokBase), fmt(r.regAdjusted),
      pct(r.grokBaseErrorPct), pct(r.regAdjustedErrorPct),
      r.combinedAdj?.toFixed(3) ?? 'N/A',
      r.usedFallback ? 'yes' : 'no',
      `[link](${r.listingUrl})`,
    ]),
  ));
  md.push('');

  md.push('## Notes');
  md.push('');
  md.push('- **Grok base** = `calculateFinancialScore(car).breakdown.currentPrice`. Grok is prompted with the make+model only (not the listing year), so the same number is returned for all listings of the same model.');
  md.push('- **Reg-adjusted** = `grokBase × mileageFactor × keeperFactor`. `keeperFactor` is left at 1.0 because AutoTrader doesn\'t expose distinct MOT-centre count — the listing scrape captures `previousOwners` (where present) but it isn\'t fed into the formula.');
  md.push('- **`ageRatio` is not applied** in this benchmark: it normally re-anchors Grok\'s sweet-spot-year price to the listing\'s actual year, but `calculateFinancialScore` already returns an age-aware `currentPrice`, so re-applying it would double-count age.');
  md.push('- **Fallback rate** above 0% means Grok output was rejected (parse error, unrealistic depreciation, etc.) and the engine fell back to scrape-median or calibrated curves.');
  md.push('- AutoTrader doesn\'t differentiate trims in its search — sport/luxury trims (e.g., Yaris GR) inflate listing prices in the dataset and show up as worst offenders.');
  md.push('');

  const outDir = join(__dirname, 'reports');
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
  const outFile = join(outDir, `reg-pricing-${today}.md`);
  writeFileSync(outFile, md.join('\n'));
  console.log(`✅ Wrote ${outFile}`);
  console.log(`   Grok MAPE ${grokMetrics.mape?.toFixed(1)}% | Reg-adj MAPE ${regMetrics.mape?.toFixed(1)}% | Fallback ${fallbackPct.toFixed(0)}%`);
}

main();
