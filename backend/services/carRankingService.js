import { scrapeReddit } from '../scrapers/redditScraper.js';
import { scrapeForums } from '../scrapers/forumScraper.js';
import { scrapeTwitter } from '../scrapers/twitterScraper.js';
import { scrapeYouTube } from '../scrapers/youtubeScraper.js';
import { scrapeUKBlogs } from '../scrapers/ukBlogsScraper.js';
import { aggregateRecommendations, normalizeCarName } from './dataAggregator.js';
import { enhanceCarsWithGemini, enhanceWorstCarsWithGemini, validateDisplayCarsWithGemini } from './geminiValidator.js';
import { buildDatabaseCandidates } from '../utils/carDatabase.js';
import { getUKSalesData, getUKBuyingPreferences } from './ukSalesDataService.js';
import { getReliabilityRatings, getValueRatings, getEnhancedReliabilityScores } from './reliabilityDataService.js';
import { getEnhancedFinancialScores } from './ukSalesDataService.js';
import { calculateReliabilityScore, getUKRecallEntry, getUKRecallModel, classifyConcern } from './reliabilityEngine.js';
import { calculateFinancialScore } from './financialEngine.js';
import { calculateTCOScore } from './tcoEngine.js';
import { calculateVSS } from './vssCalculator.js';
import { getCache, setCache, hasCache, getTopCarsCacheKey } from '../utils/cache.js';
import { writeFileSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const KNOWN_FAULTS_FILE = join(__dirname, '../data/knownFaults.json');

/**
 * Ranking algorithm using Vehicle Suitability Score (VSS) framework
 * Based on UK Vehicle Valuation Framework report
 * - Reliability (S_r): 50% - MOT data, sentiment, known faults. Primary driver
 *                     of "best used car to buy" — a buyer's #1 concern is
 *                     whether the car will break on them.
 * - Depreciation (S_d): 25% - Depreciation curves, residual value, EV volatility
 * - TCO (S_m): 25% - Real MPG, VED tax, insurance, maintenance. Previously 35%
 *                   but fuel-sub-score calibration was under-rewarding mid-size
 *                   ICE cars and dragging genuinely reliable models below 6.0.
 */

/**
 * Apply z-score normalisation across a pool of scored cars.
 * Mutates the array: each entry gets `rawTotalScore` (preserved) and a new
 * `totalScore` that re-expresses the car relative to the pool's mean/stddev.
 *
 * Ordering is preserved (monotonic transform), but the top-of-list no longer
 * bunches at ~7 and the bottom doesn't compress at ~5 — users see real spread.
 */
const applyZScoreNormalization = (cars) => {
  if (!cars || cars.length < 2) return;

  const vssScores = cars.map(c => c.totalScore).filter(n => Number.isFinite(n));
  if (vssScores.length < 2) return;

  const mean = vssScores.reduce((a, b) => a + b, 0) / vssScores.length;
  const variance = vssScores.reduce((a, b) => a + (b - mean) ** 2, 0) / vssScores.length;
  const std = Math.sqrt(variance);
  if (std < 0.01) return; // degenerate pool — leave scores alone

  for (const car of cars) {
    if (!Number.isFinite(car.totalScore)) continue;
    car.rawTotalScore = car.totalScore;
    const z = (car.totalScore - mean) / std;
    car.totalScore = Math.max(0, Math.min(10, 5 + z * 1.2));
    // Round to 2dp like the original scores
    car.totalScore = Math.round(car.totalScore * 100) / 100;
  }
};

const WEIGHTS = {
  reliability: 0.50,   // S_r — the dominant signal for "should I buy this
                       //       used car?". Carried by MOT pass rate (33M
                       //       tests) and catalogued faults/recalls.
  tco: 0.25,           // S_m — running costs. Fuel dominates the internal
                       //       blend (72%) so MPG is the single biggest
                       //       lever inside this pillar.
  depreciation: 0.25   // S_d — live AutoTrader prices for 559 models is
                       //       our most confident financial signal;
                       //       rewards cars that actually hold value.
};
// Effective weight of fuel cost in the final VSS:
//   fuel × TCO  =  0.72 × 0.25  ≈  18%   (still the biggest sub-lever
//                                         inside TCO, but no longer bullying
//                                         reliability out of the top spot)

/**
 * Normalize scores to 0-10 scale
 */
const normalizeScore = (score, maxScore) => {
  if (maxScore === 0) return 0;
  return Math.min(10, (score / maxScore) * 10);
};

/**
 * Load known faults database
 * Returns array of faults or empty array if file doesn't exist
 */
const loadKnownFaults = () => {
  try {
    if (!existsSync(KNOWN_FAULTS_FILE)) {
      console.warn('Known faults file not found:', KNOWN_FAULTS_FILE);
      return [];
    }

    const fileContent = readFileSync(KNOWN_FAULTS_FILE, 'utf8');
    const data = JSON.parse(fileContent);

    // Handle both old format (array) and new format (object with faults array)
    const faults = Array.isArray(data) ? data : (data.faults || []);
    console.log(`✅ Loaded ${faults.length} known faults from database`);
    return faults;
  } catch (error) {
    console.error('Error loading known faults:', error);
    return [];
  }
};

/**
 * Check if a car has critical faults (penalty <= -10)
 * Returns { hasCriticalFault: boolean, faults: array, totalPenalty: number }
 */
const checkCarForCriticalFaults = (carName, variant = '', knownFaults = [], criticalPenaltyThreshold = -10) => {
  if (!knownFaults || knownFaults.length === 0) {
    return { hasCriticalFault: false, faults: [], totalPenalty: 0 };
  }

  const carNameLower = carName.toLowerCase();
  const variantLower = variant.toLowerCase();

  // Extract make from car name (first word)
  const makeMatch = carName.match(/^([a-z\-]+)/i);
  const make = makeMatch ? makeMatch[1].toLowerCase() : '';

  // Find matching faults
  const matchingFaults = knownFaults.filter(fault => {
    if (!fault.make) return false;

    const makeLower = fault.make.toLowerCase();

    // Make must match
    if (!carNameLower.includes(makeLower)) {
      return false;
    }

    // If fault has affected models, check if car name matches any
    if (fault.affectedModels && fault.affectedModels.length > 0) {
      const modelMatches = fault.affectedModels.some(model =>
        carNameLower.includes(model.toLowerCase())
      );
      if (!modelMatches) {
        return false;
      }
    }

    // If fault has specific engine/variant, check if it matches
    if (fault.engine && variant) {
      const engineLower = fault.engine.toLowerCase();
      // Check if variant contains the engine code
      if (!variantLower.includes(engineLower) &&
          !engineLower.includes(variantLower.split(' ')[0])) {
        return false;
      }
    }

    return true;
  });

  // Calculate total penalty
  const totalPenalty = matchingFaults.reduce((sum, fault) => sum + (fault.penalty || 0), 0);

  // Critical if any single fault crosses the threshold, or the combined load
  // is roughly 1.5x the single-fault threshold. With the default -10, that is
  // the historical -15 aggregate cutoff.
  const aggregateCriticalThreshold = criticalPenaltyThreshold * 1.5;
  const hasCriticalFault = matchingFaults.some(f => f.penalty <= criticalPenaltyThreshold)
    || totalPenalty <= aggregateCriticalThreshold;

  return {
    hasCriticalFault,
    faults: matchingFaults,
    totalPenalty
  };
};

/**
 * Filter out cars with critical faults from top recommendations
 * Logs warnings for any cars removed
 */
const getStoredKnownFaultPenalty = (car) => {
  const br = car?.reliabilityBreakdown || {};
  const value = br.knownFaultPenaltyRaw ?? br.knownFaultPenalty;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
};

export const filterCarsWithCriticalFaults = (cars, criticalPenaltyThreshold = -10) => {
  const knownFaults = loadKnownFaults();

  if (knownFaults.length === 0) {
    console.warn('⚠️ No known faults database loaded - skipping fault validation');
    return cars;
  }

  const filteredCars = [];
  const removedCars = [];

  for (const car of cars) {
    const carName = car.name || car.car;
    const variant = car.recommendedVariant || car.variant || '';

    // Scored rows already carry the generation/fuel-aware fault load from
    // reliabilityEngine. Trust that first; the catalogue fallback below is
    // intentionally broader and is only for unscored/stale rows.
    const storedKnownFaultPenalty = getStoredKnownFaultPenalty(car);
    if (storedKnownFaultPenalty !== null) {
      if (storedKnownFaultPenalty <= criticalPenaltyThreshold) {
        console.warn(`❌ REMOVED from top cars: ${carName} ${variant}`);
        console.warn(`   Reason: Scored known-fault penalty ${storedKnownFaultPenalty}`);
        removedCars.push({
          car: carName,
          variant,
          hasCriticalFault: true,
          faults: [],
          totalPenalty: storedKnownFaultPenalty
        });
      } else {
        if (storedKnownFaultPenalty < 0) {
          console.log(`⚠️ WARNING: ${carName} has known faults (scored penalty: ${storedKnownFaultPenalty})`);
        }
        filteredCars.push(car);
      }
      continue;
    }

    const faultCheck = checkCarForCriticalFaults(carName, variant, knownFaults, criticalPenaltyThreshold);

    if (faultCheck.hasCriticalFault) {
      console.warn(`❌ REMOVED from top cars: ${carName} ${variant}`);
      console.warn(`   Reason: Critical fault penalty ${faultCheck.totalPenalty}`);
      faultCheck.faults.forEach(fault => {
        console.warn(`   - ${fault.issue} (${fault.penalty}) - ${fault.severity}`);
      });
      removedCars.push({
        car: carName,
        variant,
        ...faultCheck
      });
    } else if (faultCheck.faults.length > 0 && faultCheck.totalPenalty < 0) {
      // Has faults but not critical - add warning but keep in list
      console.log(`⚠️ WARNING: ${carName} has known faults (penalty: ${faultCheck.totalPenalty})`);
      faultCheck.faults.forEach(fault => {
        console.log(`   - ${fault.issue} (${fault.penalty})`);
      });
      filteredCars.push(car);
    } else {
      // No faults or only positive adjustments
      filteredCars.push(car);
    }
  }

  if (removedCars.length > 0) {
    console.log(`\n🛡️ Fault Validation Summary:`);
    console.log(`   ✅ ${filteredCars.length} cars passed`);
    console.log(`   ❌ ${removedCars.length} cars removed (critical faults)`);
    console.log(`   📊 Total faults checked: ${knownFaults.length}\n`);
  }

  return filteredCars;
};

/**
 * Exclude cars that would render the red "critical" recall banner from the
 * top-cars list. Mirrors the isCritical logic in pages/CarPage.tsx so the
 * homepage can't recommend a car the car-detail page would mark as dangerous.
 *
 * A car is "critical" if for its recommended/best year OR any recent year:
 *   - topCategory is fire or any fire concern exists
 *   - topCategory is structural, OR structural ≥25% of breakdown
 *   - recalls ≥ 6 in the worst year
 *   - any free-text concern classifies as physical (fire/structural/engine
 *     — includes ICCU 12V loss, steering column bolt, lateral link, etc.)
 */
// Per-year critical check — returns { critical, reason, worstConcern }.
const isYearCritical = (entry) => {
  if (!entry) return { critical: false };
  const catBreakdown = entry.categoryBreakdown || {};
  const concerns = entry.topConcerns || [];
  const concernCats = concerns.map(classifyConcern);
  const isFireRisk = (catBreakdown.fire ?? 0) > 0 || concernCats.includes('fire');
  const hasPhysicalConcern = concernCats.some(c => ['fire','structural','engine'].includes(c));
  const critical = isFireRisk || hasPhysicalConcern;
  return {
    critical,
    recalls: entry.recalls,
    topCategory: entry.topCategory,
    reason: isFireRisk && !concernCats.includes('fire') ? `fire recall in year (${catBreakdown.fire}% of breakdown)` :
            hasPhysicalConcern ? concernCats.find(c => ['fire','structural','engine'].includes(c)) + ' concern' : '',
    worstConcern: concerns.find((c, i) => ['fire','structural','engine'].includes(concernCats[i])) || concerns[0],
  };
};

// Year-shift recall filter: if the given year is dirty, scan nearby recent
// years (2020–2024, the used-car sweet spot) for a clean one. Return a
// recommendedSafeYear if found.
const hasCriticalRecall = (carName, year) => {
  const givenYr = parseInt(String(year || '').match(/\d{4}/)?.[0] || '', 10);
  const primaryEntry = getUKRecallEntry(carName, year);
  const primary = isYearCritical(primaryEntry);

  // If caller passed a year AND it's clean, we're done.
  if (givenYr && !primary.critical && primaryEntry) {
    return { critical: false, safeYear: primaryEntry.year };
  }

  // Scan for a clean year within the used-car-buyable range (2018–2024),
  // preferring years closer to the "value sweet spot" (2020–2022) and,
  // failing that, the most recent clean year.
  const byYear = getUKRecallModel(carName);
  if (!byYear) {
    // No recall data at all — treat as safe. Default to 2022 as the used-car
    // sweet spot for 2026 buyers (3-4 year old = best value/reliability blend).
    return { critical: false, safeYear: givenYr ? String(givenYr) : '2022' };
  }

  // Used-car sweet spot: 3-5 year old (2021-2023 in 2026), then wider range.
  // Deliberately excluding 2024+ from the "safe year" pool — those are
  // effectively new-car prices, not a used-car recommendation, and we'd
  // rather exclude a model than send the user to a near-new forecourt.
  const preference = ['2022', '2021', '2023', '2020', '2019', '2018'];
  for (const y of preference) {
    const e = byYear[y];
    if (!e) continue;
    const v = isYearCritical(e);
    if (!v.critical) {
      return { critical: false, safeYear: y, shiftedFrom: givenYr ? String(givenYr) : null };
    }
  }

  // No clean year in range — genuinely exclude.
  return {
    critical: true,
    year: primaryEntry?.year,
    recalls: primaryEntry?.recalls,
    topCategory: primaryEntry?.topCategory,
    reason: primary.reason || 'all recent years flagged',
    worstConcern: primary.worstConcern,
  };
};

// Quality gate — excludes cars that scrape past the critical-recall filter
// but still have objective red flags: poor Parkers reviews, or lots of
// recalls across recent years (even if no single year is critical).
// Parkers rating is scaled 0-100 on the record (3.3/5 = 66, 3.6/5 = 72).
const PARKERS_MIN = 72;  // 3.6/5 — below this we consider "below-average review"
const CUMULATIVE_RECALL_MAX = 15;  // across recent 5 years; above this means a pattern

export const filterCarsWithLowQualitySignals = (cars) => {
  const kept = [];
  const removed = [];
  for (const car of cars) {
    const name = car.name || car.car;
    const parkersRating = car.reliabilityBreakdown?.parkersRating;
    const yr = car.recommendedYear || car.bestYear;

    // Cumulative recall count across the last 5 years
    const model = getUKRecallModel(name);
    let cumRecalls = 0;
    if (model) {
      const years = Object.keys(model).filter(y => parseInt(y) >= 2019 && parseInt(y) <= 2024);
      cumRecalls = years.reduce((sum, y) => sum + (model[y]?.recalls || 0), 0);
    }

    const reasons = [];
    if (parkersRating != null && parkersRating < PARKERS_MIN) {
      reasons.push(`parkers ${parkersRating} < ${PARKERS_MIN} (=${(parkersRating/20).toFixed(1)}/5)`);
    }
    if (cumRecalls > CUMULATIVE_RECALL_MAX) {
      reasons.push(`${cumRecalls} recalls across 2019-2024 (>${CUMULATIVE_RECALL_MAX})`);
    }

    if (reasons.length > 0) {
      console.warn(`❌ REMOVED (quality): ${name} ${yr || ''} — ${reasons.join('; ')}`);
      removed.push({ name, reasons });
    } else {
      kept.push(car);
    }
  }
  if (removed.length > 0) {
    console.log(`\n🛡️ Quality Gate Summary:`);
    console.log(`   ✅ ${kept.length} cars passed`);
    console.log(`   ❌ ${removed.length} cars removed (bad reviews / recall pile-up)\n`);
  }
  return kept;
};

// Carousel eligibility gate — strict "confident data, no gaps" version.
//
// Background: the loose version of this filter (≥10k MOT tests OR ≤-3 raw
// evidence, gen within 10 yrs) let cars through on ONE signal at a time and
// tolerated Gemini-synthesised Parkers ratings. That surfaced the Mercedes
// W206/H247 issue originally, and — after we patched that — left us with
// cars like VW T-Roc, BMW 1 Series F40, Audi Q3 F3 that had big MOT samples
// but zero catalogued faults (silent on the fault side, inflated reliability
// score). A buyer can't trust a "best used car to buy" recommendation that
// we've not actually seen the faults of.
//
// Strict bar — the car must pass ALL five:
//   1. ≥100k aggregate UK MOT tests (real fleet seen over time)
//   2. totalTests > 0 (aggregate lookup actually found the model)
//   3. Parkers rating is scraped from the real source, not Gemini-synthesised
//   4. At least one catalogued reliability signal — either knownFaultPenaltyRaw < 0
//      or the combined recall/NHTSA/fault penalty is ≤-2 (substantive evidence
//      that someone has investigated the car's reliability and logged issues)
//   5. Gen ended within the last 10 years (still a realistic used-car buy)
//   6. Depreciation score is anchored to scraped market pricing, not fallback
//
// This is deliberately harsh — it will drop cars with thin data even if they
// look fine on the surface — because the goal here is "confident, no gaps",
// not "most candidates". If the carousel ends up with only 4-5 cars, that's
// the honest count of models we can stand behind.
// MOT fleet bar is split by fuel type. The 100k ICE bar is calibrated against
// mainstream ICE models — a mature nameplate with 5+ years of real fleet data.
// EVs can't clear that bar on demographics alone (first-MOT-eligible EV cohort
// is mostly 2018-2021 models, per-model UK fleets of 5-50k vehicles), so it
// would silently exclude every EV regardless of quality. 10k is the "large
// sample" label elsewhere in reliabilityEngine.js and is well above the
// statistical floor (~500-1000 tests gives ±2-3% CI on pass rate).
const MIN_MOT_TESTS_ICE = 100_000;
const MIN_MOT_TESTS_EV = 10_000;
const MIN_COMBINED_EVIDENCE = -2;
const MAX_YEARS_SINCE_GEN_END = 10;
const REAL_PARKERS_SOURCE = /parkers[- ]scraped/i;

// Local EV detector. Mirrors reliabilityEngine.js:470-471 — checks generation
// code/name first (catches Fiat 500 Electric / MG ZS EV / Corsa Electric where
// the base model name is shared with an ICE variant) then falls back to
// common EV nameplate patterns in the name/baseName.
const isEVCarForFilter = (car) => {
  const evTokensInGen = /\b(ev\d*|electric|bev)\b/;
  const gen = car?.generation || car?.reliabilityBreakdown?.generation;
  if (evTokensInGen.test((gen?.code || '').toLowerCase())) return true;
  if (evTokensInGen.test((gen?.displayName || '').toLowerCase())) return true;

  const evNameRegex = /\be-(?!class\b|pace\b|type\b)[a-z0-9]|\belectric\b|\bioniq\b|\bzoe\b|\bleaf\b|id\.\d|\bmodel [3ysx]\b|\bi3\b|\bbolt ev\b|\be-tron\b|\bniro ev\b|\bev\d*\b|-e\b/i;
  return evNameRegex.test(car?.name || car?.car || '') || evNameRegex.test(car?.baseName || '');
};

export const filterCarsWithInsufficientData = (cars) => {
  const currentYear = new Date().getFullYear();
  const kept = [];
  const removed = [];
  for (const car of cars) {
    const br = car.reliabilityBreakdown || {};
    const totalTests = br.totalTests ?? 0;
    const parkersSource = br.parkersSource || '';
    const knownFaultRaw = br.knownFaultPenaltyRaw ?? 0;
    const evidence =
      knownFaultRaw +
      (br.ukRecallPenaltyRaw ?? 0) +
      (br.nhtsaPenaltyRaw ?? 0);

    const minFleet = isEVCarForFilter(car) ? MIN_MOT_TESTS_EV : MIN_MOT_TESTS_ICE;
    const hasFleet = totalTests >= minFleet;
    const hasRealParkers = REAL_PARKERS_SOURCE.test(parkersSource);
    // Catalogued evidence can come from any of:
    //   - knownFaults.json entries (strongest — hand-curated)
    //   - combined recall + NHTSA penalties ≤ -2 (DVSA + US data)
    //   - Parkers scraped faults/cons (parkersPenalty < 0)
    const parkersPenalty = br.parkersPenalty ?? 0;
    const hasCatalogued = knownFaultRaw < 0
                       || evidence <= MIN_COMBINED_EVIDENCE
                       || parkersPenalty < 0;
    const gen = car.generation || br.generation;
    const effectiveEnd = gen?.endYear ?? currentYear;
    const recencyOk = currentYear - effectiveEnd <= MAX_YEARS_SINCE_GEN_END;
    const fb = car.financialBreakdown || {};
    // Saved lists carry AutoScout's own estimates; fresh runs use collected prices.
    const hasUsablePrice =
      (fb.priceSource === 'autoscout-estimate' && fb.currentPrice > 0) ||
      (fb.priceSource === 'scraped-price-history' &&
        fb.usedFallbackDepreciation === false &&
        fb.scrapedPriceHistory?.median > 0);

    if (hasFleet && hasRealParkers && hasCatalogued && recencyOk && hasUsablePrice) {
      kept.push(car);
    } else {
      const name = car.name || car.car;
      const reasons = [];
      if (!hasFleet) reasons.push(`MOT=${totalTests} (<${minFleet}${isEVCarForFilter(car) ? ', EV bar' : ''})`);
      if (!hasRealParkers) reasons.push(`Parkers source=${parkersSource || 'none'}`);
      if (!hasCatalogued) reasons.push(`evidence=${evidence.toFixed(2)} (>${MIN_COMBINED_EVIDENCE}) and no catalogued faults`);
      if (!recencyOk) reasons.push(`gen ended ${effectiveEnd}`);
      if (!hasUsablePrice) reasons.push(`priceSource=${fb.priceSource || 'none'}${fb.usedFallbackDepreciation ? ' fallback' : ''}`);
      console.warn(`❌ REMOVED (data gap): ${name} — ${reasons.join('; ')}`);
      removed.push({ name, reasons });
    }
  }
  if (removed.length > 0) {
    console.log(`\n🛡️ Confident-data Gate Summary:`);
    console.log(`   ✅ ${kept.length} cars passed all six bars (MOT≥${MIN_MOT_TESTS_ICE} ICE / ≥${MIN_MOT_TESTS_EV} EV, real Parkers, catalogued evidence, recent gen, scraped pricing)`);
    console.log(`   ❌ ${removed.length} cars removed for data gaps\n`);
    if (kept.length === 0) {
      console.warn('⚠️  No car passed, so the last saved list will be used. Every car needs a price in data/priceHistory.json and a Parkers rating in Redis (backend/scripts/scrapeParkers.mjs).\n');
    }
  }
  return kept;
};

export const filterCarsWithCriticalRecalls = (cars) => {
  const kept = [];
  const removed = [];
  let shifted = 0;
  for (const car of cars) {
    const name = car.name || car.car;
    const yr = car.recommendedYear || car.bestYear || car.year;
    const check = hasCriticalRecall(name, yr);
    if (check.critical) {
      console.warn(`❌ REMOVED (recall): ${name} ${yr || ''} — ${check.reason} [${check.recalls} recalls, topCat=${check.topCategory}]`);
      if (check.worstConcern) console.warn(`   worst: ${check.worstConcern.slice(0, 110)}`);
      removed.push({ name, ...check });
    } else {
      // Attach the safe year so the homepage card + top-cars endpoint can
      // display e.g. "Toyota RAV4 Hybrid (2022)" instead of a generic model.
      if (check.safeYear) {
        const existingYr = String(yr || '').match(/\d{4}/)?.[0];
        const updated = { ...car, recommendedYear: check.safeYear };
        if (check.shiftedFrom && existingYr !== check.safeYear) {
          console.log(`🔄 YEAR-SHIFTED: ${name} ${check.shiftedFrom} → ${check.safeYear} (pre-shift year had critical recalls)`);
          shifted++;
        }
        kept.push(updated);
      } else {
        kept.push(car);
      }
    }
  }
  if (removed.length > 0 || shifted > 0) {
    console.log(`\n🛡️ Recall Filter Summary:`);
    console.log(`   ✅ ${kept.length} cars passed (${shifted} year-shifted)`);
    console.log(`   ❌ ${removed.length} cars removed (all recent years critical)\n`);
  }
  return kept;
};

/**
 * Calculate Vehicle Suitability Score (VSS) for a car
 * Uses new framework: S_r (Reliability), S_d (Depreciation), S_m (TCO)
 * Formula: VSS = (W_r × S_r + W_d × S_d + W_m × S_m) / (W_r + W_d + W_m)
 */
const calculateTotalScore = async (car, reliabilityData = {}, financialData = {}, tcoData = {}) => {
  // Detect supercars/exotic cars FIRST - these should never rank high for UK used car buyers
  const carNameLower = car.car.toLowerCase();
  const isSupercar = carNameLower.includes('nsx') || 
                     carNameLower.includes('ferrari') || 
                     carNameLower.includes('lamborghini') ||
                     carNameLower.includes('mclaren') ||
                     (carNameLower.includes('porsche') && carNameLower.includes('911')) ||
                     carNameLower.includes('aston martin') ||
                     carNameLower.includes('maserati') ||
                     carNameLower.includes('bentley') ||
                     carNameLower.includes('rolls-royce') ||
                     carNameLower.includes('lotus') ||
                     carNameLower.includes('noble');
  
  // Calculate S_r (Reliability Score) using reliabilityEngine
  let sR = 50; // Default mid-range
  let reliabilityBreakdown = {};
  
  try {
    const reliabilityResult = await calculateReliabilityScore(car, reliabilityData[carNameLower] || null, car.sentimentData);
    sR = reliabilityResult.sR; // 0-100 scale
    reliabilityBreakdown = reliabilityResult.breakdown || {};
  } catch (error) {
    console.warn(`Error calculating reliability score for ${car.car}:`, error.message);
    // Fallback to basic reliability if available
    const basicReliability = reliabilityData[carNameLower];
    if (basicReliability && basicReliability.reliabilityScore !== undefined) {
      sR = basicReliability.reliabilityScore * 10; // Convert 0-10 to 0-100
    }
  }
  
  // Calculate S_d (Financial/Depreciation Score) using financialEngine
  let sD = 50; // Default mid-range
  let financialBreakdown = {};
  
  try {
    // Pass pre-fetched data if available; pass {} (not null) so financialEngine
    // uses its calibrated fallback curves rather than making a per-car Gemini call.
    const financialResult = await calculateFinancialScore(car, financialData[carNameLower] || {}, 'value');
    sD = financialResult.sD; // 0-100 scale
    financialBreakdown = financialResult.breakdown || {};
    if (sD === 0 || !sD) {
      console.warn(`Financial score is 0 for ${car.car}, using default`);
      sD = 50; // Use default if score is 0
    }
  } catch (error) {
    console.error(`Error calculating financial score for ${car.car}:`, error.message);
    console.error(error.stack);
    // Fallback to default mid-range
    sD = 50;
  }
  
  // Calculate S_m (TCO Score) using tcoEngine
  let sM = 50; // Default mid-range
  let tcoBreakdown = {};
  
  try {
    // Pass null if no TCO data exists for this car, so engine can fetch it
    const carTcoData = tcoData[carNameLower];
    const tcoResult = await calculateTCOScore(car, carTcoData && Object.keys(carTcoData).length > 0 ? carTcoData : null);
    sM = tcoResult.sM; // 0-100 scale
    tcoBreakdown = tcoResult.breakdown || {};
    if (sM === 0 || !sM || isNaN(sM)) {
      console.warn(`TCO score is invalid (${sM}) for ${car.car}, using default`);
      sM = 50; // Use default if score is 0 or invalid
    } else {
      console.log(`TCO score for ${car.car}: ${sM.toFixed(2)}/100 (${(sM/10).toFixed(2)}/10)`);
    }
  } catch (error) {
    console.error(`Error calculating TCO score for ${car.car}:`, error.message);
    console.error(error.stack);
    // Fallback to default mid-range
    sM = 50;
  }
  
  // Calculate VSS using vssCalculator
  const vssResult = calculateVSS(sR, sD, sM, WEIGHTS);
  
  // Apply supercar penalty
  let finalVSS = vssResult.vssNormalized; // 0-10 scale
  if (isSupercar) {
    finalVSS = finalVSS * 0.5; // Cut score in half for supercars
    console.log(`🚫 Supercar penalty: ${car.car} VSS reduced from ${(finalVSS * 2).toFixed(2)} to ${finalVSS.toFixed(2)}`);
  }
  
  return {
    totalScore: Math.round(finalVSS * 100) / 100, // VSS in 0-10 scale
    reliabilityScore: Math.round((sR / 10) * 100) / 100, // S_r in 0-10 scale
    depreciationScore: Math.round((sD / 10) * 100) / 100, // S_d in 0-10 scale
    tcoScore: Math.round((sM / 10) * 100) / 100, // S_m in 0-10 scale
    valueScore: Math.round((sD / 10) * 100) / 100, // Legacy: same as depreciationScore
    maintenanceScore: Math.round((sM / 10) * 100) / 100, // Legacy: same as tcoScore
    // Keep legacy fields for compatibility
    ukSalesPopularityScore: 0, // Not used in VSS but kept for compatibility
    forumValidationScore: 0, // Not used in VSS but kept for compatibility
    recencyScore: 0, // Not used in VSS but kept for compatibility
    // VSS breakdown
    vssBreakdown: vssResult.breakdown,
    reliabilityBreakdown: reliabilityBreakdown,
    financialBreakdown: financialBreakdown,
    tcoBreakdown: tcoBreakdown
  };
};

/**
 * Rank cars and return top 10 (UK-focused with sales data)
 */
export const rankCars = async (aggregatedCars, options = {}) => {
  const {
    limit = 35,
  } = options;
  if (!aggregatedCars || aggregatedCars.length === 0) {
    return [];
  }
  
  // PRE-FILTER: Remove supercars BEFORE ranking (they're not mass-market UK used cars)
  const supercarKeywords = ['nsx', 'ferrari', 'lamborghini', 'mclaren', 'aston martin', 
                            'maserati', 'bentley', 'rolls-royce', 'rolls royce', 'lotus', 
                            'noble', 'koenigsegg', 'bugatti', 'pagani'];
  
  const massMarketCarsOnly = aggregatedCars.filter(car => {
    const carNameLower = car.car.toLowerCase();
    const isSupercar = supercarKeywords.some(keyword => carNameLower.includes(keyword));
    
    if (isSupercar) {
      console.log(`🚫 Pre-filtering supercar: ${car.car}`);
    }
    
    return !isSupercar;
  });
  
  console.log(`Pre-filtered: ${aggregatedCars.length - massMarketCarsOnly.length} supercar(s) removed before ranking`);
  
  // Prefetch reliability data for all candidates
  const carNames = massMarketCarsOnly.map(car => car.car);

  console.log('Fetching reliability, financial, and TCO data for VSS calculation...');

  // Fetch all required data for VSS framework.
  // Financial data: skip Gemini batch fetch (consistently times out for large sets).
  // financialEngine.js uses calibrated fallback curves (11.3% MAPE) when
  // no pre-fetched data is available — fast and accurate enough for ranking.
  const [reliabilityData, financialData, tcoData] = await Promise.all([
    getReliabilityRatings(carNames).catch(err => {
      console.error('Error fetching reliability data:', err.message);
      return {};
    }),
    Promise.resolve({}), // financialEngine uses calibrated fallback per-car
    // TCO data will be fetched by tcoEngine internally
    Promise.resolve({}) // Placeholder - tcoEngine fetches its own data
  ]);
  
  console.log(`Reliability data retrieved for ${Object.keys(reliabilityData).length} cars`);
  
  // Calculate VSS scores for each car (only mass-market cars)
  const scoredCars = [];
  const PER_CAR_TIMEOUT_MS = 45000; // 45 s max per car — prevents Gemini hangs from blocking pipeline
  for (const car of massMarketCarsOnly) {
    try {
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`VSS scoring timeout for ${car.car}`)), PER_CAR_TIMEOUT_MS)
      );
      const scores = await Promise.race([
        calculateTotalScore(car, reliabilityData, financialData, tcoData),
        timeoutPromise
      ]);
      scoredCars.push({
        ...car,
        ...scores
      });
    } catch (error) {
      console.error(`Error calculating VSS for ${car.car}:`, error.message);
      // Skip this car if scoring fails or times out
    }
  }

  // Z-score normalisation across the candidate pool — spreads bunched scores
  // so top and bottom look visibly different on the homepage carousel. Keeps
  // the same ordering as raw VSS (monotonic), but re-expresses each axis
  // relative to the peer pool's mean and stddev.
  //
  // Standardisation: displayed score = 5 + z × 1.2, clamped to [0, 10].
  // An axis 1 stddev above mean becomes 6.2; 2 stddev above becomes 7.4. Cars
  // near the mean cluster around 5 — preserving the "average car" interpretation.
  applyZScoreNormalization(scoredCars);

  // Sort by total score (descending) using the normalized score
  scoredCars.sort((a, b) => b.totalScore - a.totalScore);

  // Double-check: Filter out any supercars that might have slipped through
  const finalCars = scoredCars.filter(car => {
    const carNameLower = car.car.toLowerCase();
    const isSupercar = supercarKeywords.some(keyword => carNameLower.includes(keyword));
    if (isSupercar) {
      console.log(`🚫 Final filter: Removing supercar ${car.car}`);
    }
    return !isSupercar;
  });
  
  console.log(`Final ranking: ${finalCars.length} mass-market cars (${scoredCars.length - finalCars.length} supercars removed)`);

  // Require minimum reliability score — prevents unproven/new cars with inflated AI-estimated
  // MOT scores from appearing. Threshold 6.5/10 = above fleet average (5.25 = neutral Parkers + avg MOT).
  const reliableCars = finalCars.filter(car => (car.reliabilityScore || 0) >= 6.5);
  console.log(`After reliability threshold (>=6.5): ${reliableCars.length} cars (removed ${finalCars.length - reliableCars.length} below threshold)`);

  // Dedupe by base model: keep only the highest-scoring gen per model. Gives
  // the homepage carousel variety instead of e.g. 3 Corolla gens crowding the
  // top 10. `reliableCars` is already sorted descending by totalScore, so the
  // first occurrence of a given baseName is its best gen.
  const seenBase = new Set();
  const dedupedByModel = [];
  for (const car of reliableCars) {
    const baseName = car.car;
    if (seenBase.has(baseName)) continue;
    seenBase.add(baseName);
    dedupedByModel.push(car);
  }
  console.log(`After per-model dedupe (best gen only): ${dedupedByModel.length} models`);

  // Return a configurable ranked buffer. The downstream fault / recall /
  // evidence / quality gates can remove a lot of superficially strong cars,
  // so regeneration uses a deeper slice than the default homepage/live path.
  return dedupedByModel.slice(0, limit).map((car, index) => ({
    name: car.displayName || car.car,
    baseName: car.car,
    generation: car.generation
      ? {
          code: car.generation.code,
          displayName: car.generation.displayName,
          startYear: car.generation.startYear,
          endYear: car.generation.endYear,
        }
      : null,
    rank: index + 1,
    score: car.totalScore, // VSS score (0-10)
    reliabilityScore: car.reliabilityScore, // S_r (0-10)
    depreciationScore: car.depreciationScore, // S_d (0-10)
    tcoScore: car.tcoScore, // S_m (0-10)
    valueScore: car.valueScore, // Legacy: same as depreciationScore
    maintenanceScore: car.maintenanceScore, // Legacy: same as tcoScore
    // Keep legacy fields for compatibility
    ukSalesPopularityScore: car.ukSalesPopularityScore || 0,
    forumValidationScore: car.forumValidationScore || 0,
    recencyScore: car.recencyScore || 0,
    // VSS breakdowns
    vssBreakdown: car.vssBreakdown,
    reliabilityBreakdown: car.reliabilityBreakdown,
    financialBreakdown: car.financialBreakdown,
    tcoBreakdown: car.tcoBreakdown,
    reasons: car.reasons,
    tags: car.tags,
    sourceCount: car.sourceCount,
    uniqueSourceCount: car.uniqueSourceCount,
    sampleUrls: car.sampleUrls,
    totalMentions: car.totalMentions
  }));
};

