#!/usr/bin/env node
// Print the current cluster breakdown from a validator run.

import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { clusterByRule } from './clusterFlags.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RUN = join(__dirname, 'data', 'validator-run.json');

const run = JSON.parse(readFileSync(RUN, 'utf8'));
const clusters = clusterByRule(run.records);

console.log(`Validator run: ${run.generatedAt}`);
console.log(`Reports: ${run.reportsScanned}, flagged: ${run.flagged}`);
console.log(`Clusters: ${clusters.length}\n`);

for (const c of clusters) {
  console.log(`  ${c.count.toString().padStart(3)}  ${c.rule}`);
  for (const ex of c.examples.slice(0, 3)) {
    const msg = ex.message.length > 90 ? ex.message.slice(0, 87) + '...' : ex.message;
    console.log(`         · ${ex.carName} — ${msg}`);
  }
}
