import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, unlinkSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createHash } from 'crypto';
import { Redis } from '@upstash/redis';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = join(__dirname, '..', 'cache');
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const CACHE_TTL_SECONDS = 30 * 24 * 60 * 60;

// Ensure cache directory exists on startup
if (!existsSync(CACHE_DIR)) {
  mkdirSync(CACHE_DIR, { recursive: true });
}

// Upstash Redis — persists cache across Render restarts
const redis = process.env.UPSTASH_REDIS_REST_URL
  ? new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL,
      token: process.env.UPSTASH_REDIS_REST_TOKEN,
    })
  : null;

// Sweep expired files at startup (runs once, non-blocking)
setTimeout(() => {
  try {
    const files = readdirSync(CACHE_DIR).filter(f => f.endsWith('.json'));
    let removed = 0;
    for (const file of files) {
      try {
        const { expiresAt } = JSON.parse(readFileSync(join(CACHE_DIR, file), 'utf8'));
        if (Date.now() > expiresAt) {
          unlinkSync(join(CACHE_DIR, file));
          removed++;
        }
      } catch {
        unlinkSync(join(CACHE_DIR, file)); // Delete unreadable files
        removed++;
      }
    }
    if (removed > 0) console.log(`🧹 Cache sweep: removed ${removed} expired file(s)`);
  } catch {}
}, 0);

function keyToFilePath(key) {
  const hash = createHash('md5').update(key).digest('hex');
  return join(CACHE_DIR, `${hash}.json`);
}

/**
 * Get cached data by key (synchronous, file cache only).
 */
export const getCache = (key) => {
  const filePath = keyToFilePath(key);
  if (!existsSync(filePath)) return undefined;
  try {
    const { data, expiresAt } = JSON.parse(readFileSync(filePath, 'utf8'));
    if (Date.now() > expiresAt) {
      unlinkSync(filePath);
      return undefined;
    }
    return data;
  } catch {
    return undefined;
  }
};

/**
 * Get cached data — file cache first, Upstash Redis fallback for production.
 * Use this instead of getCache() in request handlers.
 */
export const getCacheWithFallback = async (key) => {
  // 1. File cache (fast, local — always wins when present)
  const filePath = keyToFilePath(key);
  if (existsSync(filePath)) {
    try {
      const { data, expiresAt } = JSON.parse(readFileSync(filePath, 'utf8'));
      if (Date.now() <= expiresAt) return data;
      unlinkSync(filePath);
    } catch {}
  }

  // 2. Upstash Redis fallback (persists across Render restarts)
  if (!redis) return undefined;
  try {
    const data = await redis.get(key);
    if (data == null) return undefined;
    // Warm local file cache so next hit is instant
    setCache(key, data);
    return data;
  } catch {
    return undefined;
  }
};

/**
 * Set cache data with key (file + Redis)
 */
export const setCache = (key, data) => {
  const filePath = keyToFilePath(key);
  try {
    writeFileSync(filePath, JSON.stringify({ key, data, expiresAt: Date.now() + CACHE_TTL_MS }));
  } catch {}
  // Write to Redis async, fire-and-forget
  if (redis) redis.set(key, data, { ex: CACHE_TTL_SECONDS }).catch(() => {});
  return true;
};

/**
 * Check if cache key exists and is valid (synchronous, file cache only).
 */
export const hasCache = (key) => {
  const filePath = keyToFilePath(key);
  if (!existsSync(filePath)) return false;
  try {
    const { expiresAt } = JSON.parse(readFileSync(filePath, 'utf8'));
    if (Date.now() > expiresAt) {
      unlinkSync(filePath);
      return false;
    }
    return true;
  } catch {
    return false;
  }
};

/**
 * Get cache statistics
 */
export const getCacheStats = () => {
  try {
    const files = readdirSync(CACHE_DIR).filter(f => f.endsWith('.json'));
    let valid = 0;
    let expired = 0;
    for (const file of files) {
      try {
        const { expiresAt } = JSON.parse(readFileSync(join(CACHE_DIR, file), 'utf8'));
        if (Date.now() > expiresAt) expired++;
        else valid++;
      } catch {
        expired++;
      }
    }
    return { keys: valid, expired, total: files.length };
  } catch {
    return { keys: 0, expired: 0, total: 0 };
  }
};

/**
 * Clear all cache
 */
export const clearCache = () => {
  try {
    const files = readdirSync(CACHE_DIR).filter(f => f.endsWith('.json'));
    for (const file of files) {
      try { unlinkSync(join(CACHE_DIR, file)); } catch {}
    }
  } catch {}
};

/**
 * Get month key (YYYY-MM) for cache key rotation
 */
export const getMonthKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

/**
 * Generate cache key for top cars (rotates monthly)
 */
export const getTopCarsCacheKey = () => {
  return `top-cars-${getMonthKey()}`;
};

// Keep for backwards compatibility
export const getWeekNumber = () => {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 1);
  const days = Math.floor((now - start) / (24 * 60 * 60 * 1000));
  return Math.ceil((days + start.getDay() + 1) / 7);
};
