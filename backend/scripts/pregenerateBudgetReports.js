#!/usr/bin/env node

/**
 * Pre-generate budget-specific car reports for all UK car models.
 *
 * For each of 561 cars × 8 budget tiers:
 *   - Non-viable combos: stores { viable: false, estimatedMinPrice } (no Gemini call)
 *   - Viable combos: generates full Gemini report with budget-specific year/trim/price
 *
 * Usage: node backend/scripts/pregenerateBudgetReports.js
 * Safe to re-run — skips already-cached entries.
 */

import dotenv from 'dotenv';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { setCache, hasCache } from '../utils/cache.js';
import { checkViability } from '../utils/budgetViability.js';
import { createOpenRouterCompatibleClient, getOpenRouterModel } from '../utils/openRouterCompat.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

dotenv.config({ path: join(__dirname, '..', '..', '.env') });
dotenv.config({ path: join(__dirname, '..', '.env') });

const apiKey = process.env.OPENROUTER_API_KEY
  || process.env.VITE_OPENROUTER_API_KEY;
if (!apiKey) { console.error('❌ OPENROUTER_API_KEY not found'); process.exit(1); }

const ai = createOpenRouterCompatibleClient(apiKey);
const MODEL = getOpenRouterModel();
const CONCURRENCY = 6;
const INTER_BATCH_DELAY_MS = 1000;
const MAX_RETRIES = 3;
const RETRY_BASE_DELAY_MS = 5000;

const BUDGET_TIERS = [
  { label: 'Under £2,500',      min: 0,     max: 2500  },
  { label: '£2,500 - £5,000',   min: 2500,  max: 5000  },
  { label: '£5,000 - £7,500',   min: 5000,  max: 7500  },
  { label: '£7,500 - £10,000',  min: 7500,  max: 10000 },
  { label: '£10,000 - £12,500', min: 10000, max: 12500 },
  { label: '£12,500 - £15,000', min: 12500, max: 15000 },
  { label: '£15,000 - £20,000', min: 15000, max: 20000 },
  { label: '£20,000 - £25,000', min: 20000, max: 25000 },
];

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

/** Cache key for a car + budget combo */
const budgetKey = (car, min, max) => `car_report_${car.toLowerCase().trim()}|budget:${min}-${max}`;

/** Read all cars from top100UKCars.ts (TOP_500_UK_CARS export = 561 cars) */
const getAllCars = () => {
  const path = join(__dirname, '..', '..', 'data', 'top100UKCars.ts');
  const content = readFileSync(path, 'utf-8');
  let m = content.match(/export const TOP_500_UK_CARS = \[([\s\S]*?)\]/);
  if (!m) m = content.match(/export const TOP_100_UK_CARS = \[([\s\S]*?)\]/);
  if (!m) throw new Error('Could not parse car list from top100UKCars.ts');
  return (m[1].match(/"([^"]+)"/g) || []).map(s => s.replace(/"/g, ''));
};

/**
 * Generate a full budget-specific report via Gemini.
 * Returns { success: true } on success, throws on failure.
 */
const generateBudgetReport = async (carName, tier) => {
  const { min, max, label } = tier;
  const key = budgetKey(carName, min, max);

  // Already cached (viable or non-viable stub) — skip
  if (hasCache(key)) {
    console.log(`  ⏭️  ${carName} @ ${label}`);
    return { success: true, skipped: true };
  }

  // Check viability before calling Gemini
  const { viable, estimatedMinPrice } = checkViability(carName, min, max);
  if (!viable) {
    // Store lightweight non-viable stub — no Gemini call
    setCache(key, {
      viable: false,
      car: carName,
      budgetMin: min,
      budgetMax: max,
      estimatedMinPrice,
    });
    console.log(`  ⛔ ${carName} @ ${label} — non-viable (floor ~£${estimatedMinPrice?.toLocaleString()})`);
    return { success: true, skipped: false, nonViable: true };
  }

  const prompt = `You're helping someone buy a used car in the UK.
Car: "${carName}"

STRICT BUDGET: The user's total budget is between £${min.toLocaleString()} and £${max.toLocaleString()} (${label}).
ALL recommendations MUST describe a version of this car realistically available for this price in the UK right now (March 2026).

Rules:
1. recommendation.targetPrice MUST be a number within ${min} and ${max}. No exceptions.
2. bestValueYear, idealTrim, idealMileage must all match the targetPrice — describe what £${min.toLocaleString()}-£${max.toLocaleString()} actually buys for this car.
3. If this budget requires a high-mileage or older model, say so honestly in modelReasoning.
4. alternatives must be cars also available within £${min.toLocaleString()}-£${max.toLocaleString()}.
5. UK AutoTrader/Motorway pricing, March 2026.

Return JSON only (no markdown):
{
  "viable": true,
  "makeModel": "string",
  "year": "string",
  "keyStats": {
    "fuelType": "Petrol"|"Diesel"|"Hybrid"|"Plug-in Hybrid"|"Electric"|"Mild Hybrid",
    "targetPrice": number,
    "priceAnalysis": "string",
    "runningCosts": "string",
    "insurance": "string",
    "reliability": "string"
  },
  "recommendation": {
    "bestValueYear": "YYYY",
    "idealTrim": "string",
    "targetPrice": number,
    "idealMileage": "Xk–Yk miles",
    "maxOwners": number,
    "modelReasoning": "string",
    "trimReasoning": "string",
    "runningCosts": "string",
    "alternatives": ["string", "string", "string"],
    "commonIssues": ["string", "string", "string"]
  },
  "depreciationAnalysis": {
    "curve": [
      {"year":"2026","value":number},{"year":"2027","value":number},
      {"year":"2028","value":number},{"year":"2029","value":number},{"year":"2030","value":number}
    ],
    "percentLost": number,
    "annualLoss": number
  },
  "trims": [
    {"name":"string","price":number,"features":["string"]},
    {"name":"string","price":number,"features":["string"]},
    {"name":"string","price":number,"features":["string"]}
  ],
  "listings": [
    {"title":"string","price":number,"mileage":"string","year":"string","location":"string","source":"AutoTrader"|"Motors.co.uk","url":"string"},
    {"title":"string","price":number,"mileage":"string","year":"string","location":"string","source":"AutoTrader"|"Motors.co.uk","url":"string"},
    {"title":"string","price":number,"mileage":"string","year":"string","location":"string","source":"AutoTrader"|"Motors.co.uk","url":"string"}
  ]
}`;

  const response = await ai.models.generateContent({
    model: MODEL,
    contents: prompt,
    config: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens: 4000, thinkingConfig: { thinkingBudget: 0 } },
  });

  if (!response?.text) throw new Error('Empty Gemini response');

  const data = JSON.parse(response.text.trim());

  // If Gemini says not viable, store a stub and move on — no point retrying
  if (data.viable === false) {
    setCache(key, { viable: false, car: carName, budgetMin: min, budgetMax: max, estimatedMinPrice: data.estimatedMinPrice ?? null });
    console.log(`  ⛔ ${carName} @ ${label} — Gemini says non-viable`);
    return { success: true, skipped: false, nonViable: true };
  }

  // Validate targetPrice is within budget
  const price = data?.recommendation?.targetPrice;
  if (typeof price !== 'number') throw new Error('recommendation.targetPrice missing or not a number');
  if (price > max * 1.25) throw new Error(`targetPrice £${price} exceeds budget max £${max} by more than 25%`);

  const verdict = { makeModel: data.makeModel, year: data.year, keyStats: data.keyStats, recommendation: data.recommendation };
  const details = { trims: data.trims || [], depreciationAnalysis: data.depreciationAnalysis, listings: data.listings || [] };

  setCache(key, { viable: true, verdict, details });
  console.log(`  ✅ ${carName} @ ${label} → £${price.toLocaleString()}`);
  return { success: true };
};

