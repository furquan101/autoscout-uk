/**
 * auditGeminiFaults.js
 *
 * Uses Gemini to systematically scan all 500 UK cars for undocumented engineering
 * defects and outputs candidates for human review.
 *
 * Usage:
 *   node backend/scripts/auditGeminiFaults.js
 *
 * Output: backend/scripts/output/gemini-fault-candidates.md
 */

import 'dotenv/config';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { getTop500UKCars } from '../utils/carDatabase.js';
import { getAI, getLLMModel } from '../utils/geminiClient.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const FAULTS_PATH = join(__dirname, '..', 'data', 'knownFaults.json');
const OUTPUT_DIR  = join(__dirname, 'output');
const OUTPUT_PATH = join(OUTPUT_DIR, 'gemini-fault-candidates.md');

const MODEL           = getLLMModel();
const BATCH_SIZE      = 10;
const BATCH_DELAY_MS  = 1000;
const TEMPERATURE     = 0.1;
const MAX_OUTPUT_TOKENS = 4000;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Parse "make model" from a string like "Ford Fiesta" */
function parseMakeModel(carName) {
  const parts = carName.trim().split(/\s+/);
  return { make: parts[0], model: parts.slice(1).join(' ') };
}

/**
 * Extract year integers from a knownFaults entry.
 * Handles both array-of-strings ["2014","2015",...] and a single "2014-2019" string.
 */
function extractYears(yearsField) {
  if (!yearsField) return [];
  if (Array.isArray(yearsField)) {
    return yearsField.map(y => parseInt(y, 10)).filter(Boolean);
  }
  const str = String(yearsField);
  // Range string e.g. "2014-2019"
  const rangeMatch = str.match(/^(\d{4})-(\d{4})$/);
  if (rangeMatch) {
    const [, from, to] = rangeMatch.map(Number);
    const arr = [];
    for (let y = from; y <= to; y++) arr.push(y);
    return arr;
  }
  // Single year
  const single = parseInt(str, 10);
  return isNaN(single) ? [] : [single];
}

/**
 * Parse a years string returned by Gemini ("2016-2020", "2012-2019", etc.)
 * into an array of year integers.
 */
function parseGeminiYears(yearsStr) {
  if (!yearsStr) return [];
  const str = String(yearsStr).trim();
  const rangeMatch = str.match(/(\d{4})\s*[-–]\s*(\d{4})/);
  if (rangeMatch) {
    const from = parseInt(rangeMatch[1], 10);
    const to   = parseInt(rangeMatch[2], 10);
    const arr = [];
    for (let y = from; y <= to; y++) arr.push(y);
    return arr;
  }
  const single = parseInt(str, 10);
  return isNaN(single) ? [] : [single];
}

/** True if two year arrays share at least one year */
function yearsOverlap(a, b) {
  const setA = new Set(a);
  return b.some(y => setA.has(y));
}

// ---------------------------------------------------------------------------
// Build the known-faults lookup index
// ---------------------------------------------------------------------------

function buildFaultIndex(faults) {
  // Index: make (lowercase) → array of fault entries
  const index = {};
  for (const fault of faults) {
    const make = (fault.make || '').toLowerCase().trim();
    if (!make) continue;
    if (!index[make]) index[make] = [];
    index[make].push(fault);
  }
  return index;
}

/**
 * Check whether a Gemini-returned fault is already in knownFaults.json.
 * Matching criteria (all must hold):
 *   1. make matches (case-insensitive)
 *   2. model matches OR fault entry has model "?" OR fault entry has no model field
 *      (checking affectedModels array too)
 *   3. year ranges overlap
 */
function isAlreadyCovered(carName, geminiYears, faultIndex) {
  const { make, model } = parseMakeModel(carName);
  const makeLower  = make.toLowerCase().trim();
  const modelLower = model.toLowerCase().trim();

  const candidates = faultIndex[makeLower] || [];
  for (const entry of candidates) {
    // Year overlap check
    const dbYears = extractYears(entry.years);
    if (dbYears.length > 0 && geminiYears.length > 0 && !yearsOverlap(dbYears, geminiYears)) {
      continue;
    }

    // Model match check
    const entryModel  = (entry.model || '').toLowerCase().trim();
    const affectedRaw = entry.affectedModels || [];
    const affected    = affectedRaw.map(m => m.toLowerCase().trim());

    const modelWildcard   = entryModel === '' || entryModel === '?';
    const modelDirectMatch = entryModel === modelLower;
    const modelInAffected  = modelLower !== '' && affected.some(a => a === modelLower || modelLower.includes(a) || a.includes(modelLower));

    if (modelWildcard || modelDirectMatch || modelInAffected) {
      return { covered: true, entry };
    }
  }
  return { covered: false };
}

