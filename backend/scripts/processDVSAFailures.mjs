#!/usr/bin/env node
/**
 * Process DVSA MOT Anonymised failure item data.
 *
 * This file is built in two stages:
 *   Stage 1 (this commit): buildRfrMap — builds an rfr_id filter map from DVSA lookup tables.
 *   Stage 2 (next commit): download helpers, two-pass CSV stream processor, main() entry point.
 *
 * Final output: backend/data/motFailureReasons.json
 * Run: node backend/scripts/processDVSAFailures.mjs
 *
 * Downloads ~1.1GB of data to /tmp. Expect 20-40 min on first run.
 */

import { createReadStream, createWriteStream, existsSync, mkdirSync } from 'node:fs';
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import https from 'node:https';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR  = join(__dirname, '..', 'data');
const TMP_DIR   = '/tmp/dvsa_mot';
const LOOKUP_ZIP = '/tmp/dvsa_lookup.zip';
const LOOKUP_DIR = '/tmp/dvsa_lookup';

// ── DVSA S3 URLs ──────────────────────────────────────────────────────────────
// Note: 2024 results URL returns 403 as of April 2026. Using 2023 only.
// 2024 failure items URL (200 OK) is included here for reference but skipped
// because we need matching results data to join on test_id.
const YEARS = [
  {
    year: 2023,
    failureUrl: 'https://edh-dvsa-data-gov-uk-files-prod.s3.eu-west-1.amazonaws.com/dft_test_item_2023.zip',
    resultsUrl: 'https://edh-dvsa-data-gov-uk-files-prod.s3.eu-west-1.amazonaws.com/dft_test_result_2023.zip',
  },
];

// ── Owner-negligence description patterns to EXCLUDE ─────────────────────────
// Applied after severity filter — removes genuine owner-behaviour signals
const EXCLUDE_PATTERNS = [
  /tread depth below requirements/i,
  /tread pattern not visible/i,
  /obviously under inflated/i,
  /blade missing/i,
  /blade deteriorated/i,
  /does not clear the windscreen/i,
  /diesel particulate filter shows evidence of tampering/i,
  /anti-slip provision/i,
];

// ── Always-include patterns (override section-level exclusions) ───────────────
const ALWAYS_INCLUDE_PATTERNS = [
  /connectors for braking disconnected/i,
  /connectors for steering disconnected/i,
  /imminent risk of fire/i,
  /remains on when the brakes are released/i,
  /visibility.*seriously affected/i,
  /seriously at risk of opening inadvertently/i,
  /seriously misaligned/i,
  /has a bulge.*caused by.*failure/i,
  /has a lump.*caused by.*failure/i,
  /has a tear.*caused by.*failure/i,
  /ply or cords damaged/i,
  /ply or cords exposed/i,
  /fouling a part of the vehicle/i,
];

// ── Ambiguous patterns (0.5× weight) ─────────────────────────────────────────
// Items that survive EXCLUDE_PATTERNS and severity filter but remain genuinely
// ambiguous between owner negligence and inherent car design/quality.
const AMBIGUOUS_PATTERNS = [
  // Brake disc / drum corrosion — storage/disuse vs poor metallurgy
  /disc.*corroded/i,
  /corroded.*disc/i,
  /drum.*corroded/i,
  /corroded.*drum/i,
  /excessive.*corrosion.*brake/i,
  /brake.*excessive.*corrosion/i,

  // Seized brake components — immobilised car vs deficient caliper boot design
  /caliper.*seized/i,
  /seized.*caliper/i,
  /brake.*component.*seized/i,
  /seized.*brake.*component/i,
  /slide.*pin.*seized/i,
  /seized.*slide.*pin/i,

  // Brake pad / lining worn to minimum — owner maintenance, but also signals
  // systematic early wear by design (brake bias, poor cooling, heavy bias)
  /pad.*worn.*minimum/i,
  /lining.*worn.*minimum/i,
  /brake.*pad.*worn/i,
  /brake.*lining.*worn/i,

  // Stop / brake / tail / rear lamp not functioning — could be bulb (owner) or wiring (car)
  /stop lamp.*not functioning/i,
  /brake light.*not functioning/i,
  /brake lamp.*not functioning/i,
  /tail lamp.*not functioning/i,
  /rear lamp.*not functioning/i,

  // Headlamp not functioning at Major — bulb vs wiring ambiguity
  // (headlamp AIM failures are separate and stay structural — not listed here)
  /headlamp.*not functioning/i,
  /headlight.*not functioning/i,

  // Handbrake / parking brake not holding — cable stretch from disuse vs seized pistons
  /parking brake.*not hold/i,
  /handbrake.*not hold/i,
  /hand brake.*not hold/i,
  /parking brake.*insufficient/i,
  /handbrake.*insufficient/i,

  // Battery / terminals — owner neglect vs chronic alternator under-charge
  /battery.*condition/i,
  /battery.*corroded/i,
  /terminal.*corroded/i,
  /corroded.*terminal/i,
  /battery.*insecure/i,
];

