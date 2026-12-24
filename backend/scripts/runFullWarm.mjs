#!/usr/bin/env node
/**
 * Warm the Redis price cache for all 64 cars via AutoTrader + Browserbase.
 * Expected runtime: ~20-25 minutes (64 cars × ~17s + 2s pause between each).
 *
 * Run: node --env-file=backend/.env backend/scripts/runFullWarm.mjs
 */

import { warmPriceCache } from '../services/priceScraperCache.js';
import { TOP_CARS } from '../data/carList.js';

console.log(`Starting full warm: ${TOP_CARS.length} cars via AutoTrader`);
console.log(`Started: ${new Date().toLocaleTimeString('en-GB')}\n`);

const { success, failed } = await warmPriceCache(TOP_CARS);

console.log(`\nCompleted: ${new Date().toLocaleTimeString('en-GB')}`);
console.log(`Result: ${success} cached, ${failed} failed`);
process.exit(failed > TOP_CARS.length * 0.3 ? 1 : 0); // exit 1 if >30% failed
