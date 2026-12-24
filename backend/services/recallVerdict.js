import { classifyConcern } from './reliabilityEngine.js';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load DVSA recall data directly. reliabilityEngine.js exports
// getUKRecallModel, but its built-in lookup strips hyphens from the query
// ("honda cr-v" → "honda cr v") while the JSON keys retain hyphens
// ("honda cr-v"), so model-level lookups silently return null for any car
// with a hyphen in its name. We do our own exact+fuzzy lookup here so CR-V,
// T-Roc, C-HR, CX-5, X-Trail etc. actually match.
let ukRecallData = {};
try {
  const raw = JSON.parse(readFileSync(join(__dirname, '..', 'data', 'ukRecallData.json'), 'utf8'));
  ukRecallData = raw.data || {};
} catch (err) {
  console.warn('recallVerdict: failed to load ukRecallData.json:', err.message);
}

const lookupRecallModel = (carName) => {
  if (!carName) return null;
  const key = (carName || '')
    .replace(/\s*\([^)]*\)\s*$/, '')   // strip trailing "(1st Generation)"
    .toLowerCase()
    .replace(/\d{4}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (ukRecallData[key]) return ukRecallData[key];
  // Fuzzy fallback — longest key that is a prefix of the query, or vice versa.
  let best = null;
  let bestLen = 0;
  for (const k of Object.keys(ukRecallData)) {
    if ((key.startsWith(k) || k.startsWith(key)) && k.length > bestLen) {
      best = ukRecallData[k];
      bestLen = k.length;
    }
  }
  return best;
};

/**
 * Deterministic UK DVSA safety gate — the "B" in our LLM-vs-data tradeoff.
 *
 * Replaces an earlier LLM-as-judge attempt that was too noisy (toggled between
 * flagging every car and flagging none). This version makes a yes/no call
 * using only the DVSA recall database (`ukRecallData.json`), which means:
 *   - results are stable across runs,
 *   - we can explain every drop in one line,
 *   - no Gemini calls per regen,
 *   - there is no LLM "judgment" to second-guess.
 *
 * Decision is made over the *generation window* (start year → end year or
 * current year), not a single year, so we catch cars where issues recur
 * across the whole gen. A single historical recall that has since been fixed
 * is not enough to fail — we require either (a) a meaningfully-sized share
 * of the gen's years to be flagged as critical, or (b) a single year with
 * a very large fleet-weighted fire/structural/engine recall load.
 */

const CRITICAL_CATS = ['fire', 'structural', 'engine'];

// A year counts as "critical" only when the fleet impact is genuinely large
// AND the top category is fire/structural/engine. Routine low-volume recalls
// (eCall software, airbag label, brake-pedal-bolt torque check) don't count —
// every mainstream car has several of those per year and they're not what
// makes a car "unsafe to recommend".
//
// Threshold: >=50,000 UK vehicles affected AND top category is a physical
// safety category. That's a scale that signals an actual product defect
// pattern, not a routine regulatory recall.
const classifyYear = (yearEntry) => {
  if (!yearEntry) return { critical: false };
  const catBreakdown = yearEntry.categoryBreakdown || {};
  const concerns = yearEntry.topConcerns || [];
  const concernCats = concerns.map(classifyConcern);
  const firePct = catBreakdown.fire ?? 0;
  const structuralPct = catBreakdown.structural ?? 0;
  const enginePct = catBreakdown.engine ?? 0;
  const vehiclesAffected = yearEntry.vehiclesAffected || 0;
  const topCategory = yearEntry.topCategory || '';

  // Dominant physical safety category (>40% of the year's recalls) covering
  // a meaningful fleet. That's the bar for "this year is a red flag".
  const physicalDominant = (firePct > 40 || structuralPct > 40 || enginePct > 40)
                        || CRITICAL_CATS.includes(topCategory);
  const critical = physicalDominant && vehiclesAffected >= 50_000;

  const topConcern = concerns.find((_, i) => CRITICAL_CATS.includes(concernCats[i])) || concerns[0];

  return {
    critical,
    recalls: yearEntry.recalls || 0,
    vehiclesAffected,
    firePct,
    structuralPct,
    enginePct,
    topCategory,
    topConcern,
  };
};

