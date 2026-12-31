import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { TrendingDown, Info } from 'lucide-react';
import { capture } from '../services/analytics';
import CarImage from '../components/CarImage';
import SEOMeta from '../components/SEOMeta';
import SiteFooter from '../components/SiteFooter';
import BrandLogo from '../components/BrandLogo';
import depreciationData from '../data/depreciationData.json';

const BestValueCarsPage: React.FC = () => {
  const navigate = useNavigate();

  useEffect(() => {
    capture('best_value_cars_viewed', { source: 'page' });
  }, []);

  const cars = depreciationData.cars;
  const eligibility = depreciationData.eligibility;
  const maxMsrpLabel = eligibility?.maxMsrp
    ? `£${Math.round(eligibility.maxMsrp / 1000)}k`
    : '£50k';

  return (
    <div className="min-h-screen bg-white">
      <SEOMeta
        title="Used Cars That Keep Their Value | AutoScout UK"
        description={`Popular petrol and hybrid cars under ${maxMsrpLabel} new, with our rough estimate of their value after three years.`}
        canonical="https://autoscout.fyi/best-value-cars"
      />

      {/* Nav */}
      <div className="bg-white border-b border-gray-100 sticky top-0 z-40">
        <div className="max-w-[1280px] mx-auto px-6 py-4 flex items-center justify-between">
          <BrandLogo size="sm" onClick={() => navigate('/')} />
          <button
            onClick={() => navigate('/')}
            className="text-sm text-gray-500 hover:text-gray-900 transition-colors"
          >
            ← Back to search
          </button>
        </div>
      </div>

      {/* Header */}
      <div className="max-w-[1280px] mx-auto px-6 pt-12 pb-8 text-center">
        <div className="flex items-center justify-center gap-2 mb-3">
          <TrendingDown className="text-[#1c3c95]" size={28} />
          <h1 className="text-3xl font-bold text-gray-900">Used cars that keep their value</h1>
        </div>
        <p className="text-gray-500 text-sm max-w-xl mx-auto">
          Popular petrol and hybrid cars under {maxMsrpLabel} new, with our rough estimate of their value after three years.
        </p>
      </div>

      {/* Ranked list */}
      <div className="max-w-[1280px] mx-auto px-6 pb-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {cars.map((car) => (
            <article
              key={car.rank}
              className="rounded-[8px] border border-gray-100 hover:shadow-lg transition-all group flex flex-col bg-white"
            >
              <a href={`/cars/${car.slug}`} className="block">
                <div className="aspect-[16/10] overflow-hidden rounded-t-[8px] relative">
                  <CarImage
                    carName={car.name}
                    alt={car.name}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    staticImage
                  />
                  <div className="absolute top-2 left-2 bg-[#1c3c95] text-white text-xs font-bold px-2 py-0.5 rounded-full">
                    #{car.rank}
                  </div>
                </div>
              </a>
              <div className="px-4 pt-4 pb-2">
                <a href={`/cars/${car.slug}`} className="block">
                  <p className="font-bold text-gray-900 text-base leading-tight group-hover:text-[#1c3c95] transition-colors">{car.name}</p>
                </a>
                <p className="text-xs text-gray-400 mt-0.5">{car.refSpec}</p>
              </div>
              <div className="border-t border-gray-100" />
              <div className="p-4 flex-1 flex flex-col gap-3">
                <a href={`/cars/${car.slug}`} className="block">
                  <div className="flex items-end justify-between">
                    <div>
                      <p className="text-[11px] text-gray-500 font-medium mb-0.5">Estimated retained value</p>
                      <p className="text-2xl font-bold text-[#1c3c95]">{car.retainedPct}%</p>
                      <p className="text-[10px] text-gray-400">of the new price</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] text-gray-400">Dropped</p>
                      <p className="text-sm font-medium text-gray-700">{car.depreciationPct}%</p>
                    </div>
                  </div>
                </a>
                <div className="bg-gray-50 rounded-md px-3 py-2">
                  <p className="text-[11px] text-gray-500">
                    £{car.msrp.toLocaleString()} new → £{car.estimatedUsedPrice.toLocaleString()} after three years
                  </p>
                </div>
                {car.externalValueSourceLabel && (
                  <a
                    href={car.externalValueSourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] text-[#1c3c95] hover:underline"
                  >
                    Also cited by {car.externalValueSourceLabel}
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>

      {/* Methodology footer */}
      <div className="max-w-[1280px] mx-auto px-6 pb-16">
        <div className="border border-gray-100 rounded-xl p-6 bg-gray-50">
          <div className="flex items-start gap-3">
            <Info className="text-gray-400 shrink-0 mt-0.5" size={18} />
            <div>
              <h2 className="text-sm font-bold text-gray-900 mb-2">How we work these out</h2>
              <p className="text-xs text-gray-600 leading-relaxed">
                These are our own rough estimates, not market prices. We take the new price and assume a car
                loses 20% in its first year and 10% a year after that, with a little less for brands known for
                holding their value. That's why many cars here show the same percentage. We picked these cars
                because another car website also says they hold their value. Check real adverts before you buy or sell.
              </p>
            </div>
          </div>
        </div>
      </div>

      <SiteFooter />
    </div>
  );
};

export default BestValueCarsPage;
