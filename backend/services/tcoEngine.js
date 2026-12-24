/**
 * TCO & Maintenance Engine (S_m)
 * Implements Real MPG adjustment, VED tax, insurance, and maintenance cost calculations
 * Based on UK Vehicle Valuation Framework report
 */

import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { minMaxNormalize } from '../utils/normalization.js';
import { ai, getLLMModel } from '../utils/geminiClient.js';
import dotenv from 'dotenv';
import { fetchHonestJohnData } from './honestJohnScraper.js';
import { lookupWLTP } from './wltpLookup.js';
import { calculateFinancialScore, calculateFinancialScoresBatch } from './financialEngine.js';
import { getFuelPrices, initFuelPrices } from './fuelPriceService.js';

// Load environment variables
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: join(__dirname, '..', '.env') });
dotenv.config({ path: join(__dirname, '..', '..', '.env') });

// Load data files
let vedBands = {};
let maintenanceTiers = {};
let realWorldGapData = {};
let insuranceGroupData = {};

try {
  const vedPath = join(__dirname, '..', 'data', 'vedBands.json');
  vedBands = JSON.parse(readFileSync(vedPath, 'utf8'));
} catch (error) {
  console.warn('Could not load VED bands data:', error.message);
}

try {
  const maintPath = join(__dirname, '..', 'data', 'maintenanceTiers.json');
  maintenanceTiers = JSON.parse(readFileSync(maintPath, 'utf8'));
} catch (error) {
  console.warn('Could not load maintenance tiers data:', error.message);
}

try {
  const gapPath = join(__dirname, '..', 'data', 'realWorldGapData.json');
  realWorldGapData = JSON.parse(readFileSync(gapPath, 'utf8'));
  console.log(`✅ Real-world MPG gap data loaded: ${Object.keys(realWorldGapData.modelGaps || {}).length} models`);
} catch (error) {
  console.warn('Could not load real-world gap data:', error.message);
}

try {
  const insPath = join(__dirname, '..', 'data', 'insuranceGroups.json');
  insuranceGroupData = JSON.parse(readFileSync(insPath, 'utf8'));
  console.log(`✅ Insurance group data loaded: ${Object.keys(insuranceGroupData.models || {}).length} models`);
} catch (error) {
  console.warn('Could not load insurance group data:', error.message);
}

// Prime fuel price cache at startup (non-blocking; falls back to hardcoded if fetch fails)
initFuelPrices();

// Constants
// Fallback fuel prices used only when the live GOV.UK fetch fails (Jan 2026 averages)
const FUEL_PRICE_FALLBACK_PETROL = 1.3406; // £/litre
const FUEL_PRICE_FALLBACK_DIESEL = 1.4037; // £/litre
const ANNUAL_MILEAGE = 10000; // Default annual mileage (miles)
// Ofgem GB direct-debit electricity unit-rate cap, 1 Apr-30 Jun 2026.
const ELECTRICITY_PRICE_PER_KWH = 0.2467; // £/kWh
const ELECTRICITY_PRICE_SOURCE = 'ofgem_price_cap_apr_jun_2026';
const ELECTRICITY_PRICE_DATE = '2026-04-01';

/**
 * Check if car is an EV
 */
const isEV = (carName, fuelType) => {
  const nameLower = (carName || '').toLowerCase();
  const fuelLower = (fuelType || '').toLowerCase();

  // Word-boundary \bev\d*\b matches "EV", "EV6", "EV9" — NOT "Evoque".
  // Previous substring match incorrectly flagged Range Rover Evoque as an EV,
  // zeroing its fuel cost and inflating its TCO score.
  if (/\bev\d*\b/i.test(nameLower)) return true;
  if (/\belectric\b/i.test(nameLower)) return true;

  return nameLower.includes('tesla') ||
         nameLower.includes('zoe') ||
         nameLower.includes('leaf') ||
         nameLower.includes('ioniq') ||
         nameLower.includes('taycan') ||
         nameLower.includes('polestar') ||
         nameLower.includes('e-tron') ||
         nameLower.includes('enyaq') ||
         fuelLower === 'electric' ||
         fuelLower === 'ev';
};

/**
 * Get default MPG based on make and fuel type
 */
const getDefaultMPG = (make, fuelType) => {
  const makeLower = (make || '').toLowerCase();
  const fuelLower = (fuelType || '').toLowerCase();
  
  if (fuelLower === 'electric' || fuelLower === 'ev') {
    return 0; // EVs don't use MPG
  }
  
  // Default MPG by make (UK market averages)
  if (makeLower.includes('toyota') || makeLower.includes('lexus')) {
    return fuelLower === 'hybrid' ? 65 : 50;
  }
  if (makeLower.includes('honda')) {
    return fuelLower === 'hybrid' ? 60 : 48;
  }
  if (makeLower.includes('ford') || makeLower.includes('vauxhall')) {
    return 45;
  }
  if (makeLower.includes('volkswagen') || makeLower.includes('vw')) {
    return 50;
  }
  if (makeLower.includes('bmw') || makeLower.includes('mercedes') || makeLower.includes('audi')) {
    return 40;
  }
  
  // Generic defaults
  if (fuelLower === 'diesel') return 55;
  if (fuelLower === 'hybrid') return 60;
  return 45; // Default petrol
};

/**
 * Look up ABI insurance group for a specific car and engine variant.
 *
 * Priority:
 *   1. Model + variant key match (e.g. "1.0 tsi 110", "gti", "hybrid")
 *   2. Model default group
 *   3. Brand-level fallback from insuranceGroups.json
 *   4. Original hardcoded brand buckets (getDefaultInsuranceGroup)
 */
