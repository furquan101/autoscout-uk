/**
 * Single source of truth for the set of car names the homepage links to.
 *
 * The pre-generate script (scripts/pregenerateReports.ts) consumes this to
 * decide which `public/cache/reports/{slug}.json` files need to exist, so
 * every homepage CTA lands on a cached page instead of burning 10s on a
 * live Gemini call.
 *
 * Keep this in sync with:
 *   - pages/HomePage.tsx FALLBACK_WORST_CARS (lines ~174-239)
 *   - pages/HomePage.tsx FEATURED_EV_CARS (lines ~246-311)
 *   - utils/worstEvCars.ts getWorstEvCars()
 *   - data/monthly-recommendations.json topCars + worstCars
 */

import monthlyRecommendations from './monthly-recommendations.json';
import { getWorstEvCars } from '../utils/worstEvCars';
import { passesTopRecommendationIssueGate } from '../utils/recommendationFilters';

const HOMEPAGE_TOP_REPLACEMENT_CAR_NAMES = ['Lexus NX', 'Skoda Karoq'];
const HOMEPAGE_TOP_EXCLUDED_BASE_NAMES = new Set(['Dacia Jogger', 'Audi TT', 'BMW 2 Series']);
const HOMEPAGE_REPLACED_MAKES = ['Audi', 'BMW'];

const MULTI_WORD_MAKES = ['Land Rover', 'Range Rover', 'Mercedes-Benz', 'Alfa Romeo'];
const extractMake = (baseName: string): string => {
  const matched = MULTI_WORD_MAKES.find(m => baseName.startsWith(m + ' '));
  return matched || baseName.split(' ')[0] || '';
};

// Hardcoded fallback list when monthly JSON has no worstCars (mirrors
// FALLBACK_WORST_CARS in pages/HomePage.tsx:174-239 — just the names).
const FALLBACK_WORST_CAR_NAMES: string[] = [
  'Nissan Juke',
  'Vauxhall Corsa',
  'Land Rover Defender',
  'Renault Clio',
  'Ford Puma',
  'Peugeot 208',
  'Ford Focus',
  'Ford Fiesta',
];

// Hardcoded EV showcase (mirrors FEATURED_EV_CARS in pages/HomePage.tsx:246-311
// — names only, year suffixes stripped because the cache key is generation-
// agnostic and the frontend routes by model slug).
const FEATURED_EV_CAR_NAMES: string[] = [
  'BMW i4',
  'Hyundai IONIQ 5',
  'Kia EV6',
  'MG MG4',
  'Skoda Enyaq',
  'Tesla Model 3',
  'Tesla Model Y',
  'Volkswagen ID.4',
];

const stripYear = (name: string): string =>
  name.split('(')[0].trim();

const topCarBaseName = (car: any): string =>
  stripYear(car?.baseName || car?.name || '');

const isEligibleForHomepageTopCars = (car: any): boolean => {
  const br = car?.reliabilityBreakdown || {};
  const totalTests = br.totalTests ?? 0;
  const parkersSource: string = br.parkersSource || '';
  const knownFaultRaw = br.knownFaultPenaltyRaw ?? 0;
  const evidence =
    knownFaultRaw +
    (br.ukRecallPenaltyRaw ?? 0) +
    (br.nhtsaPenaltyRaw ?? 0);

  const hasFleet = totalTests >= 100_000;
  const hasRealParkers = /parkers[- ]scraped/i.test(parkersSource);
  const hasCatalogued =
    knownFaultRaw < 0 ||
    evidence <= -2 ||
    (br.parkersPenalty ?? 0) < 0;

  const gen = car?.generation || br.generation;
  const currentYear = new Date().getFullYear();
  const effectiveEnd = gen?.endYear ?? currentYear;
  const recencyOk = currentYear - effectiveEnd <= 10;

  return hasFleet && hasRealParkers && hasCatalogued && recencyOk;
};

const getHomepageTopCars = (): string[] => {
  const filtered = (monthlyRecommendations.topCars || [])
    .filter((car: any) =>
      !HOMEPAGE_TOP_EXCLUDED_BASE_NAMES.has(topCarBaseName(car)) &&
      isEligibleForHomepageTopCars(car) &&
      passesTopRecommendationIssueGate(car)
    )
    .sort((a: any, b: any) => (b.score || 0) - (a.score || 0));

  const replacementMakes = HOMEPAGE_TOP_REPLACEMENT_CAR_NAMES
    .map(extractMake)
    .filter(Boolean);
  const seenMakes = new Set<string>([...replacementMakes, ...HOMEPAGE_REPLACED_MAKES]);
  const generated = filtered
    .filter((car: any) => {
      const make = extractMake(topCarBaseName(car));
      if (!make || seenMakes.has(make)) return false;
      seenMakes.add(make);
      return true;
    })
    .slice(0, Math.max(0, 12 - HOMEPAGE_TOP_REPLACEMENT_CAR_NAMES.length))
    .map(topCarBaseName);

  return [...HOMEPAGE_TOP_REPLACEMENT_CAR_NAMES, ...generated];
};

/**
 * Return the deduplicated list of car names that appear on the homepage.
 * Used by scripts/pregenerateReports.ts to warm the static cache.
 */
export const getHomepageCars = (): string[] => {
  const top = getHomepageTopCars();
  const worst = (monthlyRecommendations.worstCars || []).map((c: any) => stripYear(c.name));
  const worstEvs = getWorstEvCars(10).map(c => stripYear(c.name));

  const all = [
    ...top,
    ...worst,
    ...FALLBACK_WORST_CAR_NAMES,
    ...FEATURED_EV_CAR_NAMES,
    ...worstEvs,
  ];

  return [...new Set(all.filter(Boolean))];
};
