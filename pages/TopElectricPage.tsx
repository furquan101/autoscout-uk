import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { slugify } from '../utils/slugify';
import { formatCardName } from '../utils/formatCardName';
import CarImage from '../components/CarImage';
import SiteFooter from '../components/SiteFooter';
import SEOMeta from '../components/SEOMeta';
import BrandLogo from '../components/BrandLogo';
import { capture } from '../services/analytics';
import { getBestEvCars } from '../utils/bestEvCars';

const EV_CARS = getBestEvCars(16);

const TopElectricPage: React.FC = () => {
  const navigate = useNavigate();

  React.useEffect(() => {
    capture('top_electric_viewed', { source: 'page' });
  }, []);

  return (
    <div className="min-h-screen bg-white">
      <SEOMeta
        title="Best Used Electric Cars UK 2026: Ranked by Range & Reliability | AutoScout"
        description="The top used electric cars ranked by real-world range, charging speed, battery reliability, and value. Data-backed from 33 million MOT tests."
        canonical="https://autoscout.fyi/top-electric"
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
        <h1 className="text-3xl font-bold text-gray-900 mb-2">Best used electric cars to buy</h1>
        <p className="text-gray-500 text-sm">Ranked by real-world range, charging speed, battery reliability, and value.</p>
      </div>

      {/* Grid */}
      <div className="max-w-[1280px] mx-auto px-6 pb-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {EV_CARS.map((car, idx) => {
            const { title, subtitle } = formatCardName(car.name);
            return (
              <a
                key={idx}
                href={`/cars/${slugify(car.name.split('(')[0].trim())}`}
                className="rounded-[8px] border border-gray-100 hover:shadow-lg transition-all cursor-pointer group flex flex-col bg-white"
              >
                <div className="aspect-[16/10] overflow-hidden rounded-t-[8px]">
                  <CarImage
                    carName={car.name}
                    alt={car.name}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    staticImage
                  />
                </div>
                <div className="px-4 pt-4 pb-2">
                  <p className="font-bold text-gray-900 text-base leading-tight">{title}</p>
                  {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
                  {car.tag && (
                    <span className="inline-block mt-1.5 text-[10px] font-semibold bg-[#1c3c95]/10 text-[#1c3c95] px-2 py-0.5 rounded-full">
                      {car.tag}
                    </span>
                  )}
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

export default TopElectricPage;