const lookupInsuranceGroup = (carName, engineType) => {
  const models = insuranceGroupData.models || {};
  const brandFallbacks = insuranceGroupData.brandFallbacks || {};

  const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const normalizedCar = norm(carName);
  const normalizedEngine = norm(engineType);

  // Find the model entry — try exact then prefix matches
  let modelData = null;
  for (const [key, data] of Object.entries(models)) {
    const normalizedKey = norm(key);
    if (
      normalizedCar === normalizedKey ||
      normalizedCar.startsWith(normalizedKey + ' ') ||
      (normalizedKey.length >= 6 && normalizedCar.startsWith(normalizedKey))
    ) {
      modelData = data;
      break;
    }
  }

  if (modelData) {
    // Check variant keys against engineType
    for (const [variantKey, group] of Object.entries(modelData)) {
      if (variantKey === 'default') continue;
      const normKey = norm(variantKey);
      if (normalizedEngine.includes(normKey) || normKey.split(' ').every(w => normalizedEngine.includes(w))) {
        return group;
      }
    }
    if (modelData.default !== undefined) return modelData.default;
  }

  // Brand-level fallback
  const make = norm(carName.split(' ')[0]);
  for (const [brand, group] of Object.entries(brandFallbacks)) {
    if (norm(brand) === make || normalizedCar.startsWith(norm(brand))) {
      return group;
    }
  }

  return null; // caller falls back to getDefaultInsuranceGroup
};

/**
 * Get default insurance group based on make and model (brand-bucket fallback)
 */
const getDefaultInsuranceGroup = (make, carName) => {
  const makeLower = (make || '').toLowerCase();
  const nameLower = (carName || '').toLowerCase();
  
  // Superminis and small cars (Group 1-10)
  if (nameLower.includes('yaris') || nameLower.includes('fiesta') || 
      nameLower.includes('corsa') || nameLower.includes('polo') ||
      nameLower.includes('i10') || nameLower.includes('up!')) {
    return 8;
  }
  
  // Premium brands (Group 30-50)
  if (makeLower.includes('porsche') || makeLower.includes('ferrari') || 
      makeLower.includes('lamborghini') || makeLower.includes('bentley')) {
    return 45;
  }
  if (makeLower.includes('bmw') || makeLower.includes('mercedes') || 
      makeLower.includes('audi') || makeLower.includes('tesla')) {
    return 35;
  }
  
  // Mid-range (Group 15-25)
  if (makeLower.includes('volkswagen') || makeLower.includes('vw') || 
      makeLower.includes('ford') || makeLower.includes('vauxhall')) {
    return 18;
  }
  
  // Japanese brands (Group 10-20)
  if (makeLower.includes('toyota') || makeLower.includes('honda') || 
      makeLower.includes('nissan') || makeLower.includes('mazda')) {
    return 15;
  }
  
  return 20; // Default mid-range
};

/**
 * Look up the real-world vs WLTP MPG gap factor for a specific car + engine.
 * Returns a signed fraction: e.g. -0.21 means real-world is 21% below WLTP.
 *
 * Priority order:
 *   1. Model + variant key match (e.g. "diesel", "1.0 tsi", "hybrid")
 *   2. Model default gap
 *   3. Engine-type bucket fallback (more granular than the old 4-bucket system)
 */
