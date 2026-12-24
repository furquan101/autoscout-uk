import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, ArrowRight, ShieldCheck, ChevronDown, ChevronLeft, ChevronRight, Plus, Minus, X, AlertCircle } from 'lucide-react';
import { fetchCarImage, fetchCarReportCombined } from '../services/geminiService';
import monthlyRecommendations from '../data/monthly-recommendations.json';
import carGenerations from '../data/carGenerations.json';
import { getWorstCarGenerationLabel } from '../utils/worstCarGenerationLabel';
import { getWorstEvCars } from '../utils/worstEvCars';
import { getBestEvCars } from '../utils/bestEvCars';
import { getICEPriceAnchor } from '../data/priceAnchors';
import { getEVSpecs } from '../data/evData';
import { formatBudgetForUrl } from '../services/budgetService';
import { capture } from '../services/analytics';
import { TopCar } from '../types';
import { slugify } from '../utils/slugify';
import { formatCardName } from '../utils/formatCardName';
import { passesTopRecommendationIssueGate } from '../utils/recommendationFilters';
import CarImage from '../components/CarImage';
import SEOMeta from '../components/SEOMeta';
import BrandLogo from '../components/BrandLogo';
import { POPULAR_CARS, MAKES, BUDGET_OPTIONS } from '../data/popularCars';
import { getCarImageUrl, getParkersImageUrl } from '../services/imageService';
import SiteFooter from '../components/SiteFooter';
import { getViableBudgetOptions } from '../services/budgetViability';
import { lookupRegPlate } from '../services/regPlateService';
import depreciationData from '../data/depreciationData.json';

// Fallback featured cars — sorted alphabetically (Feb 2026)
const FALLBACK_FEATURED_CARS = [
  {
    name: 'BMW 3 Series (2019-2020)',
    spec: "320d M Sport Auto 4dr • Driver's car with strong resale and proven reliability",
    priceTotal: '£25,000',
    tag: "Driver's Choice",
    tagColor: 'bg-gray-100 text-gray-700',
    photos: 14
  },
  {
    name: 'Honda Jazz (2018-2019)',
    spec: '1.3 i-VTEC EX Navi 5dr • Naturally aspirated, chain-driven — no turbo or belt risk',
    priceTotal: '£10,500',
    tag: 'Highest pass rate',
    tagColor: 'bg-gray-100 text-gray-700 font-bold',
    photos: 14
  },
  {
    name: 'Kia Niro Hybrid (2020-2021)',
    spec: '1.6 GDi HEV 3 DCT • 7-year warranty quality, 60-65mpg real-world hybrid efficiency',
    priceTotal: '£18,000',
    tag: 'Best Value Hybrid',
    tagColor: 'bg-gray-100 text-gray-700 font-bold',
    photos: 14
  },
  {
    name: 'Lexus IS 300h (2017-2018)',
    spec: '2.5 Executive Edition 4dr CVT Hybrid • Zero known drivetrain faults, luxury for less',
    priceTotal: '£20,000',
    tag: 'Luxury Reliable',
    tagColor: 'bg-gray-100 text-gray-700',
    photos: 14
  },
  {
    name: 'Toyota Land Cruiser (2018-2019)',
    spec: '2.8 D-4D Active 5dr Auto • The definitive buy-once-keep-forever SUV',
    priceTotal: '£40,000',
    tag: 'Ultimate Reliability',
    tagColor: 'bg-gray-100 text-gray-700 font-bold',
    photos: 14
  },
  {
    name: 'Toyota RAV4 Hybrid (2019-2020)',
    spec: '2.5 VVT-h Dynamic AWD CVT • Highest MOT pass rate of any family SUV — 92.2%',
    priceTotal: '£22,000',
    tag: 'Super Reliable',
    tagColor: 'bg-gray-100 text-gray-700 font-bold',
    photos: 14,
    recommended: true
  },
  {
    name: 'Toyota Yaris (2020-2021)',
    spec: '1.5 VVT-h Icon Tech 5dr CVT Hybrid • Outstanding reliability, ultra-low running costs',
    priceTotal: '£14,500',
    tag: 'Super Reliable',
    tagColor: 'bg-gray-100 text-gray-700 font-bold',
    photos: 18
  },
  {
    name: 'Volvo XC90 (2018-2019)',
    spec: '2.0 T5 Momentum 5dr AWD • 7-seat luxury, class-leading safety scores',
    priceTotal: '£30,000',
    tag: 'Premium 7-Seater',
    tagColor: 'bg-gray-100 text-gray-700',
    photos: 14
  },
];

// Real award wins per car model — sourced from What Car?, Auto Express, Carbuyer, Top Gear
const CAR_AWARDS: Record<string, Array<{ org: string; award: string; year: number; domain: string }>> = {
  'Toyota Yaris': [
    { org: 'What Car?', award: 'Car of the Year', year: 2021, domain: 'whatcar.com' },
    { org: 'Auto Express', award: 'Car of the Year', year: 2021, domain: 'autoexpress.co.uk' },
  ],
  'Honda Jazz': [
    { org: 'What Car?', award: 'Best Hybrid Car', year: 2022, domain: 'whatcar.com' },
    { org: 'Carbuyer', award: 'Best Small Car', year: 2022, domain: 'carbuyer.co.uk' },
  ],
  'Honda Civic': [
    { org: 'Auto Express', award: 'Car of the Year', year: 2023, domain: 'autoexpress.co.uk' },
    { org: 'What Car?', award: 'Best Family Car', year: 2023, domain: 'whatcar.com' },
  ],
  'Skoda Karoq': [
    { org: 'What Car?', award: 'Best Small SUV', year: 2019, domain: 'whatcar.com' },
    { org: 'Auto Express', award: 'Best Buy SUV', year: 2020, domain: 'autoexpress.co.uk' },
  ],
  'Volkswagen T-Roc': [
    { org: 'Auto Express', award: 'Best Small SUV', year: 2020, domain: 'autoexpress.co.uk' },
    { org: 'Carbuyer', award: 'Best Small SUV', year: 2020, domain: 'carbuyer.co.uk' },
  ],
  'Suzuki Swift': [
    { org: 'Auto Express', award: 'Best City Car', year: 2022, domain: 'autoexpress.co.uk' },
    { org: 'Carbuyer', award: 'Best Small Car', year: 2022, domain: 'carbuyer.co.uk' },
  ],
  'Toyota Corolla': [
    { org: 'What Car?', award: 'Best Family Car', year: 2020, domain: 'whatcar.com' },
    { org: 'Auto Express', award: 'Best Family Car', year: 2020, domain: 'autoexpress.co.uk' },
  ],
  'Mazda CX-5': [
    { org: 'Auto Express', award: 'Best Compact SUV', year: 2022, domain: 'autoexpress.co.uk' },
    { org: 'What Car?', award: 'Best Mid-size SUV', year: 2021, domain: 'whatcar.com' },
  ],
  'Mazda 3': [
    { org: 'What Car?', award: 'Best Family Car', year: 2019, domain: 'whatcar.com' },
    { org: 'Top Gear', award: 'Best Hatchback', year: 2019, domain: 'topgear.com' },
  ],
  'Honda CR-V': [
    { org: 'What Car?', award: 'Best Family SUV', year: 2019, domain: 'whatcar.com' },
    { org: 'Auto Express', award: 'Best Family SUV', year: 2019, domain: 'autoexpress.co.uk' },
  ],
  'Lexus IS 300h': [
    { org: 'What Car?', award: 'Best Luxury Car', year: 2019, domain: 'whatcar.com' },
    { org: 'Auto Express', award: 'Best Hybrid', year: 2018, domain: 'autoexpress.co.uk' },
  ],
  'Lexus NX 300h': [
    { org: 'What Car?', award: 'Best Premium SUV', year: 2019, domain: 'whatcar.com' },
    { org: 'Carbuyer', award: 'Best Luxury SUV', year: 2019, domain: 'carbuyer.co.uk' },
  ],
  'Lexus RX 450h': [
    { org: 'What Car?', award: 'Best Luxury SUV', year: 2019, domain: 'whatcar.com' },
    { org: 'Auto Express', award: 'Best Large SUV', year: 2018, domain: 'autoexpress.co.uk' },
  ],
  'Volvo XC60': [
    { org: 'What Car?', award: 'Best Premium SUV', year: 2020, domain: 'whatcar.com' },
    { org: 'Auto Express', award: 'Best Premium SUV', year: 2019, domain: 'autoexpress.co.uk' },
  ],
  'Volvo XC90': [
    { org: 'What Car?', award: 'Best Large SUV', year: 2019, domain: 'whatcar.com' },
    { org: 'Top Gear', award: 'Best Family SUV', year: 2019, domain: 'topgear.com' },
  ],
  'Toyota Land Cruiser': [
    { org: 'Auto Express', award: 'Best Large SUV', year: 2019, domain: 'autoexpress.co.uk' },
    { org: 'What Car?', award: 'Best Off-Roader', year: 2020, domain: 'whatcar.com' },
  ],
  'BMW 3 Series': [
    { org: 'Auto Express', award: 'Car of the Year', year: 2019, domain: 'autoexpress.co.uk' },
    { org: 'What Car?', award: 'Best Executive Car', year: 2020, domain: 'whatcar.com' },
  ],
  'Toyota RAV4 Hybrid': [
    { org: 'What Car?', award: 'Best Family SUV', year: 2020, domain: 'whatcar.com' },
    { org: 'Auto Express', award: 'Best Hybrid SUV', year: 2019, domain: 'autoexpress.co.uk' },
  ],
  'Kia Niro Hybrid': [
    { org: 'What Car?', award: 'Best Hybrid Car', year: 2021, domain: 'whatcar.com' },
    { org: 'Carbuyer', award: 'Best Hybrid SUV', year: 2021, domain: 'carbuyer.co.uk' },
  ],
};

// Fallback worst cars — ranked by real DVSA MOT pass rates (33.2M tests, Feb 2026)
const FALLBACK_WORST_CARS = [
  {
    name: 'Nissan Juke (F15 2010–2019)',
    spec: 'CVT transmission issues and below-average MOT pass rate. High repair frequency reported by UK owners.',
    priceTotal: '£10,000',
    tag: 'Not Recommended',
    tagColor: 'bg-slate-100 text-slate-600 font-bold',
    photos: 10
  },
  {
    name: 'Vauxhall Corsa (Corsa F 2019–present)',
    spec: 'Wet belt failure and 1.4T timing chain stretch — serious engine risks on pre-2022 models.',
    priceTotal: '£8,500',
    tag: 'Not Recommended',
    tagColor: 'bg-slate-100 text-slate-600 font-bold',
    photos: 10
  },
  {
    name: 'Land Rover Defender (L316 2007–2016)',
    spec: 'Only 44% of tested vehicles pass MOT first time — worst pass rate in its class.',
    priceTotal: '£29,640',
    tag: 'Not Recommended',
    tagColor: 'bg-slate-100 text-slate-600 font-bold',
    photos: 10
  },
  {
    name: 'Renault Clio (Clio V 2019–present)',
    spec: 'Timing chain stretch and oil consumption on 1.0 TCe. Below-average MOT pass rate at 59%.',
    priceTotal: '£8,500',
    tag: 'Not Recommended',
    tagColor: 'bg-slate-100 text-slate-600 font-bold',
    photos: 10
  },
  {
    name: 'Ford Puma (Gen2 2019–present)',
    spec: '1.0 EcoBoost wet belt failure risk — can cause complete engine failure without warning.',
    priceTotal: '£11,000',
    tag: 'Not Recommended',
    tagColor: 'bg-slate-100 text-slate-600 font-bold',
    photos: 10
  },
  {
    name: 'Peugeot 208 (Gen2 2019–present)',
    spec: 'PureTech 1.2 wet belt failure affects 2012–2021 models. Expensive engine damage if missed.',
    priceTotal: '£9,000',
    tag: 'Not Recommended',
    tagColor: 'bg-slate-100 text-slate-600 font-bold',
    photos: 10
  },
  {
    name: 'Ford Focus (Mk4 2018–present)',
    spec: '1.0 EcoBoost coolant loss and head gasket failure. Wet belt risk on 2018–2021 models.',
    priceTotal: '£10,000',
    tag: 'Not Recommended',
    tagColor: 'bg-slate-100 text-slate-600 font-bold',
    photos: 10
  },
  {
    name: 'Ford Fiesta (Mk7 2017–2023)',
    spec: '1.0 EcoBoost wet belt and cylinder head failure risk. Below-average 68% MOT pass rate.',
    priceTotal: '£11,000',
    tag: 'Not Recommended',
    tagColor: 'bg-slate-100 text-slate-600 font-bold',
    photos: 10
  },
];

// EV poor performers — ranked dynamically from evData.ts + knownFaults.json.
// Scores each EV on thermal management, DC charging, range, degradation rate, and known-fault severity.
// Excludes EVs already in topCars (e.g. Nissan Leaf) so the same car doesn't appear in both rails.
const TOP_CAR_BASE_NAMES = new Set(
  (monthlyRecommendations.topCars ?? [])
    .map((c: any) => ((c.baseName ?? c.name ?? '').split('(')[0] as string).trim().toLowerCase())
    .filter(Boolean)
);
const WORST_EV_CARS: FeaturedCarType[] = getWorstEvCars(20)
  .filter(car => !TOP_CAR_BASE_NAMES.has(car.name.split('(')[0].trim().toLowerCase()))
  .slice(0, 10);

