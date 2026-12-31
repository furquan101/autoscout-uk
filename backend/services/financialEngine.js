/**
 * Financial & Depreciation Engine (S_d)
 * Implements depreciation curves, residual value forecasting, and EV volatility
 * Based on UK Vehicle Valuation Framework report
 */

import { zScoreNormalize } from '../utils/normalization.js';
import { ai, getLLMModel } from '../utils/geminiClient.js';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readFileSync, appendFileSync, mkdirSync, existsSync } from 'fs';
import { getMSRPPerGen, getPriceAnchorPerGen } from './perGenerationData.js';
import { deriveEngineFromDvsa } from '../utils/engineDerivation.js';

// Load environment variables
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: join(__dirname, '..', '.env') });
dotenv.config({ path: join(__dirname, '..', '..', '.env') });


/**
 * Check if car is an EV (Battery Electric Vehicle)
 *
 * @param {string} carName - Car name
 * @param {string} fuelType - Fuel type
 * @returns {boolean}
 */
const isEV = (carName, fuelType) => {
  const nameLower = (carName || '').toLowerCase();
  const fuelLower = (fuelType || '').toLowerCase();

  // Check fuel type first (most reliable)
  if (fuelLower === 'electric' || fuelLower === 'ev' || fuelLower === 'battery electric') {
    return true;
  }

  // Known EV brands/models
  if (nameLower.includes('tesla')) return true;
  if (nameLower.includes('zoe')) return true;
  if (nameLower.includes('leaf')) return true;
  if (nameLower.includes('ioniq 5') || nameLower.includes('ioniq 6')) return true;
  if (nameLower.includes('e-tron')) return true;
  if (nameLower.includes('id.3') || nameLower.includes('id.4') || nameLower.includes('id.5')) return true;
  if (nameLower.includes('polestar')) return true;
  if (nameLower.includes('mach-e')) return true;

  // Be careful with "EV" substring - avoid false positives like "Evoque", "Chevrolet", etc.
  if (nameLower.includes(' ev ') || nameLower.endsWith(' ev') || nameLower.startsWith('ev ')) return true;

  // Specific EV models
  if (nameLower.includes('mg zs ev') || nameLower.includes('mg4')) return true;
  if (nameLower.includes('mg marvel r')) return true;
  if (nameLower.includes('kona electric') || nameLower.includes('e-niro')) return true;

  // BYD (all models are electric or PHEV)
  if (nameLower.includes('byd')) return true;

  // Omoda E5 (electric variant)
  if (nameLower.includes('omoda e5')) return true;

  // Kia EV3
  if (nameLower.includes('kia ev3') || nameLower.includes('ev3')) return true;

  // Renault 5 E-Tech and Twingo E-Tech (2025)
  if (nameLower.includes('5 e-tech') || nameLower.includes('twingo e-tech')) return true;

  // Ford Explorer EV (2024-2025)
  if (nameLower.includes('ford explorer')) return true;

  // Leapmotor (all electric)
  if (nameLower.includes('leapmotor')) return true;

  // Xpeng (all electric)
  if (nameLower.includes('xpeng')) return true;

  // Deepal (all electric)
  if (nameLower.includes('deepal')) return true;

  // BMW i5 (2024-2025)
  if (nameLower.includes('bmw i5')) return true;

  // VW ID.7 (2024-2025)
  if (nameLower.includes('id.7') || nameLower.includes('id7')) return true;

  // Hyundai IONIQ 9 (2025)
  if (nameLower.includes('ioniq 9')) return true;

  // Polestar 5 (2025)
  if (nameLower.includes('polestar 5')) return true;

  return false;
};

/**
 * Load known faults from JSON database
 * Cached in memory after first load
 */
let knownFaultsCache = null;
const loadKnownFaultsData = () => {
  if (knownFaultsCache) return knownFaultsCache;

  try {
    const faultsPath = join(__dirname, '..', 'data', 'knownFaults.json');
    const data = JSON.parse(readFileSync(faultsPath, 'utf8'));
    knownFaultsCache = data.faults || [];
    console.log(`✅ Loaded ${knownFaultsCache.length} known faults from database`);
    return knownFaultsCache;
  } catch (error) {
    console.error('❌ Could not load known faults:', error.message);
    return [];
  }
};

