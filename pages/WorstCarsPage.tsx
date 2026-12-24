import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import monthlyRecommendations from '../data/monthly-recommendations.json';
import { slugify } from '../utils/slugify';
import { formatCardName } from '../utils/formatCardName';
import { getWorstCarGenerationLabel } from '../utils/worstCarGenerationLabel';
import { getWorstEvCars } from '../utils/worstEvCars';
import { filterTopRecommendationsForKnownIssues } from '../utils/recommendationFilters';
import CarImage from '../components/CarImage';
import SiteFooter from '../components/SiteFooter';
import SEOMeta from '../components/SEOMeta';
import BrandLogo from '../components/BrandLogo';
import { capture } from '../services/analytics';

interface WorstCarRow { name: string; spec: string; score: string; }

const toBaseName = (name: string) => name.split('(')[0].trim().toLowerCase();

// Cars already on the "Top recommended" list should never also appear as poor performers.
const topRecommendedBaseNames = new Set(
  filterTopRecommendationsForKnownIssues([...(monthlyRecommendations.topCars as any[])])
    .map((c: any) => toBaseName(c.name)),
);

const iceCars: WorstCarRow[] = (monthlyRecommendations.worstCars as any[])
  .filter((c: any) => !topRecommendedBaseNames.has(toBaseName(c.name)))
  .map((c: any) => {
    const genLabel = getWorstCarGenerationLabel(c.name);
    return {
      name: genLabel ? `${c.name} (${genLabel})` : c.name,
      spec: (c.whyNotRecommended || c.reasons?.[0] || `VSS score: ${c.score?.toFixed(1)}/10`)
        .replace(/^VSS\s+\d+(?:\.\d+)?\/10\s*[—–-]\s*/i, ''),
      score: c.score?.toFixed(1) ?? '—',
    };
  });

const evCars: WorstCarRow[] = getWorstEvCars(10)
  .filter(c => !topRecommendedBaseNames.has(toBaseName(c.name)))
  .map(c => ({
    name: c.name,
    spec: c.spec,
    score: '—',
  }));

const staticCars: WorstCarRow[] = [...iceCars, ...evCars].sort((a, b) =>
  a.name.localeCompare(b.name),
);

const WorstCarsPage: React.FC = () => {
  const navigate = useNavigate();

  React.useEffect(() => {
    capture('worst_cars_viewed', { source: 'page' });
  }, []);

  return (
    <div className="min-h-screen bg-white">
      <SEOMeta
        title="Cars to Avoid UK 2026: Worst Used Cars Ranked by Reliability | AutoScout"
        description="Used cars with the worst MOT pass rates, highest running costs, and most reliability issues. Data from 33 million DVSA MOT tests."
        canonical="https://autoscout.fyi/worst-cars"
        schema={{
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: 'Cars to Avoid UK 2026',
          description: 'Used cars with the weakest reliability, highest depreciation, and most DVSA-flagged issues',
          numberOfItems: staticCars.length,
          itemListOrder: 'https://schema.org/ItemListOrderDescending',
          itemListElement: staticCars.map((c, i) => {
            const baseName = c.name.split('(')[0].trim();
            return {
              '@type': 'ListItem',
              position: i + 1,
              url: `https://autoscout.fyi/cars/${slugify(baseName)}?avoid=true`,
              name: c.name,
            };
          }),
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
        <div className="flex items-center justify-center gap-2 mb-3">
          <AlertTriangle size={20} className="text-amber-500" />
          <span className="text-sm font-semibold text-amber-600 uppercase tracking-wide">Cars to avoid</span>
        </div>
        <h1 className="text-3xl font-bold text-gray-900 mb-2">Poor performers</h1>
        <p className="text-gray-500 text-sm max-w-lg mx-auto">
          Models with the worst MOT pass rates, highest running costs, or most reliability issues — ranked by VSS score from 33 million DVSA tests.
        </p>
      </div>

      {/* Grid */}
      <div className="max-w-[1280px] mx-auto px-6 pb-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {staticCars.map((car, idx) => {
            const { title, subtitle } = formatCardName(car.name);
            return (
              <a
                key={idx}
                href={`/cars/${slugify(car.name.split('(')[0].trim())}?avoid=true`}
                rel="nofollow"
                className="rounded-[8px] border border-gray-100 hover:shadow-lg hover:border-amber-200 transition-all cursor-pointer group flex flex-col bg-white"
              >
                <div className="aspect-[16/10] overflow-hidden rounded-t-[8px]">
                  <CarImage
                    carName={car.name}
                    alt={car.name}
                    staticImage
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                </div>
                <div className="px-4 pt-4 pb-3">
                  <p className="font-bold text-gray-900 text-base leading-tight">{title}</p>
                  {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
                </div>
                <div className="border-t border-gray-100" />
                <div className="p-4 flex-1 flex flex-col">
                  <p className="text-xs text-gray-500 line-clamp-3 mb-3">{car.spec}</p>
                  <div className="mt-auto flex items-center justify-between">
                    <div>
                      <p className="text-[10px] text-gray-400 font-medium mb-0.5">{car.score === '—' ? 'Battery risk' : 'VSS Score'}</p>
                      <p className="text-base font-semibold text-amber-600">{car.score === '—' ? 'High' : `${car.score}/10`}</p>
                    </div>
                    <span className="text-[10px] px-2 py-1 rounded bg-amber-50 text-amber-700 font-semibold">
                      Poor performer
                    </span>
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

export default WorstCarsPage;
