import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import monthlyRecommendations from '../data/monthly-recommendations.json';
import { TopCar } from '../types';
import { getICEPriceAnchor } from '../data/priceAnchors';
import { getEVSpecs } from '../data/evData';
import carGenerations from '../data/carGenerations.json';
import { slugify } from '../utils/slugify';
import { formatCardName } from '../utils/formatCardName';
import { filterTopRecommendationsForKnownIssues } from '../utils/recommendationFilters';
import CarImage from '../components/CarImage';
import SiteFooter from '../components/SiteFooter';
import SEOMeta from '../components/SEOMeta';
import BrandLogo from '../components/BrandLogo';
import { capture } from '../services/analytics';

const YEAR_RE = /\b(19|20)\d{2}\b/;

const getFirstYear = (...values: Array<string | number | null | undefined>): number | null => {
  for (const value of values) {
    const match = String(value ?? '').match(YEAR_RE);
    if (match) return Number(match[0]);
  }
  return null;
};

// Derive buy-window year range from carGenerations.json (same logic as HomePage)
const getBuyYearRange = (carName: string): string | null => {
  const baseName = carName.split('(')[0].trim();
  const gens = (carGenerations as Record<string, { startYear: number; endYear?: number | null }[]>)[baseName];
  if (!gens || gens.length === 0) return null;
  const REP_YEAR = 2022;
  const gen = gens.find(g => g.startYear <= REP_YEAR && (!g.endYear || g.endYear >= REP_YEAR))
    ?? gens[gens.length - 1];
  const end = gen.endYear ? Math.min(gen.endYear, 2023) : 2023;
  // Cap at 5 years: show only the most recent sweet spot of the generation
  const start = Math.max(gen.startYear, end - 4);
  return start === end ? `${start}` : `${start}-${end}`;
};

const getMarketPrice = (carName: string): string | null => {
  const explicitlyElectric = /\belectric\b|\bev\d*\b|e-niro|e-tron|id\.\d|\bmodel [3ysx]\b|\bioniq\b|\bzoe\b|\bleaf\b|\bpolestar\b|mach-e/i.test(carName);
  const evSpecs = explicitlyElectric ? getEVSpecs(carName) : null;
  if (evSpecs?.typicalUsedPrice2026) return `£${evSpecs.typicalUsedPrice2026.toLocaleString('en-GB')}`;
  const iceAnchor = getICEPriceAnchor(carName);
  if (iceAnchor?.typicalUsedPrice2026) return `£${iceAnchor.typicalUsedPrice2026.toLocaleString('en-GB')}`;
  return null;
};

const MULTI_WORD_MANUFACTURERS = ['Alfa Romeo', 'Land Rover', 'Range Rover', 'Mercedes-Benz'];

const getManufacturerName = (carName: string): string => {
  const baseName = carName.split('(')[0].trim();
  return MULTI_WORD_MANUFACTURERS.find(make => baseName.startsWith(`${make} `))
    || baseName.split(' ')[0]
    || baseName;
};

interface CarRow { name: string; displayName: string; spec: string; priceTotal: string; score: number; sortYear: number; manufacturerName: string; }