const engineParts = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/bluehdi/g, 'hdi')
    .replace(/[^a-z0-9.]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

const compactEngine = (value) =>
  engineParts(value).join('').replace(/\./g, '');

const engineMatchesFault = (engine, faultEngine) => {
  if (!faultEngine) return true;
  if (!engine) return false;

  const faultText = String(faultEngine);
  if (faultText.includes('/')) {
    return faultText
      .split('/')
      .map((part) => part.trim())
      .filter(Boolean)
      .some((part) => engineMatchesFault(engine, part));
  }

  const engineCompact = compactEngine(engine);
  const faultCompact = compactEngine(faultEngine);
  if (engineCompact && faultCompact && engineCompact.includes(faultCompact)) return true;

  const engineTokenSet = new Set(engineParts(engine));
  const faultTokens = engineParts(faultEngine);
  return faultTokens.length > 0 && faultTokens.every((token) => engineTokenSet.has(token));
};

/**
 * Load cumulative AutoTrader price history written by scripts/updatePriceAnchors.mjs.
 * This is the most direct scraped pricing source available to the VSS ranking path.
 */
let priceHistoryCache = null;
const loadPriceHistoryData = () => {
  if (priceHistoryCache) return priceHistoryCache;

  try {
    const historyPath = join(__dirname, '..', '..', 'data', 'priceHistory.json');
    const data = JSON.parse(readFileSync(historyPath, 'utf8'));
    priceHistoryCache = data.readings || {};
    console.log(`✅ Loaded scraped price history for ${Object.keys(priceHistoryCache).length} models`);
    return priceHistoryCache;
  } catch (error) {
    console.warn('⚠️  Could not load scraped price history:', error.message);
    console.warn('   No car can be recommended without it. Run backend/benchmark/scrapeAllPrices.mjs, then scripts/updatePriceAnchors.mjs.');
    priceHistoryCache = {};
    return priceHistoryCache;
  }
};

const normalisePriceKey = (name) => (name || '')
  .toLowerCase()
  .replace(/\([^)]*\)/g, ' ')
  .replace(/[-–—]/g, ' ')
  .replace(/[^a-z0-9. ]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const priceHistoryKeysFor = (carName) => {
  const raw = (carName || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = normalisePriceKey(carName);
  const keys = [raw, base];
  for (const key of [raw, base]) {
    if (key.startsWith('volkswagen ')) keys.push(key.replace(/^volkswagen /, 'vw '));
    if (key.startsWith('vw ')) keys.push(key.replace(/^vw /, 'volkswagen '));
    if (key.startsWith('mercedes ')) keys.push(key.replace(/^mercedes /, 'mercedes-benz '));
    if (key.startsWith('mercedes benz ')) keys.push(key.replace(/^mercedes benz /, 'mercedes-benz '));
  }
  return [...new Set(keys)];
};

const priceReadingMatchesGeneration = (reading, generation) => {
  if (!generation || !reading?.yearFrom || !reading?.yearTo) return true;

  const yearFrom = parseInt(reading.yearFrom, 10);
  const yearTo = parseInt(reading.yearTo, 10);
  if (!Number.isFinite(yearFrom) || !Number.isFinite(yearTo)) return true;

  // Use the scrape window midpoint to avoid attaching a 2022-24 scrape to an
  // older generation that merely overlaps at a boundary year.
  const midpoint = Math.floor((yearFrom + yearTo) / 2);
  const genEnd = generation.endYear ?? new Date().getFullYear();
  return midpoint >= generation.startYear && midpoint <= genEnd;
};

const getLatestScrapedPriceReading = (carName, generation = null) => {
  const history = loadPriceHistoryData();

  for (const key of priceHistoryKeysFor(carName)) {
    const readings = history[key];
    if (!Array.isArray(readings) || readings.length === 0) continue;

    const usable = readings
      .filter(r => r?.median > 0 && (r.count == null || r.count >= 5))
      .filter(r => priceReadingMatchesGeneration(r, generation))
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

    if (usable.length > 0) {
      return { key, ...usable[0] };
    }
  }

  return null;
};

/**
 * Calculate additional depreciation due to critical known faults
 * Uses expanded known faults database with depreciationImpact field
 *
 * @param {string} carName - Full car name (e.g., "Ford Fiesta")
 * @param {string} make - Manufacturer (e.g., "Ford")
 * @param {string} engine - Engine code/type (e.g., "1.0 EcoBoost")
 * @param {number|string} year - Model year
 * @param {number} baseDepreciationPct - Base depreciation before adjustments
 * @returns {number} Additional depreciation percentage (0-20)
 */
const calculateFaultDepreciationImpact = (carName, make, engine, year, baseDepreciationPct, fuelType = '') => {
  const knownFaults = loadKnownFaultsData();
  if (!knownFaults || knownFaults.length === 0) return 0;

  // Normalize inputs
  const carNameLower = (carName || '').toLowerCase();
  const makeLower = (make || '').toLowerCase();
  const engineLower = (engine || '').toLowerCase();
  const yearStr = year ? year.toString() : '';
  const fuelLower = (fuelType || '').toLowerCase();
  const isElectricCar = isEV(carName, fuelLower);

  // Find matching faults
  const matchingFaults = knownFaults.filter(fault => {
    // Make must match
    if (!fault.make || fault.make.toLowerCase() !== makeLower) return false;

    // Check if model matches (either "model" field or "affectedModels" array)
    let modelMatches = false;

    // Check single model field
    if (fault.model) {
      if (carNameLower.includes(fault.model.toLowerCase())) {
        modelMatches = true;
      }
    }

    // Check affectedModels array
    if (fault.affectedModels && fault.affectedModels.length > 0) {
      const arrayMatch = fault.affectedModels.some(model =>
        carNameLower.includes(model.toLowerCase())
      );
      if (arrayMatch) {
        modelMatches = true;
      }
    }

    // If we have model/affectedModels specified but no match, reject
    if ((fault.model || (fault.affectedModels && fault.affectedModels.length > 0)) && !modelMatches) {
      return false;
    }

    // Check engine if specified in fault database
    if (fault.engine && engineLower) {
      if (!engineMatchesFault(engine, fault.engine)) return false;
    }

    // Check year if specified in fault database
    if (fault.years && fault.years.length > 0 && yearStr) {
      if (!fault.years.includes(yearStr)) return false;
    }

    // Skip powertrain-incompatible faults. This mirrors the reliability engine
    // so BEV variants such as e-Niro do not inherit ICE/hybrid engine penalties.
    if (fault.fuelType === 'ICE' && isElectricCar) return false;
    if (fault.fuelType === 'EV' && !isElectricCar) return false;

    return true;
  });

  if (matchingFaults.length === 0) return 0;

  // Calculate total depreciation impact
  let totalImpact = 0;
  const faultDetails = [];

  matchingFaults.forEach(fault => {
    // Parse depreciationImpact — may be a number OR a string like "+8-15%"
    // Extract the first number from the string; fall back to penalty-derived value
    let impact = 0;
    const rawImpact = fault.depreciationImpact;
    if (typeof rawImpact === 'number' && rawImpact > 0) {
      impact = rawImpact;
    } else if (typeof rawImpact === 'string') {
      const numMatch = rawImpact.match(/\d+/);
      impact = numMatch ? parseInt(numMatch[0], 10) : 0;
    }
    // Fall back to penalty-derived estimate if depreciationImpact is missing/zero
    if (!impact) {
      impact = Math.min(8, Math.abs(fault.penalty || 0) * 0.6);
    }
    totalImpact += impact;

    faultDetails.push({
      issue: fault.issue,
      impact: impact,
      severity: fault.severity,
      cost: fault.estimatedRepairCost
    });
  });

  // Cap total impact at 10% — AutoTrader validation showed 20% was too aggressive
  // and caused double-penalisation (reliability score + financial score both penalise faults)
  const cappedImpact = Math.min(10, totalImpact);

  // Log for transparency
  if (cappedImpact > 0) {
    console.log(`⚠️  ${carName} has ${matchingFaults.length} known fault(s): +${cappedImpact.toFixed(1)}% depreciation`);
    faultDetails.forEach(f => {
      console.log(`   - ${f.issue.substring(0, 60)}... (+${f.impact}%)`);
    });
  }

  return cappedImpact;
};

/**
 * Calculate realistic depreciation based on age and fuel type
 * Used as fallback when Gemini returns unrealistic data.
 *
 * Rates calibrated against AutoTrader UK live market data (Feb 2026 benchmark,
 * 23 cars across 4 tiers). Observed actual ICE depreciation at 5yr = 37–51%
 * with a market mean of ~43%. Previous rates were ~5–7pp too aggressive.
 *
 * NOTE: EV adjustments are added separately by calculateEVDepreciation(),
 * so EV base rates here are intentionally conservative to avoid double-counting.
 */
const calculateRealisticDepreciation = (age, fuelType) => {
  const fuelLower = (fuelType || '').toLowerCase();
  const isElectric = fuelLower === 'electric' || fuelLower === 'ev';

  if (isElectric) {
    // EV base depreciation (conservative — EV-specific adjustments added later)
    if (age <= 1) return 13;  // Base 13% + EV adj ≈ 23–28% total
    if (age <= 2) return 22;  // Base 22% + EV adj ≈ 33–38% total
    if (age <= 3) return 31;  // Base 31% + EV adj ≈ 43–48% total
    if (age <= 4) return 38;  // Base 38% + EV adj ≈ 50–55% total
    if (age <= 5) return 43;  // Base 43% + EV adj ≈ 55–60% total
    if (age <= 7) return 48;  // Base 48% + EV adj ≈ 60–68% total
    return 54;                // Base 54% + EV adj ≈ 68–75% total
  } else {
    // ICE / Hybrid cars — calibrated to Feb 2026 AutoTrader benchmark
    // Mean observed depreciation: 5yr = 43%, 6yr = 50%, 8yr = 58%
    if (age <= 1) return 14;
    if (age <= 2) return 23;
    if (age <= 3) return 30;
    if (age <= 4) return 36;
    if (age <= 5) return 40;
    if (age <= 6) return 46;
    if (age <= 7) return 50;
    if (age <= 9) return 55;
    return 60; // Cap at 60% for 10yr+ ICE cars
  }
};

/**
 * Brand-specific depreciation adjustment based on observed value retention.
 * Calibrated against AutoTrader Feb 2026 benchmark: Toyota/Honda depreciated
 * ~5pp less than market average at the same age; premium/unreliable brands tracked average.
 *
 * @param {string} carName - Full car name
 * @returns {number} Adjustment in percentage points (negative = slower depreciation)
 */
const getBrandDepreciationAdjustment = (carName) => {
  const n = (carName || '').toLowerCase();
  // Strong value retention — consistently above average
  if (n.includes('toyota') || n.includes('lexus'))  return -5;
  if (n.includes('honda') || n.includes('mazda'))   return -4;
  // Slightly above average retention
  if (n.includes('skoda') || n.includes('kia') || n.includes('hyundai')) return -2;
  // Faster than average depreciation (high purchase price, specialist servicing)
  if (n.includes('land rover') || n.includes('range rover') || n.includes('jaguar')) return +3;
  if (n.includes('alfa romeo') || n.includes('jeep')) return +3;
  // All others: no adjustment
  return 0;
};

/**
 * Calculate depreciation percentage
 * Formula: Depreciation_pct = (P_new - P_used) / P_new
 *
 * @param {number} originalPrice - Original MSRP
 * @param {number} currentPrice - Current used price
 * @returns {number} Depreciation percentage (0-100)
 */
const calculateDepreciation = (originalPrice, currentPrice) => {
  if (!originalPrice || originalPrice <= 0) {
    return 0;
  }

  if (!currentPrice || currentPrice <= 0) {
    return 100; // Fully depreciated
  }
  
  const depreciation = ((originalPrice - currentPrice) / originalPrice) * 100;
  return Math.max(0, Math.min(100, depreciation));
};

/**
 * Calculate retained value percentage
 * 
 * @param {number} originalPrice - Original MSRP
 * @param {number} currentPrice - Current used price
 * @returns {number} Retained value percentage (0-100)
 */
const calculateRetainedValue = (originalPrice, currentPrice) => {
  return 100 - calculateDepreciation(originalPrice, currentPrice);
};

const scoreValueDepreciation = (depreciationPct) => {
  if (!Number.isFinite(depreciationPct) || depreciationPct <= 0) {
    return 50;
  }
  if (depreciationPct <= 40) {
    return Math.max(0, Math.min(100, 50 + depreciationPct));
  }
  return Math.max(0, Math.min(100, 90 - (depreciationPct - 40) * (70 / 60)));
};

/**
 * Estimate battery size from car name
 * Used for depreciation adjustment - larger batteries hold value better
 */
const estimateBatterySize = (carNameLower) => {
  // Large batteries (70kWh+) - hold value well
  if (carNameLower.includes('model s') || carNameLower.includes('model x')) return 100;
  if (carNameLower.includes('model 3 long range') || carNameLower.includes('model y long range')) return 82;
  if (carNameLower.includes('ioniq 5') || carNameLower.includes('ioniq 6')) return 77;
  if (carNameLower.includes('ev6') || carNameLower.includes('ev9')) return 77;
  if (carNameLower.includes('id.4') || carNameLower.includes('id.5')) return 77;
  if (carNameLower.includes('enyaq') || carNameLower.includes('q4 e-tron')) return 77;
  if (carNameLower.includes('e-tron') && !carNameLower.includes('q4')) return 95;
  if (carNameLower.includes('polestar 2')) return 78;
  if (carNameLower.includes('polestar 3')) return 111;
  if (carNameLower.includes('polestar 4')) return 100;
  if (carNameLower.includes('mustang mach-e')) return 88;
  // BYD batteries
  if (carNameLower.includes('byd han')) return 85;
  if (carNameLower.includes('byd tang')) return 86;
  if (carNameLower.includes('byd seal u')) return 87;
  if (carNameLower.includes('byd seal')) return 82;
  if (carNameLower.includes('byd atto 3')) return 60;
  if (carNameLower.includes('byd dolphin')) return 60;
  // MG Marvel R
  if (carNameLower.includes('marvel r')) return 70;
  // 2024-2025 new models
  if (carNameLower.includes('ioniq 9')) return 110;
  if (carNameLower.includes('kia ev3')) return 81;
  if (carNameLower.includes('bmw i5')) return 84;
  if (carNameLower.includes('id.7') || carNameLower.includes('id7')) return 86;
  if (carNameLower.includes('polestar 5')) return 100;
  if (carNameLower.includes('5 e-tech') || carNameLower.includes('renault 5')) return 52;
  if (carNameLower.includes('twingo e-tech')) return 26;
  if (carNameLower.includes('ford explorer') && carNameLower.includes('ford')) return 77;
  if (carNameLower.includes('leapmotor c10')) return 69;
  if (carNameLower.includes('leapmotor t03')) return 37;
  if (carNameLower.includes('xpeng g6')) return 87;
  if (carNameLower.includes('deepal s07')) return 80;
  if (carNameLower.includes('byd atto 2')) return 45;

  // Medium batteries (50-70kWh)
  if (carNameLower.includes('model 3') && !carNameLower.includes('long range')) return 60;
  if (carNameLower.includes('leaf') && carNameLower.includes('62')) return 62;
  if (carNameLower.includes('niro ev') || carNameLower.includes('e-niro')) return 64;
  if (carNameLower.includes('kona electric')) return 64;
  if (carNameLower.includes('id.3')) return 58;
  if (carNameLower.includes('zoe') && carNameLower.includes('52')) return 52;
  if (carNameLower.includes('mg zs ev')) return 51;
  if (carNameLower.includes('mg4')) return 64;

  // Small batteries (<50kWh) - depreciate faster
  if (carNameLower.includes('leaf 40')) return 40;
  if (carNameLower.includes('leaf 30')) return 30;
  if (carNameLower.includes('leaf 24')) return 24;
  if (carNameLower.includes('zoe') && !carNameLower.includes('52')) return 41;
  if (carNameLower.includes('e-up') || carNameLower.includes('mii electric')) return 36;
  if (carNameLower.includes('honda e')) return 35;
  if (carNameLower.includes('mini electric') || carNameLower.includes('mini cooper se')) return 32;
  if (carNameLower.includes('i-miev')) return 16;
  if (carNameLower.includes('smart eq')) return 17;

  // Default medium (unknown EV)
  return 55;
};

/**
 * Calculate car age helper
 */
const calculateCarAge = (year) => {
  if (!year) return 3; // Default assumption
  const currentYear = new Date().getFullYear();
  const parsedYear = parseInt(year, 10);
  return Number.isFinite(parsedYear) ? Math.max(0, currentYear - parsedYear) : 3;
};

/**
 * Get default MSRP for 300+ cars when Gemini fails to provide data
 * Based on UK market pricing (2018-2024 model years)
 * Organized by manufacturer and includes multiple trim levels
 */
const getDefaultMSRP = (carName, year) => {
  const nameLower = (carName || '').toLowerCase();
  const carYear = parseInt(year) || 2020;

  // ============================================================================
  // ELECTRIC VEHICLES (EVs)
  // ============================================================================

  // Tesla (all variants)
  if (nameLower.includes('tesla')) {
    if (nameLower.includes('model 3')) {
      if (nameLower.includes('performance')) return 55000;
      if (nameLower.includes('long range')) return 45000;
      return 40000; // Standard Range Plus
    }
    if (nameLower.includes('model y')) {
      if (nameLower.includes('performance')) return 60000;
      if (nameLower.includes('long range')) return 50000;
      return 45000;
    }
    if (nameLower.includes('model s')) {
      if (nameLower.includes('plaid')) return 130000;
      if (nameLower.includes('long range')) return 95000;
      return 75000;
    }
    if (nameLower.includes('model x')) {
      if (nameLower.includes('plaid')) return 140000;
      if (nameLower.includes('long range')) return 105000;
      return 85000;
    }
  }

  // Volkswagen EVs
  if (nameLower.includes('vw') || nameLower.includes('volkswagen')) {
    if (nameLower.includes('id.3') || nameLower.includes('id3')) {
      if (nameLower.includes('pro s')) return 36000;
      if (nameLower.includes('pro')) return 32000;
      return 30000; // Life
    }
    if (nameLower.includes('id.4') || nameLower.includes('id4')) {
      if (nameLower.includes('gtx')) return 52000;
      if (nameLower.includes('pro')) return 38000;
      return 36000;
    }
    if (nameLower.includes('id.5') || nameLower.includes('id5')) {
      if (nameLower.includes('gtx')) return 58000;
      if (nameLower.includes('pro')) return 48000;
      return 45000;
    }
    if (nameLower.includes('id.7') || nameLower.includes('id7')) return 62000;
    if (nameLower.includes('id. buzz') || nameLower.includes('id buzz')) return 55000;
    if (nameLower.includes('e-up') || nameLower.includes('e up')) return 20000;
  }

  // Nissan EVs
  if (nameLower.includes('nissan')) {
    if (nameLower.includes('leaf')) {
      if (nameLower.includes('e+') || nameLower.includes('62')) return 32000;
      if (nameLower.includes('40')) return 26000;
      if (nameLower.includes('30')) return 24000;
      if (nameLower.includes('24')) return 22000;
      return 26000;
    }
    if (nameLower.includes('ariya')) {
      if (nameLower.includes('e-4orce')) return 58000;
      if (nameLower.includes('87')) return 52000;
      return 45000;
    }
  }

  // Renault EVs
  if (nameLower.includes('renault')) {
    if (nameLower.includes('zoe')) {
      if (nameLower.includes('gt line')) return 29000;
      if (nameLower.includes('r135')) return 27000;
      if (nameLower.includes('52')) return 25000;
      return 25000;
    }
    if (nameLower.includes('megane e-tech')) return 36000;
    if (nameLower.includes('scenic e-tech')) return 38000;
    if (nameLower.includes('5 e-tech') || nameLower.includes('renault 5')) return 23000;
    if (nameLower.includes('twingo e-tech') || nameLower.includes('twingo')) return 17000;
    if (nameLower.includes('rafale')) return 45000;
  }

  // Hyundai EVs
  if (nameLower.includes('hyundai')) {
    if (nameLower.includes('ioniq 5')) {
      if (nameLower.includes('n')) return 62000;
      if (nameLower.includes('ultimate')) return 52000;
      if (nameLower.includes('premium')) return 45000;
      return 37000; // Base Advance trim UK new price 2021-2023
    }
    if (nameLower.includes('ioniq 6')) {
      if (nameLower.includes('ultimate')) return 55000;
      return 48000;
    }
    if (nameLower.includes('kona electric') || nameLower.includes('kona ev')) {
      if (nameLower.includes('65')) return 38000;
      if (nameLower.includes('64')) return 35000;
      return 30000;
    }
  }

  // Kia EVs
  if (nameLower.includes('kia')) {
    if (nameLower.includes('ev6')) {
      if (nameLower.includes('gt')) return 62000;
      if (nameLower.includes('gt-line')) return 48000;
      return 42000;
    }
    if (nameLower.includes('ev9')) {
      if (nameLower.includes('gt-line')) return 72000;
      return 65000;
    }
    if (nameLower.includes('ev3')) {
      if (nameLower.includes('81') || nameLower.includes('long range')) return 36000;
      return 33000;
    }
    if (nameLower.includes('e-niro') || nameLower.includes('niro ev')) return 35000;
    if (nameLower.includes('soul ev')) return 33000;
  }

  // BYD EVs
  if (nameLower.includes('byd')) {
    if (nameLower.includes('atto 2')) return 25000;
    if (nameLower.includes('atto 3')) return 37000;
    if (nameLower.includes('dolphin')) return 27000;
    if (nameLower.includes('seal u')) return 42000;
    if (nameLower.includes('seal')) return 45000;
    if (nameLower.includes('han')) return 55000;
    if (nameLower.includes('tang')) return 65000;
    if (nameLower.includes('seagull')) return 20000;
    return 35000; // BYD default
  }

  // Jaecoo
  if (nameLower.includes('jaecoo')) {
    if (nameLower.includes('7') && nameLower.includes('phev')) return 32000;
    if (nameLower.includes('7')) return 27000;
    return 27000; // Jaecoo default
  }

  // Leapmotor
  if (nameLower.includes('leapmotor')) {
    if (nameLower.includes('t03')) return 16000;
    if (nameLower.includes('c10')) return 36000;
    return 25000;
  }

  // Omoda
  if (nameLower.includes('omoda')) {
    if (nameLower.includes('e5')) return 32000;
    if (nameLower.includes('5')) return 25000;
    return 25000; // Omoda default
  }

  // Xpeng
  if (nameLower.includes('xpeng')) {
    if (nameLower.includes('g6')) return 40000;
    return 40000;
  }

  // Chery
  if (nameLower.includes('chery')) {
    if (nameLower.includes('tiggo 8')) return 32000;
    if (nameLower.includes('tiggo 7') && nameLower.includes('phev')) return 30000;
    if (nameLower.includes('tiggo 7')) return 25000;
    return 27000;
  }

  // Deepal
  if (nameLower.includes('deepal')) {
    if (nameLower.includes('s07')) return 38000;
    return 38000;
  }

  // MG EVs
  if (nameLower.includes('mg')) {
    if (nameLower.includes('mg4')) {
      if (nameLower.includes('xpower')) return 36000;
      if (nameLower.includes('trophy')) return 32000;
      return 26000;
    }
    if (nameLower.includes('zs ev') || nameLower.includes('mg zs ev')) {
      if (nameLower.includes('trophy')) return 32000;
      return 28000;
    }
    if (nameLower.includes('mg5 ev')) return 30000;
    if (nameLower.includes('marvel r')) return 35000;
    if (nameLower.includes('mg3')) return 18000;
    if (nameLower.includes('hs') && (nameLower.includes('phev') || nameLower.includes('plug'))) return 32000;
    if (nameLower.includes('hs')) return 28000;
    if (nameLower.includes('cyberster')) return 45000;
  }

  // Polestar
  if (nameLower.includes('polestar')) {
    if (nameLower.includes('polestar 2')) {
      if (nameLower.includes('long range')) return 50000;
      return 45000;
    }
    if (nameLower.includes('polestar 3')) return 75000;
    if (nameLower.includes('polestar 4')) return 62000;
  }

  // Audi EVs
  if (nameLower.includes('audi')) {
    if (nameLower.includes('e-tron gt')) return 100000;
    if (nameLower.includes('e-tron')) {
      if (nameLower.includes('sportback')) return 72000;
      if (nameLower.includes('q4')) return 45000;
      if (nameLower.includes('q8')) return 75000;
      return 65000;
    }
    if (nameLower.includes('q4 e-tron')) return 45000;
  }

  // BMW EVs
  if (nameLower.includes('bmw')) {
    if (nameLower.includes('i4')) {
      if (nameLower.includes('m50')) return 65000;
      return 52000;
    }
    if (nameLower.includes('ix')) {
      if (nameLower.includes('m60')) return 115000;
      if (nameLower.includes('xdrive50')) return 95000;
      return 75000;
    }
    if (nameLower.includes('i3')) return 35000;
    if (nameLower.includes('i5')) return 65000;
    if (nameLower.includes('i7')) return 125000;
  }

  // Mercedes EVs
  if (nameLower.includes('mercedes')) {
    if (nameLower.includes('eqc')) return 65000;
    if (nameLower.includes('eqa')) return 48000;
    if (nameLower.includes('eqb')) return 52000;
    if (nameLower.includes('eqe')) return 72000;
    if (nameLower.includes('eqs')) return 110000;
    if (nameLower.includes('eqv')) return 72000;
  }

  // Skoda EVs
  if (nameLower.includes('skoda') || nameLower.includes('škoda')) {
    if (nameLower.includes('enyaq')) {
      if (nameLower.includes('coupe')) return 45000;
      if (nameLower.includes('sportline')) return 42000;
      return 38000;
    }
  }

  // Mini EV
  if (nameLower.includes('mini')) {
    if (nameLower.includes('electric') || nameLower.includes('cooper se')) return 30000;
  }

  // Honda EV
  if (nameLower.includes('honda e')) return 32000;

  // Smart EV
  if (nameLower.includes('smart')) {
    if (nameLower.includes('#1')) return 38000;
    if (nameLower.includes('eq')) return 22000;
  }

  // Mazda EV
  if (nameLower.includes('mazda mx-30')) return 28000;

  // Citroen EVs
  if (nameLower.includes('citroen') || nameLower.includes('citroën')) {
    if (nameLower.includes('e-c4')) return 32000;
    if (nameLower.includes('ami')) return 8000;
    if (nameLower.includes('e-berlingo')) return 35000;
  }

  // Peugeot EVs
  if (nameLower.includes('peugeot')) {
    if (nameLower.includes('e-208')) return 30000;
    if (nameLower.includes('e-2008')) return 35000;
  }

  // Vauxhall/Opel EVs
  if (nameLower.includes('vauxhall') || nameLower.includes('opel')) {
    if (nameLower.includes('corsa-e') || nameLower.includes('corsa e')) return 28000;
    if (nameLower.includes('mokka-e') || nameLower.includes('mokka e')) return 32000;
    if (nameLower.includes('combo-e')) return 35000;
  }

  // Ford EVs
  if (nameLower.includes('ford')) {
    if (nameLower.includes('mustang mach-e') || nameLower.includes('mach-e')) {
      if (nameLower.includes('gt')) return 70000;
      if (nameLower.includes('extended range')) return 55000;
      return 48000;
    }
    if (nameLower.includes('explorer') && nameLower.includes('electric')) return 42000;
  }

  // Fiat EVs
  if (nameLower.includes('fiat')) {
    if (nameLower.includes('500e') || (nameLower.includes('500') && nameLower.includes('electric'))) return 28000;
  }

  // Genesis EVs
  if (nameLower.includes('genesis')) {
    if (nameLower.includes('gv60')) return 48000;
    if (nameLower.includes('gv70')) return 62000;
  }

  // Volvo EVs
  if (nameLower.includes('volvo')) {
    if (nameLower.includes('ex90')) return 95000;
    if (nameLower.includes('ex30')) return 36000;
    if (nameLower.includes('c40')) return 55000;
    if (nameLower.includes('xc40 recharge')) return 52000;
  }

  // Porsche EVs
  if (nameLower.includes('porsche')) {
    if (nameLower.includes('taycan')) {
      if (nameLower.includes('turbo s')) return 150000;
      if (nameLower.includes('turbo')) return 115000;
      if (nameLower.includes('gts')) return 110000;
      return 80000;
    }
  }

  // Jaguar EV
  if (nameLower.includes('jaguar i-pace')) return 65000;

  // ============================================================================
  // PLUG-IN HYBRIDS (PHEVs)
  // ============================================================================

  if (nameLower.includes('phev') || nameLower.includes('plug-in')) {
    if (nameLower.includes('golf')) return 35000;
    if (nameLower.includes('passat')) return 40000;
    if (nameLower.includes('3 series')) return 42000;
    if (nameLower.includes('5 series')) return 52000;
    if (nameLower.includes('x5')) return 65000;
    if (nameLower.includes('range rover')) return 95000;
    if (nameLower.includes('a3')) return 35000;
    if (nameLower.includes('a6')) return 55000;
    if (nameLower.includes('q5')) return 52000;
  }

  // ============================================================================
  // HYBRIDS (HEVs)
  // ============================================================================

  // Toyota Hybrids
  if (nameLower.includes('toyota')) {
    if (nameLower.includes('yaris')) {
      if (nameLower.includes('gr')) return 32000;
      if (nameLower.includes('hybrid')) return 20000;
      return 18000;
    }
    if (nameLower.includes('corolla')) {
      if (nameLower.includes('gr')) return 36000;
      if (nameLower.includes('touring sports')) return 28000;
      return 26000;
    }
    if (nameLower.includes('camry')) return 32000;
    if (nameLower.includes('rav4')) {
      if (nameLower.includes('plug-in')) return 48000;
      return 35000;
    }
    if (nameLower.includes('highlander')) return 48000;
    if (nameLower.includes('prius')) return 30000;
    if (nameLower.includes('chr') || nameLower.includes('c-hr')) return 28000;
  }

  // Honda Hybrids
  if (nameLower.includes('honda')) {
    if (nameLower.includes('jazz')) return 20000;
    if (nameLower.includes('civic')) {
      if (nameLower.includes('type r')) return 48000;
      return 25000;
    }
    if (nameLower.includes('cr-v')) return 35000;
    if (nameLower.includes('hr-v')) return 28000;
  }

  // Lexus Hybrids
  if (nameLower.includes('lexus')) {
    if (nameLower.includes('ux')) return 32000;
    if (nameLower.includes('nx')) return 42000;
    if (nameLower.includes('rx')) return 58000;
    if (nameLower.includes('es')) return 42000;
    if (nameLower.includes('ls')) return 85000;
  }

  // Hyundai Hybrids
  if (nameLower.includes('hyundai')) {
    if (nameLower.includes('tucson') && nameLower.includes('hybrid')) return 32000;
    if (nameLower.includes('santa fe') && nameLower.includes('hybrid')) return 45000;
  }

  // Kia Hybrids
  if (nameLower.includes('kia')) {
    if (nameLower.includes('sportage') && nameLower.includes('hybrid')) return 32000;
    if (nameLower.includes('sorento') && nameLower.includes('hybrid')) return 42000;
  }

  // ============================================================================
  // PETROL & DIESEL (ICE)
  // ============================================================================

  // Ford
  if (nameLower.includes('ford')) {
    if (nameLower.includes('fiesta')) {
      if (nameLower.includes('st')) return 22000;
      if (nameLower.includes('vignale')) return 19000;
      if (nameLower.includes('titanium')) return 17000;
      return 16000;
    }
    if (nameLower.includes('focus')) {
      if (nameLower.includes('st')) return 32000;
      if (nameLower.includes('titanium')) return 24000;
      return 20000;
    }
    if (nameLower.includes('puma')) return 22000;
    if (nameLower.includes('kuga')) return 28000;
    if (nameLower.includes('mondeo')) return 25000;
    if (nameLower.includes('s-max')) return 35000;
    if (nameLower.includes('galaxy')) return 38000;
    if (nameLower.includes('ranger')) return 35000;
  }

  // Volkswagen
  if (nameLower.includes('vw') || nameLower.includes('volkswagen')) {
    if (nameLower.includes('polo')) {
      if (nameLower.includes('gti')) return 25000;
      return 18000;
    }
    if (nameLower.includes('golf')) {
      if (nameLower.includes('r')) return 42000;
      if (nameLower.includes('gti')) return 35000;
      if (nameLower.includes('gtd')) return 34000;
      return 23000;
    }
    if (nameLower.includes('t-roc')) return 24000;
    if (nameLower.includes('tiguan')) {
      if (nameLower.includes('r')) return 48000;
      return 30000;
    }
    if (nameLower.includes('t-cross')) return 20000;
    if (nameLower.includes('touareg')) return 52000;
    if (nameLower.includes('arteon')) return 38000;
    if (nameLower.includes('passat')) return 32000;
  }

  // Vauxhall
  if (nameLower.includes('vauxhall')) {
    if (nameLower.includes('corsa')) return 17000;
    if (nameLower.includes('astra')) return 22000;
    if (nameLower.includes('mokka')) return 22000;
    if (nameLower.includes('crossland')) return 20000;
    if (nameLower.includes('grandland')) return 28000;
    if (nameLower.includes('insignia')) return 25000;
    if (nameLower.includes('combo')) return 22000;
  }

  // Peugeot
  if (nameLower.includes('peugeot')) {
    if (nameLower.includes('108')) return 12000;
    if (nameLower.includes('208')) {
      if (nameLower.includes('gti')) return 25000;
      return 18000;
    }
    if (nameLower.includes('2008')) return 22000;
    if (nameLower.includes('308')) return 25000;
    if (nameLower.includes('3008')) return 30000;
    if (nameLower.includes('508')) return 32000;
    if (nameLower.includes('5008')) return 35000;
  }

  // Renault
  if (nameLower.includes('renault')) {
    if (nameLower.includes('clio')) return 17000;
    if (nameLower.includes('captur')) return 20000;
    if (nameLower.includes('kadjar')) return 25000;
    if (nameLower.includes('megane')) return 24000;
    if (nameLower.includes('koleos')) return 30000;
  }

  // Nissan
  if (nameLower.includes('nissan')) {
    if (nameLower.includes('micra')) return 15000;
    if (nameLower.includes('juke')) return 20000;
    if (nameLower.includes('qashqai')) return 24000;
    if (nameLower.includes('x-trail')) return 32000;
  }

  // Honda
  if (nameLower.includes('honda')) {
    if (nameLower.includes('civic')) return 25000;
    if (nameLower.includes('accord')) return 32000;
  }

  // Mazda
  if (nameLower.includes('mazda')) {
    if (nameLower.includes('2')) return 16000;
    if (nameLower.includes('3')) return 22000;
    if (nameLower.includes('6')) return 28000;
    if (nameLower.includes('cx-3')) return 20000;
    if (nameLower.includes('cx-5')) return 28000;
    if (nameLower.includes('cx-30')) return 25000;
    if (nameLower.includes('cx-60')) return 42000;
  }

  // Kia
  if (nameLower.includes('kia')) {
    if (nameLower.includes('picanto')) return 13000;
    if (nameLower.includes('rio')) return 16000;
    if (nameLower.includes('ceed')) return 20000;
    if (nameLower.includes('xceed')) return 23000;
    if (nameLower.includes('sportage')) return 24000;
    if (nameLower.includes('sorento')) return 38000;
    if (nameLower.includes('stonic')) return 18000;
  }

  // Hyundai
  if (nameLower.includes('hyundai')) {
    if (nameLower.includes('i10')) return 13000;
    if (nameLower.includes('i20')) return 17000;
    if (nameLower.includes('i30')) {
      if (nameLower.includes('n')) return 32000;
      return 21000;
    }
    if (nameLower.includes('bayon')) return 19000;
    if (nameLower.includes('tucson')) return 28000;
    if (nameLower.includes('santa fe')) return 42000;
  }

  // Seat/Cupra
  if (nameLower.includes('seat')) {
    if (nameLower.includes('ibiza')) return 17000;
    if (nameLower.includes('leon')) return 22000;
    if (nameLower.includes('arona')) return 19000;
    if (nameLower.includes('ateca')) return 25000;
    if (nameLower.includes('tarraco')) return 32000;
  }
  if (nameLower.includes('cupra')) {
    if (nameLower.includes('formentor')) return 32000;
    if (nameLower.includes('leon')) return 35000;
    if (nameLower.includes('ateca')) return 38000;
  }

  // Skoda
  if (nameLower.includes('skoda') || nameLower.includes('škoda')) {
    if (nameLower.includes('fabia')) return 16000;
    if (nameLower.includes('scala')) return 18000;
    if (nameLower.includes('kamiq')) return 20000;
    if (nameLower.includes('karoq')) return 25000;
    if (nameLower.includes('kodiaq')) return 32000;
    if (nameLower.includes('octavia')) return 20000;
    if (nameLower.includes('superb')) return 30000;
  }

  // Citroen
  if (nameLower.includes('citroen') || nameLower.includes('citroën')) {
    if (nameLower.includes('c3')) return 15000;
    if (nameLower.includes('c4')) return 22000;
    if (nameLower.includes('c5 aircross')) return 28000;
    if (nameLower.includes('berlingo')) return 22000;
  }

  // Dacia
  if (nameLower.includes('dacia')) {
    if (nameLower.includes('sandero')) return 12000;
    if (nameLower.includes('duster')) return 18000;
    if (nameLower.includes('jogger')) return 16000;
    if (nameLower.includes('spring')) return 15000;
  }

  // Suzuki
  if (nameLower.includes('suzuki')) {
    if (nameLower.includes('swift')) return 15000;
    if (nameLower.includes('vitara')) return 19000;
    if (nameLower.includes('s-cross')) return 22000;
    if (nameLower.includes('ignis')) return 13000;
  }

  // Mitsubishi
  if (nameLower.includes('mitsubishi')) {
    if (nameLower.includes('outlander')) return 32000;
    if (nameLower.includes('asx')) return 22000;
    if (nameLower.includes('eclipse cross')) return 28000;
  }

  // ============================================================================
  // PREMIUM BRANDS
  // ============================================================================

  // BMW
  if (nameLower.includes('bmw')) {
    if (nameLower.includes('1 series')) return 28000;
    if (nameLower.includes('2 series')) {
      if (nameLower.includes('gran coupe')) return 32000;
      return 30000;
    }
    if (nameLower.includes('3 series')) {
      if (nameLower.includes('m3')) return 75000;
      return 35000;
    }
    if (nameLower.includes('4 series')) {
      if (nameLower.includes('m4')) return 78000;
      return 40000;
    }
    if (nameLower.includes('5 series')) {
      if (nameLower.includes('m5')) return 95000;
      return 45000;
    }
    if (nameLower.includes('7 series')) return 75000;
    if (nameLower.includes('8 series')) return 85000;
    if (nameLower.includes('x1')) return 32000;
    if (nameLower.includes('x2')) return 35000;
    if (nameLower.includes('x3')) return 42000;
    if (nameLower.includes('x4')) return 48000;
    if (nameLower.includes('x5')) return 58000;
    if (nameLower.includes('x6')) return 65000;
    if (nameLower.includes('x7')) return 75000;
    if (nameLower.includes('z4')) return 45000;
  }

  // Mercedes
  if (nameLower.includes('mercedes')) {
    if (nameLower.includes('a-class') || nameLower.includes('a class')) return 28000;
    if (nameLower.includes('b-class') || nameLower.includes('b class')) return 32000;
    if (nameLower.includes('c-class') || nameLower.includes('c class')) {
      if (nameLower.includes('amg')) return 52000;
      return 38000;
    }
    if (nameLower.includes('e-class') || nameLower.includes('e class')) {
      if (nameLower.includes('amg')) return 75000;
      return 48000;
    }
    if (nameLower.includes('s-class') || nameLower.includes('s class')) return 85000;
    if (nameLower.includes('cla')) return 32000;
    if (nameLower.includes('cls')) return 58000;
    if (nameLower.includes('gla')) return 35000;
    if (nameLower.includes('glb')) return 38000;
    if (nameLower.includes('glc')) return 42000;
    if (nameLower.includes('gle')) return 58000;
    if (nameLower.includes('gls')) return 75000;
  }

  // Audi
  if (nameLower.includes('audi')) {
    if (nameLower.includes('a1')) return 20000;
    if (nameLower.includes('a3')) return 28000;
    if (nameLower.includes('a4')) return 36000;
    if (nameLower.includes('a5')) return 40000;
    if (nameLower.includes('a6')) return 48000;
    if (nameLower.includes('a7')) return 58000;
    if (nameLower.includes('a8')) return 75000;
    if (nameLower.includes('q2')) return 25000;
    if (nameLower.includes('q3')) return 32000;
    if (nameLower.includes('q5')) return 42000;
    if (nameLower.includes('q7')) return 58000;
    if (nameLower.includes('q8')) return 68000;
    if (nameLower.includes('tt')) return 38000;
    if (nameLower.includes('rs')) return 75000; // RS models
  }

  // Land Rover / Range Rover
  if (nameLower.includes('land rover') || nameLower.includes('range rover')) {
    if (nameLower.includes('defender')) return 52000;
    if (nameLower.includes('discovery sport')) return 33000;
    if (nameLower.includes('discovery')) return 52000;
    if (nameLower.includes('evoque')) return 33000;
    if (nameLower.includes('velar')) return 52000;
    if (nameLower.includes('range rover sport')) return 75000;
    if (nameLower.includes('range rover')) return 95000;
  }

  // Volvo
  if (nameLower.includes('volvo')) {
    if (nameLower.includes('xc40')) return 32000;
    if (nameLower.includes('xc60')) return 42000;
    if (nameLower.includes('xc90')) return 58000;
    if (nameLower.includes('v60')) return 38000;
    if (nameLower.includes('v90')) return 45000;
    if (nameLower.includes('s60')) return 35000;
    if (nameLower.includes('s90')) return 42000;
  }

  // Jaguar
  if (nameLower.includes('jaguar')) {
    if (nameLower.includes('e-pace')) return 35000;
    if (nameLower.includes('f-pace')) return 45000;
    if (nameLower.includes('xe')) return 32000;
    if (nameLower.includes('xf')) return 38000;
    if (nameLower.includes('xj')) return 65000;
    if (nameLower.includes('f-type')) return 62000;
  }

  // Porsche
  if (nameLower.includes('porsche')) {
    if (nameLower.includes('718')) return 52000;
    if (nameLower.includes('911')) return 95000;
    if (nameLower.includes('macan')) return 52000;
    if (nameLower.includes('cayenne')) return 68000;
    if (nameLower.includes('panamera')) return 78000;
  }

  // Abarth
  if (nameLower.includes('abarth')) {
    if (nameLower.includes('695')) return 28000;
    if (nameLower.includes('595')) return 22000;
    return 19000; // Abarth 500
  }

  // Alfa Romeo
  if (nameLower.includes('alfa romeo')) {
    if (nameLower.includes('giulietta')) return 25000;
    if (nameLower.includes('giulia')) return 35000;
    if (nameLower.includes('stelvio')) return 42000;
  }

  // Mini
  if (nameLower.includes('mini')) {
    if (nameLower.includes('hatch') || nameLower.includes('3-door')) return 20000;
    if (nameLower.includes('5-door')) return 22000;
    if (nameLower.includes('clubman')) return 25000;
    if (nameLower.includes('countryman')) return 28000;
    if (nameLower.includes('jcw') || nameLower.includes('john cooper works')) return 32000;
  }

  // DS Automobiles
  if (nameLower.includes('ds')) {
    if (nameLower.includes('ds 3')) return 22000;
    if (nameLower.includes('ds 4')) return 28000;
    if (nameLower.includes('ds 7')) return 38000;
    if (nameLower.includes('ds 9')) return 42000;
  }

  // ============================================================================
  // LUXURY BRANDS
  // ============================================================================

  if (nameLower.includes('bentley')) return 150000;
  if (nameLower.includes('rolls-royce')) return 300000;
  if (nameLower.includes('maserati')) return 75000;
  if (nameLower.includes('ferrari')) return 250000;
  if (nameLower.includes('lamborghini')) return 300000;
  if (nameLower.includes('aston martin')) return 150000;
  if (nameLower.includes('mclaren')) return 200000;

  // ============================================================================
  // VANS & COMMERCIAL VEHICLES
  // ============================================================================

  if (nameLower.includes('transit')) {
    if (nameLower.includes('custom')) return 28000;
    if (nameLower.includes('connect')) return 22000;
    return 32000;
  }
  if (nameLower.includes('sprinter')) return 35000;
  if (nameLower.includes('vito')) return 32000;
  if (nameLower.includes('vivaro')) return 28000;
  if (nameLower.includes('dispatch')) return 28000;
  if (nameLower.includes('expert')) return 28000;
  if (nameLower.includes('proace')) return 28000;
  if (nameLower.includes('transporter')) return 32000;
  if (nameLower.includes('caddy')) return 22000;
  if (nameLower.includes('berlingo')) return 20000;
  if (nameLower.includes('partner')) return 20000;

  // ============================================================================
  // DEFAULT FALLBACKS
  // ============================================================================

  // Category-based fallback
  if (isEV(carName)) return 30000; // Default EV
  if (nameLower.includes('hybrid')) return 28000; // Default Hybrid

  // Premium vs mainstream fallback
  if (nameLower.includes('bmw') || nameLower.includes('mercedes') ||
      nameLower.includes('audi') || nameLower.includes('lexus') ||
      nameLower.includes('volvo') || nameLower.includes('jaguar') ||
      nameLower.includes('land rover') || nameLower.includes('range rover')) {
    return 40000; // Premium brand default
  }

  return 22000; // Mainstream ICE default
};

/**
 * Calculate EV-specific depreciation adjustments
 * Accounts for battery size, brand retention, and degradation
 *
 * @param {string} carName - Full car name
 * @param {number} carAge - Age in years
 * @param {number} baseDepreciationPct - ICE-equivalent depreciation
 * @returns {number} Adjusted depreciation percentage
 */
const calculateEVDepreciation = (carName, carAge, baseDepreciationPct) => {
  const nameLower = (carName || '').toLowerCase();

  // Not an EV? Return base depreciation
  if (!isEV(carName)) return baseDepreciationPct;

  // Battery size estimation (critical factor)
  const batterySize = estimateBatterySize(nameLower);

  // EV-specific depreciation adjustment (% points to add to base)
  // Updated for 2026 market reality (based on AutoTrader/Honest John data)
  let evAdjustment = 0;

  // Age-based adjustment - EVs depreciate faster than predicted
  if (carAge <= 2) evAdjustment += 10;      // Very new: +10% (market shows 35-40% yr1-2)
  else if (carAge <= 4) evAdjustment += 12; // 3-4 years: +12% (Tesla/Ioniq data)
  else if (carAge >= 8) evAdjustment += 15; // 8+ years: +15% (battery replacement concerns)
  else evAdjustment += 15;                  // 5-7 years: +15% (steep curve continues)

  // Zoe-specific age adjustment (less harsh for 5-7yr owned-battery models)
  if (nameLower.includes('zoe') && carAge >= 5 && carAge < 8) {
    evAdjustment = 10; // Override to +10% for Zoe in 5-7yr range
  }

  // Battery size adjustment (larger = slower depreciation)
  // Enhanced penalties for small batteries based on Leaf 24kWh market data
  let batteryAdjustment = 0;
  if (batterySize >= 70) batteryAdjustment = -3;      // Large (75kWh+): -3%
  else if (batterySize >= 60) batteryAdjustment = -2; // Good (60-70kWh): -2%
  else if (batterySize >= 50) batteryAdjustment = 0;  // Medium (50-60kWh): 0%
  else if (batterySize >= 40) batteryAdjustment = 2;  // Small (40-50kWh): +2%
  else if (batterySize >= 30) batteryAdjustment = 5;  // Very small (30-40kWh): +5%
  else batteryAdjustment = 7;                         // Tiny (<30kWh): +7%

  // Brand retention adjustment
  let brandAdjustment = 0;

  // Tesla: account for 2023-2024 price cuts impact
  if (nameLower.includes('tesla')) {
    if (carAge >= 4 && carAge <= 5) brandAdjustment = -1; // 2021-2022 models (pre-price-cut, hurt by cuts)
    else brandAdjustment = -3;                            // 2023+ or older models (better retention)
  }
  else if (nameLower.includes('polestar')) brandAdjustment = -2;
  else if (nameLower.includes('ioniq 5')) brandAdjustment = +12; // Severe real-world depreciation: oversupply, Chinese EV competition, fleet returns
  else if (nameLower.includes('ioniq 6')) brandAdjustment = +5;  // Less affected than IONIQ 5
  else if (nameLower.includes('ev6') || nameLower.includes('ev9')) brandAdjustment = -2;
  // Chinese EVs — depreciate significantly faster than generic EV curve (validated Feb 2026 AT data)
  // BYD: Atto 3 ~56% depr at 3yr (fleet/taxi heavy), Dolphin ~47%, Seal ~48%
  else if (nameLower.includes('byd')) brandAdjustment = +10;
  // MG: ZS EV ~63% depr, MG4 ~56% depr at 3yr — large fleet/PCO supply drives prices down
  else if (nameLower.includes('mg zs ev') || nameLower.includes('zs ev')) brandAdjustment = +14;
  else if (nameLower.includes('mg4')) brandAdjustment = +13;
  // Ora Funky Cat: ~72% depr — discontinued, poor brand recognition, minimal UK service network
  else if (nameLower.includes('funky cat') || (nameLower.includes('ora') && !nameLower.includes('corolla'))) brandAdjustment = +22;

  // Zoe: detect battery lease vs owned (critical for accurate pricing)
  else if (nameLower.includes('zoe')) {
    const batteryLeaseDetected = (
      carAge >= 5 ||  // Pre-2021 models likely have battery lease
      nameLower.includes('battery lease') ||
      nameLower.includes('battery leasing')
    );
    const batteryOwnedDetected = (
      nameLower.includes('battery owned') ||
      nameLower.includes('battery included') ||
      nameLower.includes('i-own')
    );

    if (batteryOwnedDetected) {
      brandAdjustment = 2; // Light penalty for owned-battery Zoe
    } else if (batteryLeaseDetected) {
      brandAdjustment = 8; // Heavy penalty for battery lease (£59/mo ongoing cost)
    } else if (carAge <= 3) {
      brandAdjustment = 2; // 2021+ definitely battery owned
    } else {
      brandAdjustment = 5; // 2019-2020 mixed (unknown status)
    }
  }

  else if (nameLower.includes('leaf 24') || nameLower.includes('leaf 30')) brandAdjustment = 10;
  else if (nameLower.includes('i-miev')) brandAdjustment = 12;  // Very poor retention

  // Battery degradation penalty (older cars only)
  let degradationPenalty = 0;
  if (carAge >= 8) degradationPenalty = 5;  // 8+ years: concerns about replacement
  else if (carAge >= 6) degradationPenalty = 3;
  else if (carAge >= 5) degradationPenalty = 1;

  // Special case: Renault Zoe known battery issues
  if (nameLower.includes('zoe') && carAge >= 5) {
    // Only add extra penalty if battery lease likely
    const batteryOwnedDetected = (
      nameLower.includes('battery owned') ||
      nameLower.includes('battery included') ||
      nameLower.includes('i-own')
    );
    if (!batteryOwnedDetected) {
      degradationPenalty += 2; // Battery lease/buyout concern (was +3, now +2)
    }
  }

  // Calculate total EV adjustment (not replacing, just adjusting)
  const totalEvAdjustment = evAdjustment + batteryAdjustment + brandAdjustment + degradationPenalty;
  const adjusted = baseDepreciationPct + totalEvAdjustment;

  // Log for transparency
  console.log(`🔋 EV Depreciation: ${carName}`);
  console.log(`   Base: ${baseDepreciationPct.toFixed(1)}%`);
  console.log(`   + EV Age Adjustment: ${evAdjustment}% (age ${carAge}yr)`);
  console.log(`   + Battery (${batterySize}kWh): ${batteryAdjustment > 0 ? '+' : ''}${batteryAdjustment}%`);
  console.log(`   + Brand: ${brandAdjustment > 0 ? '+' : ''}${brandAdjustment}%`);
  console.log(`   + Degradation: ${degradationPenalty > 0 ? '+' : ''}${degradationPenalty}%`);
  console.log(`   = Total: ${adjusted.toFixed(1)}% (adjustment: +${totalEvAdjustment.toFixed(1)}%)`);

  return Math.min(85, adjusted); // Cap at 85% (realistic max)
};

/**
 * Fetch financial data from Gemini AI
 *
 * @param {Array<string|{name:string, year?:number, fuelType?:string}>} carInputs
 *   Either car names (legacy) or objects with {name, year, fuelType}. When year is
 *   provided, Grok is asked for a year-specific used price; otherwise it returns a
 *   generic 3–5 year-old estimate.
 * @returns {object} Financial data keyed by car name (lowercased)
 */
export const fetchFinancialData = async (carInputs) => {
  if (!ai || !carInputs || carInputs.length === 0) {
    return {};
  }

  const specs = carInputs.map(c => (typeof c === 'string' ? { name: c } : c));
  const carNames = specs.map(s => s.name).filter(Boolean);
  const hasYear = specs.some(s => s.year);
  const hasMileage = specs.some(s => s.mileage);

  try {
    const carLines = specs.map((s, i) => {
      let line = `${i + 1}. ${s.name}`;
      if (s.year) line += ` (${s.year})`;
      if (s.mileage) line += ` @ ${s.mileage.toLocaleString()} miles`;
      return line;
    }).join('\n');

    const prompt = `You are a UK used car market analyst. Provide ACCURATE financial and depreciation data based on the current UK used car market (April 2026).

**CRITICAL: USED CAR PRICES ARE MUCH LOWER THAN NEW CAR PRICES**
- A 3-year-old car sells for 50-70% of its original new price
- A 5-year-old car sells for 40-60% of its original new price
- A 7-year-old car sells for 30-45% of its original new price
- A 10-year-old car sells for 18-30% of its original new price
- depreciationPct = how much VALUE HAS BEEN LOST (NOT retained)
- currentUsedPrice MUST be substantially lower than originalMSRP

**UK USED MARKET REFERENCE PRICES (April 2026, 30k-50k miles):**
EVs (depreciation is severe due to oversupply and Chinese EV competition):
- 2021 Tesla Model 3 SR+: ~£16,000 used (originalMSRP ~£40k → 60% depreciation)
- 2022 VW ID.3 Pro: ~£14,000 used (originalMSRP ~£30k → 53% depreciation)
- 2022 Hyundai IONIQ 5: ~£18,000 used (originalMSRP ~£37k → 51% depreciation)
- 2022 Kia EV6: ~£22,000 used (originalMSRP ~£42k → 48% depreciation)
- 2021 Nissan Leaf 40kWh: ~£9,500 used (originalMSRP ~£26k → 63% depreciation)

ICE/Hybrid:
- 2021 Toyota Yaris: ~£12,500 used (originalMSRP ~£20k → 38% depreciation)
- 2021 Honda Jazz: ~£12,500 used (originalMSRP ~£22k → 43% depreciation)
- 2021 VW Golf: ~£14,000 used (originalMSRP ~£26k → 46% depreciation)
- 2021 BMW 3 Series: ~£19,000 used (originalMSRP ~£38k → 50% depreciation)
- 2020 Ford Focus: ~£10,000 used (originalMSRP ~£22k → 55% depreciation)

**Older / fault-prone cars depreciate FASTER than the 2021 anchors above:**
- 2014–2016 Ford Focus 1.0 EcoBoost (wet belt era): £2,500–£4,500 (75–85% depreciation)
- 2016–2018 VW Golf 1.4 TSI (DSG fault era): £6,000–£9,000 (65–75% depreciation)
- 2018–2020 Range Rover Evoque diesel: £10,000–£14,000 (60–70% depreciation)
- 2018–2020 Land Rover Discovery Sport: £11,000–£15,000 (55–65% depreciation)
- 2018–2020 Jeep Renegade: £6,000–£9,000 (60–70% depreciation)
- 2018–2020 Renault Captur: £5,500–£8,500 (60–70% depreciation)

${hasMileage
  ? `**For each car below, provide pricing for THE SPECIFIC YEAR AND MILEAGE LISTED.**
The reference prices above are anchored to 2020-2022 cars at 30-50k miles. Adjust for the actual spec given:
- Each year older than 2021: subtract 8–12% from currentUsedPrice (compounding)
- Each year newer than 2021: add 6–10%
- Mileage adjustments (apply on top of year):
  • Below average for age (UK average ≈ 9,000 miles/year): add 3–8% if significantly under
  • Above average (60k+ miles for a 4-year-old, 80k+ for a 6-year-old, 100k+ for an 8-year-old): subtract 8–15%
  • Very high mileage (130k+ miles): subtract 25–40% — diesel SUVs and complex transmissions get hit harder
- A 6,000-mile near-new example commands a noticeable premium over 50k miles of the same year
- A 130,000-mile car of any age sells well below the typical price`
  : hasYear
  ? `**For each car below, provide pricing for THE SPECIFIC YEAR LISTED — not a generic median.**
The reference prices above are anchored to 2020-2022. For other years, extrapolate:
- Each year older than 2021: subtract 8–12% from currentUsedPrice (compounding)
- Each year newer than 2021: add 6–10%
- For cars 8+ years old, depreciation flattens but currentUsedPrice should still be 18-30% of MSRP for most ICE/EV models`
  : `**Provide a generic price for a typical 3-5 year old example with 30k-50k miles.**`}

For these cars, provide financial and depreciation data:

${carLines}

For each car, provide:
1. originalMSRP: The UK new car price when first sold
2. currentUsedPrice: ${hasMileage ? 'Current UK used price for THE EXACT YEAR AND MILEAGE listed' : hasYear ? 'Current UK used price for THE SPECIFIC YEAR listed (30-50k miles assumed)' : 'Current UK used price for a typical 3-5 year old example with 30k-50k miles'}. MUST be less than originalMSRP.
3. depreciationPct: Percentage of original value LOST. Formula: ((originalMSRP - currentUsedPrice) / originalMSRP) * 100.
4. retainedValuePct: 100 - depreciationPct
5. depreciationCurve: "high_retention" (Toyota hybrid, Porsche), "standard" (most ICE), or "high_depreciation" (EVs, luxury saloons with known faults)
6. evVolatility: "low", "medium", or "high" (only relevant for EVs)
7. liquidity: "high", "medium", or "low" (how quickly it sells)

**VALIDATION — CHECK EACH ENTRY BEFORE RETURNING:**
- currentUsedPrice must be less than originalMSRP
- ${hasYear
    ? 'For cars 8+ years old: depreciationPct should be 60-85%'
    : 'For ICE cars 3-5 years old: depreciationPct should be 35-55%'}
- For EVs 3+ years old: depreciationPct should be 45-65%
- For known fault-era cars (Focus EcoBoost 2014-16, Golf DSG 2016-18, Evoque diesel): depreciationPct should be 65-85%
- For 130k+ mile examples: depreciationPct should be 75-90% regardless of make
- depreciationPct must be between 20 and 90 — never 0

Return a JSON array only, no other text:
[
  {
    "carName": "exact car name as listed (without year suffix)",
    "originalMSRP": 25000,
    "currentUsedPrice": 14000,
    "depreciationPct": 44,
    "retainedValuePct": 56,
    "depreciationCurve": "standard",
    "evVolatility": "medium",
    "liquidity": "high"
  }
]`;

    const GEMINI_TIMEOUT_MS = 30000; // 30 s — prevent pipeline from hanging indefinitely
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Gemini fetchFinancialData timeout after 30s')), GEMINI_TIMEOUT_MS)
    );
    const response = await Promise.race([
      ai.models.generateContent({
        model: getLLMModel(),
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          temperature: 0.2,
          maxOutputTokens: 8192
        }
      }),
      timeoutPromise
    ]);

    if (!response.text) {
      return {};
    }

    const logRaw = (parsed, parseError) => {
      if (process.env.BENCHMARK_LOG_RAW !== '1') return;
      try {
        const logPath = process.env.BENCHMARK_LOG_PATH
          || join(dirname(fileURLToPath(import.meta.url)), '..', 'benchmark', `grok-raw-${new Date().toISOString().slice(0, 10)}.jsonl`);
        if (!existsSync(dirname(logPath))) mkdirSync(dirname(logPath), { recursive: true });
        appendFileSync(logPath, JSON.stringify({
          ts: new Date().toISOString(),
          carNames,
          rawText: response.text,
          parseError: parseError ? String(parseError.message || parseError) : null,
          parsed,
        }) + '\n');
      } catch (logErr) {
        console.warn('[BENCHMARK_LOG_RAW] failed to write log:', logErr.message);
      }
    };

    let financialDataArray;
    try {
      let cleaned = response.text.trim();
      const fenceMatch = cleaned.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
      if (fenceMatch) {
        cleaned = fenceMatch[1].trim();
      } else {
        const arrayMatch = cleaned.match(/(\[[\s\S]*\])/);
        if (arrayMatch) cleaned = arrayMatch[1].trim();
      }
      financialDataArray = JSON.parse(cleaned);
      logRaw(financialDataArray, null);
    } catch (parseErr) {
      logRaw(null, parseErr);
      throw parseErr;
    }

    const financialDataMap = {};

    if (Array.isArray(financialDataArray)) {
      financialDataArray.forEach(item => {
        if (item.carName) {
          financialDataMap[item.carName.toLowerCase()] = {
            originalMSRP: item.originalMSRP || 0,
            currentUsedPrice: item.currentUsedPrice || 0,
            depreciationPct: item.depreciationPct || 0,
            retainedValuePct: item.retainedValuePct || 0,
            depreciationCurve: item.depreciationCurve || 'standard',
            evVolatility: item.evVolatility || 'medium',
            liquidity: item.liquidity || 'medium'
          };
        }
      });
    }

    return financialDataMap;
  } catch (error) {
    console.error('Error fetching financial data from Gemini:', error.message);
    return {};
  }
};

