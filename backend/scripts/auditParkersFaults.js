#!/usr/bin/env node
/**
 * Parkers Fault Gap Audit
 *
 * For each of the top 100 UK cars, fetches Parkers fault data from Redis
 * and cross-references it against knownFaults.json. Outputs a markdown
 * report to backend/scripts/output/parkers-fault-gaps.md.
 *
 * Usage (run from project root):
 *   node backend/scripts/auditParkersFaults.js
 */

import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { getTop500UKCars } from '../utils/carDatabase.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load env vars before importing parkersCache (which inits Redis at module level).
// Try project root first, then backend/.env as fallback.
dotenv.config({ path: join(__dirname, '..', '..', '.env') });
dotenv.config({ path: join(__dirname, '..', '.env') });

// Dynamic import ensures Redis client is constructed AFTER env vars are set.
const { getParkersFaults } = await import('../services/parkersCache.js');

// ─── Config ──────────────────────────────────────────────────────────────────

const MAX_CARS = 100;
const DELAY_MS = 200;
const OUTPUT_DIR  = join(__dirname, 'output');
const OUTPUT_FILE = join(OUTPUT_DIR, 'parkers-fault-gaps.md');
const FAULTS_PATH = join(__dirname, '..', 'data', 'knownFaults.json');

// Mechanical/reliability fault keywords — used to detect whether a Parkers string
// is actually a mechanical issue (vs editorial cons like "expensive" or "noisy cabin")
const FAULT_KEYWORDS = {
  timing:       /timing(\s+belt|\s+chain|\s+tensioner)?/i,
  oil:          /\boil\b(consumption|leak|burning|pressure)?|\boil consumption\b|\boil leak\b/i,
  gearbox:      /gearbox|transmission|clutch|dsg|cvt|dct|easytronic|dualogic|mechatronic|synchromesh/i,
  turbo:        /turbo(charger)?|\bboost\b/i,
  electrical:   /electrical|electrics?|battery|alternator|ecu|control unit|sensor|module|wiring/i,
  dpf:          /\bdpf\b|diesel particulate|adblue|egr valve|injector/i,
  suspension:   /suspension|strut|shock absorber|wishbone|subframe|wheel bearing|steering rack/i,
  rust:         /rust|corrosion/i,
  engine:       /engine failure|engine seizure|piston|cylinder|head gasket|coolant loss|overheating/i,
  brakes:       /brake failure|brake wear|\bABS\b|brake caliper/i,
  exhaust:      /exhaust|catalytic converter|cat\b/i,
  recall:       /\brecall\b/i,
  failure:      /\bfailure\b|\bfailed\b|\bbreaking down\b|\bbreakdown\b|\bseizure\b/i,
  wear:         /\bwear\b|\bworn\b/i,
  leak:         /\bleak\b|\bleaks\b/i,
};

/**
 * Determine if a Parkers string is likely a real mechanical fault
 * (vs an editorial con, tip, or non-fault advice string).
 *
 * Strategy: a string is considered a fault candidate if it matches
 * at least one FAULT_KEYWORDS pattern. Strings like "Very expensive BMW"
 * or "Check service history" match no fault keywords and are filtered out.
 */
function isMechanicalFault(text) {
  return Object.values(FAULT_KEYWORDS).some(re => re.test(text));
}

// ─── Load knownFaults ────────────────────────────────────────────────────────

let knownFaults = [];
try {
  const raw = JSON.parse(readFileSync(FAULTS_PATH, 'utf8'));
  knownFaults = raw.faults || [];
  console.log(`Loaded ${knownFaults.length} known fault entries.`);
} catch (err) {
  console.warn(`Could not load knownFaults.json: ${err.message}`);
}

/**
 * Return all knownFaults.json entries that mention this make/model.
 * Checks: fault.make vs make, fault.affectedModels vs model, fault.model vs model.
 */