// Top Electric Cars — ranked dynamically by bestEvCars scorer: thermal management,
// DC charging speed, WLTP range, degradation rate, UK used-market price, DVSA recall
// burden, and known-fault severity. Excludes air-cooled, flagship (>£50k), and any
// EV with ≥5 physical DVSA recalls on record.
const FEATURED_EV_CARS: FeaturedCarType[] = getBestEvCars(8);

// FAQ Data for Car Buying
interface FAQItem {
  question: string;
  answer: string;
  link?: { label: string; href: string };
}

const FAQ_DATA: FAQItem[] = [
  {
    question: "How does AutoScout work?",
    answer: "Pick a make and model. We score it using 33 million DVSA MOT records, real UK asking prices, and depreciation data. We also flag known faults by model and year so you know what to check. The result: best trim to buy, what to pay, what to watch out for.",
    link: { label: "See how the scoring works — open the VSS Explorer", href: "/vss-explorer.html" }
  },
  {
    question: "What's a normal mileage for a used car?",
    answer: "UK drivers average 7,000 miles a year, so a 5-year-old car with around 35,000 miles is about right. Very low mileage can be a red flag — short urban trips are harder on engines than motorway miles. High mileage is usually fine if the car has a full service history. For electric cars, mileage matters much less. The key figure is State of Health (SoH) — the battery's remaining capacity. A high-mileage EV with good charging habits can have a healthier battery than a low-mileage one left sitting unused. Always ask for a battery health check on any used EV."
  },
  {
    question: "How do I know if the price is fair?",
    answer: "AutoScout shows you what similar cars actually sell for. Compare three to five real listings on AutoTrader too. If a price is more than 15% below market average, there's usually a reason. Private sellers are typically cheaper than dealers, but dealers usually offer more protection."
  },
  {
    question: "What should I check before buying?",
    answer: "Get the V5C and check the VIN matches. Check free MOT history on GOV.UK — it shows mileage over time, which can reveal clocking. Pay £20 for an HPI check to see if it's stolen or written off. View it in daylight. Test drive for at least 20 minutes. Check every button works."
  },
  {
    question: "Petrol, diesel, hybrid, or electric?",
    answer: "Petrol suits most people — cheap to buy used, simple to own. Diesel makes sense only if you do 15,000+ motorway miles a year; city driving clogs the DPF filter and repairs are expensive. Hybrid is the sweet spot for mixed driving — lower fuel costs, no range anxiety, and strong reliability (Toyota and Honda hybrids especially). Electric is cheapest to run per mile but needs home charging to make sense; used EVs have dropped sharply in value, so check the battery health report before you buy."
  }
];

/**
 * Generate specific, data-driven badges for recommended cars.
 * Priority: DVSA pass rate → engine type → faults → depreciation → TCO
 */
const generateDataBadges = (topCar: TopCar): Array<{ text: string; color: string; icon?: string }> => {
  const badges: Array<{ text: string; color: string; icon?: string }> = [];

  const tagsLower = (topCar.tags || []).map(t => t.toLowerCase());
  const reasonsText = (topCar.reasons || []).join(' ').toLowerCase();
  const reliabilityScore = topCar.reliabilityScore || 0;
  const depreciationScore = topCar.depreciationScore || 0;
  const tcoScore = topCar.tcoScore || 0;

  // 1. Engine-type badges — specific and actionable
  const isHybrid = reasonsText.includes('hybrid') || tagsLower.some(t => t.includes('hybrid'));
  if (isHybrid) {
    badges.push({ text: 'Hybrid Drive', color: 'bg-gray-100 text-gray-700', icon: '⚡' });
  }
  if (reasonsText.includes('chain') && !reasonsText.includes('chain issue') && !reasonsText.includes('timing chain problem')) {
    badges.push({ text: 'Chain-Driven Engine', color: 'bg-indigo-100 text-indigo-700' });
  }
  if (reasonsText.includes('no turbo') || reasonsText.includes('naturally aspirated') || reasonsText.includes('no belt')) {
    badges.push({ text: 'No Turbo/Belt Risk', color: 'bg-indigo-100 text-indigo-700' });
  }

  // 3. Zero known faults
  if (reasonsText.includes('zero known') || reasonsText.includes('no known') || reasonsText.includes('trouble-free') || reasonsText.includes('zero critical')) {
    badges.push({ text: 'Zero Known Faults', color: 'bg-gray-100 text-gray-700', icon: '🛡' });
  }

  // 4. Reliability score badge (only if nothing else covers it yet)
  if (badges.length < 2) {
    if (reliabilityScore >= 9) {
      badges.push({ text: 'Outstanding Reliability', color: 'bg-gray-100 text-gray-700' });
    } else if (reliabilityScore >= 7.5) {
      badges.push({ text: 'Very Reliable', color: 'bg-gray-100 text-gray-700' });
    }
  }

  // 5. Depreciation / holds value
  if (depreciationScore >= 8.5 || tagsLower.some(t => t.includes('holds value'))) {
    badges.push({ text: 'Holds Value Well', color: 'bg-blue-100 text-blue-700' });
  } else if (depreciationScore >= 7) {
    badges.push({ text: 'Slow Depreciation', color: 'bg-blue-100 text-blue-700' });
  }

  // 6. Running cost badge
  if (tcoScore >= 8) {
    badges.push({ text: 'Cheap to Run', color: 'bg-teal-100 text-teal-700' });
  } else if (tcoScore >= 7) {
    badges.push({ text: 'Low Running Costs', color: 'bg-teal-100 text-teal-700' });
  }

  // 7. Best in class (from tags)
  if (tagsLower.some(t => t.includes('best in class') || t.includes('most reliable'))) {
    badges.push({ text: 'Best in Class', color: 'bg-purple-100 text-purple-700' });
  }

  return badges.slice(0, 4);
};

// Derive a "buy window" year range from carGenerations.json.
// Finds the generation that was current around the representative buy year (2022),
// then clips to a sensible 3-4 year window so it reads like "2020-2023".
const getBuyYearRange = (carName: string): string | null => {
  // carGenerations.json is keyed by base model ("Honda CR-V"), not per-gen
  // names ("Honda CR-V (5th Generation)"), so strip the suffix before lookup.
  // Using "first `(` onwards" handles nested parens too (e.g. "(3rd Gen (BC_/S0) 2014–present)").
  const baseName = carName.split('(')[0].trim();
  const gens = (carGenerations as Record<string, { startYear: number; endYear?: number | null }[]>)[baseName];
  if (!gens || gens.length === 0) return null;
  const REP_YEAR = 2022;
  // Find the generation active in 2022
  const gen = gens.find(g => g.startYear <= REP_YEAR && (!g.endYear || g.endYear >= REP_YEAR))
    ?? gens[gens.length - 1]; // fall back to most recent
  const end = gen.endYear ? Math.min(gen.endYear, 2023) : 2023;
  // Cap at 5 years: show only the most recent sweet spot of the generation
  const start = Math.max(gen.startYear, end - 4);
  return start === end ? `${start}` : `${start}-${end}`;
};

// Look up real AutoTrader-sourced market price from evData / priceAnchors.
// Returns a formatted price string like "£16,900" or null if not found.
const getMarketPrice = (carName: string): string | null => {
  const explicitlyElectric = /\belectric\b|\bev\d*\b|e-niro|e-tron|id\.\d|\bmodel [3ysx]\b|\bioniq\b|\bzoe\b|\bleaf\b|\bpolestar\b|mach-e/i.test(carName);
  const evSpecs = explicitlyElectric ? getEVSpecs(carName) : null;
  if (evSpecs?.typicalUsedPrice2026) {
    return `£${evSpecs.typicalUsedPrice2026.toLocaleString('en-GB')}`;
  }
  const iceAnchor = getICEPriceAnchor(carName);
  if (iceAnchor?.typicalUsedPrice2026) {
    return `£${iceAnchor.typicalUsedPrice2026.toLocaleString('en-GB')}`;
  }
  return null;
};

// Convert TopCar to featured car format
const convertTopCarToFeatured = (topCar: TopCar, index: number) => {
  const r = (topCar as any).reliabilityBreakdown;
  const relScore = topCar.reliabilityScore ?? 5;
  const isEV = /\belectric\b|\bioniq\b|\bzoe\b|\bleaf\b|id\.\d|\bmodel [3ysx]\b|\bi3\b|e-niro|\bev\d*\b/i.test(topCar.name);

  // Tag derived from scoring. The LLM judge runs upstream as a hard safety
  // gate (drops cars with major documented issues/recalls entirely); by the
  // time a car reaches this render path it has already cleared that bar, so
  // we render the usual scoring-based tag here.
  let primaryTag = (topCar.tags && topCar.tags[0]) || '';
  if (!primaryTag) {
    if (isEV) primaryTag = 'Zero Emissions';
    else if (relScore >= 9) primaryTag = 'Super Reliable';
    else if (r?.knownFaultPenalty === 0 && r?.motScore >= 90) primaryTag = 'No Known Faults';
    else if (relScore >= 8) primaryTag = 'Reliable';
    else primaryTag = 'Recommended';
  }

  const tagColor = primaryTag.toLowerCase().includes('reliable') || primaryTag.toLowerCase().includes('fault')
    ? 'bg-gray-100 text-gray-700 font-bold'
    : primaryTag.toLowerCase().includes('emission') || primaryTag.toLowerCase().includes('electric')
    ? 'bg-green-50 text-green-700 font-bold'
    : primaryTag.toLowerCase().includes('budget') || primaryTag.toLowerCase().includes('value')
    ? 'bg-blue-50 text-blue-700 font-bold'
    : 'bg-gray-100 text-gray-600';

  // Real market price from evData / priceAnchors (AutoTrader-sourced Feb 2026)
  // The card template already adds "From" as a label, so just return the £ amount.
  const verifiedFinancialPrice = (topCar as any).financialBreakdown?.priceSource === 'scraped-price-history' &&
    (topCar as any).financialBreakdown?.currentPrice > 0
    ? `£${(topCar as any).financialBreakdown.currentPrice.toLocaleString('en-GB')}`
    : null;
  const marketPrice = verifiedFinancialPrice ?? getMarketPrice(topCar.name);
  const fallbackPrice = (topCar as any).financialBreakdown?.currentPrice;
  const priceDisplay = marketPrice
    ?? (fallbackPrice > 0 ? `£${fallbackPrice.toLocaleString('en-GB')}` : null)
    ?? 'Price on request';

  // Year range from carGenerations.json (e.g. "2021-2023")
  const yearRange = (topCar as any).recommendedYear
    || (topCar as any).bestYear
    || getBuyYearRange(topCar.name);
  const displayName = yearRange ? `${topCar.name} (${yearRange})` : topCar.name;

  // Spec: prefer variant from priceAnchors ref, else derive from scores
  const iceAnchor = getICEPriceAnchor(topCar.name);
  const evSpecs = getEVSpecs(topCar.name);
  const variantFromAnchor = iceAnchor?.ref || (evSpecs ? `${evSpecs.batteryKwh}kWh ${evSpecs.wltpMiles}mi range` : null);

  const specParts: string[] = [];
  if ((topCar as any).recommendedVariant) specParts.push((topCar as any).recommendedVariant);
  else if (variantFromAnchor) specParts.push(variantFromAnchor);

  if ((topCar as any).priceContext) specParts.push((topCar as any).priceContext);
  else if (topCar.reasons && topCar.reasons[0]) specParts.push(topCar.reasons[0]);
  else if (r) {
    // `knownFaultPenalty === 0` can mean either "no faults" OR "the car is too new
    // for our fault catalogue" (e.g. F44 Gran Coupé 2020+ has no entries in
    // knownFaults.json). Don't claim "no recorded issues" in that case — it's
    // dishonest. Quote the MOT pass rate when we have a meaningful sample, else
    // say nothing extra (the variant + Recommended badge already carry the card).
    if (typeof r.passRate === 'number' && r.passRateTests >= 5_000) {
      specParts.push(`${r.passRate.toFixed(1)}% MOT pass`);
    }
  }

  const spec = specParts.join(' • ') || 'Highly recommended';

  return {
    name: displayName,
    spec: spec,
    priceTotal: priceDisplay,
    tag: primaryTag,
    tagColor: tagColor,
    photos: topCar.sourceCount || 10,
    topCar: topCar
  };
};

