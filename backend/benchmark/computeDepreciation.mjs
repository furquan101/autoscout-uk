#!/usr/bin/env node
/**
 * computeDepreciation.mjs
 * Joins a healthy AutoTrader scrape with depreciationMSRP.json.
 * Computes retained_pct = (atMedian / msrp) * 100 for popular UK non-EV cars.
 *
 * Usage: node backend/benchmark/computeDepreciation.mjs [scrape-file]
 *   If no scrape-file is given, uses the most recent healthy
 *   depreciation-prices-*.json in this directory.
 */

import { readFileSync, writeFileSync, readdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join, resolve } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const MSRP_FILE = join(__dirname, '..', 'data', 'depreciationMSRP.json');
const MSRP_AUDIT_FILE = join(__dirname, '..', 'data', 'depreciationMsrpAudit.json');
const VALUE_CITATIONS_FILE = join(__dirname, '..', 'data', 'depreciationValueCitations.json');
const BENCHMARK_DIR = __dirname;
const OUTPUT_FILE = join(__dirname, '..', '..', 'data', 'depreciationData.json');

const MIN_RANKED_CARS = Number(process.env.MIN_DEPRECIATION_RANKED_CARS || 6);
const MIN_HEALTHY_USABLE_CARS = Number(process.env.MIN_DEPRECIATION_HEALTHY_USABLE_CARS || 50);
const MAX_INFRASTRUCTURE_ERROR_RATE = Number(process.env.MAX_DEPRECIATION_INFRA_ERROR_RATE || 0.2);

export const RANKING_SCOPE = 'popular_non_ev_under_50k';
export const ELIGIBILITY_RULES = {
  minPriceSampleSize: Number(process.env.MIN_DEPRECIATION_PRICE_SAMPLE_SIZE || 40),
  minListingCount: Number(process.env.MIN_DEPRECIATION_LISTING_COUNT || 100),
  maxMsrp: Number(process.env.MAX_DEPRECIATION_HOMEPAGE_MSRP || 50000),
  maxPriceSpreadPct: Number(process.env.MAX_DEPRECIATION_SPREAD_PCT || 40),
  requireAuditedMsrp: process.env.REQUIRE_AUDITED_DEPRECIATION_MSRP !== 'false',
  requireExternalValueCitation: process.env.REQUIRE_EXTERNAL_VALUE_CITATION !== 'false',
};

const ELECTRIC_MODEL_PATTERNS = [
  /\btesla\b/i,
  /\bpolestar\b/i,
  /\bleaf\b/i,
  /\bzoe\b/i,
  /\bmg4\b/i,
  /\bid\.?\s?\d\b/i,
  /\be-?208\b/i,
  /\be-?2008\b/i,
  /\be-?tech\b/i,
  /\belectric\b/i,
  /\benyaq\b/i,
  /\bcupra born\b/i,
  /\bmach-e\b/i,
];

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

function formatPounds(value) {
  return `£${Number(value).toLocaleString('en-GB')}`;
}

function formatPercent(value) {
  return `${Number(value).toFixed(1).replace(/\.0$/, '')}%`;
}

