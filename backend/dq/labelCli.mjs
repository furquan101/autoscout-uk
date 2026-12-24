#!/usr/bin/env node
// Interactive labelling CLI.
//
// Usage:
//   node backend/dq/labelCli.mjs              # walk through 5 samples per rule
//   node backend/dq/labelCli.mjs --per 10     # 10 samples per rule
//   node backend/dq/labelCli.mjs --rule mpg_hallucinated  # focus on one rule
//
// Per sample, asks: (t)rue-positive, (f)alse-positive, (u)nsure, (s)kip, (q)uit.
// Saves after every answer so a Ctrl-C never loses progress.

import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import readline from 'readline/promises';
import { stdin, stdout } from 'process';
import { clusterByRule } from './clusterFlags.mjs';
import { sampleFromClusters } from './sample.mjs';
import {
  loadLabels,
  saveLabels,
  setLabel,
  rowKey,
} from './labelStore.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const VALIDATOR_RUN = join(__dirname, 'data', 'validator-run.json');
const LABELS_PATH = join(__dirname, 'data', 'labels.json');

const ANS_TO_LABEL = { t: 'tp', f: 'fp', u: 'unsure' };

function parseArgs(argv) {
  const args = { perCluster: 5, rule: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--per') args.perCluster = parseInt(argv[++i], 10);
    else if (argv[i] === '--rule') args.rule = argv[++i];
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!existsSync(VALIDATOR_RUN)) {
    console.error(`No validator run found at ${VALIDATOR_RUN}`);
    console.error('Run: node backend/dq/runValidator.mjs');
    process.exit(1);
  }

  const run = JSON.parse(readFileSync(VALIDATOR_RUN, 'utf8'));
  let clusters = clusterByRule(run.records);
  if (args.rule) clusters = clusters.filter(c => c.rule === args.rule);

  if (clusters.length === 0) {
    console.log('No clusters to label.');
    return;
  }

  const samples = sampleFromClusters(clusters, args.perCluster);
  const store = loadLabels(LABELS_PATH);

  // Two input modes: TTY uses readline.question; piped stdin is drained
  // upfront and served from a queue. Mixing them confuses Node's
  // readline (EOF firing while questions are still pending).
  const isInteractive = stdin.isTTY;
  let rl = null;
  const queue = [];
  if (isInteractive) {
    rl = readline.createInterface({ input: stdin, output: stdout });
  } else {
    const chunks = [];
    for await (const c of stdin) chunks.push(c);
    const text = Buffer.concat(chunks).toString('utf8');
    queue.push(...text.split('\n').filter((line, i, arr) => i < arr.length - 1 || line !== ''));
  }
  const ask = async (prompt) => {
    if (isInteractive) {
      try { return await rl.question(prompt); } catch { return null; }
    }
    stdout.write(prompt);
    if (queue.length === 0) return null;
    const line = queue.shift();
    stdout.write(line + '\n');
    return line;
  };
  const close = () => { if (rl) rl.close(); };

  console.log(`\n${clusters.length} cluster(s), ${samples.length} sample(s) to review.\n`);

  let labelled = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const key = rowKey(s);
    if (store.rows[key]) {
      console.log(
        `  [${i + 1}/${samples.length}] (already: ${store.rows[key].label}) ${s.carName} — ${s.rule}`,
      );
      continue;
    }

    console.log(`\n${'─'.repeat(72)}`);
    console.log(`[${i + 1}/${samples.length}]  ${s.carName}`);
    console.log(`Rule:    ${s.rule}`);
    console.log(`Detail:  ${s.message}`);
    console.log(`Slug:    ${s.slug}`);
    console.log(`Local:   http://localhost:5191/cars/${s.slug}`);
    console.log(`Cache:   public/cache/reports/${s.slug}.json`);

    let label = null;
    while (label === null) {
      const raw = await ask('(t)rue-positive  (f)alse-positive  (u)nsure  (s)kip  (q)uit: ');
      if (raw === null || raw.trim().toLowerCase() === 'q') {
        close();
        console.log(`\nSaved ${labelled} new labels to ${LABELS_PATH}`);
        return;
      }
      const ans = raw.trim().toLowerCase();
      if (ans === 's') break;
      if (ANS_TO_LABEL[ans]) label = ANS_TO_LABEL[ans];
      else console.log('  unrecognised — answer t/f/u/s/q');
    }
    if (label === null) continue;

    const noteRaw = await ask('note (optional, ↵ for none): ');
    const note = (noteRaw ?? '').trim();
    setLabel(store, s, label, { labelSource: 'human', notes: note });
    saveLabels(LABELS_PATH, store);
    labelled++;
  }

  close();
  console.log(`\nDone. Saved ${labelled} new labels to ${LABELS_PATH}`);
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