/**
 * Calculate financial score (S_d)
 * For "Value for Money" profile: higher depreciation = better score (cheaper to buy)
 * For "Resale Value" profile: higher retention = better score (holds value)
 * 
 * @param {object} car - Car data object
 * @param {object} financialData - Financial data (from fetchFinancialData or passed in)
 * @param {string} profile - User profile: 'value' (value for money) or 'resale' (resale value)
 * @returns {number} Financial score S_d (0-100, normalized to 0-10 for compatibility)
 */
export const calculateFinancialScore = async (car, financialData = null, profile = 'value') => {
  const carName = car.car || car.name || '';
  const parsedCarAge = Number(car.age);
  const carAge = Number.isFinite(parsedCarAge) ? parsedCarAge : 5;
  const generation = car.generation || null;
  const genCode = (generation?.code || '').toLowerCase();
  const genDisplayName = (generation?.displayName || '').toLowerCase();
  const genIndicatesEV = /\b(ev\d*|electric|bev)\b/.test(genCode)
                       || /\b(ev\d*|electric|bev)\b/.test(genDisplayName);
  const fuelType = genIndicatesEV ? 'electric' : (car.fuelType || '');

  // Fetch financial data if not provided
  let financialDataForCar = financialData;
  if (!financialDataForCar) {
    const carYear = Number.isFinite(Number(car.year)) ? Number(car.year) : (Number.isFinite(parsedCarAge) ? new Date().getFullYear() - parsedCarAge : null);
    const carMileage = Number.isFinite(Number(car.mileage)) ? Number(car.mileage) : null;
    const financialDataMap = await fetchFinancialData([{ name: carName, year: carYear, mileage: carMileage, fuelType }]);
    financialDataForCar = financialDataMap[carName.toLowerCase()] || {};
  }

  // Extract car details for fault matching (do this early, needed for fallback detection)
  const make = car.make || carName.split(' ')[0] || '';
  const model = car.model || carName.split(' ').slice(1).join(' ') || '';
  const engineSize = car.engineSize ?? car.engineCapacity ?? car.vesDetails?.engineCapacity ?? null;
  const engine = car.engine || car.engineType || deriveEngineFromDvsa(make, engineSize, fuelType) || '';
  const year = car.year || car.registrationYear || car.modelYear || null;
  const calculatedAge = year ? calculateCarAge(year) : carAge;

  // Per-generation enrichment: gen-specific MSRP only.
  // NOTE: Per-gen used-price anchors are NOT wired into currentPrice — benchmark
  // shows Gemini-synthesised anchors overshoot AutoTrader by ~27% MAPE, worse
  // than the 11.3% MAPE of the calibrated fallback curve. They remain available
  // via getPriceAnchorPerGen() for display/debug purposes but the depreciation
  // path keeps its calibrated fallback behaviour.
  const perGenMSRP = generation ? getMSRPPerGen(carName, generation.code) : null;
  const scrapedPriceReading = getLatestScrapedPriceReading(carName, generation);
  let priceSource = 'fallback';

  // Get pricing data
  let originalMSRP = financialDataForCar.originalMSRP || car.originalPrice || 0;
  let currentPrice = financialDataForCar.currentUsedPrice || car.currentPrice || 0;
  let baseDepreciationPct = financialDataForCar.depreciationPct ||
                            calculateDepreciation(originalMSRP, currentPrice);

  // Per-gen MSRP: use when we have nothing else. Gen-specific is typically more
  // accurate than the flat model-level hardcoded defaults in getDefaultMSRP.
  if (perGenMSRP?.msrp > 0 && originalMSRP === 0) {
    originalMSRP = perGenMSRP.msrp;
    console.log(`✓ per-gen MSRP for ${carName} [${generation.code}]: £${originalMSRP.toLocaleString()}`);
  }

  // If still no MSRP, fall back to the model-level hardcoded default.
  if (originalMSRP === 0) {
    originalMSRP = getDefaultMSRP(carName, year);
    if (originalMSRP > 0) {
      console.log(`⚠️  No MSRP for ${carName}, using default: £${originalMSRP.toLocaleString()}`);
    }
  }

  // Prefer scraped AutoTrader market medians when available. This keeps VSS,
  // displayed card prices, and depreciation claims anchored to the same market
  // data instead of ranking on a generic fallback curve.
  if ((!currentPrice || currentPrice <= 0) && scrapedPriceReading?.median > 0) {
    currentPrice = scrapedPriceReading.median;
    baseDepreciationPct = calculateDepreciation(originalMSRP, currentPrice);
    priceSource = 'scraped-price-history';
    console.log(
      `✓ scraped price for ${carName}: £${currentPrice.toLocaleString()} ` +
      `(${scrapedPriceReading.key}, ${scrapedPriceReading.date}, n=${scrapedPriceReading.count ?? '?'})`
    );
  } else if (currentPrice > 0) {
    priceSource = financialDataForCar.currentUsedPrice ? 'financial-data' : 'car-data';
  }

  // CRITICAL FIX: Detect when Gemini returns unrealistic depreciation
  // Problem: Gemini often returns wrong data:
  //   - currentPrice = originalMSRP (0% depreciation)
  //   - currentPrice = 0 (100% depreciation)
  //   - Too low depreciation for old cars
  // Solution: Use realistic depreciation fallback when data is clearly wrong
  const isUnrealisticData = (
    baseDepreciationPct === 0 ||                               // 0% depreciation is unrealistic
    baseDepreciationPct >= 100 ||                              // 100% depreciation is unrealistic (car worthless)
    currentPrice === 0 ||                                      // £0 current price is unrealistic
    (currentPrice > 0 && currentPrice === originalMSRP) ||     // Current = new price
    (baseDepreciationPct < 10 && calculatedAge >= 3) ||        // <10% depreciation on 3+ year car
    (baseDepreciationPct < 20 && calculatedAge >= 5) ||        // <20% depreciation on 5+ year car
    (baseDepreciationPct < 30 && calculatedAge >= 7)           // <30% depreciation on 7+ year car
  );

  if (isUnrealisticData && originalMSRP > 0) {
    let realisticDepreciation = calculateRealisticDepreciation(calculatedAge, fuelType);

    // Apply brand-specific value-retention adjustment (Toyota/Honda hold value better;
    // Land Rover/Alfa Romeo depreciate faster). Calibrated to AutoTrader market data.
    const brandAdj = getBrandDepreciationAdjustment(carName);
    realisticDepreciation = Math.max(5, Math.min(85, realisticDepreciation + brandAdj));

    console.log(`⚠️  Gemini returned unrealistic depreciation for ${carName}:`);
    console.log(`   Gemini: ${baseDepreciationPct.toFixed(1)}% depreciation (age ${calculatedAge}yr)`);
    console.log(`   Using fallback: ${realisticDepreciation.toFixed(1)}%${brandAdj !== 0 ? ` (brand adj ${brandAdj > 0 ? '+' : ''}${brandAdj}pp)` : ''}`);

    // Recalculate currentPrice from realistic depreciation
    baseDepreciationPct = realisticDepreciation;
    currentPrice = Math.round(originalMSRP * (1 - realisticDepreciation / 100));

    console.log(`   Corrected price: £${originalMSRP.toLocaleString()} → £${currentPrice.toLocaleString()}`);
  }

  // Calculate additional depreciation from known faults
  const faultDepreciationImpact = calculateFaultDepreciationImpact(
    carName,
    make,
    engine,
    year,
    baseDepreciationPct,
    fuelType
  );

  // Apply fault impact to depreciation
  const depreciationPct = baseDepreciationPct + faultDepreciationImpact;
  const retainedValuePct = 100 - depreciationPct;

  // Log significant adjustments
  if (faultDepreciationImpact > 5) {
    console.log(`📉 ${carName}: ${baseDepreciationPct.toFixed(1)}% → ${depreciationPct.toFixed(1)}% (known faults +${faultDepreciationImpact.toFixed(1)}%)`);
  }

  // In the fallback path, update currentPrice to include fault depreciation impact.
  // Gemini's price already reflects model-specific market factors (including fault reputation),
  // so we only adjust for faults when using the generic fallback curve.
  if (isUnrealisticData && faultDepreciationImpact > 0 && originalMSRP > 0) {
    currentPrice = Math.round(originalMSRP * (1 - depreciationPct / 100));
  }

  // Base score depends on profile
  let baseScore;
  
  // If no pricing data available, use default mid-range score
  if (!originalMSRP && !currentPrice && !financialDataForCar.depreciationPct) {
    baseScore = 50; // Default mid-range when no data
  } else if (profile === 'resale') {
    // For resale value: higher retention = better
    // High retention models (Porsche 75.9%, Mini, Honda) score well
    baseScore = retainedValuePct || 50;
    
    // Bonus for high retention models
    const curve = financialDataForCar.depreciationCurve || 'standard';
    if (curve === 'high_retention') {
      baseScore += 10; // Bonus for models that hold value
    }
  } else {
    // For value for money (buyer's perspective): moderate depreciation is best —
    // price has absorbed the new-car premium but the car still has useful life.
    // Too little → you're paying near-new price; too much → market avoids it.
    //
    // Previous logic used 4 hard buckets (80 / 60 / 30 / linear) which made sD
    // effectively bimodal (most cars landed at exactly 80 or 60) and destroyed
    // differentiation in the VSS ranking. We now use a continuous piecewise
    // curve peaking at ~40% depreciation:
    //
    //     0%  → 50   (brand new — overpriced, little runway)
    //    20%  → 72
    //    40%  → 90   (sweet spot)
    //    55%  → 75
    //    70%  → 55
    //    85%  → 35
    //    100% → 20
    baseScore = scoreValueDepreciation(depreciationPct);
  }

  // Apply EV-specific depreciation (replaces old volatility logic)
  let finalDepreciationPct = depreciationPct;
  if (isEV(carName, fuelType)) {
    const evCarAge = calculatedAge;
    finalDepreciationPct = calculateEVDepreciation(carName, evCarAge, depreciationPct);
    // BUGFIX: update currentPrice to reflect the EV-adjusted depreciation.
    // Previously, currentPrice was set from the base fallback rate (~43% for age 5)
    // but finalDepreciationPct jumped to ~56% after EV adjustment, leaving currentPrice
    // using the un-adjusted value and over-estimating the used car price by 30-60%.
    //
    // Don't clobber a real scraped market median with an MSRP-derived estimate —
    // the Leaf case showed the EV formula predicting £4,502 for a Gen 2 while the
    // scraped 2022–2024 median was £9,800. Prefer market reality when we have it.
    if (originalMSRP > 0 && finalDepreciationPct !== depreciationPct) {
      const hasUsableScrapedMedian = scrapedPriceReading?.median > 0;
      if (!hasUsableScrapedMedian) {
        currentPrice = Math.round(originalMSRP * (1 - finalDepreciationPct / 100));
      }
    }
  }

  // Recalculate retained value with EV adjustment
  const finalRetainedValuePct = 100 - finalDepreciationPct;

  // ── Future value estimate (3 years from now) ──────────────────────────────
  // Used by tcoEngine.js to compute MARGINAL annual depreciation:
  //   annualCost = (currentValue - futureValue) / 3
  // This is far more accurate than the naïve (MSRP × totalDep%) / carAge formula,
  // which double-counts depreciation already absorbed in earlier years.
  let futureValueEstimate = 0;
  if (originalMSRP > 0) {
    const futureAge = calculatedAge + 3;

    if (isEV(carName, fuelType)) {
      // EV: apply age-band EV adjustments at future age
      const futureBaseDepPct = calculateRealisticDepreciation(futureAge, fuelType);
      const brandAdj = getBrandDepreciationAdjustment(carName);
      const futureBasePlusBrand = Math.max(5, Math.min(85, futureBaseDepPct + brandAdj));
      const futureEvDep = calculateEVDepreciation(carName, futureAge, futureBasePlusBrand);
      const futureDepPct = Math.max(finalDepreciationPct, Math.min(85, futureEvDep));
      futureValueEstimate = Math.round(originalMSRP * (1 - futureDepPct / 100));
    } else {
      // ICE / Hybrid: use calibrated age-band curves + brand adjustment
      const futureBaseDepPct = calculateRealisticDepreciation(futureAge, fuelType);
      const brandAdj = getBrandDepreciationAdjustment(carName);
      let futureDepPct = Math.max(5, Math.min(85, futureBaseDepPct + brandAdj));
      // Can't un-depreciate — floor at current depreciation level
      futureDepPct = Math.max(finalDepreciationPct, futureDepPct);
      futureValueEstimate = Math.round(originalMSRP * (1 - futureDepPct / 100));
    }
  }
  // ─────────────────────────────────────────────────────────────────────────

  // Score against the final depreciation figure. This is especially important
  // for EVs, where battery/age adjustments are applied after the generic curve.
  let adjustedScore = baseScore;
  if (profile === 'resale') {
    adjustedScore = finalRetainedValuePct || 50;
    const curve = financialDataForCar.depreciationCurve || 'standard';
    if (curve === 'high_retention') {
      adjustedScore += 10;
    }
    adjustedScore = Math.max(0, Math.min(100, adjustedScore));
  } else if (originalMSRP || currentPrice || financialDataForCar.depreciationPct) {
    adjustedScore = scoreValueDepreciation(finalDepreciationPct);
  }

  // Liquidity bonus/penalty
  const liquidity = financialDataForCar.liquidity || 'medium';
  let liquidityAdjustment = 0;
  if (liquidity === 'high') {
    liquidityAdjustment = 5; // Easy to sell
  } else if (liquidity === 'low') {
    liquidityAdjustment = -5; // Hard to sell
  }

  let sD = adjustedScore + liquidityAdjustment;
  sD = Math.max(0, Math.min(100, sD));
  
  // Ensure score is valid - if baseScore was 0 and no adjustments, use default
  if (sD === 0 && baseScore === 0 && !financialDataForCar.originalMSRP && !financialDataForCar.currentUsedPrice) {
    sD = 50; // Default mid-range when no data available
  }

  return {
    sD: sD, // 0-100 scale
    sDNormalized: sD / 10, // 0-10 scale for compatibility
    depreciationPct: finalDepreciationPct,
    baseDepreciationPct: baseDepreciationPct,
    faultDepreciationImpact: faultDepreciationImpact,
    evDepreciationAdjustment: finalDepreciationPct - depreciationPct,
    retainedValuePct: finalRetainedValuePct,
    usedFallbackDepreciation: isUnrealisticData,
    breakdown: {
      baseScore: baseScore,
      evVolatilityAdjustment: adjustedScore - baseScore,
      liquidityAdjustment: liquidityAdjustment,
      faultDepreciationAdjustment: faultDepreciationImpact,
      evDepreciationAdjustment: finalDepreciationPct - depreciationPct,
      originalMSRP: originalMSRP,
      currentPrice: currentPrice || (originalMSRP ? Math.round(originalMSRP * (1 - Math.min(0.65, (calculatedAge || 4) * 0.10))) : 0),
      futureValueEstimate: futureValueEstimate,
      hasCriticalFaults: faultDepreciationImpact > 0,
      usedFallbackDepreciation: isUnrealisticData,
      priceSource: priceSource,
      scrapedPriceHistory: scrapedPriceReading
        ? {
            key: scrapedPriceReading.key,
            date: scrapedPriceReading.date,
            median: scrapedPriceReading.median,
            p25: scrapedPriceReading.p25 ?? null,
            p75: scrapedPriceReading.p75 ?? null,
            count: scrapedPriceReading.count ?? null,
            yearFrom: scrapedPriceReading.yearFrom ?? null,
            yearTo: scrapedPriceReading.yearTo ?? null,
          }
        : null
    }
  };
};

