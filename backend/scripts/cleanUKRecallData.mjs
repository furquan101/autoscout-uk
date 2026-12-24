#!/usr/bin/env node
/**
 * cleanUKRecallData.mjs
 *
 * One-off post-hoc cleaner for backend/data/ukRecallData.json. Applies the
 * launch-year gate from processUKRecallsCSV.py to the already-processed
 * JSON, so we don't have to wait for the next scheduled DVSA CSV pull to
 * kill cross-family recall contamination.
 *
 * What it does:
 *   - Loads data/carGenerations.json for model launch years.
 *   - For each model key in ukRecallData, drops per-year entries that
 *     predate the model's launch (with 1-year tolerance for pre-production).
 *   - Writes the cleaned JSON back, preserving structure.
 *
 * Usage:
 *   node backend/scripts/cleanUKRecallData.mjs
 *   node backend/scripts/cleanUKRecallData.mjs --dry-run
 */

import { readFileSync, writeFileSync, copyFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);
const ROOT       = join(__dirname, '..', '..');

const PRE_LAUNCH_TOLERANCE = 1;

const dryRun = process.argv.includes('--dry-run');

// Same launch-year index used by scripts/buildEvRecallData.mjs.
const GEN_DATA = JSON.parse(readFileSync(join(ROOT, 'data', 'carGenerations.json'), 'utf8'));
const LAUNCH_YEAR = {};
for (const [displayName, gens] of Object.entries(GEN_DATA)) {
  const starts = gens.map(g => g.startYear).filter(Number.isFinite);
  if (starts.length > 0) LAUNCH_YEAR[displayName.toLowerCase()] = Math.min(...starts);
}

function getLaunchYear(key) {
  if (LAUNCH_YEAR[key]) return LAUNCH_YEAR[key];
  // Minor trim-suffix fallback.
  const stripped = key.replace(/\s+(recharge|electric|pro|gt|e-tech|e-tense)\s*$/i, '').trim();
  if (stripped !== key && LAUNCH_YEAR[stripped]) return LAUNCH_YEAR[stripped];
  return null;
}

const INPUT_PATH  = join(ROOT, 'backend', 'data', 'ukRecallData.json');
const OUTPUT_PATH = INPUT_PATH;
const BACKUP_PATH = INPUT_PATH + '.pre-launch-gate.bak';

const raw = JSON.parse(readFileSync(INPUT_PATH, 'utf8'));
const data = raw.data || {};

let modelsTouched = 0, yearsDropped = 0, modelsFullyEmptied = 0;
const cleaned = {};

for (const [key, yearMap] of Object.entries(data)) {
  const launchYear = getLaunchYear(key);
  if (!launchYear) { cleaned[key] = yearMap; continue; }
  const cutoff = launchYear - PRE_LAUNCH_TOLERANCE;

  const keptYears = {};
  let dropped = 0;
  for (const [yr, entry] of Object.entries(yearMap)) {
    if (Number(yr) >= cutoff) keptYears[yr] = entry;
    else dropped++;
  }
  if (dropped > 0) { modelsTouched++; yearsDropped += dropped; }
  if (Object.keys(keptYears).length === 0) {
    modelsFullyEmptied++;
    continue; // drop the model entirely
  }
  cleaned[key] = keptYears;
}

const inCount  = Object.keys(data).length;
const outCount = Object.keys(cleaned).length;

console.log(`Input:  ${inCount} models`);
console.log(`Output: ${outCount} models (${inCount - outCount} fully dropped as all years pre-launch)`);
console.log(`Touched ${modelsTouched} models, dropped ${yearsDropped} pre-launch year entries.`);

if (dryRun) {
  console.log('\n[dry-run — not writing]');
  process.exit(0);
}

copyFileSync(INPUT_PATH, BACKUP_PATH);
const out = { ...raw, data: cleaned, cleanedAt: new Date().toISOString() };
// Preserve the compact format the upstream processUKRecallsCSV.py writes —
// pretty-printing this 4 MB file bloats it by ~50% in the repo.
writeFileSync(OUTPUT_PATH, JSON.stringify(out));
console.log(`\n✓ backup  → ${BACKUP_PATH}`);
console.log(`✓ wrote   → ${OUTPUT_PATH}`);
