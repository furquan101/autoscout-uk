#!/usr/bin/env node
/**
 * Smoke test: verifies Redis round-trip for getLivePrice / setLivePrice.
 * Does NOT scrape — writes a synthetic entry then reads it back.
 * Run: node --env-file=backend/.env backend/scripts/testPriceCache.mjs
 */
import { getLivePrice, setLivePrice } from '../services/priceScraperCache.js';

const TEST_CAR = '__test-car__';
const TEST_DATA = {
  consensus: 12345,
  sources: { autotrader: 12345, cinch: null, carwow: null },
  mileageBracket: '20000-50000',
  scrapedAt: new Date().toISOString(),
};

console.log('Writing to Redis:', TEST_DATA);
await setLivePrice(TEST_CAR, TEST_DATA);

const result = await getLivePrice(TEST_CAR);
console.log('Read from Redis: ', result);

if (!result || result.consensus !== 12345) {
  console.error('FAIL: round-trip mismatch');
  process.exit(1);
}
console.log('PASS: Redis round-trip OK');
process.exit(0);