// Convert worst TopCar to featured car format with warning styling
const convertWorstCarToFeatured = (worstCar: TopCar, index: number) => {
  const tag = 'Not Recommended';
  const tagColor = 'bg-slate-100 text-slate-600 font-bold';

  const r = (worstCar as any).reliabilityBreakdown;
  const f = (worstCar as any).financialBreakdown;
  const t = (worstCar as any).tcoBreakdown;

  // Get price from financial breakdown, fallback to VSS score
  const currentPrice = f?.currentPrice;
  const priceDisplay = currentPrice && currentPrice > 0
    ? `£${currentPrice.toLocaleString('en-GB')}`
    : 'Price on request';

  let spec = worstCar.whyNotRecommended ||
    `Low VSS score: ${worstCar.score?.toFixed(1)}/10. Poor reliability, high depreciation, or expensive running costs.`;
  if (spec.length > 160) spec = spec.substring(0, 157) + '...';

  // Build vssIssues from breakdown data so warning badges can read structured signals.
  let syntheticVssIssues: { reliability?: string; depreciation?: string; tco?: string } | undefined;
  if (!worstCar.vssIssues && (r || t)) {
    const rel: string[] = [];
    if (typeof r?.passRate === 'number' && r.passRateTests >= 10_000) {
      rel.push(`MOT first-time pass rate: ${r.passRate.toFixed(1)}%`);
    } else if (r?.motScore != null) {
      rel.push(`MOT health score: ${Math.round(r.motScore)}/100`);
    }
    if (r?.knownFaultPenalty && r.knownFaultPenalty < 0) rel.push(`Known fault penalty: ${r.knownFaultPenalty} pts`);
    if (r?.ukRecallPenalty && r.ukRecallPenalty < 0) rel.push(`UK recall penalty: ${r.ukRecallPenalty.toFixed(1)} pts`);
    if (r?.parkersPenalty && r.parkersPenalty < 0) rel.push(`Owner satisfaction penalty: ${r.parkersPenalty} pts`);

    const dep: string[] = [];
    if (t?.depreciationPct) dep.push(`Depreciates ~${t.depreciationPct}% over ${t.carAge || 3} years`);
    if (t?.depreciationScore != null && t.depreciationScore < 60) dep.push('Well below average resale value');

    const tco: string[] = [];
    if (t?.fuelCost) tco.push(`Est. fuel cost: £${t.fuelCost.toLocaleString('en-GB')}/yr`);
    if (t?.insuranceCost) tco.push(`Insurance: group ${t.insuranceGroup || '?'} (£${t.insuranceCost.toLocaleString('en-GB')}/yr est.)`);
    if (t?.maintenanceCost) tco.push(`Maintenance: £${t.maintenanceCost.toLocaleString('en-GB')}/yr est.`);

    syntheticVssIssues = {
      reliability: rel.length > 0 ? rel.join(' · ') : undefined,
      depreciation: dep.length > 0 ? dep.join(' · ') : undefined,
      tco: tco.length > 0 ? tco.join(' · ') : undefined,
    };
  }

  // Attach synthetic issues to topCar so the card component can read them
  const enrichedWorstCar = syntheticVssIssues
    ? { ...worstCar, vssIssues: worstCar.vssIssues || syntheticVssIssues }
    : worstCar;

  // Try the fault-year-aware helper first; fall back to the latest gen in
  // carGenerations.json so every card carries a year subtitle.
  const baseDisplayName = worstCar.name.split('(')[0].trim();
  let genLabel = getWorstCarGenerationLabel(worstCar.name);
  if (!genLabel) {
    const gens = (carGenerations as Record<string, { code: string; displayName: string; startYear: number; endYear?: number | null }[]>)[baseDisplayName];
    if (gens?.length) {
      const g = gens[gens.length - 1];
      const end = g.endYear ?? 'present';
      genLabel = `${g.displayName} ${g.startYear}\u2013${end}`;
    }
  }
  const displayName = genLabel ? `${baseDisplayName || worstCar.name} (${genLabel})` : worstCar.name;

  return {
    name: displayName,
    spec: spec,
    priceTotal: priceDisplay,
    tag: tag,
    tagColor: tagColor,
    photos: worstCar.sourceCount || 10,
    topCar: enrichedWorstCar,
    isWorst: true
  };
};

// Fallback images for featured cars
const FALLBACK_CAR_IMAGES = [
  "https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&q=80&w=800",
  "https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?auto=format&fit=crop&q=80&w=800",
  "https://images.unsplash.com/photo-1503376763036-066120622c74?auto=format&fit=crop&q=80&w=800",
  "https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&q=80&w=800",
];

// Featured Car Card Component with Dynamic Image Fetching
type FeaturedCarType = {
  name: string;
  spec: string;
  priceTotal: string;
  tag: string;
  tagColor: string;
  photos: number;
  topCar?: TopCar;
  isWorst?: boolean;
  recommended?: boolean;
  staticIssues?: { label: string; detail: string }[];
};

type CardSummaryLines = [string, string];

const cleanCardText = (text: string): string => text.replace(/\s+/g, ' ').trim();
const sentence = (text: string): string => {
  const clean = cleanCardText(text);
  return /[.!?]$/.test(clean) ? clean : `${clean}.`;
};

const splitCardSummary = (summary: string): [string, string] => {
  const clean = cleanCardText(summary);
  const separator = clean.match(/\s(?:\u2022|\u2014)\s/);
  if (separator?.index != null) {
    const before = clean.slice(0, separator.index).trim();
    const after = clean.slice(separator.index + separator[0].length).trim();
    if (before && after) return [before, after];
  }

  const sentenceBreak = clean.match(/\.\s+/);
  if (sentenceBreak?.index != null) {
    const before = clean.slice(0, sentenceBreak.index + 1).trim();
    const after = clean.slice(sentenceBreak.index + sentenceBreak[0].length).trim();
    if (before && after) return [before, after];
  }

  return [clean, ''];
};

const cleanVariantLabel = (text: string): string => cleanCardText(text)
  .replace(/\s+\d{4}(?:[-\u2013](?:\d{4}|present))?$/i, '')
  .replace(/\b(?:3dr|4dr|5dr|auto|manual|awd|rwd|fwd)\b/gi, '')
  .replace(/\s+/g, ' ')
  .trim();

const buildPositiveSupportLine = (text: string, tag: string): string => {
  const clean = cleanCardText(text);
  const passRate = clean.match(/(\d+(?:\.\d+)?)%\s*(?:MOT\s*)?pass/i);
  if (passRate) {
    const rate = Number(passRate[1]);
    const strength = rate >= 90 ? 'strong' : 'solid';
    return `Its MOT record is ${strength} at ${passRate[1]}%.`;
  }

  const range = clean.match(/(\d+)\s*(?:mi|miles)\s*(?:WLTP\s*)?(?:range)?/i);
  if (range) return `It offers about ${range[1]} miles of official range.`;

  const dcCharging = clean.match(/(\d+)\s*kW\s*DC/i);
  if (dcCharging) return `It can rapid-charge at up to ${dcCharging[1]}kW.`;

  if (/no DVSA recalls/i.test(clean)) return 'It has no DVSA recalls on record.';
  if (/minor DVSA recall|no safety-critical/i.test(clean)) return 'Its recall history looks relatively clean.';
  if (/liquid-cooled battery/i.test(clean)) return 'The liquid-cooled battery should age better.';
  if (/degrades? just|low degradation/i.test(clean)) return 'Battery degradation is expected to be low.';
  if (/under £|cheap entry|best value/i.test(`${clean} ${tag}`)) return 'It is cheap to buy for a modern used car.';
  if (/hybrid|\bhev\b/i.test(`${clean} ${tag}`)) return 'Hybrid running costs should stay sensible.';
  if (/reliable|fault|highest pass rate/i.test(tag)) return 'The reliability data is stronger than most rivals.';
  if (/electric|emission|\bev\b/i.test(`${clean} ${tag}`)) return 'The EV data makes it a safer used choice.';
  if (/value|budget/i.test(tag)) return 'The numbers make sense for used buyers.';

  return 'The data makes it a safer used-car choice.';
};

const buildRecommendedCardSummary = (car: FeaturedCarType): CardSummaryLines => {
  const clean = cleanCardText(car.spec);
  if (!clean) return ['This is a sensible used-car pick.', 'The data makes it a safer used choice.'];

  const [lead, detail] = splitCardSummary(clean);
  const isEv = /\bev\b|electric|emissions|kwh|wltp|range|rapid charging|battery/i.test(`${clean} ${car.tag}`);
  const variant = cleanVariantLabel(lead);

  let firstLine: string;
  if (isEv) {
    firstLine = 'This EV works if its range fits your routine.';
  } else if (variant && variant.length <= 42 && !/[.!?]$/.test(variant)) {
    firstLine = `Look for the ${variant} version.`;
  } else {
    firstLine = 'This is a sensible used-car pick.';
  }

  return [firstLine, buildPositiveSupportLine(detail || clean, car.tag)];
};

const buildWorstCardSummary = (car: FeaturedCarType, badges: Array<{ text: string }>): CardSummaryLines => {
  const sourceText = cleanCardText([
    car.spec,
    car.tag,
    ...(badges || []).map(badge => badge.text),
    ...(car.staticIssues || []).map(issue => `${issue.label} ${issue.detail}`),
  ].join(' '));
  const lower = sourceText.toLowerCase();
  const isEv = /ev|electric|battery|range|charging|degradation/i.test(lower);
  const firstLine = isEv
    ? 'Avoid this EV unless the price is very low.'
    : 'Avoid this one unless it is very cheap.';

  let secondLine = 'Reliability and running costs score badly.';
  const passRate = sourceText.match(/(\d+(?:\.\d+)?)%\s*(?:MOT\s*)?pass/i);
  if (/wet belt|wet timing belt/i.test(sourceText)) {
    secondLine = 'Wet-belt failures can mean major engine repairs.';
  } else if (/timing chain/i.test(sourceText)) {
    secondLine = 'Timing-chain repairs can get expensive fast.';
  } else if (/gearbox|transmission|cvt|dsg/i.test(sourceText)) {
    secondLine = 'Gearbox faults can turn cheap cars expensive.';
  } else if (/dpf/i.test(sourceText)) {
    secondLine = 'DPF problems are costly after short-trip use.';
  } else if (/turbo/i.test(sourceText)) {
    secondLine = 'Turbo failures can mean expensive repairs.';
  } else if (/rust|corrosion/i.test(sourceText)) {
    secondLine = 'Rust can make repairs uneconomic quickly.';
  } else if (/fire risk|engine fire/i.test(sourceText)) {
    secondLine = 'Fire-risk recalls make it a risky used buy.';
  } else if (/battery|degradation/i.test(sourceText)) {
    secondLine = 'Battery ageing can cut the usable range.';
  } else if (/charging|rapid charger/i.test(sourceText)) {
    secondLine = 'Charging limits make longer trips harder.';
  } else if (passRate) {
    secondLine = `Its MOT record is weak at ${passRate[1]}%.`;
  }

  return [firstLine, sentence(secondLine)];
};

const FeaturedCarCard: React.FC<{ car: FeaturedCarType; priority?: boolean; index?: number }> = ({ car, priority = false, index = 0 }) => {
  // Strip everything from the first "(" onwards so links resolve to the
  // model-level cache key ("mazda-cx-5.json").
  const baseName = car.name.split('(')[0].trim();
  const carSlug = slugify(baseName);
  const href = `/cars/${carSlug}`;

  // "Audi TT (3rd Generation (8S)) (2022)" → title "Audi TT", subtitle "3rd Generation (8S) • 2022"
  const { title: cardTitle, subtitle: cardSubtitle } = formatCardName(car.name);
  const [summaryLineOne, summaryLineTwo] = buildRecommendedCardSummary(car);

  return (
    <a
      href={href}
      className="min-w-[250px] md:min-w-[280px] snap-center bg-white rounded-[8px] border border-gray-100 hover:shadow-lg transition-all cursor-pointer group flex flex-col animate-card-entrance"
      style={{ animationDelay: `${index * 60}ms` }}
      {...(car.recommended ? { 'data-recommended': 'true' } : {})}
    >
      <div className="relative w-full aspect-[16/10] overflow-hidden rounded-t-[8px]">
        <CarImage
          carName={car.name}
          fallbackUrl={FALLBACK_CAR_IMAGES[0]}
          alt={car.name}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          priority={priority}
          staticImage
        />
      </div>

      <div className="px-4 pt-4 pb-4">
        <h3 className="font-bold text-gray-900 text-base leading-tight">{cardTitle}</h3>
        {cardSubtitle && <p className="text-xs text-gray-500 mt-0.5">{cardSubtitle}</p>}
      </div>
      <div className="border-t border-gray-100" />

      <div className="p-4 flex-1 flex flex-col">
        <div className="mb-1">
          <div className="text-[11px] leading-snug text-gray-500 h-[2rem]" title={`${summaryLineOne} ${summaryLineTwo}`}>
            <span className="block h-4 truncate">{summaryLineOne}</span>
            <span className="block h-4 truncate">{summaryLineTwo}</span>
          </div>
          <div className="mt-2">
            <span className={`text-[10px] px-2 py-1 rounded font-semibold ${car.tagColor}`}>
              {car.tag}
            </span>
          </div>
        </div>

        <div className="mt-auto pt-3">
          <div className="-mx-4 border-t border-gray-100 mb-3" />
          <p className="text-[11px] text-gray-500 font-medium mb-0.5">From</p>
          <div className="flex items-baseline gap-1">
            <span className="text-base font-medium text-gray-900 tracking-tight">{car.priceTotal}</span>
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <p className="text-[10px] text-gray-400">Inc VAT</p>
            <div className="w-1 h-1 rounded-full bg-gray-300"></div>
            <p className="text-[10px] text-gray-400 font-medium flex items-center gap-0.5">
              <ShieldCheck size={10} className="text-gray-400" /> Market-checked price
            </p>
          </div>
        </div>

      </div>
    </a>
  );
};

/**
 * Generate specific, actionable warning badges for cars to avoid.
 * Priority: specific fault type → DVSA pass rate → score-based fallback
 */
