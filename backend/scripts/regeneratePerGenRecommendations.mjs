#!/usr/bin/env node
/**
 * Lightweight regeneration of monthly-recommendations.json using the per-gen
 * pipeline. Re-scores via rankCars() / rankWorstCars() over buildDatabaseCandidates()
 * (now per-generation), and reuses the existing file's narrative fields
 * (reasons / tags / whyNotRecommended / specificProblems) keyed by base model
 * name so we don't regenerate Gemini narrative text.
 *
 * Run: node backend/scripts/regeneratePerGenRecommendations.mjs
 */

import dotenv from 'dotenv';
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '..', '..', '.env') });
dotenv.config({ path: join(__dirname, '..', '.env') });

const { buildDatabaseCandidates } = await import('../utils/carDatabase.js');
const {
  rankCars,
  rankWorstCars,
  filterCarsWithCriticalFaults,
  filterCarsWithCriticalRecalls,
  filterCarsWithInsufficientData,
  filterCarsWithLowQualitySignals,
} = await import('../services/carRankingService.js');
const { annotateWithRecallVerdicts } = await import('../services/recallVerdict.js');

const PRECOMPUTED_FILE = join(__dirname, '..', 'data', 'precomputed', 'monthly-recommendations.json');
const FRONTEND_DATA_FILE = join(__dirname, '..', '..', 'data', 'monthly-recommendations.json');

// Load existing file so we can reuse narrative copy (reasons, tags, whyNotRecommended).
const existing = existsSync(FRONTEND_DATA_FILE)
  ? JSON.parse(readFileSync(FRONTEND_DATA_FILE, 'utf8'))
  : { topCars: [], worstCars: [] };

