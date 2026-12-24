#!/usr/bin/env node
// Print precision per rule from the labelled set.

import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { loadLabels, summarise } from './labelStore.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const LABELS = join(__dirname, 'data', 'labels.json');

const store = loadLabels(LABELS);
const s = summarise(store);

console.log(`Total labelled: ${s.total}`);
console.log(`  tp: ${s.byLabel.tp}   fp: ${s.byLabel.fp}   fn: ${s.byLabel.fn}   unsure: ${s.byLabel.unsure}`);

if (s.byRule.length === 0) {
  console.log('\nNo labelled rows yet.');
  process.exit(0);
}

console.log(`\nPer-rule precision (tp / (tp+fp)):`);
console.log(`  rule${' '.repeat(30)}tp  fp  unsure  precision`);
for (const r of s.byRule) {
  const prec = r.precision === null ? '   —  ' : r.precision.toFixed(2);
  console.log(
    `  ${r.rule.padEnd(34)}${String(r.tp).padStart(2)}  ${String(r.fp).padStart(2)}  ${String(r.unsure).padStart(6)}     ${prec}`,
  );
}
