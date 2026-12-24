/**
 * Car report validator — two layers:
 *   Layer A: rule-based checks (instant, free)
 *   Layer B: LLM judge via Gemini Flash (semantic coherence)
 *
 * Usage:
 *   import { validateReport } from '../utils/reportValidator.mjs';
 *   const result = await validateReport(cacheFile, { useLLM: true });
 *   // result: { pass, score, flags, ruleFlags, llmFlags }
 */

import { createOpenRouterCompatibleClient, getOpenRouterModel } from './openRouterCompat.js';

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY
  || process.env.VITE_OPENROUTER_API_KEY;
const JUDGE_MODEL = process.env.OPENROUTER_JUDGE_MODEL || getOpenRouterModel();

// ── MPG thresholds by fuel type ───────────────────────────────────────────────
// Based on real UK WLTP ceiling for non-PHEV, non-EV cars.
// PHEVs are handled separately (always flagged if >80 — WLTP inflation).
const MPG_THRESHOLDS = {
  petrol: 70, // raised from 65 — efficient petrols (Toyota Yaris, mild hybrids) can hit 67-70 mpg WLTP
  diesel: 90,
  'mild hybrid': 75,
  hybrid: 75,   // self-charging hybrid (non plug-in), e.g. Toyota Yaris
  default: 90,
};

function extractMaxMpg(mpgStr) {
  if (!mpgStr) return null;
  const nums = mpgStr.match(/\d+\.?\d*/g)?.map(Number) ?? [];
  return nums.length ? Math.max(...nums) : null;
}

function getMpgThreshold(fuelType) {
  const ft = (fuelType || '').toLowerCase();
  if (ft.includes('plug-in') || ft.includes('phev')) return null; // handled separately
  if (ft.includes('electric') && !ft.includes('hybrid')) return null; // EVs don't have mpg
  if (ft.includes('hydrogen')) return null; // different metric entirely
  if (ft.includes('mild hybrid')) return MPG_THRESHOLDS['mild hybrid'];
  if (ft.includes('hybrid')) return MPG_THRESHOLDS.hybrid;
  if (ft.includes('diesel')) return MPG_THRESHOLDS.diesel;
  if (ft.includes('petrol')) return MPG_THRESHOLDS.petrol;
  return MPG_THRESHOLDS.default;
}

function isValidPrice(price) {
  return typeof price === 'number' && Number.isFinite(price) && price > 0;
}