// ---------------------------------------------------------------------------
// Gemini prompt builder
// ---------------------------------------------------------------------------

function buildPrompt(cars) {
  const list = cars.map((c, i) => `${i + 1}. ${c}`).join('\n');
  return `You are a UK automotive engineering expert. For each car below, identify ONLY systematic, documented engineering defects — design flaws confirmed by manufacturer TSBs, safety recalls, class actions, or widespread owner reports in mainstream press (Honest John, Which?, Auto Express, BBC).

DO NOT include:
- Normal wear items (brakes, tyres, clutches on manual cars)
- User error or poor maintenance consequences
- Single forum posts or anecdotal reports
- Issues where the manufacturer position is "within spec"

For each car, respond with:
- The specific engine variant affected (e.g. "1.0 EcoBoost", "1.2 PureTech", "2.0 TDI", "CVT auto")
- Affected year range
- The fault in one line
- Severity: critical/high/medium
- Suggested penalty: -5 to -15

Cars:
${list}

Return JSON array:
[{
  "car": "Ford Fiesta",
  "faults": [{
    "engine": "1.0 EcoBoost",
    "years": "2012-2019",
    "fault": "Cylinder head cracking causing coolant loss",
    "severity": "high",
    "suggestedPenalty": -11
  }],
  "noKnownFaults": false
}]

If a car has no known systematic engineering defects, set "noKnownFaults": true and "faults": [].`;
}

// ---------------------------------------------------------------------------
// Gemini call
// ---------------------------------------------------------------------------

async function queryGeminiBatch(cars, ai) {
  const prompt = buildPrompt(cars);
  const response = await ai.models.generateContent({
    model: MODEL,
    contents: prompt,
    config: {
      temperature: TEMPERATURE,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      thinkingConfig: { thinkingBudget: 0 },
    },
  });

  if (!response?.text) throw new Error('Empty Gemini response');

  // Strip markdown code fences if present
  let text = response.text.trim();
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '');

  return JSON.parse(text);
}