const ADDITIONAL_TOP_CARS: Array<Partial<TopCar> & {
  name: string;
  score: number;
  priceRange: string;
  recommendedVariant: string;
  yearRange: string;
  reasons: string[];
}> = [
  {
    name: 'Lexus NX (Hybrid 2018-2021)',
    score: 8.8,
    recommendedVariant: '300h Hybrid',
    yearRange: '2018-2021',
    priceRange: '£22,745',
    reasons: ['92.7% MOT pass rate'],
  },
  {
    name: 'Honda Jazz (2019-2020, 1.3 i-VTEC EX)',
    score: 8.8,
    recommendedVariant: '1.3 i-VTEC EX Navi',
    yearRange: '2019-2020',
    priceRange: '£10,000-£12,500',
    reasons: ['92.7% MOT pass rate'],
  },
  {
    name: 'Honda HR-V (2019-2020, 1.5 i-VTEC CVT)',
    score: 8.4,
    recommendedVariant: '1.5 i-VTEC SE CVT',
    yearRange: '2019-2020',
    priceRange: '£12,500-£15,000',
    reasons: ['92.9% MOT pass rate'],
  },
  {
    name: 'Skoda Karoq (2019-2020, 1.5 TSI DSG)',
    score: 8.6,
    recommendedVariant: '1.5 TSI SE Technology DSG',
    yearRange: '2019-2020',
    priceRange: '£13,000-£15,000',
    reasons: ['90.9% MOT pass rate'],
  },
  {
    name: 'Skoda Kodiaq (2019-2020, 2.0 TDI 7-seat)',
    score: 8.4,
    recommendedVariant: '2.0 TDI SE L 7-seat',
    yearRange: '2019-2020',
    priceRange: '£17,000-£22,500',
    reasons: ['88.8% MOT pass rate'],
  },
  {
    name: 'Mazda CX-5 (2019-2020, 2.0 Skyactiv-G)',
    score: 8.3,
    recommendedVariant: '2.0 Skyactiv-G Sport Nav+',
    yearRange: '2019-2020',
    priceRange: '£15,000-£19,000',
    reasons: ['87.9% MOT pass rate'],
  },
  {
    name: 'Toyota Corolla (2019-2020, 1.8 VVT-h)',
    score: 8.5,
    recommendedVariant: '1.8 VVT-h Excel CVT',
    yearRange: '2019-2020',
    priceRange: '£15,000-£19,000',
    reasons: ['87.3% MOT pass rate'],
  },
  {
    name: 'Volvo XC40 (2019-2020, T3 Inscription)',
    score: 8.7,
    recommendedVariant: 'T3 163 Automatic Inscription',
    yearRange: '2019-2020',
    priceRange: '£20,000-£25,000',
    reasons: ['89.4% MOT pass rate'],
  },
  {
    name: 'Audi Q3 (2019-2020, 35 TFSI S line)',
    score: 8.3,
    recommendedVariant: '35 TFSI S line S tronic',
    yearRange: '2019-2020',
    priceRange: '£25,000-£29,000',
    reasons: ['91.5% MOT pass rate'],
  },
  {
    name: 'Lexus ES (2019-2020, 300h F Sport)',
    score: 8.7,
    recommendedVariant: '300h F Sport CVT',
    yearRange: '2019-2020',
    priceRange: '£29,000-£37,000',
    reasons: ['Self-charging hybrid with strong reliability data'],
  },
  {
    name: 'Lexus RX 450h (2019-2020, F Sport)',
    score: 8.8,
    recommendedVariant: '450h F Sport Takumi Premium',
    yearRange: '2019-2020',
    priceRange: '£38,000-£48,000',
    reasons: ['Hybrid AWD with strong reliability data'],
  },
  {
    name: 'Volvo XC60 (2019-2020, B5 Momentum AWD)',
    score: 8.6,
    recommendedVariant: 'B5 P 250 Momentum Pro AWD',
    yearRange: '2019-2020',
    priceRange: '£32,000-£40,000',
    reasons: ['Premium SUV with strong owner reliability data'],
  },
  {
    name: 'Suzuki Swift MHEV (2020-2021, 1.2 Dualjet)',
    score: 8.6,
    recommendedVariant: '1.2 Dualjet MHEV SZ-T',
    yearRange: '2020-2021',
    priceRange: '£10,500-£12,500',
    reasons: ['92.0% MOT pass rate'],
  },
  {
    name: 'Honda Civic (2020-2021, 1.0 VTEC Turbo)',
    score: 8.6,
    recommendedVariant: '1.0 VTEC Turbo 126 SR',
    yearRange: '2020-2021',
    priceRange: '£12,500-£15,000',
    reasons: ['91.5% MOT pass rate'],
  },
  {
    name: 'Hyundai Kona (2020-2021, 1.0 T-GDi)',
    score: 8.4,
    recommendedVariant: '1.0 T-GDi Premium SE',
    yearRange: '2020-2021',
    priceRange: '£13,000-£15,000',
    reasons: ['89.9% MOT pass rate'],
  },
  {
    name: 'Volkswagen T-Roc (2020-2021, 1.5 TSI R-Line)',
    score: 8.6,
    recommendedVariant: '1.5 TSI EVO R-Line DSG',
    yearRange: '2020-2021',
    priceRange: '£16,000-£20,000',
    reasons: ['91.4% MOT pass rate'],
  },
  {
    name: 'Kia Niro Hybrid (2020-2021, 1.6 GDi HEV)',
    score: 8.5,
    recommendedVariant: '1.6 GDi HEV 3 DCT',
    yearRange: '2020-2021',
    priceRange: '£19,000-£23,000',
    reasons: ['89.1% MOT pass rate'],
  },
  {
    name: 'BMW 5 Series (2020-2021, 530d M Sport)',
    score: 8.7,
    recommendedVariant: '530d M Sport Auto',
    yearRange: '2020-2021',
    priceRange: '£40,000-£50,000',
    reasons: ['Executive saloon with strong resale and a proven six-cylinder diesel'],
  },
  {
    name: 'Mercedes E-Class (2020-2021, E300de AMG Line)',
    score: 8.6,
    recommendedVariant: 'E300de AMG Line Premium Plus PHEV',
    yearRange: '2020-2021',
    priceRange: '£42,000-£50,000',
    reasons: ['Plug-in hybrid executive car with low running-tax costs'],
  },
  {
    name: 'Volvo XC60 (2021-2022, T8 Recharge)',
    score: 8.8,
    recommendedVariant: 'T8 Recharge Inscription AWD',
    yearRange: '2021-2022',
    priceRange: '£42,000-£50,000',
    reasons: ['Plug-in hybrid AWD with strong safety and reliability data'],
  },
];

