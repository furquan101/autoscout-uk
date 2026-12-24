/**
 * On-demand car report generator. Used by the /api/car-report/:carName/generate
 * endpoint when a visitor lands on a car we don't have a pre-generated report
 * for.
 *
 * Spawns scripts/generateOne.ts via tsx, which calls the same
 * fetchCarReportCombined() pipeline used by the frontend (and by the bulk
 * pregeneration). This way on-demand reports get the same prompt quality
 * (price anchors, EV blocks, fault data, etc.) as static-cache reports — no
 * duplicate prompt logic on the backend to maintain.
 */

import { spawn } from 'child_process';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { Redis } from '@upstash/redis';
import { hasCache, setCache, getCache } from '../utils/cache.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, '..', '..');

const redis = process.env.UPSTASH_REDIS_REST_URL
  ? new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL,
      token: process.env.UPSTASH_REDIS_REST_TOKEN,
    })
  : null;

const DEFAULT_DAILY_CAP = parseInt(process.env.GEN_DAILY_CAP || '50', 10);

const todayKey = () => {
  const d = new Date();
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `gen:daily:${y}${m}${day}`;
};

/**
 * Increment today's generate counter and check against the daily cap.
 * Returns { ok, count, cap }. When Redis is unavailable, permissive (ok: true).
 *
 * The counter expires after 26h so the day key naturally rolls over without a
 * cron sweep. Slight overlap is fine — it just means the first call after
 * midnight UTC runs against yesterday's tail, not a real budget hazard.
 */
export const checkAndIncrementDailyBudget = async (cap = DEFAULT_DAILY_CAP) => {
  if (!redis) return { ok: true, count: 0, cap };
  const key = todayKey();
  const count = await redis.incr(key);
  if (count === 1) {
    try { await redis.expire(key, 60 * 60 * 26); } catch {}
  }
  if (count > cap) return { ok: false, count, cap };
  return { ok: true, count, cap };
};

/**
 * Acquire a 60-second lock (SETNX) so concurrent visitors landing on the
 * same uncached car don't all fire the LLM. Returns true if we got the lock.
 */
export const acquireGenerateLock = async (slug, ttlSeconds = 60) => {
  if (!redis) return true;
  const key = `gen:lock:${slug}`;
  const result = await redis.set(key, '1', { nx: true, ex: ttlSeconds });
  return result === 'OK';
};

export const releaseGenerateLock = async (slug) => {
  if (!redis) return;
  try { await redis.del(`gen:lock:${slug}`); } catch {}
};

/**
 * Spawn `tsx scripts/generateOne.ts <carName>` and capture the JSON it
 * writes to stdout. The script runs the same fetchCarReportCombined()
 * pipeline as the frontend / pregeneration, so the on-demand report has
 * the same quality as a pre-generated one.
 *
 * Returns parsed `{ verdict, details }` on success. Throws on subprocess
 * failure with stderr included in the error message.
 */
const runGenerateScript = (carName) =>
  new Promise((resolve, reject) => {
    const child = spawn('npx', ['tsx', 'scripts/generateOne.ts', carName], {
      cwd: REPO_ROOT,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });

    // Hard 60s ceiling: typical LLM call is 10-20s, plus ~2s tsx spawn.
    // Anything beyond 60s is a stuck call we should fail fast on.
    const killTimer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch {}
      reject(new Error('generateOne.ts timed out after 60s'));
    }, 60_000);

    child.on('error', (err) => {
      clearTimeout(killTimer);
      reject(err);
    });

    child.on('close', (code) => {
      clearTimeout(killTimer);
      if (code !== 0) {
        const tail = stderr.trim().split('\n').slice(-5).join('\n');
        return reject(new Error(`generateOne.ts exited ${code}: ${tail}`));
      }
      try {
        resolve(JSON.parse(stdout));
      } catch (e) {
        reject(new Error(`generateOne.ts produced invalid JSON: ${e.message}`));
      }
    });
  });