// ---------------------------------------------------------------------------
// Sleep helper
// ---------------------------------------------------------------------------

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('=== Gemini Fault Audit ===\n');

  // Ensure output directory exists
  mkdirSync(OUTPUT_DIR, { recursive: true });

  // Load data
  const cars = getTop500UKCars();
  if (cars.length === 0) {
    console.error('ERROR: getTop500UKCars() returned empty array. Check data/top100UKCars.ts');
    process.exit(1);
  }
  console.log(`Loaded ${cars.length} cars from TOP_500_UK_CARS`);

  const rawFaults = JSON.parse(readFileSync(FAULTS_PATH, 'utf-8'));
  const knownFaults = rawFaults.faults || [];
  console.log(`Loaded ${knownFaults.length} faults from knownFaults.json`);

  const faultIndex = buildFaultIndex(knownFaults);

  const ai = getAI();
  if (!ai) {
    console.error('ERROR: LLM client not initialised. Check OPENROUTER_API_KEY in .env');
    process.exit(1);
  }

  // Batch processing
  const batches = [];
  for (let i = 0; i < cars.length; i += BATCH_SIZE) {
    batches.push(cars.slice(i, i + BATCH_SIZE));
  }
  console.log(`Processing ${batches.length} batches of up to ${BATCH_SIZE} cars each\n`);

  // Accumulate results
  const newCandidates   = []; // { car, fault (Gemini object) }
  const alreadyCovered  = []; // { car, fault, matchedEntry }
  const noFaultsCars    = []; // car names
  const failedBatches   = []; // { batchIndex, cars, error }

  for (let bi = 0; bi < batches.length; bi++) {
    const batch = batches[bi];
    const batchLabel = `Batch ${bi + 1}/${batches.length} [${batch[0]} … ${batch[batch.length - 1]}]`;
    process.stdout.write(`${batchLabel} ... `);

    let results;
    try {
      results = await queryGeminiBatch(batch, ai);
    } catch (err) {
      console.log(`FAILED — ${err.message}`);
      failedBatches.push({ batchIndex: bi + 1, cars: batch, error: err.message });
      if (bi < batches.length - 1) await sleep(BATCH_DELAY_MS);
      continue;
    }

    // Process each car result
    for (const carResult of results) {
      const carName = carResult.car;

      if (carResult.noKnownFaults || !carResult.faults || carResult.faults.length === 0) {
        noFaultsCars.push(carName);
        continue;
      }

      for (const fault of carResult.faults) {
        const geminiYears = parseGeminiYears(fault.years);
        const { covered, entry } = isAlreadyCovered(carName, geminiYears, faultIndex);

        if (covered) {
          alreadyCovered.push({ car: carName, fault, matchedEntry: entry });
        } else {
          newCandidates.push({ car: carName, fault });
        }
      }
    }

    console.log(`OK (${results.length} cars processed)`);

    if (bi < batches.length - 1) await sleep(BATCH_DELAY_MS);
  }

  console.log('\n--- Summary ---');
  console.log(`New candidates   : ${newCandidates.length}`);
  console.log(`Already covered  : ${alreadyCovered.length}`);
  console.log(`No known faults  : ${noFaultsCars.length}`);
  console.log(`Failed batches   : ${failedBatches.length}`);

  // ---------------------------------------------------------------------------
  // Build output Markdown
  // ---------------------------------------------------------------------------

  const date = new Date().toISOString().split('T')[0];

  const lines = [];
  lines.push(`# Gemini Fault Audit — ${date}`);
  lines.push(`Generated from TOP_500_UK_CARS (${cars.length} cars), cross-referenced against knownFaults.json (${knownFaults.length} entries)`);
  lines.push('');
  lines.push(`**Summary:** ${newCandidates.length} new candidates | ${alreadyCovered.length} already covered | ${noFaultsCars.length} cars with no known faults | ${failedBatches.length} failed batches`);
  lines.push('');

  // ---- NEW CANDIDATES ----
  lines.push('---');
  lines.push('');
  lines.push(`## NEW CANDIDATES (not in knownFaults.json)`);
  lines.push('');

  if (newCandidates.length === 0) {
    lines.push('_No new candidates found._');
    lines.push('');
  } else {
    // Group by car
    const byCar = {};
    for (const { car, fault } of newCandidates) {
      if (!byCar[car]) byCar[car] = [];
      byCar[car].push(fault);
    }

    for (const [car, faults] of Object.entries(byCar)) {
      lines.push(`### ${car}`);
      for (const f of faults) {
        lines.push(`- **Engine:** ${f.engine || 'N/A'}`);
        lines.push(`- **Years:** ${f.years || 'N/A'}`);
        lines.push(`- **Fault:** ${f.fault}`);
        lines.push(`- **Severity:** ${f.severity} | **Suggested penalty:** ${f.suggestedPenalty}`);
        lines.push(`- **Status:** ⚠️ NOT IN DB — review and add if confirmed`);
        lines.push('');
      }
    }
  }

  // ---- ALREADY COVERED ----
  lines.push('---');
  lines.push('');
  lines.push('## ALREADY COVERED');
  lines.push('');

  if (alreadyCovered.length === 0) {
    lines.push('_None._');
    lines.push('');
  } else {
    // Group by car
    const byCar = {};
    for (const { car, fault, matchedEntry } of alreadyCovered) {
      if (!byCar[car]) byCar[car] = [];
      byCar[car].push({ fault, matchedEntry });
    }

    for (const [car, entries] of Object.entries(byCar)) {
      lines.push(`### ${car}`);
      for (const { fault, matchedEntry } of entries) {
        const dbIssue = matchedEntry.issue || matchedEntry.fault || '(unknown)';
        const dbYearsArr = extractYears(matchedEntry.years);
        const dbYearsStr = dbYearsArr.length > 0
          ? `${dbYearsArr[0]}-${dbYearsArr[dbYearsArr.length - 1]}`
          : 'N/A';
        lines.push(`- ${fault.engine || ''} ${fault.fault} (${fault.years || 'N/A'}) — ✅ matched: "${dbIssue}" (${dbYearsStr}) in knownFaults.json`);
      }
      lines.push('');
    }
  }

  // ---- NO KNOWN FAULTS ----
  lines.push('---');
  lines.push('');
  lines.push('## CARS WITH NO KNOWN FAULTS');
  lines.push('');

  if (noFaultsCars.length === 0) {
    lines.push('_None._');
  } else {
    // Wrap at ~100 chars per line for readability
    const chunks = [];
    let line = '';
    for (const car of noFaultsCars) {
      const part = line ? `, ${car}` : car;
      if (line.length + part.length > 100) {
        chunks.push(line);
        line = car;
      } else {
        line = line ? line + `, ${car}` : car;
      }
    }
    if (line) chunks.push(line);
    for (const chunk of chunks) lines.push(chunk);
  }
  lines.push('');

  // ---- FAILED BATCHES ----
  if (failedBatches.length > 0) {
    lines.push('---');
    lines.push('');
    lines.push('## FAILED BATCHES');
    lines.push('');
    for (const { batchIndex, cars: batchCars, error } of failedBatches) {
      lines.push(`### Batch ${batchIndex}`);
      lines.push(`- **Error:** ${error}`);
      lines.push(`- **Cars:** ${batchCars.join(', ')}`);
      lines.push('');
    }
  }

  const markdown = lines.join('\n');
  writeFileSync(OUTPUT_PATH, markdown, 'utf-8');
  console.log(`\nOutput written to: ${OUTPUT_PATH}`);
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