const narrativeByBaseName = new Map();
for (const c of [...(existing.topCars || []), ...(existing.worstCars || [])]) {
  // Key on the original model name (strip any "(…)" gen tail if somehow present)
  const base = (c.name || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (!base) continue;
  if (!narrativeByBaseName.has(base)) {
    narrativeByBaseName.set(base, {
      reasons: c.reasons || [],
      tags: c.tags || [],
      curated: c.curated ?? false,
      whyNotRecommended: c.whyNotRecommended || null,
      specificProblems: c.specificProblems || [],
      recommendedYear: c.recommendedYear || null,
      validationConfidence: c.validationConfidence || null,
      validationNotes: c.validationNotes || null,
    });
  }
}

const mergeNarrative = (row) => {
  const base = row.baseName || row.name;
  const nar = narrativeByBaseName.get(base) || {};
  return {
    ...row,
    reasons: nar.reasons || row.reasons || [],
    tags: nar.tags || row.tags || [],
    curated: nar.curated ?? false,
    ...(nar.whyNotRecommended ? { whyNotRecommended: nar.whyNotRecommended } : {}),
    ...(nar.specificProblems?.length ? { specificProblems: nar.specificProblems } : {}),
    ...(nar.recommendedYear ? { recommendedYear: nar.recommendedYear } : {}),
    ...(nar.validationConfidence ? { validationConfidence: nar.validationConfidence } : {}),
    ...(nar.validationNotes ? { validationNotes: nar.validationNotes } : {}),
  };
};

// Top 200 models — expands to a wider per-gen candidate pool. We then let
// the deterministic safety/data gates cull aggressively, so the wider pool is
// what keeps the final recommendation set comfortably above a handful of cars.
const MODEL_POOL_SIZE = parseInt(process.argv[2], 10) || 200;

console.log(`🔄 Building per-gen candidate pool (top ${MODEL_POOL_SIZE} models)...`);
const candidates = buildDatabaseCandidates(MODEL_POOL_SIZE);
console.log(`   → ${candidates.length} candidates`);

console.log('🧮 Scoring top cars...');
const top = await rankCars(candidates, { limit: 200 });
console.log(`   → ${top.length} ranked`);

console.log('🧮 Scoring worst cars...');
const worst = await rankWorstCars(candidates);
console.log(`   → ${worst.length} ranked`);

// Deterministic DVSA safety gate: annotate with recall verdicts computed from
// ukRecallData.json, then drop cars where ≥50% of the gen's years have
// critical fire/structural/engine recalls, or any single year has a fleet-
// weighted catastrophic recall. Replaces the earlier LLM judge — same safety
// intent, but deterministic and grounded in DVSA data only.
console.log('🛡️ Filtering top cars for high known-fault load...');
const topFaultSafe = filterCarsWithCriticalFaults(top, -10);
console.log(`   → ${topFaultSafe.length} passed fault gate (${top.length - topFaultSafe.length} removed)`);

console.log('🛡️ Filtering top cars for critical UK recalls...');
const topRecallSafe = filterCarsWithCriticalRecalls(topFaultSafe);
console.log(`   → ${topRecallSafe.length} passed recall gate (${topFaultSafe.length - topRecallSafe.length} removed)`);

console.log('🛡️ Filtering top cars for data sufficiency...');
const topEvidenceSafe = filterCarsWithInsufficientData(topRecallSafe);
console.log(`   → ${topEvidenceSafe.length} passed evidence gate (${topRecallSafe.length - topEvidenceSafe.length} removed)`);

console.log('🛡️ Filtering top cars for low-quality signals...');
const topQualitySafe = filterCarsWithLowQualitySignals(topEvidenceSafe);
console.log(`   → ${topQualitySafe.length} passed quality gate (${topEvidenceSafe.length - topQualitySafe.length} removed)`);

const topAnnotated = annotateWithRecallVerdicts(topQualitySafe);
const topSurviving = topAnnotated.filter(c => {
  if (c.recallVerdict === 'avoid') {
    console.warn(`🛡️ SAFETY GATE DROPS: ${c.name} — ${c.recallVerdictReason}`);
    return false;
  }
  return true;
});

const topWithNarrative = topSurviving.map((row, index) => ({
  ...mergeNarrative(row),
  rank: index + 1,
}));
const worstWithNarrative = worst.map((row, index) => ({
  ...mergeNarrative(row),
  rank: index + 1,
}));

const now = new Date();
const weekNumber = Math.ceil(
  ((now - new Date(now.getFullYear(), 0, 1)) / 86400000 + new Date(now.getFullYear(), 0, 1).getDay() + 1) / 7
);

const payload = {
  generatedAt: now.toISOString(),
  weekNumber,
  year: now.getFullYear(),
  topCars: topWithNarrative,
  worstCars: worstWithNarrative,
  geminiValidated: false,
  fallbackUsed: false,
  validationPassed: true,
  validationNotes: 'Per-gen regeneration via regeneratePerGenRecommendations.mjs — narrative fields merged from previous monthly-recommendations.json by base model name.',
  metadata: {
    source: 'per-gen-regeneration',
    perGeneration: true,
  },
};

const json = JSON.stringify(payload, null, 2);

if (!existsSync(dirname(PRECOMPUTED_FILE))) mkdirSync(dirname(PRECOMPUTED_FILE), { recursive: true });
writeFileSync(PRECOMPUTED_FILE, json, 'utf8');
writeFileSync(FRONTEND_DATA_FILE, json, 'utf8');

console.log('\n✅ Wrote:');
console.log('   ', PRECOMPUTED_FILE);
console.log('   ', FRONTEND_DATA_FILE);
console.log('\n🏁 Top 10 (per-gen):');
for (const c of topWithNarrative.slice(0, 10)) {
  console.log(`  ${String(c.rank).padStart(2)}.`, c.name.padEnd(36), `VSS=${c.score.toFixed(2)}`);
}
console.log('\n⚠️  Worst 10 (per-gen):');
for (const c of worstWithNarrative.slice(0, 10)) {
  console.log(`  ${String(c.rank).padStart(2)}.`, c.name.padEnd(36), `VSS=${c.score.toFixed(2)}`);
}

process.exit(0);