/**
 * Rank cars and return worst 10 (lowest VSS scores)
 * Uses same scoring logic but returns bottom performers
 */
export const rankWorstCars = async (aggregatedCars) => {
  if (!aggregatedCars || aggregatedCars.length === 0) {
    return [];
  }
  
  // PRE-FILTER: Remove supercars BEFORE ranking (they're not mass-market UK used cars)
  const supercarKeywords = ['nsx', 'ferrari', 'lamborghini', 'mclaren', 'aston martin', 
                            'maserati', 'bentley', 'rolls-royce', 'rolls royce', 'lotus', 
                            'noble', 'koenigsegg', 'bugatti', 'pagani'];
  
  const massMarketCarsOnly = aggregatedCars.filter(car => {
    const carNameLower = car.car.toLowerCase();
    const isSupercar = supercarKeywords.some(keyword => carNameLower.includes(keyword));
    
    if (isSupercar) {
      console.log(`🚫 Pre-filtering supercar: ${car.car}`);
    }
    
    return !isSupercar;
  });
  
  console.log(`Pre-filtered: ${aggregatedCars.length - massMarketCarsOnly.length} supercar(s) removed before ranking`);
  
  // Prefetch reliability data for all candidates
  const carNames = massMarketCarsOnly.map(car => car.car);

  console.log('Fetching reliability, financial, and TCO data for VSS calculation (worst cars)...');

  // Fetch all required data for VSS framework.
  // Financial data: skip Gemini batch fetch (consistently times out for large sets).
  // financialEngine.js uses calibrated fallback curves (11.3% MAPE) when
  // no pre-fetched data is available — fast and accurate enough for ranking.
  const [reliabilityData, financialData, tcoData] = await Promise.all([
    getReliabilityRatings(carNames).catch(err => {
      console.error('Error fetching reliability data:', err.message);
      return {};
    }),
    Promise.resolve({}), // financialEngine uses calibrated fallback per-car
    // TCO data will be fetched by tcoEngine internally
    Promise.resolve({}) // Placeholder - tcoEngine fetches its own data
  ]);

  console.log(`Reliability data retrieved for ${Object.keys(reliabilityData).length} cars`);
  
  // Calculate VSS scores for each car (only mass-market cars)
  const scoredCars = [];
  const PER_CAR_TIMEOUT_MS = 45000; // 45 s max per car — prevents Gemini hangs from blocking pipeline
  for (const car of massMarketCarsOnly) {
    try {
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`VSS scoring timeout for ${car.car}`)), PER_CAR_TIMEOUT_MS)
      );
      const scores = await Promise.race([
        calculateTotalScore(car, reliabilityData, financialData, tcoData),
        timeoutPromise
      ]);
      scoredCars.push({
        ...car,
        ...scores
      });
    } catch (error) {
      console.error(`Error calculating VSS for ${car.car}:`, error.message);
      // Skip this car if scoring fails or times out
    }
  }

  // Z-score normalise the VSS distribution so the worst cars look as distinctly
  // bad as the top cars look distinctly good. Preserves ordering; spreads the tail.
  applyZScoreNormalization(scoredCars);

  // Sort by reliability score ascending — worst reliability first.
  // Using S_r (not totalScore) ensures we surface genuinely unreliable cars,
  // not expensive-to-own cars that score low on TCO/depreciation.
  scoredCars.sort((a, b) => (a.reliabilityScore || 0) - (b.reliabilityScore || 0));

  // Double-check: Filter out any supercars that might have slipped through
  const finalCars = scoredCars.filter(car => {
    const carNameLower = car.car.toLowerCase();
    const isSupercar = supercarKeywords.some(keyword => carNameLower.includes(keyword));
    if (isSupercar) {
      console.log(`🚫 Final filter: Removing supercar ${car.car}`);
    }
    return !isSupercar;
  });

  // Only include cars with genuinely poor reliability — excludes luxury cars that are
  // merely expensive to run (high TCO) rather than actually unreliable.
  const unreliableCars = finalCars.filter(car => (car.reliabilityScore || 0) < 6.5);
  console.log(`Final ranking (worst): ${unreliableCars.length} cars with poor reliability S_r<6.5 (${finalCars.length - unreliableCars.length} excluded as high-TCO-only)`);

  // Dedupe by base model: keep only the worst-scoring gen per model for variety.
  // Sorted ascending by reliability, so the first occurrence per baseName is
  // the worst. Prevents e.g. all four Corsa gens crowding the worst-10 list.
  const seenBase = new Set();
  const dedupedByModel = [];
  for (const car of unreliableCars) {
    const baseName = car.car;
    if (seenBase.has(baseName)) continue;
    seenBase.add(baseName);
    dedupedByModel.push(car);
  }
  console.log(`After per-model dedupe (worst gen only): ${dedupedByModel.length} models`);

  // Return worst 10 with rank (mass-market cars only)
  return dedupedByModel.slice(0, 10).map((car, index) => ({
    name: car.displayName || car.car,
    baseName: car.car,
    generation: car.generation
      ? {
          code: car.generation.code,
          displayName: car.generation.displayName,
          startYear: car.generation.startYear,
          endYear: car.generation.endYear,
        }
      : null,
    rank: index + 1, // Rank 1 = worst
    score: car.totalScore, // VSS score (0-10) - lower is worse
    reliabilityScore: car.reliabilityScore, // S_r (0-10)
    depreciationScore: car.depreciationScore, // S_d (0-10)
    tcoScore: car.tcoScore, // S_m (0-10)
    valueScore: car.valueScore, // Legacy: same as depreciationScore
    maintenanceScore: car.maintenanceScore, // Legacy: same as tcoScore
    // Keep legacy fields for compatibility
    ukSalesPopularityScore: car.ukSalesPopularityScore || 0,
    forumValidationScore: car.forumValidationScore || 0,
    recencyScore: car.recencyScore || 0,
    // VSS breakdowns
    vssBreakdown: car.vssBreakdown,
    reliabilityBreakdown: car.reliabilityBreakdown,
    financialBreakdown: car.financialBreakdown,
    tcoBreakdown: car.tcoBreakdown,
    reasons: car.reasons,
    tags: car.tags,
    sourceCount: car.sourceCount,
    uniqueSourceCount: car.uniqueSourceCount,
    sampleUrls: car.sampleUrls,
    totalMentions: car.totalMentions
  }));
};