const generateWorstCarBadges = (worstCar: TopCar | undefined): Array<{ text: string; color: string }> => {
  const badges: Array<{ text: string; color: string }> = [];

  if (!worstCar) return badges;

  const allText = [
    ...(worstCar.specificProblems || []),
    worstCar.whyNotRecommended || '',
    worstCar.vssIssues?.reliability || '',
    worstCar.vssIssues?.tco || '',
  ].join(' ').toLowerCase();

  const motPassRate = worstCar.motPassRate;
  const reliabilityScore = worstCar.reliabilityScore || 0;
  const depreciationScore = worstCar.depreciationScore || 0;
  const tcoScore = worstCar.tcoScore || 0;

  const O = 'bg-slate-100 text-slate-600';

  // 1. Specific fault type — most actionable for buyers
  if (allText.includes('wet belt') || allText.includes('wet timing belt')) {
    badges.push({ text: 'Wet Belt Risk', color: O });
  }
  if (allText.includes('engine fire') || allText.includes('fire risk')) {
    badges.push({ text: 'Engine Fire Risk', color: O });
  }
  if (allText.includes('timing chain') && (allText.includes('fail') || allText.includes('break') || allText.includes('stretch'))) {
    badges.push({ text: 'Timing Chain Failure', color: O });
  }
  if (allText.includes('dpf')) {
    badges.push({ text: 'DPF Problems', color: O });
  }
  if (allText.includes('turbo fail') || allText.includes('turbo problem') || allText.includes('turbocharger')) {
    badges.push({ text: 'Turbo Failures', color: O });
  }
  if (badges.length < 3 && (allText.includes('gearbox') || allText.includes('transmission') || allText.includes('cvt') || (allText.includes('dsg') && allText.includes('issue')))) {
    badges.push({ text: 'Gearbox Issues', color: O });
  }
  if (badges.length < 3 && (allText.includes('electrical') || allText.includes('ecu fault'))) {
    badges.push({ text: 'Electrical Faults', color: O });
  }
  if (badges.length < 3 && (allText.includes('rust') || allText.includes('corrosion'))) {
    badges.push({ text: 'Rust Issues', color: O });
  }
  // Gate on structured recall penalty — text match fired on any "recall" substring,
  // including the "UK recall penalty: -0.7 pts" string synthesised for trivial cases.
  const ukRecallPenalty = (worstCar as any).reliabilityBreakdown?.ukRecallPenaltyRaw
    ?? (worstCar as any).reliabilityBreakdown?.ukRecallPenalty
    ?? 0;
  if (badges.length < 3 && ukRecallPenalty <= -1) {
    badges.push({ text: 'DVSA Recall', color: O });
  }

  // 2. Score-based fallback if nothing specific detected
  if (badges.length === 0) {
    if (reliabilityScore <= 3) badges.push({ text: 'Very Unreliable', color: O });
    else if (reliabilityScore <= 5) badges.push({ text: 'Poor Reliability', color: O });
    if (depreciationScore <= 3) badges.push({ text: 'Depreciates Fast', color: O });
    if (tcoScore <= 3) badges.push({ text: 'Very Costly to Run', color: O });
  }

  if (badges.length === 0) {
    badges.push({ text: 'Not Recommended', color: O });
  }

  return badges.slice(0, 3);
};