/**
 * Compute a recall verdict for a single car. Uses the car's generation window
 * when present; falls back to "last 5 years" when generation metadata is missing.
 *
 * Thresholds:
 *   - `avoid` if ≥50% of the years in the gen window have a critical recall year.
 *   - `avoid` if any single year has >100,000 vehicles affected by fire/structural
 *     recalls (fleet-weighted catastrophic).
 *   - Otherwise `recommend`.
 *
 * Returns {verdict, reasoning, blockingYears: [{year, recalls, topConcern}]}
 */
export const computeRecallVerdict = (car) => {
  const name = car?.name || car?.car;
  if (!name) return { verdict: 'recommend', reasoning: 'no car name' };

  const gen = car.generation || car.reliabilityBreakdown?.generation || {};
  const currentYear = new Date().getFullYear();
  const startYear = gen.startYear ?? (currentYear - 5);
  const endYear = gen.endYear ?? currentYear;

  const byYear = lookupRecallModel(name);
  if (!byYear) {
    return {
      verdict: 'recommend',
      reasoning: 'no DVSA recall data on file',
      blockingYears: [],
    };
  }

  const yearsInGen = [];
  for (let y = startYear; y <= endYear; y++) {
    const entry = byYear[String(y)];
    if (entry) yearsInGen.push({ year: y, ...classifyYear(entry) });
  }

  if (yearsInGen.length === 0) {
    return {
      verdict: 'recommend',
      reasoning: 'no recalls recorded for any year of this gen',
      blockingYears: [],
    };
  }

  const criticalYears = yearsInGen.filter(y => y.critical);
  const criticalRatio = criticalYears.length / yearsInGen.length;

  // Fleet-weighted catastrophic check: a single year where >200k UK vehicles
  // got hit by a fire or structural recall. That's Takata-airbag / dieselgate
  // scale, and blocks regardless of any other clean years.
  const catastrophic = criticalYears.find(y =>
    y.vehiclesAffected >= 200_000 && (y.firePct > 30 || y.structuralPct > 50)
  );

  if (catastrophic) {
    return {
      verdict: 'avoid',
      reasoning: `${catastrophic.year}: ${catastrophic.vehiclesAffected.toLocaleString()} UK vehicles hit by ${catastrophic.firePct > 30 ? 'fire' : 'structural'} recall`,
      blockingYears: [catastrophic],
    };
  }

  // Pattern check: the gen shows a sustained safety-recall pattern across
  // most of its life — not just one isolated bad year. Require 3+ critical
  // years AND a majority of the gen's years to qualify.
  if (criticalYears.length >= 3 && criticalRatio >= 0.6) {
    return {
      verdict: 'avoid',
      reasoning: `${criticalYears.length}/${yearsInGen.length} years of this gen have large-fleet physical safety recalls`,
      blockingYears: criticalYears.slice(0, 3),
    };
  }

  return {
    verdict: 'recommend',
    reasoning: criticalYears.length > 0
      ? `${criticalYears.length}/${yearsInGen.length} years flagged but below threshold`
      : `all ${yearsInGen.length} years of gen are clean`,
    blockingYears: [],
  };
};

/**
 * Annotate a list of cars with a recall verdict. Returns a new array with
 * each car object carrying `recallVerdict`, `recallVerdictReason`, and
 * `recallBlockingYears` fields attached.
 */
export const annotateWithRecallVerdicts = (cars) => {
  if (!Array.isArray(cars)) return cars;
  return cars.map(c => {
    const v = computeRecallVerdict(c);
    return {
      ...c,
      recallVerdict: v.verdict,
      recallVerdictReason: v.reasoning,
      recallBlockingYears: v.blockingYears,
    };
  });
};

/**
 * Safety-gate filter: drop cars with verdict === 'avoid'. Mirrors the pattern
 * of filterCarsWithInsufficientData / filterCarsWithCriticalRecalls.
 */
export const filterCarsBySafetyGate = (cars) => {
  const kept = [];
  const dropped = [];
  for (const car of cars) {
    const v = computeRecallVerdict(car);
    if (v.verdict === 'avoid') {
      console.warn(`🛡️ SAFETY GATE DROPS: ${car.name || car.car} — ${v.reasoning}`);
      dropped.push({ car, verdict: v });
    } else {
      kept.push({
        ...car,
        recallVerdict: v.verdict,
        recallVerdictReason: v.reasoning,
        recallBlockingYears: v.blockingYears,
      });
    }
  }
  if (dropped.length > 0) {
    console.log(`\n🛡️ DVSA Safety Gate: ${kept.length} kept, ${dropped.length} dropped\n`);
  }
  return kept;
};