/**
 * Main function to get worst cars
 * Checks cache first, then scrapes if needed
 */
export const getWorstCars = async () => {
  const cacheKey = 'worst-cars-vss-v1';

  if (hasCache(cacheKey)) {
    console.log('Returning cached worst cars');
    return getCache(cacheKey);
  }

  console.log('Scoring database candidates for worst cars...');

  try {
    // Use the same top 200 database pool — VSS bottom-of-list is data-driven
    const dbCandidates = buildDatabaseCandidates(200);
    console.log(`Scoring ${dbCandidates.length} candidates for worst cars ranking`);

    const worstCars = await rankWorstCars(dbCandidates);
    console.log(`Ranked worst ${worstCars.length} cars`);

    if (worstCars.length === 0) {
      return {
        cars: [],
        lastUpdated: new Date().toISOString(),
        updateFrequency: 'monthly',
        totalSources: 0,
        validatedSources: 0,
        uniqueCars: 0,
        geminiValidated: false,
        error: 'No worst cars scored'
      };
    }

    // Enhance with Gemini — generates whyNotRecommended, specificProblems, alternatives
    console.log('Enhancing worst cars with Gemini context...');
    const enhancedWorstCars = await enhanceWorstCarsWithGemini(worstCars);
    const finalWorstCars = enhancedWorstCars.length > 0 ? enhancedWorstCars : worstCars;

    console.log('Validating worst cars display...');
    const validatedWorstCars = await validateDisplayCarsWithGemini(finalWorstCars);
    console.log(`Final validation: ${validatedWorstCars.length} worst cars ready for display`);

    const response = {
      cars: validatedWorstCars,
      lastUpdated: new Date().toISOString(),
      updateFrequency: 'monthly',
      totalSources: dbCandidates.length,
      validatedSources: worstCars.length,
      uniqueCars: worstCars.length,
      geminiValidated: true,
      geminiEnhanced: enhancedWorstCars.length > 0,
      displayValidated: true
    };

    setCache(cacheKey, response);
    console.log('Cached worst cars');

    return response;
  } catch (error) {
    console.error('Error getting worst cars:', error);
    return {
      cars: [],
      lastUpdated: new Date().toISOString(),
      updateFrequency: 'monthly',
      error: 'Failed to rank worst cars.',
      totalSources: 0,
      uniqueCars: 0
    };
  }
};

