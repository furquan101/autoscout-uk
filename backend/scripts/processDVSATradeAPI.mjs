#!/usr/bin/env node
/**
 * processDVSATradeAPI.mjs
 *
 * Generates motFailureReasons.json from the DVSA MOT History Trade API.
 * Uses the new bulk-download endpoint (NDJSON format) instead of the old
 * anonymised open-data CSVs (which now return 403).
 *
 * Downloads the most recent 3 delta files and processes all historical
 * MOT tests within them. Deduplicates by motTestNumber so the same test
 * isn't counted twice if a vehicle appears in multiple deltas.
 *
 * Output: backend/data/motFailureReasons.json (same schema as before)
 *
 * Run: node --env-file=backend/.env backend/scripts/processDVSATradeAPI.mjs
 */

import { createWriteStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { pipeline } from 'node:stream/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import https from 'node:https';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TMP_DIR   = '/tmp/dvsa_trade';
const OUT_FILE  = join(__dirname, '..', 'data', 'motFailureReasons.json');

const {
  DVSA_CLIENT_ID, DVSA_CLIENT_SECRET, DVSA_TENANT_ID, DVSA_API_KEY,
} = process.env;

// ── Auth ──────────────────────────────────────────────────────────────────────
async function getToken() {
  const res = await fetch(
    `https://login.microsoftonline.com/${DVSA_TENANT_ID}/oauth2/v2.0/token`,
    {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: DVSA_CLIENT_ID,
        client_secret: DVSA_CLIENT_SECRET,
        scope: 'https://tapi.dvsa.gov.uk/.default',
      }),
    }
  );
  const data = await res.json();
  if (!data.access_token) throw new Error(`Token error: ${JSON.stringify(data)}`);
  return data.access_token;
}

// ── Download helpers ──────────────────────────────────────────────────────────
async function getBulkURLs(token) {
  const res = await fetch('https://history.mot.api.gov.uk/v1/trade/vehicles/bulk-download', {
    headers: {
      Authorization: `Bearer ${token}`,
      'X-API-Key': DVSA_API_KEY,
      Accept: 'application/json',
    },
  });
  return res.json();
}

function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    const file = createWriteStream(dest);
    https.get(url, res => {
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      res.pipe(file);
      file.on('finish', () => file.close(resolve));
    }).on('error', reject);
  });
}

// ── Failure classification (same logic as processDVSAFailures.mjs) ─────────────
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

const AMBIGUOUS_PATTERNS = [
  /disc.*corroded/i,       /corroded.*disc/i,
  /drum.*corroded/i,       /corroded.*drum/i,
  /excessive.*corrosion.*brake/i, /brake.*excessive.*corrosion/i,
  /caliper.*seized/i,      /seized.*caliper/i,
  /brake.*component.*seized/i, /seized.*brake.*component/i,
  /slide.*pin.*seized/i,   /seized.*slide.*pin/i,
  /pad.*worn.*minimum/i,   /lining.*worn.*minimum/i,
  /brake.*pad.*worn/i,     /brake.*lining.*worn/i,
  /stop lamp.*not (functioning|working)/i,
  /brake light.*not (functioning|working)/i,
  /brake lamp.*not (functioning|working)/i,
  /tail lamp.*not (functioning|working)/i,
  /rear lamp.*not (functioning|working)/i,
  /headlamp.*not (functioning|working)/i,
  /headlight.*not (functioning|working)/i,
  /parking brake.*not hold/i, /handbrake.*not hold/i,
  /hand brake.*not hold/i,
  /parking brake.*insufficient/i, /handbrake.*insufficient/i,
  /battery.*condition/i,   /battery.*corroded/i,
  /terminal.*corroded/i,   /corroded.*terminal/i,
  /battery.*insecure/i,
];

function inferCategory(text) {
  if (/emission|exhaust|fuel|smoke|carbon monoxide|dpf/i.test(text)) return 'engine';
  if (AMBIGUOUS_PATTERNS.some(p => p.test(text))) return 'ambiguous';
  return 'structural';
}