/**
 * Batch calculate financial scores for multiple cars
 * 
 * @param {object[]} cars - Array of car objects
 * @param {string} profile - User profile
 * @returns {object} Financial scores keyed by car name
 */
export const calculateFinancialScoresBatch = async (cars, profile = 'value') => {
  if (!cars || cars.length === 0) {
    return {};
  }

  const todayYear = new Date().getFullYear();
  const carInputs = cars
    .map(car => {
      const name = car.car || car.name || '';
      if (!name) return null;
      const parsedAge = Number(car.age);
      const year = Number.isFinite(Number(car.year))
        ? Number(car.year)
        : (Number.isFinite(parsedAge) ? todayYear - parsedAge : null);
      const mileage = Number.isFinite(Number(car.mileage)) ? Number(car.mileage) : null;
      return { name, year, mileage, fuelType: car.fuelType || null };
    })
    .filter(Boolean);

  // Fetch financial data for all cars at once
  const financialDataMap = await fetchFinancialData(carInputs);

  // Calculate scores for each car
  const scores = {};
  
  for (const car of cars) {
    const carName = car.car || car.name || '';
    if (!carName) continue;

    const financialData = financialDataMap[carName.toLowerCase()] || null;
    const result = await calculateFinancialScore(car, financialData, profile);
    
    scores[carName.toLowerCase()] = result;
  }

  return scores;
};