/**
 * Main function to get top cars
 * Checks cache first, then scrapes if needed
 */
export const getTopCars = async () => {
  const cacheKey = getTopCarsCacheKey();
  
  // Check cache first
  if (hasCache(cacheKey)) {
    console.log('Returning cached top cars');
    const cached = getCache(cacheKey);
    return cached;
  }
  
  console.log('Cache miss — building candidate pool...');

  try {
    // STEP 1: Database candidates — stable pool of top 200 UK cars by sales volume
    const dbCandidates = buildDatabaseCandidates(200);
    const dbNamesLower = new Set(dbCandidates.map(c => normalizeCarName(c.car).toLowerCase()));
    console.log(`Database candidates: ${dbCandidates.length}`);

    // STEP 2: Run scrapers in parallel — supplementary only, failures are silently ignored
    console.log('Starting scrapers (supplementary)...');
    const [redditData, forumData, twitterData, youtubeData, ukBlogsData] = await Promise.all([
      scrapeReddit().catch(err => { console.error('Reddit scraper failed:', err.message); return []; }),
      scrapeForums().catch(err => { console.error('Forum scraper failed:', err.message); return []; }),
      scrapeTwitter().catch(err => { console.error('Twitter scraper failed:', err.message); return []; }),
      scrapeYouTube().catch(err => { console.error('YouTube scraper failed:', err.message); return []; }),
      scrapeUKBlogs().catch(err => { console.error('UK blogs scraper failed:', err.message); return []; })
    ]);

    const allRecommendations = [...ukBlogsData, ...redditData, ...forumData, ...twitterData, ...youtubeData];
    console.log(`Total scraper recommendations: ${allRecommendations.length}`);

    // STEP 3: Merge — add scraper-only cars not already covered by the database
    const scraperAggregated = aggregateRecommendations(allRecommendations);

    // Junk filter: remove scraper entries that are clearly not real car model names.
    // Scrapers pull titles/phrases like "Mazda Never", "Toyota Dealer", "Toyota Salesman",
    // "Seat 4-5", "Bmw Driver" etc. Filter these out before they enter the scoring pool.
    const JUNK_SUFFIXES = ['never', 'dealer', 'salesman', 'driver', 'owner', 'buyer', 'forum',
                           'review', 'video', 'channel', 'podcast', 'guide', 'tips', 'advice',
                           'news', 'blog', 'post', 'comment', 'thread', 'reddit'];
    const isJunkEntry = (name) => {
      const lower = name.toLowerCase().trim();
      // Must contain a space (real car names have make + model)
      if (!lower.includes(' ')) return true;
      // Must be at least 5 chars
      if (lower.length < 5) return true;
      // Must not end with a junk word
      if (JUNK_SUFFIXES.some(s => lower.endsWith(s))) return true;
      // Must not contain only numbers after make (e.g. "Seat 4-5")
      const parts = lower.split(' ');
      if (parts.length === 2 && /^[\d\-]+$/.test(parts[1])) return true;
      return false;
    };

    const scraperExtras = scraperAggregated.filter(c => {
      if (dbNamesLower.has(normalizeCarName(c.car).toLowerCase())) return false;
      if (isJunkEntry(c.car)) {
        console.log(`🗑️ Filtered junk scraper entry: "${c.car}"`);
        return false;
      }
      return true;
    });
    const mergedPool = [...dbCandidates, ...scraperExtras];
    console.log(`Pool: ${dbCandidates.length} database + ${scraperExtras.length} scraper extras = ${mergedPool.length} total`);

    // STEP 4: Rank — VSS scores each car using real DVSA + Parkers + financial data
    // (Gemini validation step removed — database cars are pre-validated)
    const topCars = await rankCars(mergedPool, { limit: 200 });
    console.log(`Ranked top ${topCars.length} cars`);

    // STEP 5: Fault filter, Gemini enhancement, display validation (unchanged)
    console.log('🛡️ Checking for critical known faults...');
    const faultValidatedCars = filterCarsWithCriticalFaults(topCars, -10);
    console.log(`After fault validation: ${faultValidatedCars.length} cars (removed ${topCars.length - faultValidatedCars.length} with critical faults)`);

    console.log('🛡️ Checking for critical UK DVSA recalls...');
    const recallFilteredCars = filterCarsWithCriticalRecalls(faultValidatedCars);
    console.log(`After recall filter: ${recallFilteredCars.length} cars (removed ${faultValidatedCars.length - recallFilteredCars.length} with critical recalls)`);

    console.log('🛡️ Checking data-sufficiency (evidence bar for carousel)...');
    const evidenceFilteredCars = filterCarsWithInsufficientData(recallFilteredCars);
    console.log(`After eligibility gate: ${evidenceFilteredCars.length} cars (removed ${recallFilteredCars.length - evidenceFilteredCars.length} data-sparse)`);

    console.log('🛡️ Checking for low-quality signals (bad reviews / recall pile-up)...');
    const qualityFilteredCars = filterCarsWithLowQualitySignals(evidenceFilteredCars);
    console.log(`After quality gate: ${qualityFilteredCars.length} cars (removed ${recallFilteredCars.length - qualityFilteredCars.length} on quality signals)`);

    console.log('Enhancing top cars with Gemini AI insights...');
    const enhancedTopCars = await enhanceCarsWithGemini(qualityFilteredCars);
    console.log(`Enhanced ${enhancedTopCars.length} top cars`);

    const finalCars = enhancedTopCars.length > 0 ? enhancedTopCars : qualityFilteredCars;
    console.log('Validating final display cars with Gemini...');
    const validatedDisplayCars = await validateDisplayCarsWithGemini(finalCars);
    console.log(`Final validation: ${validatedDisplayCars.length} valid cars ready for display`);

    const response = {
      cars: validatedDisplayCars,
      lastUpdated: new Date().toISOString(),
      updateFrequency: 'monthly',
      totalSources: allRecommendations.length,
      validatedSources: allRecommendations.length,
      uniqueCars: mergedPool.length,
      geminiValidated: true,
      geminiEnhanced: enhancedTopCars.length > 0,
      displayValidated: true
    };

    setCache(cacheKey, response);
    console.log('Cached top cars');

    return response;
  } catch (error) {
    console.error('Error getting top cars:', error);
    return {
      cars: [],
      lastUpdated: new Date().toISOString(),
      updateFrequency: 'monthly',
      error: 'Failed to rank cars. Please try again later.',
      totalSources: 0,
      uniqueCars: 0
    };
  }
};

