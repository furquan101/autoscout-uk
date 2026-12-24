#!/usr/bin/env node

/**
 * Standalone script to pre-generate car report cache files
 * for top UK used cars that are not already cached.
 *
 * Output: /public/cache/reports/{slug}.json
 * Format: matches exactly what checkStaticCache() in geminiService.ts expects
 *
 * Usage: node backend/scripts/generateTopCarCache.mjs
 */

import { writeFileSync, existsSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { validateReport } from '../utils/reportValidator.mjs';
import { createOpenRouterCompatibleClient, getOpenRouterModel } from '../utils/openRouterCompat.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ── Config ────────────────────────────────────────────────────────────────────

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY
  || process.env.VITE_OPENROUTER_API_KEY;
const MODEL = getOpenRouterModel();
const CONCURRENCY = 3;
const INTER_BATCH_DELAY_MS = 2000;
const RATE_LIMIT_RETRY_DELAY_MS = 30000;
const MAX_RETRIES = 3;
const CACHE_EXPIRY_DAYS = 30;

const REPORTS_DIR = join(__dirname, '..', '..', 'public', 'cache', 'reports');

// ── Car list ──────────────────────────────────────────────────────────────────

const TOP_CARS = [
  'Ford Fiesta',
  'Ford Focus',
  'Ford Puma',
  'Ford Kuga',
  'Ford Mustang Mach-E',
  'Vauxhall Corsa',
  'Vauxhall Astra',
  'Vauxhall Mokka',
  'VW Golf',
  'VW Polo',
  'VW Tiguan',
  'VW T-Roc',
  'VW ID.3',
  'VW ID.4',
  'Toyota Yaris',
  'Toyota Corolla',
  'Toyota RAV4',
  'Toyota C-HR',
  'Toyota Aygo',
  'Honda Jazz',
  'Honda Civic',
  'Honda HR-V',
  'Honda CR-V',
  'Hyundai Tucson',
  'Hyundai i10',
  'Hyundai i20',
  'Hyundai IONIQ 5',
  'Hyundai IONIQ 6',
  'Kia Sportage',
  'Kia Stonic',
  'Kia Picanto',
  'Kia Niro',
  'Kia EV6',
  'Nissan Qashqai',
  'Nissan Juke',
  'Nissan Leaf',
  'BMW 1 Series',
  'BMW 2 Series',
  'BMW 3 Series',
  'BMW 5 Series',
  'BMW X1',
  'BMW X3',
  'BMW i3',
  'BMW i4',
  'Audi A1',
  'Audi A3',
  'Audi A4',
  'Audi Q3',
  'Audi Q5',
  'Mercedes A-Class',
  'Mercedes C-Class',
  'Mercedes GLA',
  'Mercedes EQA',
  'SEAT Ibiza',
  'SEAT Leon',
  'SEAT Ateca',
  'Skoda Fabia',
  'Skoda Octavia',
  'Skoda Superb',
  'Skoda Karoq',
  'Skoda Enyaq',
  'Peugeot 208',
  'Peugeot 2008',
  'Peugeot 308',
  'Renault Clio',
  'Renault Captur',
  'Renault Zoe',
  'Citroen C3',
  'Citroen C5 Aircross',
  'Dacia Sandero',
  'Dacia Duster',
  'Fiat 500',
  'Fiat 500X',
  'MG ZS',
  'MG4',
  'MG5',
  'Tesla Model 3',
  'Tesla Model Y',
  'Volvo XC40',
  'Volvo XC60',
  'Volvo XC90',
  'Lexus UX',
  'Lexus NX',
  'Jaguar F-Pace',
  'Land Rover Discovery Sport',
  'Range Rover Evoque',
  'Mazda CX-5',
  'Mazda 3',
  'Suzuki Swift',
  'Mini Hatch',
  'Mini Countryman',
  'Jeep Renegade',
];

// ── Helpers ───────────────────────────────────────────────────────────────────

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Slugify a car name exactly the same way as utils/slugify.ts
 */
function slugify(carName) {
  return carName
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')   // remove special chars (strips dots, #, etc.)
    .replace(/\s+/g, '-')       // spaces → hyphens
    .replace(/-+/g, '-')        // collapse multiple hyphens
    .replace(/^-+|-+$/g, '');   // strip leading/trailing hyphens
}

function chunk(arr, size) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

function cacheFilePath(carName) {
  return join(REPORTS_DIR, `${slugify(carName)}.json`);
}

function alreadyCached(carName) {
  return existsSync(cacheFilePath(carName));
}

// ── LLM ───────────────────────────────────────────────────────────────────────

if (!OPENROUTER_API_KEY) {
  console.error('ERROR: OPENROUTER_API_KEY not configured');
  process.exit(1);
}

const ai = createOpenRouterCompatibleClient(OPENROUTER_API_KEY);

async function generateReport(carName) {
  const prompt = `Car: "${carName}". UK market. JSON: Price, year, trim, mileage, owners, reasoning, costs, 3 alternatives, issues. 5yr depreciation ("2024","2023"...), % lost, annual loss. 3 trims (prices/features). 3 listings.

IMPORTANT:
- idealMileage: Provide a NARROW range (e.g., "40,000 - 50,000 miles" or "15,000 - 25,000 miles"), NOT broad ranges like "30,000 - 60,000 miles". Keep the range span to 10,000-15,000 miles maximum.
- modelReasoning: For high-mileage capable cars (Toyota, Lexus, Honda, Mazda, Subaru, and other reliable brands), include detailed explanations about their exceptional longevity, ability to handle high mileage (100,000+ miles), proven track record for reliability, and why they're excellent choices for buyers seeking long-term value. Mention specific examples of these cars reaching 150,000+ miles with proper maintenance. For other brands, focus on their specific strengths and typical mileage expectations.

JSON only.`;

  const response = await ai.models.generateContent({
    model: MODEL,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      temperature: 0.3,
      topP: 0.7,
      topK: 15,
      maxOutputTokens: 8000,
    },
  });

  if (!response || !response.text) {
    throw new Error('Empty response from Gemini API');
  }

  const fullData = JSON.parse(response.text.trim());

  // Split into verdict + details (same split as pregenerateReports.js)
  const verdict = {
    makeModel: fullData.makeModel,
    year: fullData.year,
    keyStats: fullData.keyStats,
    recommendation: fullData.recommendation,
  };

  const details = {
    trims: fullData.trims || [],
    depreciationAnalysis: fullData.depreciationAnalysis,
    listings: fullData.listings || [],
  };

  return { verdict, details };
}