const lookupRealWorldGap = (carName, engineType) => {
  const modelGaps = realWorldGapData.modelGaps || {};
  const engineTypeGaps = realWorldGapData.engineTypeGaps || {};

  const normName = (s) => (s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const normalizedCar = normName(carName);
  const normalizedEngine = normName(engineType);

  // Find the model entry — try progressively shorter name prefixes
  let modelData = null;
  for (const [key, data] of Object.entries(modelGaps)) {
    const normalizedKey = normName(key);
    if (
      normalizedCar === normalizedKey ||
      normalizedCar.startsWith(normalizedKey + ' ') ||
      (normalizedKey.length >= 7 && normalizedCar.startsWith(normalizedKey))
    ) {
      modelData = data;
      break;
    }
  }

  if (modelData) {
    // Check for variant key match (partial string match against engineType)
    for (const [variantKey, gap] of Object.entries(modelData)) {
      if (variantKey === 'default') continue;
      if (normalizedEngine.includes(variantKey) || variantKey.split(' ').every(w => normalizedEngine.includes(w))) {
        return gap;
      }
    }
    // Model found but no variant match — use model default
    if (modelData.default !== undefined) return modelData.default;
  }

  // Engine-type bucket fallback (refined 6-way split vs old 4-way)
  if (normalizedEngine.includes('phev') || normalizedEngine.includes('plug-in')) {
    return engineTypeGaps.phev ?? -0.15;
  }
  if (normalizedEngine.includes('mild hybrid') || normalizedEngine.includes('mhev') || normalizedEngine.includes('shvs')) {
    return engineTypeGaps['mild hybrid'] ?? -0.15;
  }
  if (normalizedEngine.includes('hybrid')) {
    return engineTypeGaps.hybrid ?? 0.02;
  }
  if (normalizedEngine.includes('diesel') || normalizedEngine.includes('tdi') || normalizedEngine.includes('crdi') || normalizedEngine.includes('bluehdi') || normalizedEngine.includes('cdti')) {
    return engineTypeGaps.diesel ?? -0.11;
  }
  if (normalizedEngine.includes('turbo') || normalizedEngine.includes('tsi') || normalizedEngine.includes('tce') || normalizedEngine.includes('tgdi') || normalizedEngine.includes('ecoboost') || normalizedEngine.includes('puretech') || normalizedEngine.includes('dig-t')) {
    return engineTypeGaps['petrol turbo'] ?? -0.21;
  }
  return engineTypeGaps.petrol ?? -0.17;
};

/**
 * Calculate Real MPG and fuel cost.
 * Applies a model-specific real-world gap factor (from realWorldGapData.json),
 * falling back to a refined 6-way engine-type bucket when no model data exists.
 *
 * @param {number} officialMPG  - Official WLTP MPG
 * @param {string} engineType   - Engine type hint (petrol turbo, hybrid, diesel, etc.)
 * @param {number} annualMiles  - Annual mileage
 * @param {string} carName      - Car name for model-specific gap lookup
 * @returns {object} Real MPG, official MPG, fuel cost, gap factor used
 */
const calculateRealMPG = (officialMPG, engineType, annualMiles = ANNUAL_MILEAGE, carName = '', pricePerLitre = FUEL_PRICE_FALLBACK_PETROL) => {
  if (!officialMPG || officialMPG <= 0) {
    return { realMPG: 40, fuelCost: 0 };
  }

  const gapFactor = lookupRealWorldGap(carName, engineType);
  const realMPG = officialMPG * (1 + gapFactor);

  // Cost per mile = (1 / MPG) × (litres per gallon) × (price per litre)
  const litersPerGallon = 4.54609;
  const costPerMile = (1 / realMPG) * litersPerGallon * pricePerLitre;
  const fuelCost = costPerMile * annualMiles;

  return {
    realMPG: Math.round(realMPG * 10) / 10,
    officialMPG: officialMPG,
    gapFactor: gapFactor,
    fuelCost: Math.round(fuelCost),
    costPerMile: Math.round(costPerMile * 100) / 100
  };
};

const parsePositiveNumber = (value) => {
  if (value == null || value === '') return 0;
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : 0;

  const match = String(value).match(/(\d+(?:\.\d+)?)/);
  if (!match) return 0;

  const numericValue = Number(match[1]);
  return Number.isFinite(numericValue) && numericValue > 0 ? numericValue : 0;
};

const getDefaultEVMilesPerKWh = (carName) => {
  const nameLower = (carName || '').toLowerCase();

  if (nameLower.includes('model 3')) return 4.0;
  if (nameLower.includes('ioniq') || nameLower.includes('kona electric')) return 3.9;
  if (nameLower.includes('e-niro') || nameLower.includes('niro ev')) return 3.8;
  if (nameLower.includes('id.3') || nameLower.includes('zoe') || nameLower.includes('leaf')) return 3.7;
  if (nameLower.includes('model y') || nameLower.includes('mg4')) return 3.6;
  if (nameLower.includes('id.4') || nameLower.includes('id.5') || nameLower.includes('enyaq')) return 3.4;
  if (nameLower.includes('mach-e') || nameLower.includes('polestar 2')) return 3.2;
  if (nameLower.includes('q4 e-tron') || nameLower.includes('zs ev')) return 3.1;
  if (nameLower.includes('ev9') || nameLower.includes('e-tron') || nameLower.includes('taycan')) return 2.8;

  return 3.4;
};

const calculateElectricityCost = (car, tcoData = {}, annualMiles = ANNUAL_MILEAGE) => {
  const carName = car.car || car.name || '';
  const suppliedMilesPerKWh = parsePositiveNumber(
    tcoData.realMilesPerKWh
    || tcoData.milesPerKWh
    || tcoData.miPerKWh
    || tcoData.efficiencyMiPerKWh
    || car.realMilesPerKWh
    || car.milesPerKWh
    || car.miPerKWh
    || car.efficiencyMiPerKWh
  );
  const suppliedKWhPerMile = parsePositiveNumber(
    tcoData.kWhPerMile
    || tcoData.kwhPerMile
    || car.kWhPerMile
    || car.kwhPerMile
  );
  const batteryKWh = parsePositiveNumber(
    tcoData.batteryKwh
    || tcoData.batteryKWh
    || car.batteryKwh
    || car.batteryKWh
  );
  const realRangeMiles = parsePositiveNumber(
    tcoData.realRange
    || car.realRange
  );
  const officialRangeMiles = parsePositiveNumber(
    tcoData.officialRange
    || tcoData.wltpMiles
    || car.officialRange
    || car.wltpMiles
  );

  let milesPerKWh = suppliedMilesPerKWh;
  let efficiencySource = suppliedMilesPerKWh ? 'provided-mi-per-kwh' : 'model-default';

  if (!milesPerKWh && suppliedKWhPerMile) {
    milesPerKWh = 1 / suppliedKWhPerMile;
    efficiencySource = 'provided-kwh-per-mile';
  }

  if (!milesPerKWh && batteryKWh && (realRangeMiles || officialRangeMiles)) {
    const usableRange = realRangeMiles || officialRangeMiles * 0.85;
    milesPerKWh = usableRange / batteryKWh;
    efficiencySource = realRangeMiles ? 'real-range' : 'wltp-range-adjusted';
  }

  if (!milesPerKWh) {
    milesPerKWh = getDefaultEVMilesPerKWh(carName);
  }

  const suppliedElectricityPrice = parsePositiveNumber(
    tcoData.electricityPricePerKWh
    || tcoData.electricityPencePerKWh
    || car.electricityPricePerKWh
    || car.electricityPencePerKWh
  );
  const electricityPricePerKWh = suppliedElectricityPrice
    ? (suppliedElectricityPrice > 2 ? suppliedElectricityPrice / 100 : suppliedElectricityPrice)
    : ELECTRICITY_PRICE_PER_KWH;
  const annualKWh = annualMiles / milesPerKWh;
  const costPerMile = electricityPricePerKWh / milesPerKWh;

  return {
    realMPG: null,
    officialMPG: 0,
    gapFactor: null,
    fuelCost: Math.round(annualKWh * electricityPricePerKWh),
    costPerMile: Math.round(costPerMile * 1000) / 1000,
    milesPerKWh: Math.round(milesPerKWh * 10) / 10,
    kWhPerMile: Math.round((1 / milesPerKWh) * 1000) / 1000,
    electricityPricePerKWh,
    electricityPriceSource: tcoData.electricityPriceSource || ELECTRICITY_PRICE_SOURCE,
    electricityPriceDate: tcoData.electricityPriceDate || ELECTRICITY_PRICE_DATE,
    efficiencySource,
  };
};

/**
 * Parse engine capacity into cc when available.
 */
const parseEngineCapacityCc = (value) => {
  if (value == null || value === '') return 0;

  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return 0;
    return value < 100 ? Math.round(value * 1000) : Math.round(value);
  }

  const valueLower = String(value).toLowerCase();
  const match = valueLower.match(/(\d+(?:\.\d+)?)\s*(cc|l|litre|liter)?/);
  if (!match) return 0;

  const numericValue = Number(match[1]);
  if (!Number.isFinite(numericValue) || numericValue <= 0) return 0;

  const unit = match[2] || '';
  if (unit === 'cc' || numericValue >= 100) {
    return Math.round(numericValue);
  }

  return Math.round(numericValue * 1000);
};

