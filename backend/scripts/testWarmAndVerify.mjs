#!/usr/bin/env node
/**
 * End-to-end validation: scrapes 3 cars via Browserbase, stores in Redis,
 * then verifies the /api/live-price/ endpoint returns them.
 *
 * Prerequisites:
 *   - BROWSERBASE_API_KEY and BROWSERBASE_PROJECT_ID set in backend/.env
 *   - Backend server running on port 3001 (node --env-file=backend/.env backend/server.js)
 *
 * Run: node --env-file=backend/.env backend/scripts/testWarmAndVerify.mjs
 */
import { warmPriceCache } from '../services/priceScraperCache.js';

const TEST_CARS = [
  {
    car: 'Toyota Yaris',
    make: 'Toyota', model: 'Yaris',
    yearFrom: 2020, yearTo: 2022,
    mileFrom: 15000, mileTo: 45000,
  },
  {
    car: 'Ford Focus',
    make: 'Ford', model: 'Focus',
    yearFrom: 2020, yearTo: 2022,
    mileFrom: 20000, mileTo: 50000,
  },
  {
    car: 'Volkswagen Golf',
    make: 'Volkswagen', model: 'Golf',
    yearFrom: 2020, yearTo: 2022,
    mileFrom: 20000, mileTo: 50000,
  },
];

console.log('━━━ Step 1: Scrape 3 cars via Browserbase ━━━');
const { success, failed } = await warmPriceCache(TEST_CARS);
console.log(`\nResult: ${success} scraped, ${failed} failed`);

console.log('\n━━━ Step 2: Verify via /api/live-price/ endpoint ━━━');
for (const { car } of TEST_CARS) {
  try {
    const res = await fetch(`http://localhost:3001/api/live-price/${encodeURIComponent(car)}`);
    const data = await res.json();
    if (data.found && data.consensus) {
      const s = data.sources || {};
      const src = s.autotrader ? `AT:£${s.autotrader.toLocaleString()}` : 'AT:—';
      console.log(`  ✅ ${car}: £${data.consensus.toLocaleString()} (${src})`);
    } else {
      console.log(`  ❌ ${car}: not in Redis (AutoTrader failed)`);
    }
  } catch (err) {
    console.log(`  ⚠️  ${car}: endpoint error — is the backend running? (${err.message})`);
  }
}
process.exit(0);