// Worst Car Card Component with Warning Styling
const WorstCarCard: React.FC<{ car: FeaturedCarType }> = ({ car }) => {
  const [isExpanded, setIsExpanded] = React.useState(false);

  const baseName = car.name.split('(')[0].trim();
  const carSlug = slugify(baseName);
  const href = `/cars/${carSlug}?avoid=true`;

  const worstCar = car.topCar;
  const dynamicBadges = generateWorstCarBadges(worstCar);
  const badges = dynamicBadges.length > 0
    ? dynamicBadges
    : [{ text: car.tag, color: car.tagColor }];
  const [warningLineOne, warningLineTwo] = buildWorstCardSummary(car, dynamicBadges);
  const expandedDetails = [
    worstCar?.whyNotRecommended,
    ...(worstCar?.specificProblems || []),
    worstCar?.vssIssues?.reliability,
    worstCar?.vssIssues?.depreciation,
    worstCar?.vssIssues?.tco,
    car.spec,
  ]
    .filter((item): item is string => Boolean(item && item.trim()))
    .filter((item, index, list) => list.indexOf(item) === index)
    .slice(0, 3);

  // "Ford Focus (Mk4) 1.0 EcoBoost" → title "Ford Focus", subtitle "Mk4 • 1.0 EcoBoost"
  const { title: worstTitle, subtitle: worstSubtitle } = formatCardName(car.name);

  return (
    <div
      className="min-w-[250px] md:min-w-[280px] snap-center self-stretch bg-white rounded-[8px] border border-gray-100 hover:border-gray-200 hover:shadow-lg transition-all group flex flex-col"
    >
      <a href={href} rel="nofollow" className="block">
        <div className="relative w-full aspect-[16/10] overflow-hidden bg-gray-100 rounded-t-[8px]">
          <CarImage
            carName={car.name}
            fallbackUrl={FALLBACK_CAR_IMAGES[0]}
            alt={car.name}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            staticImage
          />
        </div>

        {/* Header with car name */}
        <div className="px-4 pt-4 pb-4">
          <h3 className="font-bold text-gray-900 text-base leading-tight">{worstTitle}</h3>
          {worstSubtitle && (
            <p className="text-xs text-gray-500 mt-0.5">{worstSubtitle}</p>
          )}
        </div>
      </a>
      <div className="border-t border-gray-100" />

      <div className="p-4 flex-1 flex flex-col">
        <div className="mb-1">
          <div className="text-[11px] leading-snug text-gray-500 h-[2rem]" title={`${warningLineOne} ${warningLineTwo}`}>
            <span className="block h-4 truncate">{warningLineOne}</span>
            <span className="block h-4 truncate">{warningLineTwo}</span>
          </div>

          <div className="flex flex-nowrap items-center gap-1.5 mt-2 overflow-hidden">
            {badges.map((badge, idx) => (
              <span key={idx} className={`h-6 inline-flex items-center text-[10px] px-2 rounded font-semibold whitespace-nowrap shrink-0 ${badge.color}`}>
                {badge.text}
              </span>
            ))}
          </div>

          <button
            type="button"
            aria-expanded={isExpanded}
            onClick={(event) => {
              event.stopPropagation();
              setIsExpanded(open => !open);
            }}
            className="mt-3 w-full text-left text-[11px] font-semibold text-amber-700 hover:text-amber-800 focus:outline-none focus:ring-2 focus:ring-amber-300 rounded-[6px] px-2 py-2 bg-amber-50/70"
          >
            {isExpanded ? 'Hide what went wrong' : 'Show what went wrong'}
          </button>

          {isExpanded && (
            <div
              className="mt-2 rounded-[6px] bg-gray-50 border border-gray-100 px-3 py-2 text-[11px] leading-relaxed text-gray-600"
              onClick={(event) => event.stopPropagation()}
            >
              {expandedDetails.map((detail, idx) => (
                <p key={idx} className={idx > 0 ? 'mt-1.5' : undefined}>
                  {detail}
                </p>
              ))}
            </div>
          )}
        </div>

        <div className="mt-auto pt-3">
          <div className="-mx-4 border-t border-gray-100 mb-3" />
          <a href={href} rel="nofollow" className="block">
            <p className="text-[11px] text-gray-500 font-medium mb-0.5">From</p>
            <div className="flex items-baseline gap-1">
              <span className="text-base font-medium text-gray-900 tracking-tight">{car.priceTotal}</span>
            </div>
          </a>
          <div className="flex items-center gap-2 mt-0.5">
            <p className="text-[10px] text-gray-400">Inc VAT</p>
            <div className="w-1 h-1 rounded-full bg-gray-300"></div>
            <p className="text-[10px] text-gray-400 font-medium flex items-center gap-0.5">
              <ShieldCheck size={10} className="text-gray-400" /> Market-checked price
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

// Feedback / Contact modal
const FeedbackModal: React.FC<{ type: 'feedback' | 'contact'; onClose: () => void }> = ({ type, onClose }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    setSubmitting(true);
    try {
      const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3001/api';
      await fetch(`${BACKEND_URL}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, name, email, message }),
      });
    } catch {}
    setSubmitted(true);
    setSubmitting(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-md shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="px-6 pt-6 pb-2 flex items-center justify-between">
          <h3 className="text-lg font-bold text-gray-900">{type === 'contact' ? 'Contact us' : 'Give feedback'}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors"><X size={20} /></button>
        </div>
        {submitted ? (
          <div className="px-6 py-8 text-center">
            <p className="text-gray-700 font-medium mb-1">Thanks — we've got your message.</p>
            <p className="text-gray-400 text-sm">We read everything sent in.</p>
            <button onClick={onClose} className="mt-5 bg-[#1836b2] text-white px-5 py-2 rounded-lg text-sm font-medium">Close</button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="px-6 pb-6 pt-4 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Name</label>
              <input required value={name} onChange={e => setName(e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#1836b2]" placeholder="Your name" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Email</label>
              <input required type="email" value={email} onChange={e => setEmail(e.target.value)} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#1836b2]" placeholder="your@email.com" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Message</label>
              <textarea required value={message} onChange={e => setMessage(e.target.value)} rows={4} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#1836b2] resize-none" placeholder={type === 'contact' ? 'How can we help?' : 'What could we do better?'} />
            </div>
            <button type="submit" disabled={!message.trim() || !name.trim() || !email.trim() || submitting} className={`w-full py-3 rounded-lg text-sm font-semibold transition-colors ${!message.trim() || !name.trim() || !email.trim() || submitting ? 'bg-gray-200 text-gray-400 cursor-not-allowed' : 'bg-[#1836b2] text-white hover:bg-[#132c8e]'}`}>
              {submitting ? 'Sending…' : 'Send'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

// Cars excluded from the homepage carousel by base model name (still appear on /top-cars page).
const HOMEPAGE_EXCLUDED_CAR_BASE_NAMES = new Set(['Dacia Jogger', 'Audi TT', 'BMW 2 Series']);
const HOMEPAGE_REPLACED_MAKES = ['Audi', 'BMW'];
const getHomepageNameBase = (name: string): string => name.split('(')[0].trim();
const getHomepageBaseName = (car: any): string =>
  getHomepageNameBase(car?.baseName ?? car?.name ?? '');

// `baseName` is "BMW 2 Series" / "Land Rover Defender" — first word isn't always the make.
const MULTI_WORD_MAKES = ['Land Rover', 'Range Rover', 'Mercedes-Benz', 'Alfa Romeo'];
const extractMake = (baseName: string): string => {
  const matched = MULTI_WORD_MAKES.find(m => baseName.startsWith(m + ' '));
  return matched || baseName.split(' ')[0] || '';
};

const getHomepageGenerationStart = (car: any): number => {
  const generation =
    car?.generation ??
    car?.topCar?.generation ??
    car?.reliabilityBreakdown?.generation ??
    car?.topCar?.reliabilityBreakdown?.generation;
  const yearFromName = String(car?.name ?? '').match(/\b(19|20)\d{2}\b/)?.[0];
  return Number(generation?.startYear ?? yearFromName ?? 0);
};

const compareByHomepageMakeAndYear = (a: any, b: any): number => {
  const aBaseName = getHomepageBaseName(a);
  const bBaseName = getHomepageBaseName(b);
  const makeCmp = extractMake(aBaseName).localeCompare(extractMake(bBaseName));
  if (makeCmp !== 0) return makeCmp;

  const yearCmp = getHomepageGenerationStart(a) - getHomepageGenerationStart(b);
  if (yearCmp !== 0) return yearCmp;

  return aBaseName.localeCompare(bBaseName);
};

const HOMEPAGE_REPLACEMENT_TOP_CARS: FeaturedCarType[] = [
  {
    name: 'Lexus NX (Hybrid 2018-2021)',
    spec: '300h Hybrid • 92.7% MOT pass rate',
    priceTotal: getMarketPrice('Lexus NX') ?? '£22,745',
    tag: 'Recommended',
    tagColor: 'bg-gray-100 text-gray-700 font-bold',
    photos: 10
  },
  {
    name: 'Skoda Karoq (2018-2022)',
    spec: 'SE L 1.5 TSI • 90.5% MOT pass rate',
    priceTotal: getMarketPrice('Skoda Karoq') ?? '£16,070',
    tag: 'Recommended',
    tagColor: 'bg-gray-100 text-gray-700 font-bold',
    photos: 10
  },
];

// Carousel eligibility — strict "confident data, no gaps" bar. Must pass ALL:
//   1. ≥100k aggregate UK MOT tests (real fleet visibility)
//   2. Real scraped Parkers rating (not Gemini-synthesised)
//   3. ≥1 catalogued fault OR combined recall/NHTSA penalty ≤ −2
//   4. Gen ended within the last 10 years
// Mirrors backend filterCarsWithInsufficientData. Deliberately harsh — ends up
// with 4–5 cars, but every card is one we have confident data on.
const isEligibleForCarousel = (car: any): boolean => {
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
  // Catalogued evidence = hand-curated fault, OR combined recall/NHTSA ≤ -2,
  // OR Parkers scraped faults/cons (mirrors backend filter).
  const parkersPenalty = br.parkersPenalty ?? 0;
  const hasCatalogued = knownFaultRaw < 0 || evidence <= -2 || parkersPenalty < 0;

  const gen = car?.generation || br.generation;
  const currentYear = new Date().getFullYear();
  const effectiveEnd = gen?.endYear ?? currentYear;
  const recencyOk = currentYear - effectiveEnd <= 10;

  return hasFleet && hasRealParkers && hasCatalogued && recencyOk;
};

// Static data derived from monthly-recommendations.json at build time — zero network calls.
const staticTopCars: FeaturedCarType[] = (() => {
  const filtered = (monthlyRecommendations.topCars || []).filter(
    (car: any) =>
      !HOMEPAGE_EXCLUDED_CAR_BASE_NAMES.has(getHomepageBaseName(car)) &&
      isEligibleForCarousel(car) &&
      passesTopRecommendationIssueGate(car)
  );
  // Pick the top 12 by VSS score, then display by manufacturer and year.
  filtered.sort((a: any, b: any) => (b.score || 0) - (a.score || 0));

  // Cap at one car per make — keep the highest-scoring entry per brand. Without
  // this, BMW 2 Series + BMW 3 Series (and Hyundai IONIQ + Tucson, Toyota Yaris
  // + RAV4) end up adjacent in the rail, which reads as editorially lazy.
  const replacementMakes = HOMEPAGE_REPLACEMENT_TOP_CARS
    .map(car => extractMake(car.name.split('(')[0].trim()))
    .filter(Boolean);
  const reservedMakes = [...replacementMakes, ...HOMEPAGE_REPLACED_MAKES];
  const seenMakes = new Set<string>(reservedMakes);
  const dedupedByMake = filtered.filter((car: any) => {
    const make = extractMake(car.baseName || car.name || '');
    if (!make || seenMakes.has(make)) return false;
    seenMakes.add(make);
    return true;
  });

  const generatedLimit = Math.max(0, 12 - HOMEPAGE_REPLACEMENT_TOP_CARS.length);
  const top12 = dedupedByMake.slice(0, generatedLimit);
  const generatedCars = top12.map((car: any, idx: number) => convertTopCarToFeatured(car as TopCar, idx));
  const cars = [...HOMEPAGE_REPLACEMENT_TOP_CARS, ...generatedCars];
  cars.sort(compareByHomepageMakeAndYear);
  // Mark the highest-scoring car as recommended
  const topScorer = cars.reduce((best, c, i) =>
    ((c.topCar as any)?.score || 0) > ((best.car.topCar as any)?.score || 0) ? { car: c, i } : best,
    { car: cars[0], i: 0 }
  );
  if (topScorer?.car) cars[topScorer.i] = { ...topScorer.car, recommended: true };
  return cars.length > 0 ? cars : FALLBACK_FEATURED_CARS;
})();

const staticWorstCars: FeaturedCarType[] = (() => {
  // Sort worst cars by VSS score ascending (lowest score = worst = first)
  const sorted = [...(monthlyRecommendations.worstCars || [])].sort((a: any, b: any) => (a.score || 0) - (b.score || 0));
  const cars = sorted.slice(0, 10).map((car: any, idx: number) => convertWorstCarToFeatured(car as TopCar, idx));
  return cars.length > 0 ? cars : FALLBACK_WORST_CARS;
})();

type CarouselArrowState = { left: boolean; right: boolean };

const CAROUSEL_EDGE_THRESHOLD = 16;
const INITIAL_CAROUSEL_ARROWS: CarouselArrowState = { left: false, right: false };

function getCarouselArrowState(el: HTMLDivElement): CarouselArrowState {
  const maxScrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
  const scrollLeft = Math.max(0, el.scrollLeft);
  return {
    left: scrollLeft > CAROUSEL_EDGE_THRESHOLD,
    right: maxScrollLeft > CAROUSEL_EDGE_THRESHOLD && scrollLeft < maxScrollLeft - CAROUSEL_EDGE_THRESHOLD,
  };
}

function useCarouselArrowObserver(
  ref: React.RefObject<HTMLDivElement | null>,
  setArrows: React.Dispatch<React.SetStateAction<CarouselArrowState>>,
  deps: React.DependencyList
) {
  useEffect(() => {
    const el = ref.current;
    if (!el) {
      setArrows(INITIAL_CAROUSEL_ARROWS);
      return;
    }

    let frame = 0;
    const measure = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        setArrows(getCarouselArrowState(el));
      });
    };

    el.scrollLeft = 0;
    measure();

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(measure)
        : null;

    resizeObserver?.observe(el);
    window.addEventListener('resize', measure);

    return () => {
      window.cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, deps);
}

function formatEvidenceSource(citation: unknown): string | null {
  if (typeof citation === 'string') return citation;
  if (!citation || typeof citation !== 'object') return null;
  const record = citation as { name?: string; org?: string; source?: string };
  return record.name || record.org || record.source || null;
}

const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const [homeMake, setHomeMake] = useState('');
  const [homeModel, setHomeModel] = useState('');
  const [homeBudget, setHomeBudget] = useState('All budgets');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searchTab, setSearchTab] = useState<'model' | 'reg'>('model');
  const [regInput, setRegInput] = useState('');
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolledPastHero, setScrolledPastHero] = useState(false);
  const [feedbackModal, setFeedbackModal] = useState<'feedback' | 'contact' | null>(null);
  const [topCars] = useState<FeaturedCarType[]>(staticTopCars);
  const [worstCars] = useState<FeaturedCarType[]>(staticWorstCars);
  const homeSearchRef = useRef<HTMLDivElement>(null);

  // Carousel scroll refs + arrow visibility
  const topCarsScrollRef = useRef<HTMLDivElement>(null);
  const worstCarsScrollRef = useRef<HTMLDivElement>(null);
  const evCarsScrollRef = useRef<HTMLDivElement>(null);
  const [topCarsArrows, setTopCarsArrows] = useState<CarouselArrowState>(INITIAL_CAROUSEL_ARROWS);
  const [worstCarsArrows, setWorstCarsArrows] = useState<CarouselArrowState>(INITIAL_CAROUSEL_ARROWS);
  const [evCarsArrows, setEvCarsArrows] = useState<CarouselArrowState>(INITIAL_CAROUSEL_ARROWS);
  const depreciationScrollRef = useRef<HTMLDivElement>(null);
  const [depreciationArrows, setDepreciationArrows] = useState<CarouselArrowState>(INITIAL_CAROUSEL_ARROWS);

  const updateArrows = useCallback((el: HTMLDivElement, set: (s: CarouselArrowState) => void) => {
    set(getCarouselArrowState(el));
  }, []);

  const scrollCarousel = (ref: React.RefObject<HTMLDivElement | null>, dir: 'left' | 'right') => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir === 'right' ? 310 : -310, behavior: 'smooth' });
  };
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);

  const availableModels = homeMake
    ? POPULAR_CARS
        .filter(car => car.startsWith(homeMake))
        .map(car => car.replace(homeMake + ' ', ''))
    : [];

  // Dynamically filter budget options based on the selected car model.
  // Non-viable tiers (e.g. "Under £2,500" for Tesla Model Y) are hidden.
  const selectedCar = homeMake && homeModel ? `${homeMake} ${homeModel}` : '';
  const viableBudgetOptions = useMemo(
    () => getViableBudgetOptions(selectedCar),
    [selectedCar]
  );
  const depreciationEligibility = depreciationData.eligibility;
  const depreciationMaxMsrpLabel = depreciationEligibility?.maxMsrp
    ? `£${Math.round(depreciationEligibility.maxMsrp / 1000)}k`
    : '£50k';
  const depreciationMileageLabel =
    depreciationEligibility?.mileageFrom && depreciationEligibility?.mileageTo
      ? `${depreciationEligibility.mileageFrom.toLocaleString()}-${depreciationEligibility.mileageTo.toLocaleString()} miles`
      : 'typical mileage';
  const depreciationYearLabel =
    depreciationEligibility?.yearFrom && depreciationEligibility?.yearTo
      ? `${depreciationEligibility.yearFrom}-${depreciationEligibility.yearTo}`
      : 'recent';
  const depreciationCarCount = depreciationData.cars.length;

  const displayedTopCars = topCars;

  useCarouselArrowObserver(topCarsScrollRef, setTopCarsArrows, [displayedTopCars.length]);
  useCarouselArrowObserver(worstCarsScrollRef, setWorstCarsArrows, [worstCars.length]);
  useCarouselArrowObserver(evCarsScrollRef, setEvCarsArrows, []);
  useCarouselArrowObserver(depreciationScrollRef, setDepreciationArrows, [depreciationData.cars.length]);

  useEffect(() => {
    // Clear model when make changes or is cleared, but don't auto-select
    if (!homeMake || availableModels.length === 0) {
      setHomeModel('');
    } else if (homeModel && !availableModels.includes(homeModel)) {
      // If current model is not valid for the selected make, clear it
      setHomeModel('');
    }
  }, [homeMake, availableModels]);

  useEffect(() => {
    // If the selected budget tier is not viable for the newly selected car, reset to default.
    if (homeBudget !== 'All budgets' && !viableBudgetOptions.includes(homeBudget)) {
      setHomeBudget('All budgets');
    }
  }, [homeBudget, viableBudgetOptions]);

  useEffect(() => {
    const onScroll = () => setScrolledPastHero(window.scrollY > window.innerHeight * 0.6);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Lock body scroll when mobile sheet is open
  useEffect(() => {
    if (mobileSearchOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [mobileSearchOpen]);

  // (fetch useEffects removed — carousels now use static JSON imported at build time)

  // Preload the first 3 priority car images immediately so the CDN edge node is
  // warmed before the <img> tags try to fetch them. Prevents cold-start MISS
  // on mobile where the first request would otherwise need to go to origin.
  useEffect(() => {
    staticTopCars.slice(0, 3).forEach(car => {
      const url = getCarImageUrl(car.name) || getParkersImageUrl(car.name);
      if (url) {
        const img = new Image();
        img.src = url;
      }
    });
  }, []);

  const handleHomeSearch = () => {
    const budgetSelected = homeBudget && homeBudget !== 'All budgets' && homeBudget !== 'Any';
    if (budgetSelected && !homeMake && !homeModel) {
      capture('car_search', { search_type: 'budget_only', budget: homeBudget });
      const budgetSlug = formatBudgetForUrl(homeBudget);
      navigate(`/budget/${budgetSlug}`);
      return;
    }
    if (homeMake && homeModel) {
      capture('car_search', {
        search_type: 'make_model',
        make: homeMake,
        model: homeModel,
        budget: budgetSelected ? homeBudget : undefined,
      });
      const query = `${homeMake} ${homeModel}`.trim();
      const carSlug = slugify(query);
      const budgetParam = homeBudget && homeBudget !== 'Any' && homeBudget !== 'All budgets'
        ? `?budget=${encodeURIComponent(homeBudget)}`
        : '';
      navigate(`/cars/${carSlug}${budgetParam}`);
      return;
    }
    capture('car_search', { search_type: 'generic' });
    navigate('/top-cars');
  };

  const isValidPlate = (v: string) =>
    v.length >= 5 && (
      /^[A-Z]{2}\d{2}[A-Z]{3}$/.test(v) ||   // Modern 2001+: AB12CDE (7)
      /^[A-Z]\d{1,3}[A-Z]{3}$/.test(v) ||    // Prefix 1983-2001: A123BCD (5-7)
      /^[A-Z]{3}\d{1,3}[A-Z]$/.test(v) ||    // Suffix 1963-1983: ABC123D (5-7)
      /^[A-Z]{1,3}\d{1,4}$/.test(v) ||       // Dateless: ABC1234 (5+)
      /^\d{1,4}[A-Z]{1,3}$/.test(v)          // Dateless reversed: 1234ABC (5+)
    );

  const handleRegLookup = async () => {
    if (!isValidPlate(regInput)) return;
    (document.activeElement as HTMLElement | null)?.blur();
    setRegLoading(true);
    setRegError(null);
    try {
      const result = await lookupRegPlate(regInput);
      if (!result) {
        setRegError("We couldn't find this plate. Either the car hasn't had its first MOT yet, or check the reg is correct — otherwise try searching by model.");
        return;
      }
      if (!result.carSlug) {
        setRegError("Car identified but not yet in our database. Try searching by model instead.");
        return;
      }
      setMobileSearchOpen(false);
      const reg = regInput.replace(/\s/g, '').toUpperCase();
      navigate(`/cars/${result.carSlug}?reg=${encodeURIComponent(reg)}`, {
        state: { motData: result.motData, variantName: result.variantName, carSlug: result.carSlug },
      });
    } catch {
      setRegError('Something went wrong. Try again in a moment.');
    } finally {
      setRegLoading(false);
    }
  };

  const homeWebsiteSchema = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'AutoScout',
    url: 'https://autoscout.fyi',
    description: 'UK AI-powered used car buying guide backed by 33 million DVSA MOT tests',
  };

  return (
    <div className="min-h-screen bg-white font-sans text-gray-800">
      <SEOMeta
        title="AutoScout | UK's AI-Powered Used Car Buying Guide"
        description="Get expert AI analysis on any used car. Backed by 33 million DVSA MOT tests — find the best price to pay, most reliable models, and what to check before you buy."
        canonical="https://autoscout.fyi/"
        schema={homeWebsiteSchema}
      />
      {/* MAIN HEADER — desktop only */}
      <div className="hidden md:block bg-white/95 backdrop-blur-sm py-4 lg:py-5 border-b border-gray-100 sticky top-0 z-50 transition-all">
        <div className="max-w-[1280px] mx-auto px-4 lg:px-6 flex justify-between items-center">
          <div className="flex items-center justify-between w-full">
            {/* Logo */}
            <BrandLogo size="lg" onClick={() => navigate('/')} />
            {/* Nav links */}
            <nav className="flex items-center gap-6">
              <a href="/cars" className="text-sm font-normal text-gray-500 hover:text-[#1c3c95] transition-colors">All Cars</a>
              <a href="/budget-recommendations" className="text-sm font-normal text-gray-500 hover:text-[#1c3c95] transition-colors">Budgets</a>
              <a href="#top-used-cars" className="text-sm font-normal text-gray-500 hover:text-[#1c3c95] transition-colors">Top Used Cars</a>
              <a href="#cars-to-avoid" className="text-sm font-normal text-gray-500 hover:text-[#1c3c95] transition-colors">Poor Performers</a>
              <a href="#top-electric" className="text-sm font-normal text-gray-500 hover:text-[#1c3c95] transition-colors">Top Electric</a>
              <a href="#buying-guides" className="text-sm font-normal text-gray-500 hover:text-[#1c3c95] transition-colors">Buying Guides</a>
              <a href="#faq" className="text-sm font-normal text-gray-500 hover:text-[#1c3c95] transition-colors">FAQ</a>
            </nav>
          </div>
        </div>
      </div>

      {/* Sticky mobile header — slides in after hero scrolls away */}
      <div className={`md:hidden fixed top-0 inset-x-0 z-50 bg-white/95 backdrop-blur-sm border-b border-gray-100 transition-transform duration-200 ${scrolledPastHero ? 'translate-y-0' : '-translate-y-full'}`}>
        <div className="flex items-center justify-between px-4 py-3">
          <BrandLogo size="sm" onClick={() => navigate('/')} />
          <button onClick={() => setMobileMenuOpen(v => !v)} className="p-1 text-gray-900" aria-label="Menu">
            {mobileMenuOpen ? <X size={22} /> : (
              <div className="flex flex-col gap-[5px]">
                <span className="block w-6 h-[2px] bg-gray-800 rounded" />
                <span className="block w-6 h-[2px] bg-gray-800 rounded" />
                <span className="block w-6 h-[2px] bg-gray-800 rounded" />
              </div>
            )}
          </button>
        </div>
      </div>

      {/* Mobile menu drawer — fixed, shared by hero and sticky nav */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-40 bg-white/80 backdrop-blur-md pt-16">
          <div className="px-6 pt-4 flex flex-col gap-4">
            {[
              { label: 'All Cars', href: '/cars' },
              { label: 'Budgets', href: '/budget-recommendations' },
              { label: 'Top Used Cars', href: '/#top-used-cars' },
              { label: 'Poor Performers', href: '/#cars-to-avoid' },
              { label: 'Top Electric', href: '/#top-electric' },
              { label: 'Buying Guides', href: '/#buying-guides' },
              { label: 'FAQ', href: '/#faq' },
            ].map(({ label, href }) => (
              <a
                key={href}
                href={href}
                onClick={() => setMobileMenuOpen(false)}
                className="text-gray-900 text-lg font-normal border-b border-gray-100 pb-4"
              >
                {label}
              </a>
            ))}
          </div>
        </div>
      )}

      {/* MOBILE HERO — Lightship-style card */}
      <div className="md:hidden bg-white px-3 pt-3 flex flex-col" style={{ height: '100svh', paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}>
        {/* Rounded card fills full height — navbar overlaid on top */}
        <div className="relative flex-1 rounded-[18px] overflow-hidden">
          {/* picture must be absolute-inset so h-full works on all mobile browsers */}
          <picture className="absolute inset-0 w-full h-full">
            <source srcSet="/hero-header.avif" type="image/avif" />
            <source srcSet="/hero-header.webp" type="image/webp" />
            <img
              src="/hero-header.jpg"
              alt="Car on scenic road"
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className="w-full h-full object-cover object-center"
            />
          </picture>
          {/* Gradient — dark at top for nav, dark at bottom for text */}
          <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/70" />

          {/* Navbar overlaid at top of card */}
          <div className="absolute top-0 left-0 right-0 z-50 flex items-center justify-between px-4 pt-5">
            {!mobileMenuOpen && (
              <BrandLogo size="lg" tone="inverse" onClick={() => navigate('/')} />
            )}
            {mobileMenuOpen && <div />}
            <button
              onClick={() => setMobileMenuOpen(v => !v)}
              className={`p-1 ${mobileMenuOpen ? 'text-gray-900 z-50 relative' : 'text-white'}`}
              aria-label="Menu"
            >
              {mobileMenuOpen ? <X size={24} /> : (
                <div className="flex flex-col gap-[5px]">
                  <span className="block w-6 h-[2px] bg-white rounded" />
                  <span className="block w-6 h-[2px] bg-white rounded" />
                  <span className="block w-6 h-[2px] bg-white rounded" />
                </div>
              )}
            </button>
          </div>

          {/* Title and search button at bottom of card */}
          <div className="absolute bottom-7 left-6 right-6 z-10">
            <h1 className="text-[34px] font-bold text-white leading-tight mb-4">
              Right model. Right year. Right price.
            </h1>
            <button
              onClick={() => setMobileSearchOpen(true)}
              className="w-full bg-white/90 text-[#1c3c95] rounded-full py-3 text-base font-bold"
            >
              Search Cars
            </button>
          </div>
        </div>
      </div>

      {/* HERO SECTION — desktop only */}
      <div className="hidden md:block relative md:mb-24 max-w-[1280px] mx-auto px-4 lg:px-6 pt-6">
        <div className="w-full h-[480px] md:h-[320px] bg-gray-900 relative overflow-hidden rounded-[24px] shadow-2xl">
          <picture className="absolute inset-0 w-full h-full">
            <source srcSet="/hero-header.avif" type="image/avif" />
            <source srcSet="/hero-header.webp" type="image/webp" />
            <img
              src="/hero-header.jpg"
              alt="Car on scenic road"
              loading="eager"
              fetchPriority="high"
              decoding="async"
              width="1280"
              height="320"
              className="w-full h-full object-cover object-center opacity-95"
            />
          </picture>
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-black/30"></div>

          {/* Hero Text Content — desktop only */}
          <div className="absolute inset-0 hidden md:flex flex-col justify-center items-center text-center text-white z-10 px-4 pt-8 pb-16">
            <h1 className="text-4xl md:text-5xl font-bold mb-4 drop-shadow-xl tracking-tight max-w-4xl leading-[1.2]">
              Right model. Right year. Right price.
            </h1>
          </div>

        </div>

        {/* Desktop search card */}
        <div id="home-search-form" className="absolute -bottom-20 md:-bottom-10 left-0 right-0 px-4 z-20 hidden md:block" ref={homeSearchRef}>
          <div className="max-w-[1000px] mx-auto flex flex-col gap-2">
            <div className="bg-white rounded-[8px] shadow-md p-2 flex flex-col md:flex-row items-center gap-2 border border-gray-100/50 backdrop-blur-sm">
              {/* Make, Model, and Budget - Combined on mobile, separate on desktop */}
              <div className="flex flex-row md:contents gap-2 w-full md:w-auto">
                {/* Make Selector */}
                <div className="flex-1 md:flex-1 relative group cursor-pointer px-4 py-1.5 hover:bg-gray-50 rounded-lg transition-colors">
                  <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-0.5">Make</label>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-bold text-[15px] ${homeMake ? 'text-gray-900' : 'text-gray-400'}`}>
                      {homeMake || 'Select make'}
                    </span>
                    <ChevronDown size={14} className="text-[#1c3c95]" />
                  </div>
                  <select
                    className="absolute inset-0 opacity-0 cursor-pointer"
                    value={homeMake}
                    onChange={(e) => setHomeMake(e.target.value)}
                  >
                    <option value="">Select make</option>
                    {MAKES.map(make => <option key={make} value={make}>{make}</option>)}
                  </select>
                </div>

                <div className="hidden md:block w-px h-8 bg-gray-100"></div>

                {/* Model Selector */}
                <div className="flex-1 md:flex-1 relative group cursor-pointer px-4 py-1.5 hover:bg-gray-50 rounded-lg transition-colors">
                  {!homeMake && (
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-3 py-1.5 bg-gray-800 text-white text-xs rounded-lg whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50">
                      Select a make first
                      <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-800" />
                    </div>
                  )}
                  <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-0.5">Model</label>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-bold text-[15px] whitespace-nowrap overflow-hidden text-ellipsis ${homeModel ? 'text-gray-900' : 'text-gray-400'}`}>
                      {homeModel || 'Select model'}
                    </span>
                    <ChevronDown size={14} className="text-[#1c3c95]" />
                  </div>
                  <select
                    className="absolute inset-0 opacity-0 cursor-pointer"
                    value={homeModel}
                    onChange={(e) => {
                      const model = e.target.value;
                      setHomeModel(model);
                      // Option 3: prefetch the report in the background as soon as
                      // make+model are both chosen — by the time user clicks
                      // "Get the verdict" the result is already in cache.
                      if (homeMake && model) {
                        setTimeout(() => {
                          fetchCarReportCombined(`${homeMake} ${model}`).catch(() => {});
                        }, 0);
                      }
                    }}
                    disabled={!homeMake}
                  >
                    <option value="">Select model</option>
                    {availableModels.map(model => <option key={model} value={model}>{model}</option>)}
                  </select>
                </div>

                <div className="hidden md:block w-px h-8 bg-gray-100"></div>

                {/* Budget Selector */}
                <div className="flex-1 md:flex-1 relative group cursor-pointer px-4 py-1.5 hover:bg-gray-50 rounded-lg transition-colors">
                  <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-0.5">Budget</label>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-gray-900 text-[15px]">{homeBudget}</span>
                    <ChevronDown size={14} className="text-[#1c3c95]" />
                  </div>
                  <select
                    className="absolute inset-0 opacity-0 cursor-pointer"
                    value={homeBudget}
                    onChange={(e) => {
                      setHomeBudget(e.target.value);
                      if (e.target.value !== 'All budgets') {
                        capture('budget_selected', { budget: e.target.value, context: 'homepage_search' });
                      }
                    }}
                  >
                    {viableBudgetOptions.map(option => <option key={option} value={option}>{option}</option>)}
                  </select>
                </div>
              </div>

              <div className="hidden md:block w-px h-8 bg-gray-100"></div>

              {/* Search Button — disabled when make is selected but model is not */}
              <button
                onClick={handleHomeSearch}
                disabled={!!(homeMake && !homeModel)}
                className={`rounded-lg px-6 py-2.5 font-normal flex items-center gap-2 transition-colors shrink-0 w-full md:w-auto justify-center mt-3 mb-3 md:mt-0 md:mb-0 ${homeMake && !homeModel ? 'bg-gray-200 text-gray-400 cursor-not-allowed' : 'bg-[#1c3c95] text-white hover:bg-[#162f76]'}`}
              >
                <Search size={18} />
                <span className="whitespace-nowrap text-[15px] font-normal">Get the verdict</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Bottom Sheet */}
      {mobileSearchOpen && (
        <div className="fixed inset-0 z-50 flex items-end md:hidden">
          {/* Backdrop — tap to close */}
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => { setMobileSearchOpen(false); setRegInput(''); setRegError(null); }}
          />
          {/* Sheet — fixed height, scrollable content, pinned button */}
          <div
            className="relative w-full bg-white rounded-t-2xl shadow-2xl animate-slideIn flex flex-col"
            style={{ height: '92svh' }}
          >
            {/* Scrollable content */}
            <div className="flex-1 overflow-y-auto overscroll-contain min-h-0 px-6 pt-5 pb-2 flex flex-col gap-5">
              {/* Close button */}
              <div className="flex items-center justify-end -mt-1">
                <button
                  onClick={() => { setMobileSearchOpen(false); setRegInput(''); setRegError(null); }}
                  className="text-gray-400 hover:text-gray-600 p-1"
                  aria-label="Close"
                >
                  <X size={20} />
                </button>
              </div>
              <div>
                <h2 className="text-[26px] font-bold text-gray-900 leading-tight mb-2">Search any car</h2>
                <p className="text-[15px] text-gray-500 leading-relaxed">
                  See reliability scores, common faults, and what a fair price looks like.
                </p>
              </div>

              {/* Pill tab switcher */}
              <div className="flex">
                <div className="flex gap-1.5 bg-gray-100 rounded-full p-1 w-fit">
                  <button
                    onClick={() => { setSearchTab('model'); setRegError(null); }}
                    className={`rounded-full py-2 px-5 text-[13px] transition-all ${searchTab === 'model' ? 'bg-white text-[#1836b2] font-bold shadow-sm' : 'text-gray-500 font-medium'}`}
                  >
                    Model
                  </button>
                  <button
                    onClick={() => { setSearchTab('reg'); setRegError(null); }}
                    className={`rounded-full py-2 px-5 text-[13px] transition-all ${searchTab === 'reg' ? 'bg-white text-[#1836b2] font-bold shadow-sm' : 'text-gray-500 font-medium'}`}
                  >
                    Reg Plate
                  </button>
                </div>
              </div>

              {searchTab === 'model' && (
                <>
                  {/* Make */}
                  <div className="relative">
                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Make</label>
                    <div className="flex items-center justify-between border border-gray-200 rounded-xl px-4 py-3 bg-gray-50">
                      <span className={`font-semibold text-[15px] ${homeMake ? 'text-gray-900' : 'text-gray-400'}`}>
                        {homeMake || 'Select make'}
                      </span>
                      <ChevronDown size={16} className="text-[#1c3c95]" />
                    </div>
                    <select
                      className="absolute inset-0 opacity-0 w-full cursor-pointer"
                      value={homeMake}
                      onChange={(e) => setHomeMake(e.target.value)}
                    >
                      <option value="">Select make</option>
                      {MAKES.map(make => <option key={make} value={make}>{make}</option>)}
                    </select>
                  </div>

                  {/* Model */}
                  <div className="relative group">
                    {!homeMake && (
                      <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-3 py-1.5 bg-gray-800 text-white text-xs rounded-lg whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50">
                        Select a make first
                        <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-800" />
                      </div>
                    )}
                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Model</label>
                    <div className="flex items-center justify-between border border-gray-200 rounded-xl px-4 py-3 bg-gray-50">
                      <span className={`font-semibold text-[15px] ${homeModel ? 'text-gray-900' : 'text-gray-400'}`}>
                        {homeModel || 'Select model'}
                      </span>
                      <ChevronDown size={16} className="text-[#1c3c95]" />
                    </div>
                    <select
                      className="absolute inset-0 opacity-0 w-full cursor-pointer"
                      value={homeModel}
                      onChange={(e) => {
                        const model = e.target.value;
                        setHomeModel(model);
                        if (homeMake && model) {
                          setTimeout(() => {
                            fetchCarReportCombined(`${homeMake} ${model}`).catch(() => {});
                          }, 0);
                        }
                      }}
                      disabled={!homeMake}
                    >
                      <option value="">Select model</option>
                      {availableModels.map(model => <option key={model} value={model}>{model}</option>)}
                    </select>
                  </div>

                  {/* Budget */}
                  <div className="relative">
                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1">Budget</label>
                    <div className="flex items-center justify-between border border-gray-200 rounded-xl px-4 py-3 bg-gray-50">
                      <span className="font-semibold text-[15px] text-gray-900">{homeBudget}</span>
                      <ChevronDown size={16} className="text-[#1c3c95]" />
                    </div>
                    <select
                      className="absolute inset-0 opacity-0 w-full cursor-pointer"
                      value={homeBudget}
                      onChange={(e) => {
                        setHomeBudget(e.target.value);
                        if (e.target.value !== 'All budgets') {
                          capture('budget_selected', { budget: e.target.value, context: 'homepage_search' });
                        }
                      }}
                    >
                      {viableBudgetOptions.map(option => <option key={option} value={option}>{option}</option>)}
                    </select>
                  </div>
                </>
              )}

              {searchTab === 'reg' && (
                <>
                  {/* Reg plate input */}
                  <div>
                    <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block mb-1.5">
                      Reg plate
                    </label>
                    <input
                      type="text"
                      value={regInput}
                      onChange={(e) => {
                        const cleaned = e.target.value.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 7);
                        setRegInput(cleaned);
                        setRegError(null);
                      }}
                      onKeyDown={(e) => e.key === 'Enter' && handleRegLookup()}
                      placeholder="AB12CDE"
                      maxLength={7}
                      className={`w-full rounded-xl px-4 py-3.5 text-center text-[22px] font-extrabold tracking-[0.3em] text-[#1c2b6b] font-mono uppercase placeholder:text-gray-300 placeholder:font-normal placeholder:tracking-normal placeholder:text-base focus:outline-none transition-all ${
                        regError
                          ? 'bg-red-50 ring-2 ring-red-400'
                          : regInput.length > 0 && isValidPlate(regInput)
                            ? 'bg-gray-100 ring-2 ring-[#1836b2]/40'
                            : 'bg-gray-100 focus:ring-2 focus:ring-[#1836b2]/30'
                      }`}
                      autoCapitalize="characters"
                      autoCorrect="off"
                      spellCheck={false}
                    />
                    {regInput.length > 0 && !regError && (
                      <p className={`text-[11px] text-right mt-1 font-medium ${isValidPlate(regInput) ? 'text-[#1836b2]' : 'text-gray-400'}`}>
                        {regInput.length}/7{isValidPlate(regInput) ? ' ✓' : ' — keep going'}
                      </p>
                    )}
                  </div>

                  {/* Helper / error text */}
                  {regError ? (
                    <div className="flex items-start gap-2 text-red-600">
                      <AlertCircle size={16} className="mt-0.5 shrink-0" />
                      <p className="text-[14px] leading-relaxed font-medium">{regError}</p>
                    </div>
                  ) : (
                    <p className="text-[13px] text-gray-400 text-center leading-relaxed">
                      The car needs a completed MOT to show up here. That's every car over 3 years old.
                    </p>
                  )}
                </>
              )}
            </div>

            {/* Pinned action button — always visible at bottom */}
            <div className="shrink-0 px-6 pt-3 border-t border-gray-100" style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}>
              {searchTab === 'model' && (
                <button
                  onClick={() => { setMobileSearchOpen(false); handleHomeSearch(); }}
                  disabled={!!(homeMake && !homeModel)}
                  className={`rounded-xl px-6 py-3.5 font-semibold flex items-center gap-2 justify-center text-[15px] w-full ${homeMake && !homeModel ? 'bg-gray-200 text-gray-400 cursor-not-allowed' : 'bg-[#1c3c95] text-white'}`}
                >
                  <Search size={18} />
                  Get the verdict
                </button>
              )}
              {searchTab === 'reg' && (
                <button
                  onClick={handleRegLookup}
                  disabled={regLoading || !isValidPlate(regInput)}
                  className={`rounded-xl px-6 py-3.5 font-semibold flex items-center gap-2 justify-center text-[15px] w-full ${regLoading || !isValidPlate(regInput) ? 'bg-gray-200 text-gray-400 cursor-not-allowed' : 'bg-[#1c3c95] text-white'}`}
                >
                  {regLoading ? (
                    <>
                      <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                      </svg>
                      Looking up…
                    </>
                  ) : (
                    'Look up reg plate'
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Featured Content - Carousel */}
      <div id="top-used-cars" className="max-w-[1280px] mx-auto px-6 py-4 mt-8 md:mt-0 overflow-hidden">
        <div className="text-center mb-8">
          <h2 className="text-3xl font-bold text-gray-900 mb-2">
            Best used cars to buy
          </h2>
          <p className="text-gray-500 text-sm max-w-lg mx-auto">
            Ranked by MOT pass rates, reliability, and running costs.
          </p>
        </div>

        <div className="relative">
            {/* Left arrow */}
            {topCarsArrows.left && (
              <button
                onClick={() => scrollCarousel(topCarsScrollRef, 'left')}
                className="hidden md:flex absolute left-0 top-1/2 -translate-y-6 z-10 w-10 h-10 bg-white rounded-full shadow-md items-center justify-center hover:shadow-lg transition-shadow border border-gray-100"
                aria-label="Scroll best used cars left"
              >
                <ChevronLeft size={20} className="text-gray-700" />
              </button>
            )}
            <div
              ref={topCarsScrollRef}
              className="flex overflow-x-auto gap-4 pb-6 -mx-6 px-6 scroll-px-6 snap-x snap-mandatory scrollbar-hide"
              onScroll={e => updateArrows(e.currentTarget, setTopCarsArrows)}
            >
              {displayedTopCars.map((car, idx) => (
                <FeaturedCarCard key={idx} car={car} priority={idx < 3} index={idx} />
              ))}
              {/* "See all" card */}
              <a
                href="/top-cars"
                className="min-w-[250px] md:min-w-[280px] snap-center self-stretch rounded-[8px] border border-dashed border-gray-200 hover:border-[#1c3c95] hover:shadow-md transition-all cursor-pointer flex flex-col items-center justify-center gap-3 bg-white p-6"
              >
                <div className="w-10 h-10 rounded-full bg-[#1c3c95]/10 flex items-center justify-center">
                  <ArrowRight size={18} className="text-[#1c3c95]" />
                </div>
                <p className="text-sm font-medium text-[#1c3c95] text-center">See all →</p>
              </a>
            </div>
            {/* Right arrow */}
            {topCarsArrows.right && (
              <button
                onClick={() => scrollCarousel(topCarsScrollRef, 'right')}
                className="hidden md:flex absolute right-0 top-1/2 -translate-y-6 z-10 w-10 h-10 bg-white rounded-full shadow-md items-center justify-center hover:shadow-lg transition-shadow border border-gray-100"
                aria-label="Scroll best used cars right"
              >
                <ChevronRight size={20} className="text-gray-700" />
              </button>
            )}
          </div>
      </div>

      {/* Award Org Banner */}
      <div className="border-y border-gray-100 bg-white py-5">
        {/* Mobile: label above, logos below */}
        <div className="md:hidden flex flex-col items-center gap-3 px-6">
          <span className="text-[10px] text-gray-400 font-medium uppercase tracking-widest">Recommended by</span>
          <div className="flex items-center justify-center gap-8">
            {[
              { src: '/logos/whatcar.svg', name: 'What Car?' },
              { src: '/logos/topgear.svg', name: 'Top Gear' },
              { src: '/logos/carbuyer.svg', name: 'Carbuyer' },
            ].map(({ src, name }) => (
              <div key={name} className="w-16 h-5 flex items-center justify-center">
                <img src={src} alt={name} className="max-w-full max-h-full object-contain" />
              </div>
            ))}
          </div>
        </div>
        {/* Desktop: single row, centred */}
        <div className="hidden md:flex max-w-[1280px] mx-auto px-6 items-center justify-center gap-6">
          <span className="text-xs text-gray-900 font-medium uppercase tracking-widest shrink-0">Recommended by</span>
          <div className="flex items-center gap-12">
            {[
              { src: '/logos/whatcar.svg', name: 'What Car?' },
              { src: '/logos/topgear.svg', name: 'Top Gear' },
              { src: '/logos/carbuyer.svg', name: 'Carbuyer' },
              { src: '/logos/parkers.png', name: 'Parkers' },
            ].map(({ src, name }) => (
              <div key={name} className="w-20 h-5 flex items-center justify-center transition-opacity duration-200 hover:opacity-80">
                <img src={src} alt={name} className="max-w-full max-h-full object-contain" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Least Recommended Cars Section */}
      <div id="cars-to-avoid" className="bg-gray-50 py-12 mt-8">
        <div className="max-w-[1280px] mx-auto px-6 py-6 overflow-hidden">
          <div className="text-center mb-8">
            <h2 className="text-3xl font-bold text-gray-900 mb-2">
              Poor performers
            </h2>
            <p className="text-gray-500 text-sm max-w-lg mx-auto">
              Models with a track record of low MOT pass rates, high running costs, or reliability issues.
            </p>
          </div>

          <div className="relative">
              {/* Left arrow */}
              {worstCarsArrows.left && (
                <button
                  onClick={() => scrollCarousel(worstCarsScrollRef, 'left')}
                  className="hidden md:flex absolute left-0 top-1/2 -translate-y-6 z-10 w-10 h-10 bg-white rounded-full shadow-md items-center justify-center hover:shadow-lg transition-shadow border border-gray-100"
                  aria-label="Scroll poor performers left"
                >
                  <ChevronLeft size={20} className="text-gray-700" />
                </button>
              )}
              <div
                ref={worstCarsScrollRef}
                className="flex items-stretch overflow-x-auto gap-4 pb-6 -mx-6 px-6 scroll-px-6 snap-x snap-mandatory scrollbar-hide"
                onScroll={e => updateArrows(e.currentTarget, setWorstCarsArrows)}
              >
                {[...worstCars, ...WORST_EV_CARS].sort((a, b) => a.name.localeCompare(b.name)).map((car, idx) => (
                  <WorstCarCard key={idx} car={car} />
                ))}
                {/* "See all" card */}
                <a
                  href="/worst-cars"
                  className="min-w-[250px] md:min-w-[280px] snap-center self-stretch rounded-[8px] border border-dashed border-gray-200 hover:border-[#1c3c95] hover:shadow-md transition-all cursor-pointer flex flex-col items-center justify-center gap-3 bg-white p-6"
                >
                  <div className="w-10 h-10 rounded-full bg-[#1c3c95]/10 flex items-center justify-center">
                    <ArrowRight size={18} className="text-[#1c3c95]" />
                  </div>
                  <p className="text-sm font-medium text-[#1c3c95] text-center">See all →</p>
                </a>
              </div>
              {/* Right arrow */}
              {worstCarsArrows.right && (
                <button
                  onClick={() => scrollCarousel(worstCarsScrollRef, 'right')}
                  className="hidden md:flex absolute right-0 top-1/2 -translate-y-6 z-10 w-10 h-10 bg-white rounded-full shadow-md items-center justify-center hover:shadow-lg transition-shadow border border-gray-100"
                  aria-label="Scroll poor performers right"
                >
                  <ChevronRight size={20} className="text-gray-700" />
                </button>
              )}
            </div>
        </div>
      </div>

      {/* Top Electric Cars Section */}
      <div id="top-electric" className="bg-white py-12 mt-8">
        <div className="max-w-[1280px] mx-auto px-6 overflow-hidden">
          <div className="text-center mb-8">
            <h2 className="text-3xl font-bold text-gray-900 mb-2">Top electric cars to buy</h2>
            <p className="text-gray-500 text-sm max-w-lg mx-auto">
              Liquid-cooled batteries only. They hold their range for longer.
            </p>
          </div>

          <div className="relative">
            {evCarsArrows.left && (
              <button
                onClick={() => scrollCarousel(evCarsScrollRef, 'left')}
                className="hidden md:flex absolute left-0 top-1/2 -translate-y-6 z-10 w-10 h-10 bg-white rounded-full shadow-md items-center justify-center hover:shadow-lg transition-shadow border border-gray-100"
                aria-label="Scroll electric cars left"
              >
                <ChevronLeft size={20} className="text-gray-700" />
              </button>
            )}
            <div
              ref={evCarsScrollRef}
              className="flex items-start overflow-x-auto gap-4 pb-6 -mx-6 px-6 scroll-px-6 snap-x snap-mandatory scrollbar-hide"
              onScroll={e => updateArrows(e.currentTarget, setEvCarsArrows)}
            >
              {FEATURED_EV_CARS.map((car, idx) => (
                <FeaturedCarCard key={idx} car={car} index={idx} />
              ))}
              {/* "See all" card */}
              <a
                href="/top-electric"
                className="min-w-[250px] md:min-w-[280px] snap-center self-stretch rounded-[8px] border border-dashed border-gray-200 hover:border-[#1c3c95] hover:shadow-md transition-all cursor-pointer flex flex-col items-center justify-center gap-3 bg-white p-6"
              >
                <div className="w-10 h-10 rounded-full bg-[#1c3c95]/10 flex items-center justify-center">
                  <ArrowRight size={18} className="text-[#1c3c95]" />
                </div>
                <p className="text-sm font-medium text-[#1c3c95] text-center">See all →</p>
              </a>
            </div>
            {evCarsArrows.right && (
              <button
                onClick={() => scrollCarousel(evCarsScrollRef, 'right')}
                className="hidden md:flex absolute right-0 top-1/2 -translate-y-6 z-10 w-10 h-10 bg-white rounded-full shadow-md items-center justify-center hover:shadow-lg transition-shadow border border-gray-100"
                aria-label="Scroll electric cars right"
              >
                <ChevronRight size={20} className="text-gray-700" />
              </button>
            )}
          </div>

        </div>
      </div>

      {/* Cars That Hold Their Value — Depreciation Carousel */}
      <div id="best-value" className="bg-gray-50 py-12 mt-8 overflow-x-hidden">
        <div className="max-w-[1280px] mx-auto px-6">
          <div className="text-center mb-8">
            <h2 className="text-3xl font-bold text-gray-900 mb-2">Used cars that keep their value</h2>
            <p className="text-gray-500 text-sm max-w-lg mx-auto">
              Prices for popular {depreciationYearLabel} UK petrol and diesel cars under {depreciationMaxMsrpLabel} new, now with {depreciationMileageLabel}.
            </p>
          </div>

          <div className="relative">
            {depreciationArrows.left && (
              <button
                onClick={() => scrollCarousel(depreciationScrollRef, 'left')}
                className="hidden md:flex absolute left-0 top-1/2 -translate-y-6 z-10 w-10 h-10 bg-white rounded-full shadow-md items-center justify-center hover:shadow-lg transition-shadow border border-gray-100"
                aria-label="Scroll value retention left"
              >
                <ChevronLeft size={20} className="text-gray-700" />
              </button>
            )}
            <div
              ref={depreciationScrollRef}
              className="flex items-stretch overflow-x-auto gap-4 pb-6 -mx-6 px-6 scroll-px-6 snap-x snap-mandatory scrollbar-hide"
              onScroll={e => updateArrows(e.currentTarget, setDepreciationArrows)}
            >
              {depreciationData.cars.slice(0, 8).map((car, idx) => {
                const citations = ((car as unknown as { externalCitations?: unknown[] }).externalCitations ?? [])
                  .map(formatEvidenceSource)
                  .filter(Boolean)
                  .join(', ');
                return (
                  <a
                    key={idx}
                    href={`/cars/${car.slug}`}
                    className="snap-start shrink-0 w-[260px] rounded-[8px] border border-gray-100 hover:shadow-lg transition-all cursor-pointer group flex flex-col bg-white"
                  >
                    <div className="aspect-[16/10] overflow-hidden rounded-t-[8px] relative">
                      <CarImage
                        carName={car.name}
                        alt={car.name}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                        staticImage
                      />
                    </div>
                    <div className="p-4 flex flex-col gap-1">
                      <p className="font-bold text-gray-900 text-sm leading-tight">{car.name}</p>
                      <p className="text-[11px] font-medium uppercase tracking-wide text-gray-400 mt-1">
                        Estimated retained value
                      </p>
                      <p className="text-xl font-semibold text-[#1c3c95] leading-tight">{car.retainedPct}%</p>
                      <p className="text-[10px] leading-snug text-gray-400 line-clamp-2 min-h-[1.75rem]">
                        £{car.msrp.toLocaleString()} new → £{car.atMedian.toLocaleString()} asking median
                      </p>
                      {citations ? (
                        <p className="text-[10px] leading-snug text-gray-400">
                          Also cited by {citations}
                        </p>
                      ) : null}
                    </div>
                  </a>
                );
              })}
              {/* "See all" card */}
              <a
                href="/best-value-cars"
                className="snap-start shrink-0 w-[200px] rounded-[8px] border border-dashed border-gray-200 hover:border-[#1c3c95] hover:shadow-md transition-all cursor-pointer flex flex-col items-center justify-center gap-3 bg-white p-6"
              >
                <div className="w-10 h-10 rounded-full bg-[#1c3c95]/10 flex items-center justify-center">
                  <ArrowRight size={18} className="text-[#1c3c95]" />
                </div>
                <p className="text-sm font-medium text-[#1c3c95] text-center">See all {depreciationCarCount} →</p>
              </a>
            </div>
            {depreciationArrows.right && (
              <button
                onClick={() => scrollCarousel(depreciationScrollRef, 'right')}
                className="hidden md:flex absolute right-0 top-1/2 -translate-y-6 z-10 w-10 h-10 bg-white rounded-full shadow-md items-center justify-center hover:shadow-lg transition-shadow border border-gray-100"
                aria-label="Scroll value retention right"
              >
                <ChevronRight size={20} className="text-gray-700" />
              </button>
            )}
          </div>

          <div className="mt-4 md:hidden flex justify-center">
            <a
              href="/best-value-cars"
              className="text-sm text-[#1c3c95] font-medium"
            >
              See all {depreciationCarCount} →
            </a>
          </div>

          <p className="text-[11px] text-gray-400 text-center mt-2">
            Asking prices, not sold prices. Audited new-price baselines; external value-retention citation required.
          </p>
        </div>
      </div>

      {/* AI Promo Section */}
      <div className="bg-[#1c3c95] text-white py-12 mt-8">
        <div className="max-w-[1280px] mx-auto px-6 grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
          <div className="space-y-4">
            <h2 className="text-3xl lg:text-4xl font-bold leading-tight">
              Stop guessing. Start knowing.
            </h2>
            <p className="text-blue-100 text-lg leading-relaxed max-w-xl">
              We pull together MOT records, reliability data, and real UK market prices to give you a clear picture of any used car. No guesswork. No jargon.
            </p>
            <button
              onClick={() => {
                if (homeSearchRef.current) {
                  homeSearchRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
              }}
              className="bg-white text-[#1c3c95] px-6 py-3 rounded-lg font-bold hover:bg-blue-50 transition-colors inline-flex items-center gap-2"
            >
              Search a car <ArrowRight size={18} />
            </button>
          </div>
          <div className="relative hidden lg:block rounded-xl overflow-hidden shadow-2xl" style={{ height: '320px' }}>
            <img
              src="/hero-image.jpg"
              alt="Family finding their perfect used car"
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </div>

      {/* Car Buying Tips Section */}
      <div id="buying-guides" className="bg-white py-16 mt-0">
        <div className="max-w-[1280px] mx-auto px-6">
          <div className="flex justify-between items-center mb-8">
            <div>
              <h2 className="text-3xl font-bold text-gray-900 mb-2">How to buy smarter</h2>
              <p className="text-gray-500 text-sm">
                The things that actually matter when buying a used car.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {/* Tip 1: Check the paperwork */}
            <a
              href="/guides/check-paperwork"
              className="bg-white rounded-xl overflow-hidden shadow-sm hover:shadow-lg transition-all cursor-pointer group"
            >
              <div className="aspect-[16/9] overflow-hidden">
                <img
                  src="/images/buying-guides/rivian-r1s-beach.webp"
                  alt="Family at the open boot of a Rivian R1S on a beach"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  loading="lazy"
                />
              </div>
              <div className="p-6">
                <h3 className="font-bold text-gray-900 text-lg mb-3 group-hover:text-[#1c3c95] transition-colors">
                  Check the paperwork
                </h3>
                <p className="text-gray-700 text-sm leading-relaxed mb-4">
                  The V5C logbook should match the car's VIN. Check free MOT history on GOV.UK — it shows mileage over time, which can reveal clocking. A £20 HPI check tells you if the car's been stolen or written off.
                </p>
              </div>
            </a>

            {/* Tip 2: Inspect in daylight */}
            <a
              href="/guides/daylight-inspection"
              className="bg-white rounded-xl overflow-hidden shadow-sm hover:shadow-lg transition-all cursor-pointer group"
            >
              <div className="aspect-[16/9] overflow-hidden">
                <img
                  src="/images/buying-guides/rivian-r2-sunset.webp"
                  alt="Rivian R2 parked on a dirt track at sunset with a family walking alongside"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  loading="lazy"
                />
              </div>
              <div className="p-6">
                <h3 className="font-bold text-gray-900 text-lg mb-3 group-hover:text-[#1c3c95] transition-colors">
                  See it in daylight
                </h3>
                <p className="text-gray-700 text-sm leading-relaxed mb-4">
                  Wet paint hides scratches. Mismatched panels or uneven gaps can mean accident repairs. See the car in dry daylight and take your time. Don't let a seller rush you.
                </p>
              </div>
            </a>

            {/* Tip 3: Check mileage */}
            <a
              href="/guides/mileage"
              className="bg-white rounded-xl overflow-hidden shadow-sm hover:shadow-lg transition-all cursor-pointer group"
            >
              <div className="aspect-[16/9] overflow-hidden">
                <img
                  src="/images/buying-guides/rivian-r1t-charging.webp"
                  alt="Owner plugging a Rivian R1T into a home charger with snowy mountains behind"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  loading="lazy"
                />
              </div>
              <div className="p-6">
                <h3 className="font-bold text-gray-900 text-lg mb-3 group-hover:text-[#1c3c95] transition-colors">
                  Mileage — and battery health for EVs
                </h3>
                <p className="text-gray-700 text-sm leading-relaxed mb-4">
                  High mileage isn't always bad — and for electric cars, mileage barely matters at all. What counts is service history and, for EVs, battery state of health.
                </p>
              </div>
            </a>

            {/* Tip 4: 33 million MOT tests */}
            <a
              href="/guides/reliability-data"
              className="bg-white rounded-xl overflow-hidden shadow-sm hover:shadow-lg transition-all cursor-pointer group"
            >
              <div className="aspect-[16/9] overflow-hidden">
                <img
                  src="https://images.unsplash.com/photo-1619642751034-765dfdf7c58e?auto=format&fit=crop&q=80&w=800"
                  alt="Mechanic inspecting a car in a garage"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  loading="lazy"
                />
              </div>
              <div className="p-6">
                <h3 className="font-bold text-gray-900 text-lg mb-3 group-hover:text-[#1c3c95] transition-colors">
                  Which cars pass their MOT?
                </h3>
                <p className="text-gray-700 text-sm leading-relaxed mb-4">
                  We analysed every DVSA record and cross-referenced it with German ADAC data. Some cars pass 91% of the time. Others fail nearly a third. Here's what we found.
                </p>
              </div>
            </a>
          </div>


        </div>
      </div>

      {/* Section Divider */}
      <div className="max-w-[1280px] mx-auto px-6">
        <hr className="border-0 h-px bg-gray-300 rounded-full" />
      </div>

      {/* FAQ Section */}
      <div id="faq" className="bg-white py-16">
        <div className="max-w-[900px] mx-auto px-4 lg:px-6">
          <div className="text-center mb-8">
            <h2 className="text-3xl font-bold text-gray-900 mb-2">
              Common questions
            </h2>
            <p className="text-gray-500 text-sm">
              Straight answers to the things people ask us most.
            </p>
          </div>

          <div className="space-y-3">
            {FAQ_DATA.map((faq, index) => (
              <div
                key={index}
                className="bg-white rounded-lg border border-gray-200 overflow-hidden transition-all hover:shadow-md"
              >
                <button
                  onClick={() => setOpenFaqIndex(openFaqIndex === index ? null : index)}
                  className="w-full px-6 py-5 flex items-center justify-between text-left hover:bg-gray-50 transition-colors"
                >
                  <span className="text-sm md:text-lg font-semibold text-gray-900 pr-4">
                    {faq.question}
                  </span>
                  <div className="shrink-0">
                    {openFaqIndex === index ? (
                      <Minus size={20} className="text-[#1c3c95]" />
                    ) : (
                      <Plus size={20} className="text-[#1c3c95]" />
                    )}
                  </div>
                </button>

                <div
                  className={`overflow-hidden transition-all duration-300 ${
                    openFaqIndex === index ? 'max-h-[1000px]' : 'max-h-0'
                  }`}
                >
                  <div className="px-6 pb-5">
                    <p className="text-gray-700 leading-relaxed">
                      {faq.answer}
                    </p>
                    {faq.link && (
                      <a
                        href={faq.link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 mt-4 text-sm font-semibold text-[#1c3c95] hover:text-[#162f72] transition-colors group"
                      >
                        {faq.link.label}
                        <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <SiteFooter />
    </div>
  );
};

export default HomePage;