/**
 * Generate a car report and persist it to the backend cache. Returns
 * `{ verdict, details }`.
 *
 * @param {string} carName - canonical car name to generate a report for
 * @param {object} [opts]
 * @param {string} [opts.variantHint] - reserved for future use; the script
 *   path uses fetchCarReportCombined which derives variant context from the
 *   carName itself.
 */
export const generateCarReport = async (carName /* , opts = {} */) => {
  const normalizedKey = carName.toLowerCase().trim();
  const cacheKey = `car_report_${normalizedKey}`;

  // Re-check cache — someone may have written between lock acquire and now.
  if (hasCache(cacheKey)) {
    return getCache(cacheKey);
  }

  const reportData = await runGenerateScript(carName);
  if (!reportData?.verdict || !reportData?.details) {
    throw new Error('generateOne.ts returned malformed payload');
  }

  setCache(cacheKey, reportData);
  return reportData;
};

/**
 * Async generator that streams NDJSON chunks from `scripts/generateOne.ts`.
 *
 * Each yielded value is a parsed `{type, data}` object emitted by the script.
 * Cache-hit short-circuits immediately with a single `{type:'final', ...}` chunk.
 *
 * @param {string} carName
 * @yields {{ type: string, data: any, source?: string }}
 */
export async function* generateCarReportStream(carName) {
  const cacheKey = `car_report_${carName.toLowerCase().trim()}`;

  // 1. Cache hit — yield one final chunk and return immediately.
  if (hasCache(cacheKey)) {
    yield { type: 'final', data: getCache(cacheKey), source: 'cache-hit' };
    return;
  }

  // 2. Spawn generateOne.ts with STREAM_OUTPUT=1.
  const child = spawn(
    'npx',
    ['tsx', 'scripts/generateOne.ts', carName],
    {
      cwd: REPO_ROOT,
      env: { ...process.env, STREAM_OUTPUT: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );

  // Push-pull bridge: data events push into a queue; the generator pulls via a
  // promise that resolves whenever new items arrive or the process exits.
  const queue = [];
  let resolveNext;
  let done = false;
  let exitCode = null;
  let exitError = null;
  let lastFinalData = null;
  let stderrBuf = '';
  let stdoutBuf = '';

  child.stderr.on('data', (chunk) => { stderrBuf += chunk; });

  child.stdout.on('data', (chunk) => {
    stdoutBuf += chunk.toString();
    const lines = stdoutBuf.split('\n');
    // Keep trailing partial line in the buffer.
    stdoutBuf = lines.pop();
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && parsed.type === 'final') {
          lastFinalData = parsed.data;
        }
        queue.push(parsed);
      } catch {
        // Non-JSON warning from a sub-library — silently skip.
      }
    }
    resolveNext?.();
  });

  child.on('exit', (code) => {
    exitCode = code;
    done = true;
    if (code !== 0 && lastFinalData === null) {
      const tail = stderrBuf.slice(-500);
      exitError = new Error(`generateOne.ts exited ${code}: ${tail}`);
    }
    resolveNext?.();
  });

  // 3. Hard 60-second timeout.
  let timedOut = false;
  const killTimer = setTimeout(() => {
    timedOut = true;
    try { child.kill('SIGKILL'); } catch {}
    done = true;
    resolveNext?.();
  }, 60_000);

  try {
    // 4. Drain the queue, waiting for new data when it's empty.
    while (true) {
      while (queue.length) yield queue.shift();
      if (done) break;
      await new Promise((r) => { resolveNext = r; });
    }
    // Flush anything pushed during the final data event.
    while (queue.length) yield queue.shift();
  } finally {
    try { child.kill('SIGKILL'); } catch {}
    clearTimeout(killTimer);
  }

  if (timedOut) {
    throw new Error('generateOne.ts timed out after 60s');
  }

  if (exitError) {
    throw exitError;
  }

  // 5. Persist to cache if the subprocess succeeded and emitted a final chunk.
  if (exitCode === 0 && lastFinalData !== null) {
    setCache(cacheKey, lastFinalData);
  }
}
