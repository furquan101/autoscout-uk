/**
 * Parkers data cache service.
 * Reads insurance group, road tax, expert rating, and MPG from Redis.
 * Data is populated by backend/scripts/scrapeParkers.mjs.
 *
 * Redis key format: parkers:{make}-{model}  (e.g. parkers:ford-focus)
 * TTL: 30 days
 */

import { Redis } from '@upstash/redis';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

// Slug map: normalized display name → "make/model" Parkers slug
// e.g. "ford focus" → "ford/focus", "bmw 3 series" → "bmw/3-series"
const slugMap = JSON.parse(
  readFileSync(join(__dirname, '../data/parkersSlugMap.json'), 'utf8')
);

/**
 * Normalize a car name for slug map lookup.
 * Strips year, lowercases, replaces all non-alphanumeric with spaces.
 */
function normalize(carName) {
  let s = carName
    .replace(/\(.*?\)/g, '')                  // strip parenthetical e.g. "(10th Generation)"
    .toLowerCase()
    .replace(/[^a-z0-9]/g, ' ')              // hyphens, dashes, dots → space
    .replace(/\s+/g, ' ')
    .trim();

  // Strip 4-digit years, but guard against stripping model numbers.
  // e.g. "Peugeot 2008" → stripping "2008" leaves just "peugeot" (1 word) — keep it.
  // e.g. "Ford Focus 2022" → stripping "2022" leaves "ford focus" (2 words) — strip it.
  const stripped = s.replace(/\b(19|20)\d{2}\b/g, '').replace(/\s+/g, ' ').trim();
  const origWords  = s.split(/\s+/).filter(Boolean).length;
  const keptWords  = stripped.split(/\s+/).filter(Boolean).length;
  if (origWords >= 2 && keptWords < 2) {
    // Would strip the model name — leave as-is (e.g. "peugeot 2008", "peugeot 3008")
  } else {
    s = stripped;
  }

  // Parkers uses full brand name "mercedes benz", not just "mercedes"
  s = s.replace(/^mercedes (?!benz |amg )/, 'mercedes benz ');

  // Mercedes GL* SUVs: Parkers appends "class" (e.g. "mercedes benz gla class")
  s = s.replace(/^(mercedes benz )(gl[abcesx])$/, '$1$2 class');

  // VW ID models: "volkswagen id 3" → "volkswagen id3" (Parkers omits the space)
  s = s.replace(/\bvolkswagen id (\d)/, 'volkswagen id$1');

  return s;
}

/**
 * Look up a car name in the slug map.
 * Tries exact match first, then progressively shorter prefixes (drops last word)
 * to handle cases like "Toyota Yaris GR Sport" → "toyota/yaris".
 */
function findSlug(carName) {
  const key = normalize(carName);
  if (slugMap[key]) return slugMap[key];

  // Try dropping the last word (trim variant/trim names)
  const words = key.split(' ');
  for (let len = words.length - 1; len >= 2; len--) {
    const shorter = words.slice(0, len).join(' ');
    if (slugMap[shorter]) return slugMap[shorter];
  }
  return null;
}

/**
 * Get Parkers running-cost data (insurance group, road tax, MPG, expert rating).
 * Returns { expertRating, roadTax, insuranceGroup, mpg, scrapedAt } or null.
 */
export async function getParkers(carName) {
  const slug = findSlug(carName);
  if (!slug) return null;

  const [make, model] = slug.split('/');

  try {
    return await redis.get(`parkers:${make}-${model}`);
  } catch {
    return null;
  }
}

/**
 * Get Parkers fault data (CONS weaknesses + known fault list).
 * Returns { cons: string[], knownFaults: string[], scrapedAt } or null.
 */
export async function getParkersFaults(carName) {
  const slug = findSlug(carName);
  if (!slug) return null;

  const [make, model] = slug.split('/');

  try {
    return await redis.get(`parkers-faults:${make}-${model}`);
  } catch {
    return null;
  }
}