/**
 * Calculate VED (Vehicle Excise Duty) tax
 * Handles 2026 rates, EV standard-rate rules, and Expensive Car Supplement.
 * 
 * @param {string} fuelType - Fuel type
 * @param {number} originalMSRP - Original list price when new
 * @param {number} registrationYear - Year of registration
 * @param {number} co2Emissions - CO2 emissions (g/km)
 * @param {number|string} engineCapacityCc - Engine capacity for pre-2001 cars
 * @returns {number} Annual VED cost
 */
const calculateVED = (fuelType, originalMSRP, registrationYear, co2Emissions, engineCapacityCc = 0) => {
  const isElectric = isEV('', fuelType);
  const currentDate = new Date();
  const evExemptUntil = new Date(vedBands.evExemptUntil || '2025-04-01');
  const regYear = parseInt(registrationYear, 10);
  const hasRegistrationYear = Number.isFinite(regYear);

  // Pre-2001: engine-size based. If engine size is missing, use the higher
  // rate as the conservative fallback rather than underestimating ownership cost.
  if (hasRegistrationYear && regYear < 2001) {
    const engineCc = parseEngineCapacityCc(engineCapacityCc);
    const smallEngineRate = vedBands.bands?.pre2001?.upTo1549cc || 230;
    const largeEngineRate = vedBands.bands?.pre2001?.over1549cc || 375;
    return engineCc > 0 && engineCc <= 1549 ? smallEngineRate : largeEngineRate;
  }

  // Post-2017: Standard rate for most cars
  if (hasRegistrationYear && regYear >= 2017) {
    let ved = isElectric && currentDate >= evExemptUntil
      ? (vedBands.evRate || vedBands.standardRate || 200)
      : (vedBands.standardRate || 200);

    // Expensive Car Supplement: applies for 5 years from the second licence.
    // Critical: Check original MSRP, not current used price
    const threshold = isElectric
      ? (vedBands.electricWealthTaxThreshold || 50000)
      : (vedBands.wealthTaxThreshold || 40000);
    const evBeforeSupplement = isElectric && regYear < 2025;
    if (originalMSRP && originalMSRP > threshold && !evBeforeSupplement) {
      const yearsSinceRegistration = currentDate.getFullYear() - regYear;
      if (yearsSinceRegistration >= 1 && yearsSinceRegistration <= (vedBands.wealthTaxYears || 5)) {
        ved += (vedBands.wealthTaxAmount || 440);
      }
    }

    return ved;
  }

  // 2001-2017: CO2-based banded rate (DVLA bands A–M)
  if (co2Emissions && co2Emissions > 0) {
    const bandRates = vedBands.bands?.['2001to2017'] || {};
    const thresholds = bandRates.co2Thresholds || [];
    const match = thresholds.find(t => co2Emissions <= t.maxCo2);
    if (match) {
      const rate = bandRates[match.band];
      if (rate !== undefined) return rate;
    }
  }

  // No CO2 data available — use standard rate as conservative fallback
  return vedBands.standardRate || 200;
};

/**
 * Calculate insurance score
 * ABI Group ratings (1-50), inverted: lower group = higher score
 * 
 * @param {number} insuranceGroup - ABI insurance group (1-50)
 * @returns {object} Insurance score and estimated annual cost
 */
const calculateInsuranceScore = (insuranceGroup) => {
  if (!insuranceGroup || insuranceGroup < 1 || insuranceGroup > 50) {
    return { score: 25, annualCost: 800 }; // Default mid-range
  }

  // Formula: Score_ins = 50 - GroupNumber
  // Group 1 = 49 points, Group 50 = 0 points
  const score = 50 - insuranceGroup;

  // Estimate annual cost based on group
  // Group 1: ~£425/year, Group 50: ~£3,000+/year
  const baseCost = 425;
  const costPerGroup = (3000 - 425) / 49;
  const annualCost = baseCost + (costPerGroup * (insuranceGroup - 1));

  return {
    score: score * 2, // Scale to 0-100 (0-50 * 2)
    annualCost: Math.round(annualCost)
  };
};