const generateWithRetry = async (carName, tier, attempt = 0) => {
  try {
    return await generateBudgetReport(carName, tier);
  } catch (err) {
    const isRateLimit =
      err.status === 429 ||
      err.message?.includes('429') ||
      err.message?.toLowerCase().includes('rate limit') ||
      err.message?.toLowerCase().includes('quota');
    if (isRateLimit && attempt < MAX_RETRIES) {
      const delay = RETRY_BASE_DELAY_MS * Math.pow(2, attempt);
      console.warn(`  ⏳ Rate-limited: ${carName} @ ${tier.label} — retry in ${delay / 1000}s`);
      await sleep(delay);
      return generateWithRetry(carName, tier, attempt + 1);
    }
    console.error(`  ❌ ${carName} @ ${tier.label}: ${err.message}`);
    return { success: false };
  }
};

const runTier = async (cars, tier) => {
  const batches = chunk(cars, CONCURRENCY);
  let viable = 0, nonViable = 0, skipped = 0, failed = 0;

  for (let i = 0; i < batches.length; i++) {
    const results = await Promise.allSettled(batches[i].map(car => generateWithRetry(car, tier)));
    results.forEach(r => {
      if (r.status === 'rejected' || !r.value?.success) { failed++; return; }
      if (r.value.skipped) skipped++;
      else if (r.value.nonViable) nonViable++;
      else viable++;
    });
    if (i < batches.length - 1) await sleep(INTER_BATCH_DELAY_MS);
  }
  return { viable, nonViable, skipped, failed };
};

const run = async () => {
  console.log('🚀 Budget Report Pre-generation');
  console.log(`📅 ${new Date().toISOString()}\n`);

  const cars = getAllCars();
  if (cars.length === 0) {
    console.error('❌ getAllCars() returned 0 cars — check top100UKCars.ts parsing');
    process.exit(1);
  }
  const total = cars.length * BUDGET_TIERS.length;
  console.log(`📋 ${cars.length} cars × ${BUDGET_TIERS.length} tiers = ${total} combinations\n`);

  let totalViable = 0, totalNonViable = 0, totalSkipped = 0, totalFailed = 0;
  const start = Date.now();

  for (const tier of BUDGET_TIERS) {
    console.log(`\n💷 Tier: ${tier.label}`);
    const r = await runTier(cars, tier);
    totalViable += r.viable;
    totalNonViable += r.nonViable;
    totalSkipped += r.skipped;
    totalFailed += r.failed;
    console.log(`   ✅ ${r.viable} generated | ⛔ ${r.nonViable} non-viable | ⏭️ ${r.skipped} cached | ❌ ${r.failed} failed`);
  }

  const mins = ((Date.now() - start) / 60000).toFixed(1);
  console.log(`\n✅ Done in ${mins} min`);
  console.log(`   Generated : ${totalViable}`);
  console.log(`   Non-viable: ${totalNonViable} (stored as stubs, no Gemini)`);
  console.log(`   Skipped   : ${totalSkipped} (already cached)`);
  console.log(`   Failed    : ${totalFailed}`);
  process.exit(totalFailed > 0 ? 1 : 0);
};

run();