// ── Sections to ALWAYS exclude (no quality signal at all) ────────────────────
const EXCLUDED_SECTIONS = new Set(['5785', '10000', '20000']);

/**
 * Build rfr_id → { severity, desc, alwaysInclude, excluded } map
 * from DVSA item_detail.csv lookup table.
 */
export function buildRfrMap(itemDetailPath) {
  const map = new Map();
  const content = readFileSync(itemDetailPath, 'utf8');
  const lines = content.split('\n');
  const headers = lines[0].split('|');
  const idx = {
    rfr_id:    headers.indexOf('rfr_id'),
    severity:  headers.indexOf('rfr_deficiency_category'),
    desc:      headers.indexOf('rfr_desc'),
    section:   headers.indexOf('test_item_set_section_id'),
  };
  const missingCols = Object.entries(idx).filter(([, v]) => v === -1).map(([k]) => k);
  if (missingCols.length > 0) {
    throw new Error(`item_detail.csv missing required columns: ${missingCols.join(', ')}\nFound: ${headers.join(', ')}`);
  }

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split('|');
    if (cols.length < 5) continue;
    const rfrId   = cols[idx.rfr_id]?.trim();
    const severity = cols[idx.severity]?.trim();
    const desc     = (cols[idx.desc] || '').trim().toLowerCase();
    const section  = (cols[idx.section] || '').trim();
    if (!rfrId) continue;

    const alwaysInclude = ALWAYS_INCLUDE_PATTERNS.some(p => p.test(desc));
    const sectionExcluded = EXCLUDED_SECTIONS.has(section);
    const descExcluded = !alwaysInclude && EXCLUDE_PATTERNS.some(p => p.test(desc));
    const severityKept = severity === 'Dangerous' || severity === 'Major';

    map.set(rfrId, {
      severity,
      desc,
      section,
      keep: alwaysInclude || (severityKept && !sectionExcluded && !descExcluded),
      category: inferCategory(section, desc),
    });
  }
  return map;
}

function inferCategory(section, desc) {
  const engineSections = new Set(['5730', '20385']);
  if (engineSections.has(section)) return 'engine';
  if (/emission|exhaust|fuel|smoke|carbon monoxide|dpf/i.test(desc)) return 'engine';
  // Ambiguous check must come after engine — exhaust corrosion stays 'engine', not 'ambiguous'
  if (AMBIGUOUS_PATTERNS.some(p => p.test(desc))) return 'ambiguous';
  return 'structural'; // brakes, suspension, steering, body, tyres
}

// ── Stage 2: Download helper, CSV parsing, stream processing, main ────────────