/**
 * Calculate maintenance cost based on brand tier
 * 
 * @param {string} make - Car make/brand
 * @param {boolean} isElectric - Whether car is electric
 * @returns {object} Maintenance cost and tier
 */
const calculateMaintenanceCost = (make, isElectric = false) => {
  if (!make) {
    return { annualCost: 300, tier: 'unknown' };
  }

  const makeLower = make.toLowerCase();

  // Check EV tier first
  if (isElectric && maintenanceTiers.evTier) {
    const evBrands = maintenanceTiers.evTier.brands || [];
    if (evBrands.some(brand => makeLower.includes(brand.toLowerCase()))) {
      return {
        annualCost: maintenanceTiers.evTier.annualCost.average || 250,
        tier: 'ev',
        min: maintenanceTiers.evTier.annualCost.min || 100,
        max: maintenanceTiers.evTier.annualCost.max || 400
      };
    }
  }

  // Check regular tiers
  for (const [tierKey, tierData] of Object.entries(maintenanceTiers)) {
    if (tierKey === 'evTier') continue;
    
    const brands = tierData.brands || [];
    if (brands.some(brand => makeLower.includes(brand.toLowerCase()))) {
      return {
        annualCost: tierData.annualCost.average || 300,
        tier: tierKey,
        min: tierData.annualCost.min || 170,
        max: tierData.annualCost.max || 900
      };
    }
  }

  // Default to tier 2 (mid cost)
  return {
    annualCost: maintenanceTiers.tier2?.annualCost?.average || 320,
    tier: 'tier2',
    min: maintenanceTiers.tier2?.annualCost?.min || 280,
    max: maintenanceTiers.tier2?.annualCost?.max || 360
  };
};

/**
 * Fetch TCO data from Gemini AI
 * 
 * @param {string[]} carNames - Array of car names
 * @returns {object} TCO data keyed by car name
 */
const fetchTCOData = async (carNames, carData = []) => {
  if (!carNames || carNames.length === 0) {
    return {};
  }

  const tcoDataMap = {};

  try {
    // PHASE 1: EEA WLTP lookup (static, real certified figures)
    console.log('⚡ Phase 1: Looking up EEA WLTP certified figures...');

    for (let i = 0; i < carNames.length; i++) {
      const carName = carNames[i];
      const carInfo = carData[i] || {};
      const fuelType = carInfo.fuelType || '';

      const wltpResult = lookupWLTP(carName, carInfo.engineType, fuelType);
      if (wltpResult) {
        tcoDataMap[carName.toLowerCase()] = {
          officialMPG: wltpResult.wltpMPG,
          realMPG: 0,  // calculated later via calculateRealMPG()
          co2Emissions: wltpResult.co2Gkm,
          fuelType: wltpResult.fuelType || fuelType || 'petrol',
          engineType: carInfo.engineType || 'petrol',
          insuranceGroup: carInfo.insuranceGroup || 25,
          dataSource: 'EEA_WLTP'
        };
        console.log(`⚡ WLTP certified data for ${carName}: ${wltpResult.wltpMPG} mpg, ${wltpResult.co2Gkm} g/km CO2`);
      }
    }

    // PHASE 2: Try Honest John for remaining cars
    console.log('🔍 Phase 2: Attempting to fetch real MPG from Honest John...');

    for (let i = 0; i < carNames.length; i++) {
      const carName = carNames[i];
      const carInfo = carData[i] || {};
      const year = carInfo.year || carInfo.registrationYear || null;
      const fuelType = carInfo.fuelType || '';

      // Skip cars already resolved by WLTP (Phase 1)
      if (tcoDataMap[carName.toLowerCase()]) {
        continue;
      }

      // Try Honest John first
      const hjData = await fetchHonestJohnData(carName, year, fuelType);

      if (hjData && hjData.realMPG) {
        // Use real Honest John data
        tcoDataMap[carName.toLowerCase()] = {
          officialMPG: hjData.realMPG.official || 0,
          realMPG: hjData.realMPG.real || 0,
          engineType: carInfo.engineType || 'petrol',
          insuranceGroup: carInfo.insuranceGroup || 25,
          co2Emissions: carInfo.co2Emissions || 0,
          fuelType: fuelType || 'petrol',
          dataSource: 'HONEST_JOHN',
          hjSampleSize: hjData.realMPG.sampleSize || 0,
          hjPercentage: hjData.realMPG.percentage || 0
        };
        console.log(`✅ Using Honest John real MPG for ${carName}: ${hjData.realMPG.real} mpg (${hjData.realMPG.sampleSize} samples)`);
      } else if (hjData && hjData.realRange) {
        // EV range data
        tcoDataMap[carName.toLowerCase()] = {
          officialMPG: 0,
          realMPG: 0,
          realRange: hjData.realRange,
          officialRange: hjData.officialRange || hjData.realRange,
          engineType: 'electric',
          insuranceGroup: carInfo.insuranceGroup || 25,
          co2Emissions: 0,
          fuelType: 'electric',
          dataSource: 'HONEST_JOHN'
        };
        console.log(`✅ Using Honest John real range for ${carName}: ${hjData.realRange} miles`);
      }

      // Small delay to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 300));
    }

    // Fallback to Gemini for cars without Honest John data
    const missingCars = carNames.filter(name => !tcoDataMap[name.toLowerCase()]);

    if (missingCars.length > 0 && ai) {
      console.log(`⚠️  Falling back to Gemini AI for ${missingCars.length} car(s): ${missingCars.join(', ')}`);

      const prompt = `You are a UK car ownership cost expert.

For these car models, provide Total Cost of Ownership (TCO) data:

${missingCars.map((name, i) => `${i + 1}. ${name}`).join('\n')}

For each car, provide:
1. Official WLTP MPG (miles per gallon)
2. Real-world MPG (estimate based on Honest John data patterns)
3. Engine type (petrol turbo, hybrid, diesel, electric, etc.)
4. Insurance group (1-50, ABI rating)
5. CO2 emissions (g/km) if available
6. Fuel type (petrol, diesel, hybrid, electric)

Return JSON array:
[
  {
    "carName": "exact car name",
    "officialMPG": 57,
    "realMPG": 45,
    "engineType": "petrol turbo",
    "insuranceGroup": 12,
    "co2Emissions": 120,
    "fuelType": "petrol"
  }
]

Base on actual UK data. Return JSON only.`;

    const response = await ai.models.generateContent({
      model: getLLMModel(),
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        temperature: 0.2,
        maxOutputTokens: 3000
      }
    });

    if (!response.text) {
      return {};
    }

    const tcoDataArray = JSON.parse(response.text.trim());

    if (Array.isArray(tcoDataArray)) {
      tcoDataArray.forEach(item => {
        if (item.carName) {
          const nameLower = (item.carName || '').toLowerCase();
          const fuelTypeLower = (item.fuelType || '').toLowerCase();
          // Detect actual PHEVs by name OR by Gemini's fuelType response
          const isActualPHEV =
            nameLower.includes('phev') || nameLower.includes('plug-in') || nameLower.includes('plug in') ||
            fuelTypeLower.includes('phev') || fuelTypeLower.includes('plug-in') || fuelTypeLower.includes('plug in');
          // HEV (self-charging hybrid) real-world MPG is physically capped at ~80 mpg.
          // Values above this almost always mean Gemini confused the car with its PHEV sibling.
          const HEV_MPG_CAP = 80;
          let officialMPG = item.officialMPG || 0;
          let realMPG = item.realMPG || 0;
          if (!isActualPHEV && (officialMPG > HEV_MPG_CAP || realMPG > HEV_MPG_CAP)) {
            console.warn(`⚠️  PHEV MPG guard triggered for "${item.carName}": Gemini returned official=${officialMPG} real=${realMPG} fuelType="${item.fuelType}" — capping at HEV max`);
            // Correct to realistic HEV figures
            if (fuelTypeLower.includes('diesel')) {
              officialMPG = Math.min(officialMPG, 65);
              realMPG = Math.min(realMPG, 55);
            } else {
              // Petrol hybrid (HEV): realistic ceiling is 80 official / 60 real
              officialMPG = Math.min(officialMPG, HEV_MPG_CAP);
              realMPG = Math.min(realMPG, 60);
            }
          }
          tcoDataMap[nameLower] = {
            officialMPG,
            realMPG,
            engineType: item.engineType || 'petrol',
            insuranceGroup: item.insuranceGroup || 25,
            co2Emissions: item.co2Emissions || 0,
            fuelType: item.fuelType || 'petrol',
            dataSource: 'GEMINI_AI'
          };
          console.log(`🤖 Using Gemini AI estimate for ${item.carName}: ${realMPG} mpg${!isActualPHEV && item.realMPG !== realMPG ? ' (PHEV-capped)' : ''}`);
        }
      });
    }
    }

    return tcoDataMap;
  } catch (error) {
    console.error('Error fetching TCO data:', error.message);
    return tcoDataMap; // Return partial results if any
  }
};