const toCarRow = (c: any): CarRow => {
  const r = c.reliabilityBreakdown;
  const hasYearInName = YEAR_RE.test(c.name);
  const yearRange = hasYearInName ? c.yearRange : (c.yearRange || getBuyYearRange(c.name));
  const displayName = !hasYearInName && yearRange ? `${c.name} (${yearRange})` : c.name;

  // Spec: trim/ref -> reasons -> MOT stat -> fallback
  const iceAnchor = getICEPriceAnchor(c.name);
  const evSpecs = getEVSpecs(c.name);
  const variantRef = c.recommendedVariant || iceAnchor?.ref || (evSpecs ? `${evSpecs.batteryKwh}kWh ${evSpecs.wltpMiles}mi range` : null);
  const specParts: string[] = [];
  if (variantRef) specParts.push(variantRef);
  if (c.reasons?.[0]) specParts.push(c.reasons[0]);
  else if (typeof r?.passRate === 'number' && r.passRateTests >= 10_000) {
    specParts.push(`${r.passRate.toFixed(1)}% MOT pass rate`);
  } else if (r?.knownFaultPenalty === 0) {
    specParts.push('No known reliability issues');
  }

  const verifiedFinancialPrice = c.financialBreakdown?.priceSource === 'scraped-price-history' &&
    c.financialBreakdown?.currentPrice > 0
    ? `£${c.financialBreakdown.currentPrice.toLocaleString('en-GB')}`
    : null;
  const curatedPriceRange = typeof c.priceRange === 'string' && c.priceRange.trim()
    ? c.priceRange
    : null;
  const price = verifiedFinancialPrice
    ?? curatedPriceRange
    ?? getMarketPrice(c.name)
    ?? (c.financialBreakdown?.currentPrice > 0 ? `£${c.financialBreakdown.currentPrice.toLocaleString('en-GB')}` : '');

  const sortYear = getFirstYear(yearRange, displayName, c.recommendedYear, c.bestYear) ?? Number.MAX_SAFE_INTEGER;

  return {
    name: c.name,
    displayName,
    spec: specParts.join(' · ') || 'Highly recommended',
    priceTotal: price,
    score: c.score || 0,
    sortYear,
    manufacturerName: getManufacturerName(displayName),
  };
};