function shouldInclude(text) {
  if (ALWAYS_INCLUDE_PATTERNS.some(p => p.test(text))) return true;
  if (EXCLUDE_PATTERNS.some(p => p.test(text))) return false;
  return true;
}

// Defect types that count as failures (MAJOR or DANGEROUS severity)
const FAILURE_TYPES = new Set(['MAJOR', 'DANGEROUS', 'FAIL']);

// ── Model key normalisation ──────────────────────────────────────────────────
// Must mirror reliabilityEngine.js normalizeMOTKey so lookups hit correctly.
function normalizeKey(make, model) {
  let key = `${make} ${model}`.toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')   // hyphens/punctuation → space
    .replace(/\s+/g, ' ')
    .trim();
  // Align Mercedes-Benz: "mercedes benz" → "mercedes-benz" to match engine lookup
  key = key.replace(/^mercedes benz /, 'mercedes-benz ');
  key = key.replace(/^mercedes (?!benz)/, 'mercedes-benz ');
  return key;
}

// ── Process a single gzipped NDJSON shard ────────────────────────────────────
async function processShard(gzPath, aggregation, seenTests) {
  const gunzip = createGunzip();
  const { createReadStream } = await import('node:fs');
  const rl = createInterface({
    input: createReadStream(gzPath).pipe(gunzip),
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    if (!line.trim()) continue;
    let vehicle;
    try { vehicle = JSON.parse(line); } catch { continue; }

    const { make, model, motTests } = vehicle;
    if (!make || !model || !motTests?.length) continue;

    const key = normalizeKey(make, model);

    for (const test of motTests) {
      const { motTestNumber, testResult, defects } = test;
      if (!testResult || motTestNumber == null) continue;

      // Deduplicate across delta files
      const testId = String(motTestNumber);
      if (seenTests.has(testId)) continue;
      seenTests.add(testId);

      const result = testResult.toUpperCase();
      if (result !== 'PASSED' && result !== 'FAILED' && result !== 'FAIL' && result !== 'PASS') continue;

      if (!aggregation[key]) {
        aggregation[key] = { make, model, structural: 0, engine: 0, ambiguous: 0, totalTests: 0 };
      }
      aggregation[key].totalTests++;

      if ((result === 'FAILED' || result === 'FAIL') && defects?.length) {
        for (const defect of defects) {
          if (!FAILURE_TYPES.has(defect.type)) continue;
          const text = defect.text || '';
          if (!shouldInclude(text)) continue;
          const cat = inferCategory(text);
          aggregation[key][cat]++;
        }
      }
    }
  }
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  if (!DVSA_CLIENT_ID || !DVSA_CLIENT_SECRET || !DVSA_TENANT_ID || !DVSA_API_KEY) {
    throw new Error('DVSA credentials missing in .env');
  }

  mkdirSync(TMP_DIR, { recursive: true });

  console.log('Getting DVSA OAuth2 token...');
  const token = await getToken();
  console.log('Token OK\n');

  console.log('Fetching bulk download URLs...');
  const { bulk = [], delta = [] } = await getBulkURLs(token);
  console.log(`  Bulk: ${bulk.length} file(s), Delta: ${delta.length} file(s)`);

  // Take the 3 most recent delta files (or fewer if less available)
  // Sort by date descending, take last 3
  const deltasToUse = delta.slice(-3);
  console.log(`\nUsing ${deltasToUse.length} delta file(s):`);
  deltasToUse.forEach(d => console.log(`  ${d.filename}  (${(d.fileSize/1024/1024).toFixed(0)}MB)`));

  const datesProcessed = [];

  // Download delta files
  const zipPaths = [];
  for (const d of deltasToUse) {
    const fname = d.filename.split('/').pop();
    const dest = join(TMP_DIR, fname);
    if (!existsSync(dest)) {
      console.log(`\n  ↓ Downloading ${fname} (${(d.fileSize/1024/1024).toFixed(0)}MB)...`);
      await downloadFile(d.downloadUrl, dest);
      console.log(`    Done.`);
    } else {
      console.log(`\n  ✓ Already cached: ${fname}`);
    }
    zipPaths.push({ zip: dest, date: d.fileCreatedOn });
    datesProcessed.push(d.fileCreatedOn);
  }

  const aggregation = Object.create(null);
  const seenTests = new Set();
  let totalShards = 0;

  for (const { zip, date } of zipPaths) {
    console.log(`\nExtracting and processing ${zip.split('/').pop()}...`);
    const extractDir = join(TMP_DIR, `extracted_${date}`);
    mkdirSync(extractDir, { recursive: true });

    // Extract ZIP
    const { execSync } = await import('node:child_process');
    execSync(`unzip -q -o "${zip}" -d "${extractDir}"`, { maxBuffer: 2 * 1024 * 1024 * 1024 });

    const { readdirSync } = await import('node:fs');
    const shards = readdirSync(extractDir).filter(f => f.endsWith('.json.gz')).sort();
    console.log(`  ${shards.length} shards found`);
    totalShards += shards.length;

    let done = 0;
    for (const shard of shards) {
      await processShard(join(extractDir, shard), aggregation, seenTests);
      done++;
      if (done % 100 === 0) {
        process.stdout.write(`  ${done}/${shards.length} shards, ${seenTests.size.toLocaleString()} tests seen\r`);
      }
    }
    console.log(`  ${shards.length}/${shards.length} shards done, ${seenTests.size.toLocaleString()} unique tests`);
  }

  // Build output — only models with meaningful sample size
  const MIN_TESTS = 30;
  const models = Object.values(aggregation).filter(m => m.totalTests >= MIN_TESTS);
  console.log(`\nAggregation: ${models.length} models with ≥${MIN_TESTS} tests`);

  // Compute fleet average from weighted rates
  const rateData = models.map(m => {
    const weightedFailures = m.structural + m.engine + (m.ambiguous * 0.5);
    const failureRate = Math.round(((m.structural + m.engine + m.ambiguous) / m.totalTests) * 1000) / 10;
    const weightedFailureRate = Math.round((weightedFailures / m.totalTests) * 1000) / 10;
    return { ...m, failureRate, weightedFailureRate };
  });

  const fleetAvgWeighted = Math.round(
    rateData.reduce((sum, m) => sum + m.weightedFailureRate, 0) / rateData.length * 10
  ) / 10;

  const HIGH_THRESHOLD = fleetAvgWeighted * 1.25;

  const output = {
    generatedAt: new Date().toISOString(),
    yearsProcessed: datesProcessed,
    fleetAverageFailureRate: fleetAvgWeighted,
    fleetAverageWeightedFailureRate: fleetAvgWeighted,
    highFailureThreshold: Math.round(HIGH_THRESHOLD * 10) / 10,
    totalModels: rateData.length,
    totalUniqueTests: seenTests.size,
    data: Object.fromEntries(
      rateData.map(m => [
        normalizeKey(m.make, m.model),
        {
          structural: m.structural,
          engine: m.engine,
          ambiguous: m.ambiguous,
          totalTests: m.totalTests,
          failureRate: m.failureRate,
          weightedFailureRate: m.weightedFailureRate,
          highFailureRate: m.weightedFailureRate > HIGH_THRESHOLD,
        },
      ])
    ),
  };

  writeFileSync(OUT_FILE, JSON.stringify(output, null, 2));
  console.log(`\nOutput written to ${OUT_FILE}`);
  console.log(`  Models: ${rateData.length}`);
  console.log(`  Unique tests: ${seenTests.size.toLocaleString()}`);
  console.log(`  Fleet avg weighted failure rate: ${fleetAvgWeighted}%`);
  console.log(`  High failure threshold: ${HIGH_THRESHOLD.toFixed(1)}%`);
}

main().catch(err => { console.error(err); process.exit(1); });
