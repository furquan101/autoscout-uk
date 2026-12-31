/**
 * Budget viability checker for car+tier combinations.
 *
 * Determines whether any version of a car can realistically be found
 * for a given budget in the UK used market, using price anchor data.
 */

import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Parse typicalUsedPrice2026 values from a TypeScript file using regex.
 * Returns a Map<normalizedCarName, price>.
 */
const parsePriceAnchors = (filePath) => {
  const prices = new Map();
  try {
    const content = readFileSync(filePath, 'utf-8');
    // Match entries like: 'ford fiesta': { typicalUsedPrice2026: 10000, ...
    const entryPattern = /['"]([^'"]+)['"]\s*:\s*\{[^}]*typicalUsedPrice2026\s*:\s*(\d+)/g;
    let match;
    while ((match = entryPattern.exec(content)) !== null) {
      prices.set(match[1].toLowerCase().trim(), parseInt(match[2], 10));
    }
  } catch {
    // File not readable — return empty map, viability will default to always-viable
  }
  return prices;
};

/**
 * Detect if a car name entry is a newly-launched model (< 2 years on UK market).
 * Checks evData.ts notes for explicit launch/availability language paired with
 * 2024 or 2025 — e.g. "new to UK (2024)", "launched 2024", "Very limited used supply".
 * Avoids false positives from incidental year references like "slow for 2024"
 * or warranty policy phrases like "sold from 2024".
 */
const parseNewModels = (filePath) => {
  const newModels = new Set();
  try {
    const content = readFileSync(filePath, 'utf-8');
    // Only match notes where 2024/2025 is paired with explicit launch/availability language.
    // Patterns captured:
    //   "Very new to UK (2024)"  "new to UK (late 2024)"  "Very new to UK market (2024)"
    //   "New to UK from 2024"    "launched 2024"           "Launched 2024"
    //   "launched UK 2024"       "limited used supply"     "Born-electric ... (2024)"
    // Excluded:
    //   "slow for 2024"          "sold from 2024"  (no launch-indicator word nearby)
    const launchNotePattern = /['"]([^'"]+)['"]\s*:\s*\{[^}]*notes\s*:\s*['"](?:[^'"]*(?:new to UK|new to uk|launched\s+(?:UK\s+)?202[45]|launch(?:ed)?\s+202[45]|202[45]\)\.?\s*(?:Very\s+)?[Ll]imited\s+used\s+supply|[Ll]imited\s+used\s+supply[^'"]*202[45]|[Vv]ery\s+new\s+to\s+UK\s+(?:market\s+)?\((?:late\s+)?202[45]\)|[Nn]ew\s+to\s+UK\s+from\s+202[45]|[Bb]orn-electric\s+[^(]*\(202[45]\))[^'"]*)['"]/gi;
    let match;
    while ((match = launchNotePattern.exec(content)) !== null) {
      newModels.add(match[1].toLowerCase().trim());
    }
  } catch {}
  return newModels;
};

// Load price data once at module init
const DATA_DIR = join(__dirname, '..', '..', 'data');
const iceAnchors = parsePriceAnchors(join(DATA_DIR, 'priceAnchors.ts'));
const evAnchors = parsePriceAnchors(join(DATA_DIR, 'evData.ts'));
const newModels = parseNewModels(join(DATA_DIR, 'evData.ts'));

// Merge both maps (EV prices take precedence for EV models)
const allAnchors = new Map([...iceAnchors, ...evAnchors]);

/**
 * Calculate the realistic floor price for a car — the absolute minimum
 * a used example can realistically sell for in the UK market.
 */
export const getEstimatedFloorPrice = (carName) => {
  const key = carName.toLowerCase().trim();
  const typicalPrice = allAnchors.get(key);

  if (!typicalPrice) return null; // Unknown car — no floor data

  const isEV = evAnchors.has(key);
  const isNewModel = newModels.has(key);

  if (isNewModel) {
    // Barely 1-2 years on used market — almost no depreciation yet
    return Math.round(typicalPrice * 0.70);
  }
  if (isEV) {
    // Battery value floor — EVs rarely fall below 40% of typical used price
    return Math.round(typicalPrice * 0.40);
  }
  // ICE/Hybrid — floor scales with price tier
  if (typicalPrice < 15000) return Math.round(typicalPrice * 0.12);
  if (typicalPrice < 30000) return Math.round(typicalPrice * 0.15);
  return Math.round(typicalPrice * 0.22);
};

/**
 * Check whether a car can realistically be found within a given budget.
 *
 * @param {string} carName
 * @param {number} tierMin  - Budget minimum (inclusive)
 * @param {number} tierMax  - Budget maximum (inclusive)
 * @returns {{ viable: boolean, estimatedMinPrice: number|null }}
 */
export const checkViability = (carName, tierMin, tierMax) => {
  const floor = getEstimatedFloorPrice(carName);

  if (floor === null) {
    // No price data — always assume viable so Gemini can handle it
    return { viable: true, estimatedMinPrice: null };
  }

  if (tierMax < floor) {
    return { viable: false, estimatedMinPrice: floor };
  }

  return { viable: true, estimatedMinPrice: floor };
};