/**
 * Calculate TCO score (S_m)
 * Formula: S_m = Norm(Cost_fuel) + Norm(Cost_tax) + Norm(Cost_ins) + Norm(Cost_maint) + Norm(Cost_depreciation)
 * All costs normalized to 0-100 (inverted: lower cost = higher score)
 *
 * @param {object} car - Car data object
 * @param {object} tcoData - TCO data (from fetchTCOData or passed in)
 * @param {number} annualMiles - Annual mileage (default 10,000)
 * @param {object|null} financialResult - Pre-computed result from calculateFinancialScore (avoids extra Gemini call in batch mode)
 * @returns {object} TCO score S_m (0-100) with full cost breakdown
 */
export const calculateTCOScore = async (car, tcoData = null, annualMiles = ANNUAL_MILEAGE, financialResult = null) => {
  const carName = car.car || car.name || '';
  const make = car.make || carName.split(' ')[0] || '';
  const carOriginalMSRP = car.originalMSRP || car.originalPrice || 0;
  const currentYear = new Date().getFullYear();
  const parsedRegistrationYear = parseInt(car.registrationYear || car.year || car.modelYear || '', 10);
  const parsedAge = Number(car.age);
  const hasExplicitAge = car.age != null && Number.isFinite(parsedAge);
  const registrationYear = Number.isFinite(parsedRegistrationYear)
    ? parsedRegistrationYear
    : (hasExplicitAge ? currentYear - parsedAge : currentYear - 5);
  const carAge = Math.max(
    1,
    hasExplicitAge
      ? parsedAge
      : (Number.isFinite(parsedRegistrationYear) ? currentYear - parsedRegistrationYear : 3)
  );

  // Fetch TCO data if not provided or empty
  let tcoDataForCar = tcoData;
  if (!tcoDataForCar || (typeof tcoDataForCar === 'object' && Object.keys(tcoDataForCar).length === 0)) {
    console.log(`Fetching TCO data for ${carName}...`);
    const tcoDataMap = await fetchTCOData([carName], [car]);
    tcoDataForCar = tcoDataMap[carName.toLowerCase()] || {};
    console.log(`TCO data fetched for ${carName}:`, Object.keys(tcoDataForCar).length > 0 ? 'Found' : 'Not found');
  }

  // Generation-aware EV detection. When a model has an electric variant as
  // a separate generation (e.g. Fiat 500 "electric" gen code, MG MG4 "ev" etc.)
  // the base carName alone ("Fiat 500") doesn't trigger isEV — it falls back
  // to petrol defaults and wrongly computes £1,600/yr of "fuel cost" for a BEV.
  // Check the gen code for "electric"/"ev" keywords and force EV path.
  const genCode = (car.generation?.code || '').toLowerCase();
  const genDisplayName = (car.generation?.displayName || '').toLowerCase();
  const genIndicatesEV = /\b(ev\d*|electric|bev)\b/.test(genCode)
                       || /\b(ev\d*|electric|bev)\b/.test(genDisplayName);
  const fuelType = genIndicatesEV ? 'electric' : (tcoDataForCar.fuelType || car.fuelType || 'petrol');
  const isElectric = genIndicatesEV || isEV(carName, fuelType);
  
  // Use TCO data if available, otherwise use defaults based on make/model
  const officialMPG = tcoDataForCar.officialMPG || car.officialMPG || getDefaultMPG(make, fuelType);
  const engineType = tcoDataForCar.engineType || car.engineType || (isElectric ? 'electric' : 'petrol');
  const insuranceGroup = tcoDataForCar.insuranceGroup || car.insuranceGroup ||
    lookupInsuranceGroup(carName, engineType) || getDefaultInsuranceGroup(make, carName);
  const co2Emissions = tcoDataForCar.co2Emissions || car.co2Emissions || 0;
  
  // Log what we're using for debugging
  if (!tcoDataForCar || Object.keys(tcoDataForCar).length === 0) {
    console.log(`Using defaults for ${carName}: MPG=${officialMPG}, Insurance Group=${insuranceGroup}, Fuel=${fuelType}`);
  }

  // Fetch live fuel prices (cached; near-instant after first call)
  const fuelPrices = await getFuelPrices();
  const isDiesel = (engineType || '').toLowerCase().includes('diesel');
  const pricePerLitre = isDiesel ? fuelPrices.dieselPerLitre : fuelPrices.petrolPerLitre;

  // Calculate fuel cost (Real MPG) — carName enables model-specific gap lookup
  const fuelData = isElectric
    ? calculateElectricityCost(car, tcoDataForCar, annualMiles)
    : calculateRealMPG(officialMPG, engineType, annualMiles, carName, pricePerLitre);
  const fuelCost = fuelData.fuelCost;

  // Calculate insurance cost
  const insuranceData = calculateInsuranceScore(insuranceGroup);
  const insuranceCost = insuranceData.annualCost;

  // Calculate maintenance cost
  const maintenanceData = calculateMaintenanceCost(make, isElectric);
  const maintenanceCost = maintenanceData.annualCost;

  // Calculate annual depreciation cost
  // Reuse pre-computed result if available (batch mode), otherwise fetch now
  let depreciationResult = financialResult;
  if (!depreciationResult) {
    depreciationResult = await calculateFinancialScore(car, null, 'value');
  }

  const depreciationMSRP = depreciationResult.breakdown?.originalMSRP || 0;
  const depreciationPct = depreciationResult.depreciationPct || 0;
  const vedMSRP = carOriginalMSRP || tcoDataForCar.originalMSRP || depreciationMSRP;
  const engineCapacityCc = car.engineCapacity
    || car.engineCc
    || car.engineCC
    || car.engineSizeCc
    || car.engineSize
    || tcoDataForCar.engineCapacity
    || tcoDataForCar.engineCc
    || tcoDataForCar.engineSizeCc
    || tcoDataForCar.engineSize;

  // Calculate VED tax after financial scoring so expensive-car supplement can
  // use the best available original list price.
  const vedCost = calculateVED(fuelType, vedMSRP, registrationYear, co2Emissions, engineCapacityCc);

  // Annual depreciation — MARGINAL formula (what the buyer loses over the next 3 years)
  //   currentValue = MSRP × (1 − currentDep%)
  //   futureValue  = MSRP × (1 − futureDep%)   [3 years from now, calibrated curves]
  //   annualCost   = (currentValue − futureValue) / 3
  //
  // This is correct because early steep depreciation has already been absorbed by the
  // current owner.  Dividing *total* depreciation from new by carAge significantly
  // overestimates annual cost for older cars (e.g. 2× too high for a 5-year-old car).
  const currentValue = depreciationMSRP > 0
    ? Math.round(depreciationMSRP * (1 - depreciationPct / 100))
    : 0;
  const futureValue = depreciationResult.breakdown?.futureValueEstimate ?? -1;

  let annualDepreciationCost;
  if (currentValue > 0 && futureValue >= 0 && currentValue > futureValue) {
    // Preferred path: use calibrated marginal depreciation
    annualDepreciationCost = Math.round((currentValue - futureValue) / 3);
  } else if (depreciationMSRP > 0) {
    // Fallback: legacy formula (used only when futureValue is unavailable)
    annualDepreciationCost = Math.round((depreciationMSRP * depreciationPct / 100) / Math.max(carAge, 1));
  } else {
    annualDepreciationCost = 0;
  }

  // Total annual cost (now includes depreciation)
  const totalAnnualCost = fuelCost + vedCost + insuranceCost + maintenanceCost + annualDepreciationCost;

  // Normalize each cost component (inverted: lower = better)
  // Ranges reflect realistic UK annual costs. Fuel max was previously £2000
  // but any mid-size SUV / low-MPG car doing 8k+ miles at 2026 pump prices
  // already exceeds that, so everyone clustered at the ceiling (and, before
  // the clamp fix, went negative). £2500 gives headroom.
  const costRanges = {
    fuel: { min: 0, max: 2500 },           // £0-£2500/year
    tax: { min: 0, max: 1000 },            // £0-£1000/year
    insurance: { min: 400, max: 3000 },    // £400-£3000/year
    maintenance: { min: 100, max: 900 },   // £100-£900/year
    depreciation: { min: 500, max: 8000 }  // £500-£8000/year
  };

  const fuelScore = minMaxNormalize(fuelCost, costRanges.fuel.min, costRanges.fuel.max, true);
  const taxScore = minMaxNormalize(vedCost, costRanges.tax.min, costRanges.tax.max, true);
  const insuranceScore = minMaxNormalize(insuranceCost, costRanges.insurance.min, costRanges.insurance.max, true);
  const maintenanceScore = minMaxNormalize(maintenanceCost, costRanges.maintenance.min, costRanges.maintenance.max, true);
  // Default 50 (neutral) when no pricing data available
  const depreciationScore = annualDepreciationCost > 0
    ? minMaxNormalize(annualDepreciationCost, costRanges.depreciation.min, costRanges.depreciation.max, true)
    : 50;

  // Confidence-weighted blend. Fuel dominates — MPG is the data we have
  // highest confidence in (WLTP + model-specific real-world gap + live
  // GOV.UK pump prices) and is the cost buyers feel every week.
  //
  // Depreciation is INTENTIONALLY omitted from sM. The top-level VSS formula
  // already has a dedicated sD axis weighted 0.15 — including depreciation
  // here too would double-count it (previously ~18.5% of VSS vs. the intended
  // 15%). Old sM depreciation weight (0.10) redistributed pro-rata across the
  // remaining signals so sM still sums to 1.0.
  //
  //   Fuel 72% — core monthly pain, solid data.
  //   Tax 11% — exact HMRC bands, but small absolute £.
  //   Maintenance 11% — brand-tier average only (£170–900 band).
  //   Insurance 6% — synthetic formula from ABI group, not real quotes;
  //                  lowest confidence sub-signal.
  const TCO_SUB_WEIGHTS = {
    fuel: 0.72,
    tax: 0.11,
    maintenance: 0.11,
    insurance: 0.06,
  };
  let sM = (fuelScore * TCO_SUB_WEIGHTS.fuel)
         + (maintenanceScore * TCO_SUB_WEIGHTS.maintenance)
         + (insuranceScore * TCO_SUB_WEIGHTS.insurance)
         + (taxScore * TCO_SUB_WEIGHTS.tax);
  
  // Ensure score is valid (not NaN or 0)
  if (!sM || isNaN(sM) || sM === 0) {
    sM = 50; // Default mid-range if calculation fails
  }

  return {
    sM: sM, // 0-100 scale
    sMNormalized: sM / 10, // 0-10 scale for compatibility
    totalAnnualCost: totalAnnualCost,
    breakdown: {
      fuelCost: fuelCost,
      vedCost: vedCost,
      insuranceCost: insuranceCost,
      maintenanceCost: maintenanceCost,
      depreciationCost: annualDepreciationCost,
      fuelScore: fuelScore,
      taxScore: taxScore,
      insuranceScore: insuranceScore,
      maintenanceScore: maintenanceScore,
      depreciationScore: depreciationScore,
      realMPG: fuelData.realMPG,
      officialMPG: officialMPG,
      realWorldGapFactor: fuelData.gapFactor,
      fuelPricePerLitre: isElectric ? null : pricePerLitre,
      fuelPriceSource: isElectric ? fuelData.electricityPriceSource : fuelPrices.source,
      fuelPriceDate: isElectric ? fuelData.electricityPriceDate : fuelPrices.date,
      electricityPricePerKWh: fuelData.electricityPricePerKWh || null,
      milesPerKWh: fuelData.milesPerKWh || null,
      kWhPerMile: fuelData.kWhPerMile || null,
      evEfficiencySource: fuelData.efficiencySource || null,
      insuranceGroup: insuranceGroup,
      dataSource: tcoDataForCar.dataSource || 'DEFAULT',
      depreciationPct: depreciationPct,
      originalMSRP: depreciationMSRP,
      currentValue: currentValue,
      futureValue: futureValue >= 0 ? futureValue : null,
      carAge: carAge
    }
  };
};

