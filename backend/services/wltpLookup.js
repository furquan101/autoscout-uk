/**
 * WLTP Lookup Service
 * Looks up real EEA certified WLTP fuel consumption and CO2 figures
 * for the top UK car models, with fuzzy model name matching.
 */

import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

let wltpModels = {};
let modelCount = 0;

/**
 * Normalize a string for matching:
 * lowercase, replace non-alphanumeric with spaces, collapse spaces
 */
function normalizeName(name) {
  return (name || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Return the first N words of a normalized string
 */
function firstWords(name, n) {
  return name.split(' ').slice(0, n).join(' ');
}

/**
 * Score how well a variant matches the given engine/fuel hints.
 * Higher score = better match.
 */
function scoreVariantMatch(variant, engineHint, fuelTypeHint) {
  let score = 0;

  const hintTokens = normalizeName(`${engineHint || ''} ${fuelTypeHint || ''}`)
    .split(' ')
    .filter(Boolean);
  const variantEngine = normalizeName(variant.engine || '');
  const variantFuel = normalizeName(variant.fuelType || '');

  for (const token of hintTokens) {
    if (variantEngine.includes(token) || variantFuel.includes(token)) {
      score += 1;
    }
  }

  // Strong bonus for exact fuel type match
  if (fuelTypeHint && variant.fuelType) {
    if (normalizeName(variant.fuelType) === normalizeName(fuelTypeHint)) {
      score += 3;
    }
  }

  return score;
}

/**
 * Build a result object from model data, selecting the best variant
 * if engine/fuel hints are provided.
 */
function buildResult(modelData, engineHint, fuelTypeHint) {
  const variants = modelData.variants || [];

  // No variant hint or no variants — return model defaults
  if (variants.length === 0 || (!engineHint && !fuelTypeHint)) {
    return {
      wltpMPG: modelData.defaultWltpMPG,
      co2Gkm: modelData.defaultCo2Gkm,
      fuelType: modelData.defaultFuelType || 'petrol',
      source: 'EEA_WLTP'
    };
  }

  // Score each variant and pick the best
  let bestVariant = null;
  let bestScore = 0;

  for (const variant of variants) {
    const score = scoreVariantMatch(variant, engineHint, fuelTypeHint);
    if (score > bestScore) {
      bestScore = score;
      bestVariant = variant;
    }
  }

  if (bestVariant && bestScore > 0) {
    return {
      wltpMPG: bestVariant.wltpMPG,
      co2Gkm: bestVariant.co2Gkm,
      fuelType: bestVariant.fuelType || modelData.defaultFuelType || 'petrol',
      source: 'EEA_WLTP'
    };
  }

  // No good variant match — fall back to model defaults
  return {
    wltpMPG: modelData.defaultWltpMPG,
    co2Gkm: modelData.defaultCo2Gkm,
    fuelType: modelData.defaultFuelType || 'petrol',
    source: 'EEA_WLTP'
  };
}

// Load and normalize WLTP data at module init
try {
  const dataPath = join(__dirname, '..', 'data', 'wltpData.json');
  const raw = JSON.parse(readFileSync(dataPath, 'utf8'));
  const rawModels = raw.models || {};

  // Normalize all keys at load time so runtime lookups are fast
  for (const [key, value] of Object.entries(rawModels)) {
    wltpModels[normalizeName(key)] = value;
  }

  modelCount = Object.keys(wltpModels).length;
  console.log(`✅ WLTP data loaded: ${modelCount} models (source: ${raw.metadata?.source || 'EEA'})`);
} catch (error) {
  console.warn('⚠️  Could not load WLTP data:', error.message);
}

/**
 * Look up WLTP certified fuel consumption and CO2 for a car.
 *
 * Matching strategy (in order):
 * 1. Exact normalized key match
 * 2. Progressively shorter prefixes (4 → 3 → 2 words)
 * 3. Check if any stored key is a prefix of the normalized car name
 *
 * @param {string} carName     - Full car name, e.g. "Toyota Yaris 1.5 Hybrid"
 * @param {string} engineHint  - Engine type hint, e.g. "1.5 hybrid"
 * @param {string} fuelTypeHint - Fuel type hint, e.g. "petrol" | "diesel" | "hybrid"
 * @returns {{ wltpMPG: number, co2Gkm: number, fuelType: string, source: 'EEA_WLTP' } | null}
 */
export function lookupWLTP(carName, engineHint, fuelTypeHint) {
  if (!carName || Object.keys(wltpModels).length === 0) return null;

  const normalized = normalizeName(carName);

  // Strategy 1: Exact key match
  if (wltpModels[normalized]) {
    return buildResult(wltpModels[normalized], engineHint, fuelTypeHint);
  }

  // Strategy 2: Try first N words (4 → 3 → 2)
  for (let n = 4; n >= 2; n--) {
    const prefix = firstWords(normalized, n);
    if (prefix && wltpModels[prefix]) {
      return buildResult(wltpModels[prefix], engineHint, fuelTypeHint);
    }
  }

  // Strategy 3: Check if any stored key is a leading prefix of the car name
  for (const [key, data] of Object.entries(wltpModels)) {
    // Key must be at least 7 chars to avoid spurious matches like "bmw"
    if (key.length >= 7 && normalized.startsWith(key + ' ')) {
      return buildResult(data, engineHint, fuelTypeHint);
    }
  }

  return null;
}

/**
 * Return the number of models loaded from wltpData.json
 */
export function getWLTPModelCount() {
  return modelCount;
}