/**
 * Get pre-computed top cars from JSON file
 * Fallback hierarchy: JSON file → NodeCache → Live computation (emergency)
 */
export const getPrecomputedTopCars = async () => {
  const PRECOMPUTED_FILE = join(__dirname, '..', 'data', 'precomputed', 'monthly-recommendations.json');
  
  try {
    // Try to read from precomputed JSON file
    if (existsSync(PRECOMPUTED_FILE)) {
      const fileContent = readFileSync(PRECOMPUTED_FILE, 'utf8');
      const data = JSON.parse(fileContent);
      
      if (data.topCars && data.topCars.length > 0) {
        console.log('✅ Loaded pre-computed top cars from JSON file');

        // 🛡️ FAULT VALIDATION: Validate precomputed data against known faults
        console.log('🛡️ Validating precomputed data for critical faults...');
        const faultValidated = filterCarsWithCriticalFaults(data.topCars, -10);

        if (faultValidated.length < data.topCars.length) {
          console.warn(`⚠️ Precomputed file has ${data.topCars.length - faultValidated.length} cars with critical faults - filtered out`);
        }

        // 🛡️ RECALL VALIDATION: defence-in-depth against stale precomputed files
        console.log('🛡️ Validating precomputed data for critical UK DVSA recalls...');
        const recallValidated = filterCarsWithCriticalRecalls(faultValidated);
        if (recallValidated.length < faultValidated.length) {
          console.warn(`⚠️ Precomputed file has ${faultValidated.length - recallValidated.length} cars with critical recalls - filtered out`);
        }

        // 🛡️ ELIGIBILITY GATE: defence-in-depth — drop data-sparse cars from the
        // carousel even if the precomputed file still contains them.
        console.log('🛡️ Applying eligibility gate (evidence bar) to precomputed data...');
        const evidenceValidated = filterCarsWithInsufficientData(recallValidated);
        if (evidenceValidated.length < recallValidated.length) {
          console.warn(`⚠️ Precomputed file has ${recallValidated.length - evidenceValidated.length} data-sparse cars - filtered out`);
        }

        // 🛡️ QUALITY GATE: match the live path so stale precomputed files cannot
        // bypass poor Parkers ratings or recall pile-ups.
        console.log('🛡️ Applying quality gate to precomputed data...');
        const validatedCars = filterCarsWithLowQualitySignals(evidenceValidated)
          .map((car, index) => ({ ...car, rank: index + 1 }));
        if (validatedCars.length < evidenceValidated.length) {
          console.warn(`⚠️ Precomputed file has ${evidenceValidated.length - validatedCars.length} low-quality cars - filtered out`);
        }

        // Calculate next update time (1st of next month at 2 AM)
        const now = new Date();
        const nextMonthlyRun = new Date(now.getFullYear(), now.getMonth() + 1, 1, 2, 0, 0, 0);

        return {
          cars: validatedCars,
          lastUpdated: data.generatedAt,
          nextUpdate: nextMonthlyRun.toISOString(),
          updateFrequency: 'monthly',
          totalSources: data.metadata?.topCarsMetadata?.totalSources || 0,
          validatedSources: data.metadata?.topCarsMetadata?.validatedSources || 0,
          uniqueCars: data.metadata?.topCarsMetadata?.uniqueCars || 0,
          geminiValidated: data.geminiValidated || false,
          geminiEnhanced: true,
          displayValidated: true,
          precomputed: true,
          weekNumber: data.weekNumber,
          year: data.year
        };
      }
    }
    
    // Fallback 1: Try NodeCache
    const cacheKey = getTopCarsCacheKey();
    if (hasCache(cacheKey)) {
      console.log('⚠️ JSON file not found, using NodeCache');
      return getCache(cacheKey);
    }
    
    // Fallback 2: Emergency live computation
    console.warn('⚠️ No precomputed data found, generating live (this may be slow)...');
    return await getTopCars();
    
  } catch (error) {
    console.error('Error loading precomputed top cars:', error);
    
    // Try cache as fallback
    const cacheKey = getTopCarsCacheKey();
    if (hasCache(cacheKey)) {
      console.log('📦 Using cache as fallback');
      return getCache(cacheKey);
    }
    
    // Last resort: generate live
    console.warn('🚨 Emergency: generating top cars live');
    return await getTopCars();
  }
};

