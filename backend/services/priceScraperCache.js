import { Redis } from '@upstash/redis';
import { scrapeAutoTraderPrice } from './priceScraper.js';

const TTL_SECONDS = 14 * 24 * 60 * 60; // 1,209,600 — 14-day TTL

// Lazy Redis init — returns null if env vars missing (safe in test env)
let _redis = null;
function getRedis() {
  if (!_redis) {
    if (!process.env.UPSTASH_REDIS_REST_URL) return null;
    _redis = new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL,
      token: process.env.UPSTASH_REDIS_REST_TOKEN,
    });
  }
  return _redis;
}

/**
 * Slugify car name for Redis key.
 * "Toyota Yaris" → "price:toyota-yaris"
 * "Mercedes A-Class" → "price:mercedes-a-class"
 */
function toKey(carName) {
  return `price:${carName.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')}`;
}

/**
 * Compute consensus price = median of non-null values.
 * Returns null if no values are non-null.
 */
function computeConsensus(values) {
  const valid = values.filter(v => v != null && typeof v === 'number' && !isNaN(v));
  if (valid.length === 0) return null;
  const sorted = [...valid].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * Get live price data from Redis.
 * @param {string} carName - e.g. "Toyota Yaris"
 * @returns {object|null} { consensus, sources, mileageBracket, scrapedAt } or null
 */
export async function getLivePrice(carName) {
  const redis = getRedis();
  if (!redis) return null;
  try {
    return await redis.get(toKey(carName));
  } catch (err) {
    console.warn(`[priceScraperCache] getLivePrice failed for "${carName}": ${err.message}`);
    return null;
  }
}

/**
 * Write price data to Redis with 14-day TTL.
 * @param {string} carName
 * @param {object} data - { consensus, sources, mileageBracket, scrapedAt }
 */
export async function setLivePrice(carName, data) {
  const redis = getRedis();
  if (!redis) {
    console.warn('[priceScraperCache] setLivePrice skipped — Redis not configured');
    return;
  }
  try {
    await redis.set(toKey(carName), data, { ex: TTL_SECONDS });
  } catch (err) {
    console.warn(`[priceScraperCache] setLivePrice failed for "${carName}": ${err.message}`);
  }
}

/**
 * Warm the Redis price cache for a list of cars.
 * Single source: AutoTrader dealer listings, URL-filtered by year+mileage.
 * Cinch was dropped — their SPA ignores year/mileage URL params entirely,
 * returning unfiltered all-years stock that skews the median low.
 *
 * @param {Array} carList - Array of car objects from carList.js
 * @returns {{ success: number, failed: number }}
 */
export async function warmPriceCache(carList) {
  let success = 0;
  let failed = 0;

  console.log(`\n[priceScraperCache] Starting warm run for ${carList.length} cars`);
  const startTime = Date.now();

  for (const car of carList) {
    console.log(`\n[priceScraperCache] Scraping: ${car.car} (${car.yearFrom}-${car.yearTo}, ${car.mileFrom}-${car.mileTo}mi)`);
    try {
      const atPrice = await scrapeAutoTraderPrice(car.make, car.model, car.yearFrom, car.yearTo, car.mileFrom, car.mileTo);

      const sources = { autotrader: atPrice };
      const consensus = atPrice ?? null;

      if (consensus === null) {
        console.warn(`[priceScraperCache] AutoTrader failed for ${car.car} — skipping Redis write`);
        failed++;
      } else {
        const data = {
          consensus,
          sources,
          mileageBracket: `${car.mileFrom}-${car.mileTo}`,
          scrapedAt: new Date().toISOString(),
        };
        await setLivePrice(car.car, data);
        console.log(`[priceScraperCache] ✅ ${car.car} £${consensus.toLocaleString()} (AT)`);
        success++;
      }
    } catch (err) {
      console.error(`[priceScraperCache] ❌ ${car.car} threw: ${err.message}`);
      failed++;
    }

    // Brief pause between cars (rate limiting / session cleanup)
    if (carList.indexOf(car) < carList.length - 1) {
      await new Promise(r => setTimeout(r, 2000));
    }
  }

  const durationMin = ((Date.now() - startTime) / 60000).toFixed(1);
  console.log(`\n[priceScraperCache] Warm run complete: ${success} ok, ${failed} failed in ${durationMin}min`);

  // Record last run timestamp
  const redis = getRedis();
  if (redis) {
    redis.set('price-scrape:last-run', new Date().toISOString(), { ex: 30 * 24 * 60 * 60 }).catch(() => {});
  }

  return { success, failed };
}
