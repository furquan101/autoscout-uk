#!/usr/bin/env node
/**
 * Side-by-side comparison report for two LLM pricing benchmark runs (e.g. Grok vs Flash).
 *
 * Usage:
 *   npx tsx backend/benchmark/generateComparisonReport.mjs \
 *     --a reg-pricing-results-2026-04-26-grok.json --a-label "Grok" \
 *     --b reg-pricing-results-2026-04-26-flash.json --b-label "Flash"
 *
 * Output: backend/benchmark/reports/comparison-{date}.md
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const args = process.argv.slice(2);
const argA = (() => { const i = args.indexOf('--a'); return i >= 0 ? args[i + 1] : null; })();
const argB = (() => { const i = args.indexOf('--b'); return i >= 0 ? args[i + 1] : null; })();
const labelA = (() => { const i = args.indexOf('--a-label'); return i >= 0 ? args[i + 1] : 'A'; })();
const labelB = (() => { const i = args.indexOf('--b-label'); return i >= 0 ? args[i + 1] : 'B'; })();

if (!argA || !argB) {
  console.error('Usage: --a <fileA> --b <fileB> [--a-label X] [--b-label Y]');
  process.exit(1);
}

const resolve = p => p.startsWith('/') ? p : join(__dirname, p);

const dataA = JSON.parse(readFileSync(resolve(argA), 'utf8'));
const dataB = JSON.parse(readFileSync(resolve(argB), 'utf8'));

const rowsA = dataA.results.filter(r => !r.error);
const rowsB = dataB.results.filter(r => !r.error);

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

function pct(n) { return n == null ? 'N/A' : `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`; }
function table(headers, rows) {
  const head = `| ${headers.join(' | ')} |`;
  const sep = `| ${headers.map(() => '---').join(' | ')} |`;
  const body = rows.map(r => `| ${r.join(' | ')} |`).join('\n');
  return [head, sep, body].join('\n');
}

const today = new Date().toISOString().slice(0, 10);
const md = [];
md.push(`# Pricing benchmark — ${labelA} vs ${labelB} — ${today}`);
md.push('');
md.push(`Comparing two LLM pricing runs against the same set of real AutoTrader listings.`);
md.push('');
md.push(`- **${labelA}** source: \`${argA}\` (${rowsA.length} listings)`);
md.push(`- **${labelB}** source: \`${argB}\` (${rowsB.length} listings)`);
md.push('');

md.push('## Headline metrics');
md.push('');
const baseA = metricsFor(rowsA, 'grokBaseErrorPct');
const baseB = metricsFor(rowsB, 'grokBaseErrorPct');
const regA = metricsFor(rowsA, 'regAdjustedErrorPct');
const regB = metricsFor(rowsB, 'regAdjustedErrorPct');
const fbA = rowsA.filter(r => r.usedFallback).length;
const fbB = rowsB.filter(r => r.usedFallback).length;

md.push(table(
  ['Run', 'Base MAPE', 'Base bias', 'Base ±10%', 'Base ±20%', 'Reg MAPE', 'Reg bias', 'Reg ±20%', 'Fallback rate', 'n'],
  [
    [labelA, baseA.mape?.toFixed(1) + '%', pct(baseA.bias), baseA.w10?.toFixed(0) + '%', baseA.w20?.toFixed(0) + '%',
     regA.mape?.toFixed(1) + '%', pct(regA.bias), regA.w20?.toFixed(0) + '%', `${fbA}/${rowsA.length}`, baseA.n],
    [labelB, baseB.mape?.toFixed(1) + '%', pct(baseB.bias), baseB.w10?.toFixed(0) + '%', baseB.w20?.toFixed(0) + '%',
     regB.mape?.toFixed(1) + '%', pct(regB.bias), regB.w20?.toFixed(0) + '%', `${fbB}/${rowsB.length}`, baseB.n],
  ],
));
md.push('');

md.push('## Per-tier comparison');
md.push('');
const tiers = [...new Set([...rowsA.map(r => r.tier), ...rowsB.map(r => r.tier)])].filter(Boolean).sort();
md.push(table(
  ['Tier', 'n', `${labelA} base MAPE`, `${labelA} base bias`, `${labelB} base MAPE`, `${labelB} base bias`, 'Δ MAPE'],
  tiers.map(t => {
    const ra = rowsA.filter(r => r.tier === t);
    const rb = rowsB.filter(r => r.tier === t);
    const ma = metricsFor(ra, 'grokBaseErrorPct');
    const mb = metricsFor(rb, 'grokBaseErrorPct');
    const delta = ma.mape != null && mb.mape != null ? (mb.mape - ma.mape).toFixed(1) + 'pp' : 'N/A';
    return [
      t, ra.length,
      ma.mape != null ? ma.mape.toFixed(1) + '%' : 'N/A', pct(ma.bias),
      mb.mape != null ? mb.mape.toFixed(1) + '%' : 'N/A', pct(mb.bias),
      delta,
    ];
  }),
));
md.push('');

md.push('## Per-car comparison (base prices)');
md.push('');
const cars = [...new Set([...rowsA.map(r => r.car), ...rowsB.map(r => r.car)])].sort();
md.push(table(
  ['Car', 'n', `${labelA} MAPE`, `${labelA} bias`, `${labelB} MAPE`, `${labelB} bias`, 'Winner'],
  cars.map(c => {
    const ra = rowsA.filter(r => r.car === c);
    const rb = rowsB.filter(r => r.car === c);
    const ma = metricsFor(ra, 'grokBaseErrorPct');
    const mb = metricsFor(rb, 'grokBaseErrorPct');
    let winner = 'tie';
    if (ma.mape != null && mb.mape != null) {
      if (Math.abs(ma.mape - mb.mape) < 1) winner = 'tie';
      else if (ma.mape < mb.mape) winner = labelA;
      else winner = labelB;
    }
    return [
      c, ra.length || rb.length,
      ma.mape != null ? ma.mape.toFixed(1) + '%' : 'N/A', pct(ma.bias),
      mb.mape != null ? mb.mape.toFixed(1) + '%' : 'N/A', pct(mb.bias),
      winner,
    ];
  }),
));
md.push('');

md.push('## Listing-level: where models diverge most');
md.push('');
md.push(`Top 10 listings where the two models disagree the most on base price.`);
md.push('');
const byUrl = {};
for (const r of rowsA) byUrl[r.listingUrl] = { a: r };
for (const r of rowsB) byUrl[r.listingUrl] = { ...(byUrl[r.listingUrl] || {}), b: r };
const both = Object.values(byUrl).filter(x => x.a && x.b);
both.forEach(x => { x.delta = (x.a.grokBase || 0) - (x.b.grokBase || 0); });
both.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
md.push(table(
  ['Car', 'Year', 'Mileage', 'Listing £', `${labelA} £`, `${labelB} £`, `${labelA} err`, `${labelB} err`, 'Δ £', 'URL'],
  both.slice(0, 10).map(x => [
    x.a.car, x.a.year, x.a.mileage?.toLocaleString() ?? 'N/A',
    `£${x.a.actual?.toLocaleString()}`,
    `£${x.a.grokBase?.toLocaleString()}`,
    `£${x.b.grokBase?.toLocaleString()}`,
    pct(x.a.grokBaseErrorPct), pct(x.b.grokBaseErrorPct),
    `£${x.delta.toLocaleString()}`,
    `[link](${x.a.listingUrl})`,
  ]),
));
md.push('');

md.push('## Notes');
md.push('');
md.push(`- **MAPE** = mean absolute percentage error vs listing asking price. Lower is better.`);
md.push(`- **Bias** > 0 means we overestimate.`);
md.push(`- **Base** = LLM's currentUsedPrice (no reg adjustments). **Reg-adjusted** = base × mileageFactor.`);
md.push(`- Both runs use the same listings file and the same financial-engine path; only the OpenRouter model differs.`);
md.push('');

const outDir = join(__dirname, 'reports');
if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
const outFile = join(outDir, `comparison-${labelA.toLowerCase()}-vs-${labelB.toLowerCase()}-${today}.md`);
writeFileSync(outFile, md.join('\n'));
console.log(`✅ Wrote ${outFile}`);
console.log(`   ${labelA}: base ${baseA.mape?.toFixed(1)}% MAPE, reg ${regA.mape?.toFixed(1)}% MAPE`);
console.log(`   ${labelB}: base ${baseB.mape?.toFixed(1)}% MAPE, reg ${regB.mape?.toFixed(1)}% MAPE`);