async function generateAndSave(carName, attempt = 0) {
  const filePath = cacheFilePath(carName);

  if (existsSync(filePath)) {
    console.log(`  [SKIP] Already cached: ${carName} → ${slugify(carName)}.json`);
    return 'skipped';
  }

  try {
    console.log(`  [GEN]  Generating: ${carName}...`);
    const { verdict, details } = await generateReport(carName);

    const now = new Date();
    const expiresAt = new Date(now);
    expiresAt.setDate(expiresAt.getDate() + CACHE_EXPIRY_DAYS);

    const cacheFile = {
      carName,
      slug: slugify(carName),
      generatedAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
      isHomepage: true,
      data: { verdict, details },
    };

    // Validate before saving — retry once if rule checks fail
    const validation = await validateReport(cacheFile, { useLLM: false });
    if (!validation.pass) {
      const isPhevWarnOnly = validation.flags.every(f => f.includes('phev_wltp_mpg'));
      if (!isPhevWarnOnly && attempt < MAX_RETRIES) {
        console.warn(`  [VAL]  Validation failed for "${carName}" (score ${validation.score}) — retrying`);
        validation.flags.forEach(f => console.warn(`         · ${f}`));
        return generateAndSave(carName, attempt + 1);
      }
      // Write anyway with flags attached so validateCache.mjs can find them
      cacheFile.validationFlags = validation.flags;
      cacheFile.validationScore = validation.score;
      console.warn(`  [VAL]  Saved with warnings (score ${validation.score}): ${slugify(carName)}.json`);
    }

    writeFileSync(filePath, JSON.stringify(cacheFile, null, 2), 'utf8');
    if (validation.pass) console.log(`  [OK]   Saved: ${slugify(carName)}.json`);
    return 'generated';
  } catch (error) {
    const msg = error.message || '';
    const isRateLimit =
      msg.includes('429') ||
      msg.toLowerCase().includes('rate limit') ||
      msg.toLowerCase().includes('quota');

    if (isRateLimit && attempt < MAX_RETRIES) {
      console.warn(
        `  [429]  Rate-limited for "${carName}" — waiting ${RATE_LIMIT_RETRY_DELAY_MS / 1000}s then retrying (attempt ${attempt + 1}/${MAX_RETRIES})`,
      );
      await sleep(RATE_LIMIT_RETRY_DELAY_MS);
      return generateAndSave(carName, attempt + 1);
    }

    console.error(`  [FAIL] ${carName}: ${msg}`);
    return 'failed';
  }
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log('='.repeat(60));
  console.log('AutoScout — Pre-generate Top Car Cache');
  console.log(`Model   : ${MODEL}`);
  console.log(`Output  : ${REPORTS_DIR}`);
  console.log('='.repeat(60));

  // Filter to cars not yet cached
  const pending = TOP_CARS.filter((car) => !alreadyCached(car));
  const alreadyDone = TOP_CARS.length - pending.length;

  console.log(`\nTotal cars in list : ${TOP_CARS.length}`);
  console.log(`Already cached     : ${alreadyDone}`);
  console.log(`To generate        : ${pending.length}\n`);

  if (pending.length === 0) {
    console.log('Nothing to generate — all cars already cached.');
    return;
  }

  const batches = chunk(pending, CONCURRENCY);
  let generated = 0;
  let failed = 0;
  let skipped = 0;
  const startTime = Date.now();

  for (let i = 0; i < batches.length; i++) {
    const batch = batches[i];
    console.log(`\nBatch ${i + 1}/${batches.length}: [${batch.join(', ')}]`);

    const results = await Promise.allSettled(batch.map((car) => generateAndSave(car)));

    results.forEach((result) => {
      if (result.status === 'fulfilled') {
        if (result.value === 'generated') generated++;
        else if (result.value === 'skipped') skipped++;
        else failed++;
      } else {
        failed++;
      }
    });

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
    const done = (i + 1) * CONCURRENCY;
    const pct = Math.min(100, ((done / pending.length) * 100).toFixed(1));
    console.log(
      `  Progress: ${Math.min(done, pending.length)}/${pending.length} (${pct}%) | generated=${generated} failed=${failed} | ${elapsed}s elapsed`,
    );

    if (i < batches.length - 1) {
      console.log(`  Waiting ${INTER_BATCH_DELAY_MS / 1000}s before next batch...`);
      await sleep(INTER_BATCH_DELAY_MS);
    }
  }

  const totalSecs = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log('\n' + '='.repeat(60));
  console.log('DONE');
  console.log(`Generated : ${generated}`);
  console.log(`Skipped   : ${skipped}`);
  console.log(`Failed    : ${failed}`);
  console.log(`Duration  : ${totalSecs}s`);
  console.log('='.repeat(60));
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