function findKnownFaultEntries(carName) {
  const lower = carName.toLowerCase();
  const parts = lower.split(/\s+/);
  const make  = parts[0];                     // e.g. "ford"
  const model = parts.slice(1).join(' ');     // e.g. "fiesta"

  return knownFaults.filter(fault => {
    const faultMake = (fault.make || '').toLowerCase();
    const faultModel = (fault.model || '').toLowerCase();
    const faultAffected = (fault.affectedModels || []).map(m => m.toLowerCase());

    const makeMatch = faultMake === make || faultMake.includes(make) || make.includes(faultMake);
    if (!makeMatch) return false;

    if (!model) return true;   // no model part — make match is sufficient

    const modelMatch =
      faultModel === model ||
      faultModel.includes(model) ||
      model.includes(faultModel) ||
      faultAffected.some(am => am === model || am.includes(model) || model.includes(am));

    return modelMatch;
  });
}

/**
 * Detect which fault topics are covered by a set of knownFaults entries.
 * Returns a Set of keyword group names.
 */
function coveredTopics(entries) {
  const topics = new Set();
  for (const entry of entries) {
    const text = `${entry.issue || ''} ${entry.description || ''}`.toLowerCase();
    for (const [topic, re] of Object.entries(FAULT_KEYWORDS)) {
      if (re.test(text)) topics.add(topic);
    }
  }
  return topics;
}

/**
 * Given a Parkers fault string, detect which keyword topics it matches.
 * Returns an array of matching topic names.
 */
function detectTopics(faultText) {
  return Object.entries(FAULT_KEYWORDS)
    .filter(([, re]) => re.test(faultText))
    .map(([topic]) => topic);
}