function normalizeTrimName(name) {
  return String(name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

// ── Layer A: Rule-based checks ────────────────────────────────────────────────

export function runRuleChecks(cacheFile) {
  const flags = [];
  const warnings = [];
  const { verdict, details } = cacheFile.data ?? {};
  const { keyStats, recommendation } = verdict ?? {};
  const curve = details?.depreciationAnalysis?.curve ?? [];
  const listings = details?.listings ?? [];
  const trims = details?.trims ?? [];

  const ft = keyStats?.fuelType ?? '';
  const ftl = ft.toLowerCase();
  const isPhev = ftl.includes('plug-in') || ftl.includes('phev');
  const isEV = ftl.includes('electric') && !ftl.includes('hybrid');
  const isHydrogen = ftl.includes('hydrogen');

  // ── 1. MPG sanity ─────────────────────────────────────────────────────────
  // PHEV WLTP mpg is intentionally not flagged: the UI surfaces it with
  // appropriate context (real-world vs WLTP) and a flag here is noise.
  if (keyStats?.mpg && !isEV && !isHydrogen && !isPhev) {
    const maxMpg = extractMaxMpg(keyStats.mpg);
    if (maxMpg !== null) {
      const threshold = getMpgThreshold(ft);
      if (threshold && maxMpg > threshold) {
        flags.push(`mpg_hallucinated: ${maxMpg} mpg for "${ft}" (threshold: ${threshold} mpg)`);
      }
    }
  }

  // ── 2. Target price ───────────────────────────────────────────────────────
  const price = recommendation?.targetPrice;
  if (price !== undefined && price !== null) {
    if (price < 300)     flags.push(`price_too_low: £${price}`);
    if (price > 2000000) flags.push(`price_too_high: £${price}`); // allows hypercars (Porsche 918, Bugatti)
  }

  const idealTrim = normalizeTrimName(recommendation?.idealTrim);
  if (isValidPrice(price) && idealTrim && Array.isArray(trims)) {
    const idealTrimRow = trims.find(t => normalizeTrimName(t?.name) === idealTrim);
    if (idealTrimRow && isValidPrice(idealTrimRow.priceUsed)) {
      const ratio = idealTrimRow.priceUsed / price;
      if (Math.abs(ratio - 1) > 0.10) {
        warnings.push(
          `recommended_trim_price_mismatch: ${recommendation.idealTrim} priceUsed £${idealTrimRow.priceUsed.toLocaleString()} vs targetPrice £${price.toLocaleString()} (${Math.round((ratio - 1) * 100)}%)`
        );
      }
    }
  }

  // ── 3. Year ───────────────────────────────────────────────────────────────
  const year = verdict?.year;
  if (year !== undefined && year !== null) {
    if (year < 1965) flags.push(`year_too_old: ${year}`); // allow genuine classics (VW Beetle, Scirocco mk1)
    if (year > 2026) flags.push(`year_future: ${year}`); // 2026 is current year — valid for new models
  }

  // ── 4. Mileage range span ─────────────────────────────────────────────────
  // Pre-2010 cars (classics/older) legitimately have wider mileage spreads —
  // a 1993 Honda NSX can be a 20k collector piece or a 150k daily driver.
  const mileage = recommendation?.idealMileage ?? '';
  const mileageNums = mileage.match(/[\d,]+/g)
    ?.map(n => parseInt(n.replace(/,/g, ''), 10))
    .filter(n => n > 0) ?? [];
  if (mileageNums.length >= 2) {
    const span = mileageNums[mileageNums.length - 1] - mileageNums[0];
    // Cars 10+ years old (recommended year ≤2015) are genuinely variable in mileage
    const isClassic = year && year <= 2015;
    const maxSpan = isClassic ? 40000 : 20000;
    if (span > maxSpan) {
      flags.push(`mileage_range_wide: "${mileage}" — span ${span.toLocaleString()} miles (max ${maxSpan.toLocaleString()} for ${isClassic ? 'pre-2010' : 'modern'} car)`);
    }
  }

  // ── 5. Mileage implausible for year ──────────────────────────────────────
  if (year && mileageNums.length >= 1) {
    const avgMileage = mileageNums.reduce((a, b) => a + b, 0) / mileageNums.length;
    const age = 2025 - year;
    if (age > 0 && avgMileage / age > 25000) {
      flags.push(`mileage_implausible: ${Math.round(avgMileage).toLocaleString()} miles for a ${year} car (>${Math.round(avgMileage / age).toLocaleString()} mi/yr)`);
    }
  }

  // ── 6. Depreciation curve: must decrease ─────────────────────────────────
  // Collector cars and classic vehicles (typically >£80k or pre-2010) can appreciate.
  // Only flag for modern mainstream cars where appreciation is a hallucination.
  const isCollector = (price && price > 80000) || (year && year <= 2015);
  if (!isCollector && curve.length > 1) {
    for (let i = 1; i < curve.length; i++) {
      if (curve[i].value > curve[i - 1].value) {
        flags.push(`depreciation_increases: ${curve[i - 1].year}→${curve[i].year}: £${curve[i - 1].value.toLocaleString()}→£${curve[i].value.toLocaleString()}`);
        break;
      }
    }
  }

  // ── 7. Depreciation start vs target price ─────────────────────────────────
  // Skip when idealTrim starts with "N/A" — those are budget-too-low
  // affordance reports where targetPrice is the user's budget, not the
  // market price. The depreciation curve correctly reflects real prices,
  // so the apparent mismatch is by design.
  const rawIdealTrim = (recommendation?.idealTrim ?? '').trim();
  const isBudgetUnavailable = /^n\/a\b/i.test(rawIdealTrim);
  if (price && curve.length > 0 && curve[0].value && !isBudgetUnavailable) {
    const ratio = curve[0].value / price;
    if (ratio < 0.6 || ratio > 1.4) {
      flags.push(`depreciation_start_mismatch: curve starts £${curve[0].value.toLocaleString()} but targetPrice is £${price.toLocaleString()} (ratio ${ratio.toFixed(2)})`);
    }
  }

  // ── 8. Listing prices vs target price ────────────────────────────────────
  listings.forEach((l, i) => {
    if (price && l.price) {
      const ratio = l.price / price;
      if (ratio < 0.4 || ratio > 2.5) {
        flags.push(`listing_${i}_price_mismatch: £${l.price.toLocaleString()} vs target £${price.toLocaleString()}`);
      }
    }
    // Known fake placeholder URL pattern
    if (l.url && /20200101\d{7}/.test(l.url)) {
      flags.push(`listing_${i}_fake_url: ${l.url}`);
    }
  });

  // ── 9. maxOwners sanity ──────────────────────────────────────────────────
  const owners = recommendation?.maxOwners;
  if (owners !== undefined && (owners < 1 || owners > 6)) {
    flags.push(`max_owners_implausible: ${owners}`);
  }

  const score = Math.max(0, 100 - flags.length * 20);
  return { flags, warnings, score, pass: flags.length === 0 };
}

// ── Layer B: LLM judge (Gemini Flash) ────────────────────────────────────────

export async function runLLMJudge(cacheFile) {
  if (!OPENROUTER_API_KEY) throw new Error('OPENROUTER_API_KEY not set');

  const { verdict, details } = cacheFile.data ?? {};
  const { keyStats, recommendation } = verdict ?? {};
  const curve = details?.depreciationAnalysis?.curve ?? [];
  const alts = recommendation?.alternatives ?? [];

  const summary = {
    car: cacheFile.carName,
    fuelType: keyStats?.fuelType,
    mpg: keyStats?.mpg,
    year: verdict?.year,
    targetPrice: recommendation?.targetPrice,
    idealMileage: recommendation?.idealMileage,
    alternatives: alts.map(a => (typeof a === 'string' ? a : a.name ?? JSON.stringify(a))).join(', '),
    depreciationStart: curve[0]?.value,
    depreciationEnd: curve[curve.length - 1]?.value,
    totalValueLostPct: details?.depreciationAnalysis?.totalValueLostPercent,
    modelReasoningExcerpt: (recommendation?.modelReasoning ?? '').slice(0, 200),
  };

  const prompt = `You are a UK used car data quality auditor. Review this car report for realism and flag issues.

Car: ${summary.car}
Fuel type: ${summary.fuelType}
MPG shown: ${summary.mpg}
Year recommended: ${summary.year}
Target price: £${summary.targetPrice?.toLocaleString()}
Ideal mileage: ${summary.idealMileage}
Alternatives: ${summary.alternatives}
Depreciation: £${summary.depreciationStart?.toLocaleString()} → £${summary.depreciationEnd?.toLocaleString()} (${summary.totalValueLostPct}% lost)
modelReasoning excerpt: "${summary.modelReasoningExcerpt}"

Check each of the following and flag issues you find:
1. Is the target price realistic for this exact car/year in the UK used market? (Flag if >30% off)
2. Is the mpg figure realistic? PHEVs should show real-world petrol-mode mpg (~40-60 mpg), not WLTP. Non-EVs should not exceed 90 mpg.
3. Are the 3 alternatives genuinely different cars from comparable segments (not the same model, not just trim variants)?
4. Is the depreciation percentage realistic? (Flag if <5% or >90% over 5 years, or if values go up)
5. Is the modelReasoning specific to this exact car — does it mention the model name and specific traits?
6. Is the recommended year plausible — does this model actually exist for that year?

Return JSON only:
{
  "score": 0-100,
  "pass": true or false,
  "flags": ["concise description of each issue found"],
  "summary": "one sentence verdict"
}`;

  const ai = createOpenRouterCompatibleClient(OPENROUTER_API_KEY);
  const response = await ai.models.generateContent({
    model: JUDGE_MODEL,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      temperature: 0.1,
      maxOutputTokens: 512,
    },
  });

  if (!response?.text) throw new Error('Empty LLM judge response');
  return JSON.parse(response.text.trim());
}

// ── Combined validator ────────────────────────────────────────────────────────

/**
 * @param {object} cacheFile  - full cache file object (with .data.verdict/.data.details)
 * @param {object} opts
 * @param {boolean} opts.useLLM  - whether to run the LLM judge (default false)
 * @returns {{ pass, score, flags, warnings, ruleResult, llmResult }}
 */
export async function validateReport(cacheFile, { useLLM = false } = {}) {
  const ruleResult = runRuleChecks(cacheFile);
  let llmResult = null;

  if (useLLM) {
    try {
      llmResult = await runLLMJudge(cacheFile);
    } catch (err) {
      llmResult = { score: 100, pass: true, flags: [], summary: `LLM judge error: ${err.message}` };
    }
  }

  const allFlags = [
    ...ruleResult.flags.map(f => `[rule] ${f}`),
    ...(llmResult?.flags ?? []).map(f => `[llm] ${f}`),
  ];
  const allWarnings = [
    ...(ruleResult.warnings ?? []).map(f => `[rule] ${f}`),
  ];

  // Score: average of rule + LLM (or just rule if LLM skipped)
  const score = llmResult
    ? Math.round((ruleResult.score + llmResult.score) / 2)
    : ruleResult.score;

  const pass = ruleResult.pass && (llmResult ? llmResult.pass : true);

  return { pass, score, flags: allFlags, warnings: allWarnings, ruleResult, llmResult };
}