/** Download a URL to a local path, skipping if already exists. */
async function download(url, dest) {
  if (existsSync(dest)) {
    console.log(`  ✓ Already downloaded: ${dest}`);
    return;
  }
  console.log(`  ↓ Downloading ${url.split('/').pop()} …`);
  return new Promise((resolve, reject) => {
    const file = createWriteStream(dest);
    https.get(url, res => {
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode} for ${url}`));
        return;
      }
      res.pipe(file);
      file.on('finish', () => { file.close(); resolve(); });
    }).on('error', reject);
  });
}

/** Parse a CSV line respecting quoted fields. */
function parseCsvLine(line, delimiter = ',') {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (const ch of line) {
    if (ch === '"') { inQuotes = !inQuotes; continue; }
    if (ch === delimiter && !inQuotes) { result.push(current.trim()); current = ''; continue; }
    current += ch;
  }
  result.push(current.trim());
  return result;
}

/**
 * Process a year's DVSA data using SQLite on disk to avoid V8 Map/memory limits.
 *
 * Two passes:
 *   Pass 1 — failure items CSV → SQLite table f(tid, cat)   [~50M rows, batched]
 *   Pass 2 — results CSV       → SQLite table r(tid, model) [~22M class-4 rows]
 * Then a SQL GROUP BY produces aggregation without touching Node.js heap.
 *
 * Uses node:sqlite (stable in Node 24+, experimental flag in Node 22-23).
 */
async function processDVSAWithSQLite(failureCsvPath, resultsCsvPath, rfrMap, aggregation) {
  const { DatabaseSync } = await import('node:sqlite');
  const { unlinkSync }   = await import('node:fs');

  const dbPath = join(TMP_DIR, 'processing.db');
  if (existsSync(dbPath)) unlinkSync(dbPath);

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous  = OFF;
    PRAGMA cache_size   = -131072;
    CREATE TABLE f (tid TEXT, cat INTEGER);
    CREATE TABLE r (tid TEXT, model TEXT);
  `);
  // cat: 0 = structural, 1 = engine (integers are more compact than TEXT)

  const insertF  = db.prepare('INSERT INTO f VALUES (?,?)');
  const insertR  = db.prepare('INSERT INTO r VALUES (?,?)');
  const BATCH    = 10000;

  // ── Pass 1: failure items ─────────────────────────────────────────────────
  console.log('  Pass 1: loading failure items into SQLite…');
  {
    const rl = createInterface({ input: createReadStream(failureCsvPath), crlfDelay: Infinity });
    let headers = null;
    let batch = [];
    let kept = 0;

    const flush = () => {
      if (!batch.length) return;
      db.exec('BEGIN');
      for (const row of batch) insertF.run(row[0], row[1]);
      db.exec('COMMIT');
      batch = [];
    };

    for await (const line of rl) {
      if (!headers) {
        const d = line.includes('|') ? '|' : ',';
        headers = { cols: line.toLowerCase().split(d), d };
        continue;
      }
      const c    = parseCsvLine(line, headers.d);
      const tid  = c[headers.cols.indexOf('test_id')]?.trim();
      const rfr  = rfrMap.get(c[headers.cols.indexOf('rfr_id')]?.trim());
      if (!tid || !rfr?.keep) continue;
      // cat: 0 = structural, 1 = engine, 2 = ambiguous (0.5× weight)
      const catInt = rfr.category === 'engine' ? 1 : rfr.category === 'ambiguous' ? 2 : 0;
      batch.push([tid, catInt]);
      if (batch.length >= BATCH) flush();
      if (++kept % 5_000_000 === 0) process.stdout.write(`  Pass 1: ${kept.toLocaleString()} failures…\r`);
    }
    flush();
    console.log(`  Pass 1 complete: ${kept.toLocaleString()} failures loaded`);
  }
  db.exec('CREATE INDEX idx_f ON f(tid)');
  console.log('  Index on failures created');

  // ── Pass 2: results (class 4 only) ───────────────────────────────────────
  console.log('  Pass 2: loading class-4 results into SQLite…');
  {
    const rl = createInterface({ input: createReadStream(resultsCsvPath), crlfDelay: Infinity });
    let headers = null;
    let batch = [];
    let count = 0;

    const flush = () => {
      if (!batch.length) return;
      db.exec('BEGIN');
      for (const row of batch) insertR.run(row[0], row[1]);
      db.exec('COMMIT');
      batch = [];
    };

    for await (const line of rl) {
      if (!headers) {
        const d = line.includes('|') ? '|' : ',';
        headers = { cols: line.toLowerCase().split(d), d };
        continue;
      }
      const c = parseCsvLine(line, headers.d);
      if (c[headers.cols.indexOf('test_class_id')]?.trim() !== '4') continue;
      const tid   = c[headers.cols.indexOf('test_id')]?.trim();
      const make  = c[headers.cols.indexOf('make')]?.trim().toUpperCase();
      const model = c[headers.cols.indexOf('model')]?.trim().toUpperCase();
      if (!tid || !make || !model) continue;
      batch.push([tid, `${make} ${model}`]);
      if (batch.length >= BATCH) flush();
      if (++count % 5_000_000 === 0) process.stdout.write(`  Pass 2: ${count.toLocaleString()} class-4 rows…\r`);
    }
    flush();
    console.log(`  Pass 2 complete: ${count.toLocaleString()} class-4 tests loaded`);
  }
  db.exec('CREATE INDEX idx_r ON r(tid)');
  console.log('  Index on results created');

  // ── Aggregation query ─────────────────────────────────────────────────────
  console.log('  Running GROUP BY aggregation…');
  const rows = db.prepare(`
    SELECT r.model,
           COUNT(r.tid)                             AS total_tests,
           SUM(CASE WHEN f.cat=0 THEN 1 ELSE 0 END) AS structural,
           SUM(CASE WHEN f.cat=1 THEN 1 ELSE 0 END) AS engine,
           SUM(CASE WHEN f.cat=2 THEN 1 ELSE 0 END) AS ambiguous
    FROM   r
    LEFT JOIN f ON r.tid = f.tid
    GROUP BY r.model
  `).all();

  for (const row of rows) {
    const key = row.model.toLowerCase();
    if (!aggregation[key]) {
      aggregation[key] = { structural: 0, engine: 0, ambiguous: 0, totalFailures: 0, totalTests: 0 };
    }
    aggregation[key].structural  += row.structural;
    aggregation[key].engine      += row.engine;
    aggregation[key].ambiguous   += row.ambiguous;
    // totalFailures = structural + engine only (unambiguous confirmed mechanical failures)
    aggregation[key].totalFailures += row.structural + row.engine;
    aggregation[key].totalTests  += row.total_tests;
  }
  console.log(`  Aggregation complete: ${rows.length} model groups`);

  db.close();
  unlinkSync(dbPath);
}

async function main() {
  if (!existsSync(TMP_DIR)) mkdirSync(TMP_DIR, { recursive: true });

  // 1. Build rfr filter map from lookup tables
  const lookupPath = join(LOOKUP_DIR, 'item_detail.csv');
  if (!existsSync(lookupPath)) {
    throw new Error('Lookup tables not found. Run: curl -o /tmp/dvsa_lookup.zip <lookup_url> && unzip /tmp/dvsa_lookup.zip -d /tmp/dvsa_lookup/');
  }

  console.log('Building rfr filter map…');
  const rfrMap = buildRfrMap(lookupPath);
  console.log(`  ${rfrMap.size} rfr entries loaded, ${[...rfrMap.values()].filter(e => e.keep).length} will be kept`);

  // 2. Process each year (inverted algorithm: failure items first, results second)
  const aggregation = Object.create(null); // key → { structural, engine, totalFailures, totalTests }
  const yearsProcessed = [];

  for (const { year, failureUrl, resultsUrl } of YEARS) {
    console.log(`\n── Year ${year} ─────────────────────────────────────────`);

    const failurePath = join(TMP_DIR, `failure_${year}.zip`);
    const resultsPath  = join(TMP_DIR, `results_${year}.zip`);
    const failureCsv  = join(TMP_DIR, `test_item_${year}.csv`);
    const resultsCsv  = join(TMP_DIR, `test_result_${year}.csv`);

    await download(failureUrl, failurePath);
    await download(resultsUrl, resultsPath);

    // Extract CSVs from ZIPs
    if (!existsSync(resultsCsv)) {
      console.log(`  Extracting results CSV…`);
      const { execSync } = await import('node:child_process');
      execSync(`unzip -p "${resultsPath}" > "${resultsCsv}"`, { maxBuffer: 10 * 1024 * 1024 * 1024 });
    }
    if (!existsSync(failureCsv)) {
      console.log(`  Extracting failure item CSV…`);
      const { execSync } = await import('node:child_process');
      execSync(`unzip -p "${failurePath}" > "${failureCsv}"`, { maxBuffer: 10 * 1024 * 1024 * 1024 });
    }

    // Log headers for debugging
    const { createReadStream: crs } = await import('node:fs');
    const firstLine = await new Promise(resolve => {
      const rl = createInterface({ input: crs(resultsCsv), crlfDelay: Infinity });
      rl.once('line', line => { rl.close(); resolve(line); });
    });
    console.log(`  Results CSV headers: ${firstLine.substring(0, 120)}`);

    // Process via SQLite — handles 50M+ rows without Node.js memory limits
    await processDVSAWithSQLite(failureCsv, resultsCsv, rfrMap, aggregation);
    yearsProcessed.push(year);
  }

  // 3. Build output — totalTests already computed in Pass 2 aggregation
  const MIN_TESTS = 500;
  const data = {};
  for (const [key, entry] of Object.entries(aggregation)) {
    const totalTests = entry.totalTests;
    if (totalTests < MIN_TESTS) continue;
    // failureRate: raw observed rate (structural + engine + ambiguous) / totalTests × 100
    // Represents everything DVSA flagged at Major/Dangerous, before owner-bias discount.
    const totalObservedFailures = entry.totalFailures + entry.ambiguous;
    const failureRate = Math.round((totalObservedFailures / totalTests) * 1000) / 10;
    // weightedFailureRate: ambiguous items at 0.5× weight (Bayesian 50/50 owner-vs-car prior)
    // This is the bias-corrected rate used for scoring in reliabilityEngine.js.
    const weightedFailures = entry.structural + entry.engine + (entry.ambiguous * 0.5);
    const weightedFailureRate = Math.round((weightedFailures / totalTests) * 1000) / 10;
    data[key] = {
      structural: entry.structural,
      engine: entry.engine,
      ambiguous: entry.ambiguous,
      totalMechanicalFailures: entry.totalFailures, // structural + engine only (unambiguous)
      totalTests,
      failureRate,         // raw rate — kept for transparency and backward compat
      weightedFailureRate, // bias-corrected rate — used by reliabilityEngine.js
    };
  }

  // 4. Compute fleet average (weighted) and flag high-failure models
  const weightedRates = Object.values(data).map(d => d.weightedFailureRate);
  const fleetAvg = Math.round((weightedRates.reduce((a, b) => a + b, 0) / weightedRates.length) * 10) / 10;
  for (const entry of Object.values(data)) {
    entry.highFailureRate = entry.weightedFailureRate > fleetAvg * 1.5;
  }

  // 5. Write output
  const output = {
    generatedAt: new Date().toISOString(),
    yearsProcessed,
    fleetAverageFailureRate: fleetAvg,          // = weighted avg; kept for backward compat
    fleetAverageWeightedFailureRate: fleetAvg,  // explicit alias — same value, clearer name
    totalModels: Object.keys(data).length,
    data,
  };

  const outPath = join(DATA_DIR, 'motFailureReasons.json');
  writeFileSync(outPath, JSON.stringify(output, null, 2));
  console.log(`\n✅ Written to ${outPath}`);
  console.log(`   ${Object.keys(data).length} models, fleet avg weighted failure rate: ${fleetAvg}%`);
  console.log(`   High failure models: ${Object.values(data).filter(d => d.highFailureRate).length}`);
}

main().catch(e => { console.error(e); process.exit(1); });