// ─── Sleep helper ─────────────────────────────────────────────────────────────

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  mkdirSync(OUTPUT_DIR, { recursive: true });

  const cars = getTop500UKCars().slice(0, MAX_CARS);
  if (cars.length === 0) {
    console.error('No cars returned by getTop500UKCars(). Check data/top100UKCars.ts path.');
    process.exit(1);
  }
  console.log(`Auditing ${cars.length} cars…`);

  const reportLines = [
    '# Parkers Fault Gap Audit',
    '',
    `Generated: ${new Date().toISOString()}`,
    `Cars processed: ${cars.length}`,
    '',
    '---',
    '',
  ];

  let totalGaps = 0;
  let totalPartial = 0;
  let totalCovered = 0;
  let totalNoParkers = 0;
  let totalRedisError = 0;

  for (let i = 0; i < cars.length; i++) {
    const carName = cars[i];
    console.log(`[${i + 1}/${cars.length}] ${carName}`);

    // Always delay except before the first car
    if (i > 0) await sleep(DELAY_MS);

    let parkersData = null;
    let redisError = false;

    try {
      parkersData = await getParkersFaults(carName);
    } catch (err) {
      redisError = true;
      console.warn(`  Redis error for "${carName}": ${err.message}`);
    }

    const knownEntries = findKnownFaultEntries(carName);
    const covered = coveredTopics(knownEntries);

    // Combine Parkers cons + knownFaults arrays, then filter to mechanical-fault-like strings only.
    // The cons array mixes editorial text ("Expensive", "Noisy cabin") with real fault mentions —
    // we only want the latter for gap analysis.
    const allParkerStrings = [
      ...((parkersData && parkersData.cons) ? parkersData.cons : []),
      ...((parkersData && parkersData.knownFaults) ? parkersData.knownFaults : []),
    ].filter(Boolean);

    const parkersFaults = allParkerStrings.filter(isMechanicalFault);

    // ── Per-car section ──────────────────────────────────────────────────────

    if (redisError) {
      totalRedisError++;
      reportLines.push(`## ${carName}`);
      reportLines.push(`**Parkers faults:** Redis unavailable`);
      reportLines.push(`**knownFaults.json entries:** ${knownEntries.length}`);
      reportLines.push(`**Candidate to add:** UNKNOWN (Redis error)`);
      reportLines.push('');
      continue;
    }

    if (!parkersData) {
      // No slug mapping or nothing in Redis
      totalNoParkers++;
      reportLines.push(`## ${carName}`);
      reportLines.push(`**Parkers faults:** (no Parkers data in Redis)`);
      reportLines.push(`**knownFaults.json entries:** ${knownEntries.length}`);
      reportLines.push(`**Candidate to add:** UNKNOWN (no Parkers data)`);
      reportLines.push('');
      continue;
    }

    if (parkersFaults.length === 0) {
      // Data was in Redis but no mechanical fault strings found
      totalCovered++;
      reportLines.push(`## ${carName}`);
      reportLines.push(`**Parkers faults:** (none — ${allParkerStrings.length} editorial strings filtered out)`);
      reportLines.push(`**knownFaults.json entries:** ${knownEntries.length}`);
      reportLines.push(`**Candidate to add:** NO`);
      reportLines.push('');
      continue;
    }

    // Analyse each mechanical Parkers fault against topics already covered in knownFaults.json
    const gaps = [];
    const partialGaps = [];

    for (const faultText of parkersFaults) {
      const topics = detectTopics(faultText);
      if (topics.length === 0) {
        // Matched isMechanicalFault() but no specific topic — flag as uncategorised gap
        gaps.push({ text: faultText, reason: 'uncategorised' });
        continue;
      }
      const uncoveredTopics = topics.filter(t => !covered.has(t));
      if (uncoveredTopics.length === topics.length) {
        // All topics uncovered → GAP
        gaps.push({ text: faultText, topics, reason: 'no match' });
      } else if (uncoveredTopics.length > 0) {
        // Some topics covered, some not → PARTIAL
        partialGaps.push({ text: faultText, topics, uncovered: uncoveredTopics });
      }
      // Fully covered → skip (no action)
    }

    const faultListStr = JSON.stringify(parkersFaults);
    const existingDesc = knownEntries.length > 0
      ? knownEntries.map(e => `${e.issue} (${(e.affectedModels || []).join(', ')})`).join('; ')
      : 'none';

    reportLines.push(`## ${carName}`);
    reportLines.push(`**Parkers faults:** ${faultListStr}`);

    if (knownEntries.length === 0) {
      reportLines.push(`**knownFaults.json match:** NONE`);
    } else {
      reportLines.push(`**knownFaults.json match:** PARTIAL (existing entry: ${existingDesc})`);
    }

    if (gaps.length > 0) {
      totalGaps++;
      reportLines.push(`**Candidate to add:** YES`);
      reportLines.push(`**Gap faults (not in knownFaults.json):**`);
      for (const g of gaps) {
        const detail = g.topics ? ` [topics: ${g.topics.join(', ')}]` : ` [${g.reason}]`;
        reportLines.push(`- \`${g.text}\`${detail}`);
      }
    } else if (partialGaps.length > 0) {
      totalPartial++;
      reportLines.push(`**Candidate to add:** PARTIAL`);
      reportLines.push(`**Partially covered faults:**`);
      for (const p of partialGaps) {
        reportLines.push(`- \`${p.text}\` (uncovered topics: ${p.uncovered.join(', ')})`);
      }
    } else {
      totalCovered++;
      reportLines.push(`**Candidate to add:** NO (fully covered)`);
    }

    reportLines.push('');
  }

  // ── Summary ─────────────────────────────────────────────────────────────────

  const summaryLines = [
    '## Summary',
    '',
    `| Status | Count |`,
    `|--------|-------|`,
    `| GAP — Parkers has faults missing from knownFaults.json | ${totalGaps} |`,
    `| PARTIAL — some Parkers faults uncovered | ${totalPartial} |`,
    `| COVERED — all Parkers faults already in knownFaults.json | ${totalCovered} |`,
    `| NO PARKERS DATA — no Redis entry | ${totalNoParkers} |`,
    `| REDIS ERROR | ${totalRedisError} |`,
    '',
    '---',
    '',
  ];

  const fullReport = [
    ...reportLines.slice(0, 7),   // header + metadata + separator
    ...summaryLines,
    ...reportLines.slice(7),      // per-car sections
  ].join('\n');

  writeFileSync(OUTPUT_FILE, fullReport);
  console.log(`\nReport written to: ${OUTPUT_FILE}`);
  console.log(`  GAP:     ${totalGaps}`);
  console.log(`  PARTIAL: ${totalPartial}`);
  console.log(`  COVERED: ${totalCovered}`);
  console.log(`  NO DATA: ${totalNoParkers}`);
  console.log(`  ERRORS:  ${totalRedisError}`);
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