function slugify(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function computeSpreadPct(result) {
  if (!result.atMedian || !result.atP25 || !result.atP75) return null;
  return Math.round((((result.atP75 - result.atP25) / result.atMedian) * 100) * 10) / 10;
}

function computeCoveragePct(result) {
  if (!result.listingCount || !result.priceCount) return null;
  const coverage = Math.min((result.priceCount / result.listingCount) * 100, 100);
  return Math.round(coverage * 10) / 10;
}

function isElectricModel(carName) {
  return ELECTRIC_MODEL_PATTERNS.some(pattern => pattern.test(carName));
}

function isInfrastructureError(error) {
  if (!error) return false;
  return /402|429|browserbase|concurrent sessions|main frame too early|timeout|timed out|net::|session/i.test(error);
}

function hasImpossibleSampleCount(result) {
  return Boolean(
    result.listingCount &&
    result.priceCount &&
    result.priceCount > result.listingCount * 1.1
  );
}

function hasUsableMedian(result, msrp) {
  return Boolean(
    msrp &&
    !msrp.needs_msrp &&
    !result.lowConfidence &&
    result.atMedian &&
    !hasImpossibleSampleCount(result)
  );
}

function describeCohort(scrape) {
  const ageWindow = scrape.ageWindow ?? null;
  if (ageWindow?.minAgeYears && ageWindow?.maxAgeYears) {
    return `typical ${ageWindow.minAgeYears}-${ageWindow.maxAgeYears} year-old cars`;
  }
  if (ageWindow?.yearFrom && ageWindow?.yearTo) {
    return `cars registered ${ageWindow.yearFrom}-${ageWindow.yearTo}`;
  }
  return 'used cars';
}

function buildMsrpMap(msrpTable) {
  const msrpMap = {};
  for (const entry of msrpTable) {
    msrpMap[entry.car] = entry;
  }
  return msrpMap;
}

function buildMsrpAuditMap(msrpAuditTable) {
  const msrpAuditMap = {};
  for (const entry of msrpAuditTable) {
    msrpAuditMap[entry.car] = entry;
  }
  return msrpAuditMap;
}

function buildValueCitationMap(valueCitationTable) {
  const valueCitationMap = {};
  for (const entry of valueCitationTable) {
    valueCitationMap[entry.car] = entry;
  }
  return valueCitationMap;
}

function resolveMsrpBaseline(msrp, audit) {
  const sourceMsrp = Number(audit?.sourceMsrp ?? 0);
  const effectiveMsrp = sourceMsrp
    ? Math.max(msrp.msrp, sourceMsrp)
    : msrp.msrp;
  const sourceDeltaPct = sourceMsrp
    ? Math.round((((sourceMsrp - msrp.msrp) / msrp.msrp) * 100) * 10) / 10
    : null;

  return {
    effectiveMsrp,
    originalMsrp: msrp.msrp,
    sourceMsrp: sourceMsrp || null,
    sourceDeltaPct,
    auditStatus: audit
      ? (sourceMsrp >= msrp.msrp ? 'AUDITED_EXTERNAL' : 'AUDITED_CONSERVATIVE_BASELINE')
      : 'MISSING_AUDIT',
    audit,
  };
}

function buildEligibility(scrape) {
  return {
    yearFrom: scrape.ageWindow?.yearFrom ?? null,
    yearTo: scrape.ageWindow?.yearTo ?? null,
    mileageFrom: scrape.mileage?.from ?? null,
    mileageTo: scrape.mileage?.to ?? null,
    minPriceSampleSize: ELIGIBILITY_RULES.minPriceSampleSize,
    minListingCount: ELIGIBILITY_RULES.minListingCount,
    maxMsrp: ELIGIBILITY_RULES.maxMsrp,
    maxPriceSpreadPct: ELIGIBILITY_RULES.maxPriceSpreadPct,
    requireAuditedMsrp: ELIGIBILITY_RULES.requireAuditedMsrp,
    requireExternalValueCitation: ELIGIBILITY_RULES.requireExternalValueCitation,
    msrpBaselinePolicy: 'use the higher of configured MSRP and audited external source MSRP',
  };
}

function collectExclusionReasons(result, msrpBaseline, valueCitation, spreadPct) {
  const reasons = [];

  if (isElectricModel(result.car)) {
    reasons.push('electric vehicle excluded from non-EV homepage ranking');
  }

  if (ELIGIBILITY_RULES.requireAuditedMsrp && !msrpBaseline.audit) {
    reasons.push('MSRP baseline not externally audited for homepage ranking');
  }

  if (ELIGIBILITY_RULES.requireExternalValueCitation && !valueCitation) {
    reasons.push('no external value-retention citation from another car website');
  }

  if (msrpBaseline.effectiveMsrp > ELIGIBILITY_RULES.maxMsrp) {
    reasons.push(
      `${formatPounds(msrpBaseline.effectiveMsrp)} MSRP baseline exceeds ` +
        `${formatPounds(ELIGIBILITY_RULES.maxMsrp)} homepage cap`
    );
  }

  const priceSampleSize = result.priceCount ?? 0;
  if (priceSampleSize < ELIGIBILITY_RULES.minPriceSampleSize) {
    reasons.push(`only ${priceSampleSize} sampled prices (minimum ${ELIGIBILITY_RULES.minPriceSampleSize})`);
  }

  const listingCount = result.listingCount ?? 0;
  if (listingCount < ELIGIBILITY_RULES.minListingCount) {
    reasons.push(`only ${listingCount} listings (minimum ${ELIGIBILITY_RULES.minListingCount})`);
  }

  if (hasImpossibleSampleCount(result)) {
    reasons.push('sampled price count exceeds reported listings');
  }

  if (spreadPct !== null && spreadPct > ELIGIBILITY_RULES.maxPriceSpreadPct) {
    reasons.push(`price spread ${formatPercent(spreadPct)} exceeds ${formatPercent(ELIGIBILITY_RULES.maxPriceSpreadPct)} cap`);
  }

  return reasons;
}

function deriveConfidence(result) {
  if ((result.filteredPriceCount ?? 0) >= 80 && (result.sampledPages ?? 0) >= 2) {
    return {
      confidence: 'HIGH',
      confidenceReason: 'broad extracted sample across multiple result pages',
    };
  }

  return {
    confidence: 'MEDIUM',
    confidenceReason: 'solid asking-price sample, audited MSRP baseline and external value-retention citation',
  };
}

export function assessScrapeHealth(scrape, msrpTable) {
  const msrpMap = buildMsrpMap(msrpTable);
  const results = Array.isArray(scrape.results) ? scrape.results : [];
  const infrastructureErrorCount = results.filter(result => isInfrastructureError(result.error)).length;
  const infrastructureErrorRate = results.length
    ? infrastructureErrorCount / results.length
    : 1;
  const usableCarCount = results.filter(result => hasUsableMedian(result, msrpMap[result.car])).length;
  const reasons = [];

  if (usableCarCount < MIN_HEALTHY_USABLE_CARS) {
    reasons.push(`only ${usableCarCount} usable medians (minimum ${MIN_HEALTHY_USABLE_CARS})`);
  }

  if (infrastructureErrorRate > MAX_INFRASTRUCTURE_ERROR_RATE) {
    reasons.push(
      `${formatPercent(infrastructureErrorRate * 100)} infrastructure errors exceeds ${formatPercent(MAX_INFRASTRUCTURE_ERROR_RATE * 100)} cap`
    );
  }

  return {
    healthy: reasons.length === 0,
    usableCarCount,
    infrastructureErrorCount,
    infrastructureErrorRate,
    totalResults: results.length,
    reasons,
  };
}

function assertHealthyScrape(scrape, msrpTable, scrapeFile) {
  const health = assessScrapeHealth(scrape, msrpTable);
  if (!health.healthy) {
    throw new Error(
      `Refusing to generate depreciation data from ${scrapeFile}: ${health.reasons.join('; ')}.`
    );
  }
  return health;
}

export function findLatestScrape(explicitPath, msrpTable) {
  if (explicitPath) return resolve(explicitPath);

  const candidates = readdirSync(BENCHMARK_DIR)
    .filter(file => file.startsWith('depreciation-prices-') && file.endsWith('.json'))
    .sort()
    .reverse()
    .map(file => join(BENCHMARK_DIR, file));

  if (!candidates.length) {
    throw new Error('No depreciation-prices-*.json found in backend/benchmark/');
  }

  const rejected = [];
  for (const candidate of candidates) {
    const scrape = readJson(candidate);
    const health = assessScrapeHealth(scrape, msrpTable);
    if (health.healthy) return candidate;
    rejected.push(`${candidate}: ${health.reasons.join('; ')}`);
  }

  throw new Error(`No healthy depreciation scrape found. Rejected scrapes:\n- ${rejected.join('\n- ')}`);
}

export function buildDepreciationData(
  scrape,
  msrpTable,
  msrpAuditTableOrGeneratedAt = [],
  valueCitationTableOrGeneratedAt = [],
  generatedAt = new Date().toISOString()
) {
  let msrpAuditTable = msrpAuditTableOrGeneratedAt;
  if (typeof msrpAuditTableOrGeneratedAt === 'string') {
    generatedAt = msrpAuditTableOrGeneratedAt;
    msrpAuditTable = [];
  }
  let valueCitationTable = valueCitationTableOrGeneratedAt;
  if (typeof valueCitationTableOrGeneratedAt === 'string') {
    generatedAt = valueCitationTableOrGeneratedAt;
    valueCitationTable = [];
  }
  const msrpMap = buildMsrpMap(msrpTable);
  const msrpAuditMap = buildMsrpAuditMap(msrpAuditTable);
  const valueCitationMap = buildValueCitationMap(valueCitationTable);
  const scrapeDate = (scrape.scrapedAt || generatedAt).slice(0, 10);
  const cohortSummary = describeCohort(scrape);
  const mileageSummary =
    scrape.mileage?.from && scrape.mileage?.to
      ? `${scrape.mileage.from.toLocaleString()}-${scrape.mileage.to.toLocaleString()} miles`
      : 'a typical mileage band';

  const ranked = [];
  const lowConfidence = [];
  const skipped = [];
  const excludedFromHomepage = [];

  for (const result of scrape.results || []) {
    const msrp = msrpMap[result.car];

    if (!msrp) {
      const exclusion = { car: result.car, reason: 'no MSRP entry' };
      skipped.push(exclusion);
      excludedFromHomepage.push(exclusion);
      continue;
    }

    if (msrp.needs_msrp) {
      const exclusion = { car: result.car, reason: 'MSRP not yet verified' };
      skipped.push(exclusion);
      excludedFromHomepage.push(exclusion);
      continue;
    }

    if (result.lowConfidence || !result.atMedian) {
      const exclusion = {
        car: result.car,
        listingCount: result.listingCount,
        priceSampleSize: result.priceCount ?? null,
        reason: result.error ? `scrape error: ${result.error}` : 'missing AutoTrader median',
      };
      lowConfidence.push(exclusion);
      excludedFromHomepage.push({
        car: result.car,
        reason: exclusion.reason,
      });
      continue;
    }

    const msrpBaseline = resolveMsrpBaseline(msrp, msrpAuditMap[result.car]);
    const retainedPct = Math.round((result.atMedian / msrpBaseline.effectiveMsrp) * 1000) / 10;
    const depreciationPct = Math.round((1 - result.atMedian / msrpBaseline.effectiveMsrp) * 1000) / 10;
    const valueCitation = valueCitationMap[result.car] ?? null;
    const spreadPct = computeSpreadPct(result);
    const coveragePct = computeCoveragePct(result);
    const exclusionReasons = collectExclusionReasons(result, msrpBaseline, valueCitation, spreadPct);

    if (exclusionReasons.length) {
      const exclusion = {
        car: result.car,
        reason: exclusionReasons.join('; '),
        retainedPct,
        msrp: msrpBaseline.effectiveMsrp,
      };
      excludedFromHomepage.push(exclusion);

      if (hasImpossibleSampleCount(result) || (spreadPct !== null && spreadPct > ELIGIBILITY_RULES.maxPriceSpreadPct)) {
        lowConfidence.push({
          car: result.car,
          listingCount: result.listingCount,
          priceSampleSize: result.priceCount ?? null,
          retainedPct,
          spreadPct,
          reason: exclusion.reason,
        });
      }

      continue;
    }

    const confidence = deriveConfidence(result);
    ranked.push({
      name: result.car,
      slug: slugify(result.car),
      refSpec: msrp.refSpec,
      msrp: msrpBaseline.effectiveMsrp,
      originalMsrp: msrpBaseline.originalMsrp,
      auditedSourceMsrp: msrpBaseline.sourceMsrp,
      msrpSourceDeltaPct: msrpBaseline.sourceDeltaPct,
      msrpAuditStatus: msrpBaseline.auditStatus,
      msrpSourceUrl: msrpBaseline.audit?.sourceUrl ?? msrp.sourceUrl ?? null,
      msrpSourceLabel: msrpBaseline.audit?.sourceLabel ?? null,
      msrpMatchedSpec: msrpBaseline.audit?.matchedSpec ?? null,
      msrpMatchType: msrpBaseline.audit?.matchType ?? null,
      externalValueSourceLabel: valueCitation?.sourceLabel ?? null,
      externalValueSourceUrl: valueCitation?.sourceUrl ?? null,
      externalValueCitation: valueCitation?.citation ?? null,
      externalCitedRetainedPct: valueCitation?.citedRetainedPct ?? null,
      msrpYear: msrp.msrpYear,
      atMedian: result.atMedian,
      estimatedUsedPrice: result.atMedian,
      retainedPct,
      depreciationPct,
      priceSampleSize: result.priceCount ?? null,
      filteredPriceCount: result.filteredPriceCount ?? null,
      sampledPages: result.sampledPages ?? null,
      listingCount: result.listingCount,
      sampleCoveragePct: coveragePct,
      priceSpreadPct: spreadPct,
      confidence: confidence.confidence,
      confidenceReason: confidence.confidenceReason,
      atSnapshotDate: scrapeDate,
    });
  }

  ranked.sort((a, b) => {
    if (b.retainedPct !== a.retainedPct) return b.retainedPct - a.retainedPct;
    return (b.priceSampleSize ?? 0) - (a.priceSampleSize ?? 0);
  });
  ranked.forEach((car, index) => {
    car.rank = index + 1;
  });

  const top20 = ranked.slice(0, 20);

  return {
    generatedAt,
    rankingScope: RANKING_SCOPE,
    methodology:
      `AutoTrader dealer asking-price medians for popular non-EV UK ${cohortSummary}, ` +
      `filtered to ${mileageSummary}. MSRP baselines use the higher of the configured benchmark and ` +
      `an externally audited public price source. The homepage ranking only recommends cars also cited by ` +
      `another car or car-finance website as value holders, and excludes unaudited-MSRP, low-sample, ` +
      `low-listing, high-spread, and over-${formatPounds(ELIGIBILITY_RULES.maxMsrp)} models. ` +
      `Asking prices are not sold prices; ` +
      `model-level medians are not exact trim valuations.`,
    scrapeDate,
    eligibility: buildEligibility(scrape),
    msrpAudit: {
      sourceCount: msrpAuditTable.length,
      requiredForHomepage: ELIGIBILITY_RULES.requireAuditedMsrp,
      checkedAt: msrpAuditTable
        .map(entry => entry.checkedAt)
        .filter(Boolean)
        .sort()
        .at(-1) ?? null,
    },
    externalValueCitations: {
      sourceCount: valueCitationTable.length,
      requiredForHomepage: ELIGIBILITY_RULES.requireExternalValueCitation,
      checkedAt: valueCitationTable
        .map(entry => entry.checkedAt)
        .filter(Boolean)
        .sort()
        .at(-1) ?? null,
    },
    cohort: {
      ageWindow: scrape.ageWindow ?? null,
      mileage: scrape.mileage ?? null,
      sellerType: scrape.sellerType ?? 'trade',
      maxPages: scrape.maxPages ?? null,
    },
    cars: top20,
    fullRanking: ranked,
    excludedFromHomepage,
    lowConfidence,
    skipped,
  };
}

/**
 * What gets written to data/depreciationData.json. The site only needs the
 * top cars, so prices collected for every other car stay out of the repo.
 */
export function toPublishedData(output) {
  return { ...output, fullRanking: [], excludedFromHomepage: [], lowConfidence: [] };
}

function parseCliArgs(argv) {
  return {
    allowPartial: argv.includes('--allow-partial'),
    scrapePath: argv.find(arg => !arg.startsWith('-')) ?? null,
  };
}

export function runCli(argv = process.argv.slice(2)) {
  const args = parseCliArgs(argv);
  const msrpTable = readJson(MSRP_FILE);
  const msrpAuditTable = readJson(MSRP_AUDIT_FILE);
  const valueCitationTable = readJson(VALUE_CITATIONS_FILE);
  const scrapeFile = findLatestScrape(args.scrapePath, msrpTable);
  const scrape = readJson(scrapeFile);
  const health = assertHealthyScrape(scrape, msrpTable, scrapeFile);

  console.log('\nComputing depreciation ranking');
  console.log(`   Scrape: ${scrapeFile}`);
  console.log(
    `   Scrape health: ${health.usableCarCount}/${health.totalResults} usable medians, ` +
      `${formatPercent(health.infrastructureErrorRate * 100)} infrastructure errors`
  );
  console.log(`   MSRP audit rows: ${msrpAuditTable.length}`);
  console.log(`   External value citations: ${valueCitationTable.length}`);

  const output = buildDepreciationData(scrape, msrpTable, msrpAuditTable, valueCitationTable);

  if (output.fullRanking.length < MIN_RANKED_CARS) {
    const message =
      `Only ${output.fullRanking.length} depreciation cars passed homepage eligibility; ` +
      `refusing to overwrite ${OUTPUT_FILE}.`;
    if (!args.allowPartial) throw new Error(message);
    console.warn(`${message} Continuing because --allow-partial was supplied.`);
  }

  writeFileSync(OUTPUT_FILE, `${JSON.stringify(toPublishedData(output), null, 2)}\n`);

  console.log('\nDone.');
  console.log(`   Output:             ${OUTPUT_FILE}`);
  console.log(`   Ranked cars:        ${output.fullRanking.length}`);
  console.log(`   Top 20 written:     ${output.cars.length}`);
  console.log(`   Homepage exclusions:${output.excludedFromHomepage.length}`);
  console.log(`   Low confidence:     ${output.lowConfidence.length}`);
  console.log(`   Skipped:            ${output.skipped.length}\n`);

  if (output.cars.length > 0) {
    console.log('Top 10 popular high-retention cars:');
    for (const car of output.cars.slice(0, 10)) {
      console.log(
        `  ${car.rank}. ${car.name.padEnd(30)} ${car.retainedPct}% estimated retained` +
          `  (median ${formatPounds(car.atMedian)} / MSRP ${formatPounds(car.msrp)})`
      );
    }
  }

  return output;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runCli();
}