/**
 * Get pre-computed worst cars from JSON file
 * Fallback hierarchy: JSON file → NodeCache → Live computation (emergency)
 */
export const getPrecomputedWorstCars = async () => {
  const PRECOMPUTED_FILE = join(__dirname, '..', 'data', 'precomputed', 'monthly-recommendations.json');
  
  try {
    // Try to read from precomputed JSON file
    if (existsSync(PRECOMPUTED_FILE)) {
      const fileContent = readFileSync(PRECOMPUTED_FILE, 'utf8');
      const data = JSON.parse(fileContent);
      
      if (data.worstCars && data.worstCars.length > 0) {
        console.log('✅ Loaded pre-computed worst cars from JSON file');
        
        // Calculate next update time (1st of next month at 2 AM)
        const now = new Date();
        const nextMonthlyRun = new Date(now.getFullYear(), now.getMonth() + 1, 1, 2, 0, 0, 0);
        
        return {
          cars: data.worstCars,
          lastUpdated: data.generatedAt,
          nextUpdate: nextMonthlyRun.toISOString(),
          updateFrequency: 'monthly',
          totalSources: data.metadata?.worstCarsMetadata?.totalSources || 0,
          validatedSources: data.metadata?.worstCarsMetadata?.validatedSources || 0,
          uniqueCars: data.metadata?.worstCarsMetadata?.uniqueCars || 0,
          geminiValidated: data.geminiValidated || false,
          geminiEnhanced: true,
          displayValidated: true,
          precomputed: true,
          weekNumber: data.weekNumber,
          year: data.year
        };
      }
    }
    
    // Fallback 1: Try cache
    const cacheKey = 'worst-cars-gemini-v2';
    if (hasCache(cacheKey)) {
      console.log('⚠️ JSON file not found, using cache');
      return getCache(cacheKey);
    }
    
    // Fallback 2: Emergency live computation
    console.warn('⚠️ No precomputed data found, generating live (this may be slow)...');
    return await getWorstCars();
    
  } catch (error) {
    console.error('Error loading precomputed worst cars:', error);
    
    // Try cache as fallback
    const cacheKey = 'worst-cars-gemini-v2';
    if (hasCache(cacheKey)) {
      console.log('📦 Using cache as fallback');
      return getCache(cacheKey);
    }
    
    // Last resort: generate live
    console.warn('🚨 Emergency: generating worst cars live');
    return await getWorstCars();
  }
};
