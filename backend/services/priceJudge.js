/**
 * priceJudge.js
 *
 * Post-processes Gemini verdict data using monthly AutoTrader scrape data.
 * Two checks:
 *   1. Price sanity — if Gemini's targetPrice deviates >30% from the scraped
 *      median (with >= 10 listings), override with the scraped median.
 *   2. EV filter — strip sentences mentioning ICE-specific maintenance terms
 *      (oil changes, spark plugs, timing belts, etc.) from EV reports.
 *
 * Zero latency — all lookups are in-memory after startup.
 */

import { readFileSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { lookupWLTP } from './wltpLookup.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BENCHMARK_DIR = join(__dirname, '../benchmark');
const MIN_PRICE_COUNT = 10;
const DEVIATION_THRESHOLD = 0.30; // 30% off → override

// Terms that should never appear in EV servicing/running cost text
const EV_ICE_TERMS = [
  'oil change', 'engine oil', 'oil filter', 'spark plug', 'timing belt',
  'cambelt', 'timing chain', 'fuel filter', 'exhaust system',
  'catalytic converter', 'air filter', 'fuel injector',
];

let _priceMap = null; // Map<anchorKey, entry> — loaded once at startup

function loadLatestScrape() {
  try {
    const files = readdirSync(BENCHMARK_DIR)
      .filter(f => /^autotrader-prices-[\d-]+\.json$/.test(f))
      .sort()
      .reverse();

    if (!files.length) {
      console.warn('[PriceJudge] No scrape files found in', BENCHMARK_DIR);
      return;
    }

    const raw = JSON.parse(readFileSync(join(BENCHMARK_DIR, files[0]), 'utf8'));
    _priceMap = new Map();

    for (const entry of raw.results ?? []) {
      if (entry.scrapedMedian && (entry.priceCount ?? 0) >= MIN_PRICE_COUNT) {
        _priceMap.set(entry.anchorKey, entry);
      }
    }

    console.log(`✅ [PriceJudge] Loaded ${_priceMap.size} price benchmarks from ${files[0]}`);
  } catch (err) {
    console.warn(`⚠️  [PriceJudge] Could not load scrape data: ${err.message}`);
  }
}

/**
 * Find the best-matching scrape entry for a given car name.
 * Tries progressively shorter prefix matches (e.g. "toyota yaris" before "toyota").
 */
function findEntry(carName) {
  if (!_priceMap) return null;
  const norm = carName.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

  let best = null;
  let bestLen = 0;

  for (const [key, entry] of _priceMap) {
    if (norm.includes(key) || norm.startsWith(key.split(' ').slice(0, 2).join(' '))) {
      if (key.length > bestLen) {
        bestLen = key.length;
        best = entry;
      }
    }
  }
  return best;
}

/**
 * Strip sentences containing ICE-specific maintenance terms from a text string.
 */
function evFilter(text) {
  if (!text) return text;
  let result = text;
  for (const term of EV_ICE_TERMS) {
    // Remove any sentence (ending in . ! ?) that contains the term
    result = result.replace(
      new RegExp(`[^.!?]*\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b[^.!?]*[.!?]\\s*`, 'gi'),
      ''
    );
  }
  return result.trim();
}

/**
 * Judge and fix a Gemini verdict in-place.
 *
 * @param {string} carName  - e.g. "Toyota Yaris 2021"
 * @param {object} verdict  - VerdictData from Gemini
 * @param {string} fuelType - e.g. "Petrol", "Electric", "Hybrid"
 * @returns {{ verdict, issues: Array, adjusted: boolean }}
 */
export function judgeVerdict(carName, verdict, fuelType) {
  if (!verdict) return { verdict, issues: [], adjusted: false };

  const issues = [];
  let adjusted = false;

  // ── 1. Price sanity check ─────────────────────────────────────────────────
  const entry = findEntry(carName);
  const targetPrice = verdict.recommendation?.targetPrice;

  if (entry && typeof targetPrice === 'number' && targetPrice > 0) {
    const deviation = Math.abs(targetPrice - entry.scrapedMedian) / entry.scrapedMedian;

    if (deviation > DEVIATION_THRESHOLD) {
      issues.push({
        type: 'price_deviation',
        gemini: targetPrice,
        scraped: entry.scrapedMedian,
        deviationPct: Math.round(deviation * 100),
        anchorKey: entry.anchorKey,
        priceCount: entry.priceCount,
      });
      verdict.recommendation.targetPrice = entry.scrapedMedian;
      adjusted = true;
      console.warn(
        `[PriceJudge] ${carName}: Gemini £${targetPrice} vs AT £${entry.scrapedMedian} ` +
        `(${Math.round(deviation * 100)}% off, n=${entry.priceCount}) → overriding`
      );
    }
  }

  // ── 2. MPG sanity check ───────────────────────────────────────────────────
  const wltp = lookupWLTP(carName);
  const mpgStr = verdict.keyStats?.mpg;

  if (wltp?.wltpMPG && wltp.wltpMPG > 0 && mpgStr) {
    const nums = (mpgStr.match(/\d+(\.\d+)?/g) || []).map(Number).filter(n => n > 5);
    const midpoint = nums.length >= 2 ? (nums[0] + nums[nums.length - 1]) / 2 : nums[0] ?? null;

    if (midpoint) {
      // Real-world is typically 78–88% of WLTP. Accept anything in [WLTP*0.50, WLTP*1.10].
      const lo = wltp.wltpMPG * 0.50;
      const hi = wltp.wltpMPG * 1.10;

      if (midpoint < lo || midpoint > hi) {
        // Substitute a sensible real-world range: 80–88% of WLTP
        const rwLo = Math.round(wltp.wltpMPG * 0.80);
        const rwHi = Math.round(wltp.wltpMPG * 0.88);
        const corrected = `${rwLo}–${rwHi} mpg`;

        issues.push({
          type: 'mpg_deviation',
          gemini: mpgStr,
          wltp: wltp.wltpMPG,
          midpoint,
          corrected,
        });
        verdict.keyStats.mpg = corrected;
        adjusted = true;
        console.warn(
          `[PriceJudge] ${carName}: MPG "${mpgStr}" (mid=${midpoint.toFixed(1)}) vs WLTP ${wltp.wltpMPG} → overriding to "${corrected}"`
        );
      }
    }
  }

  // ── 3. EV filter ──────────────────────────────────────────────────────────
  const ft = (fuelType || verdict.keyStats?.fuelType || '').toLowerCase();
  const isFullEV = ft.includes('electric') && !ft.includes('hybrid');

  if (isFullEV && verdict.recommendation) {
    const before = verdict.recommendation.runningCosts;
    const filtered = evFilter(before);
    if (filtered !== before) {
      issues.push({ type: 'ev_ice_content', field: 'runningCosts' });
      verdict.recommendation.runningCosts = filtered;
      adjusted = true;
      console.warn(`[PriceJudge] ${carName}: stripped ICE maintenance terms from runningCosts`);
    }
  }

  return { verdict, issues, adjusted };
}

/**
 * Reload price data from the latest scrape file.
 * Call this after a fresh scrapeAllPrices.mjs run so the server
 * picks up the new data without restarting.
 */
export function reloadPriceData() {
  _priceMap = null;
  loadLatestScrape();
}

// Initialise on module load
loadLatestScrape();