/**
 * Batch calculate TCO scores for multiple cars
 * 
 * @param {object[]} cars - Array of car objects
 * @param {number} annualMiles - Annual mileage
 * @returns {object} TCO scores keyed by car name
 */
export const calculateTCOScoresBatch = async (cars, annualMiles = ANNUAL_MILEAGE) => {
  if (!cars || cars.length === 0) {
    return {};
  }

  const carNames = cars.map(car => car.car || car.name || '').filter(Boolean);

  // Fetch TCO data for all cars at once (WLTP → Honest John → Gemini)
  const tcoDataMap = await fetchTCOData(carNames, cars);

  // Pre-fetch depreciation/financial data for all cars in one batch Gemini call
  // This avoids N separate Gemini calls when calculateTCOScore runs per car
  const financialScoreMap = await calculateFinancialScoresBatch(cars, 'value');

  // Calculate scores for each car
  const scores = {};

  for (const car of cars) {
    const carName = car.car || car.name || '';
    if (!carName) continue;

    const tcoData = tcoDataMap[carName.toLowerCase()] || null;
    const financialResult = financialScoreMap[carName.toLowerCase()] || null;
    const result = await calculateTCOScore(car, tcoData, annualMiles, financialResult);

    scores[carName.toLowerCase()] = result;
  }

  return scores;
};