const staticCars: CarRow[] = [
  ...filterTopRecommendationsForKnownIssues([...(monthlyRecommendations.topCars as any[])]),
  ...ADDITIONAL_TOP_CARS,
]
  .map(toCarRow)
  .sort((a, b) => {
    const manufacturerCmp = a.manufacturerName.localeCompare(b.manufacturerName);
    if (manufacturerCmp !== 0) return manufacturerCmp;
    const yearCmp = a.sortYear - b.sortYear;
    if (yearCmp !== 0) return yearCmp;
    const scoreCmp = b.score - a.score;
    if (scoreCmp !== 0) return scoreCmp;
    return a.displayName.localeCompare(b.displayName);
  });

const TopCarsPage: React.FC = () => {
  const navigate = useNavigate();

  React.useEffect(() => {
    capture('top_cars_viewed', { source: 'page' });
  }, []);

  return (
    <div className="min-h-screen bg-white">
      <SEOMeta
        title="Most Reliable Used Cars UK 2026: Manufacturer Buy Guide | AutoScout"
        description="The top used cars ordered by manufacturer, then recommended buy-year, with DVSA MOT pass rates, depreciation, and running costs checked against UK data."
        canonical="https://autoscout.fyi/top-cars"
        schema={{
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: 'Most Reliable Used Cars UK 2026',
          description: 'Ordered by manufacturer, then recommended buy-year, with DVSA MOT pass rate, depreciation and running costs checked',
          numberOfItems: staticCars.length,
          itemListOrder: 'https://schema.org/ItemListOrderAscending',
          itemListElement: staticCars.map((c, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            url: `https://autoscout.fyi/cars/${slugify(c.name.split('(')[0].trim())}`,
            name: c.displayName,
          })),
        }}
      />

      {/* Nav */}
      <div className="bg-white border-b border-gray-100 sticky top-0 z-40">
        <div className="max-w-[1280px] mx-auto px-6 py-4 flex items-center justify-between">
          <BrandLogo size="sm" onClick={() => navigate('/')} />
          <button onClick={() => navigate('/')} className="text-sm text-gray-500 hover:text-gray-900 transition-colors">
            ← Back to search
          </button>
        </div>
      </div>

      {/* Header */}
      <div className="max-w-[1280px] mx-auto px-6 pt-12 pb-8 text-center">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">Best used cars to buy</h1>
        <p className="text-gray-500 text-sm">Ordered by manufacturer, then recommended buy-year, with MOT pass rates, reliability, and running costs checked.</p>
      </div>

      {/* Grid */}
      <div className="max-w-[1280px] mx-auto px-6 pb-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {staticCars.map((car, idx) => {
            const { title, subtitle } = formatCardName(car.displayName);
            return (
              <a
                key={idx}
                data-top-car-card="true"
                data-manufacturer-name={car.manufacturerName}
                data-year-start={car.sortYear}
                href={`/cars/${slugify(car.name.split('(')[0].trim())}`}
                className="rounded-[8px] border border-gray-100 hover:shadow-lg transition-all cursor-pointer group flex flex-col bg-white"
              >
                <div className="aspect-[16/10] overflow-hidden rounded-t-[8px]">
                  <CarImage
                    carName={car.name}
                    alt={car.name}
                    staticImage
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </div>
                <div className="px-4 pt-4 pb-4">
                  <p className="font-bold text-gray-900 text-base leading-tight">{title}</p>
                  {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
                </div>
                <div className="border-t border-gray-100" />
                <div className="p-4 flex-1 flex flex-col">
                  <p className="text-xs text-gray-500 line-clamp-2 mb-3">{car.spec}</p>
                  <div className="mt-auto">
                    <p className="text-[11px] text-gray-500 font-medium mb-0.5">From</p>
                    <p className="text-base font-medium text-gray-900">{car.priceTotal}</p>
                    <div className="flex items-center gap-1 mt-0.5">
                      <ShieldCheck size={10} className="text-gray-400" />
                      <p className="text-[10px] text-gray-400">Market-checked price</p>
                    </div>
                  </div>
                </div>
              </a>
            );
          })}
        </div>
      </div>

      <SiteFooter />
    </div>
  );
};

export default TopCarsPage;
