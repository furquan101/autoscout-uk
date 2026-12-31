import { getEVSpecs, type EVSpecs } from '../data/evData';

const HIGH_KNOWN_FAULT_PENALTY_THRESHOLD = -10;
const MIN_TOP_RECOMMENDATION_PARKERS_RATING = 72;

// EV-specific deal-breakers. Any one of these should keep a car off the
// top-recommended list because the downstream VSS scorer (reliability + depreciation
// + TCO) doesn't penalise thermal management, pack size, or rapid-charge capability
// — leaving cars like the BMW i3 (passive cooling, 145mi WLTP) to sneak in on MOT
// and depreciation alone. Thresholds mirror the trigger points in utils/worstEvCars.ts.
const MIN_TOP_RECOMMENDATION_WLTP_MILES = 150;
const MAX_TOP_RECOMMENDATION_DEGRADATION_PCT_PER_YEAR = 3;

const numericOrNull = (value: unknown): number | null => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
};

// Shared spec-level EV gate. Single source of truth for both the top-recommendations
// issue gate (by car name) and the homepage EV carousel (by EV_DATA entry directly).
export const hasDisqualifyingEvSpecs = (specs: EVSpecs): boolean => {
  if (specs.thermal === 'air' || specs.thermal === 'passive') return true;
  if (specs.dcChargeKw == null) return true;
  if (specs.wltpMiles != null && specs.wltpMiles < MIN_TOP_RECOMMENDATION_WLTP_MILES) return true;
  if (specs.degradationPctPerYear > MAX_TOP_RECOMMENDATION_DEGRADATION_PCT_PER_YEAR) return true;
  return false;
};

export const hasDisqualifyingEvTraits = (car: any): boolean => {
  // Try the generation-suffixed name first (e.g. "Nissan Leaf (Gen 2)") so
  // per-generation EV_DATA entries win over the baseName fallback. This matters
  // for nameplates where generations have materially different specs.
  const fullName = typeof car?.name === 'string' ? car.name : null;
  const baseName = typeof car?.baseName === 'string' ? car.baseName : null;
  const specs = (fullName && getEVSpecs(fullName)) || (baseName && getEVSpecs(baseName));
  if (!specs) return false;
  return hasDisqualifyingEvSpecs(specs);
};

export const getKnownFaultPenalty = (car: any): number | null => {
  const br = car?.reliabilityBreakdown || {};
  return numericOrNull(br.knownFaultPenaltyRaw ?? br.knownFaultPenalty);
};

export const hasHighKnownFaultLoad = (car: any): boolean => {
  const penalty = getKnownFaultPenalty(car);
  return penalty !== null && penalty <= HIGH_KNOWN_FAULT_PENALTY_THRESHOLD;
};

export const hasPoorOwnerReviewSignal = (car: any): boolean => {
  const br = car?.reliabilityBreakdown || {};
  const rating = numericOrNull(br.parkersRating);
  return rating !== null && rating < MIN_TOP_RECOMMENDATION_PARKERS_RATING;
};

export const hasUsablePrice = (car: any): boolean => {
  const fb = car?.financialBreakdown || {};
  if (fb.priceSource === 'autoscout-estimate') return numericOrNull(fb.currentPrice) !== null;
  return fb.priceSource === 'scraped-price-history' &&
    fb.usedFallbackDepreciation === false &&
    numericOrNull(fb.scrapedPriceHistory?.median) !== null;
};

export const passesTopRecommendationIssueGate = (car: any): boolean => (
  !hasHighKnownFaultLoad(car) &&
  !hasPoorOwnerReviewSignal(car) &&
  !hasDisqualifyingEvTraits(car) &&
  car?.recallVerdict !== 'avoid' &&
  hasUsablePrice(car)
);

export const filterTopRecommendationsForKnownIssues = <T extends Record<string, any>>(cars: T[]): T[] => (
  cars.filter(passesTopRecommendationIssueGate)
);
