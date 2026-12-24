import React, { useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import SEOMeta from '../components/SEOMeta';
import SiteFooter from '../components/SiteFooter';
import { capture } from '../services/analytics';
import { CANONICAL_CARS, carPathFromName, getCarMake } from '../utils/carSeo';

const AllCarsPage: React.FC = () => {
  const navigate = useNavigate();
  const groupedCars = useMemo(() => {
    const groups = new Map<string, string[]>();
    CANONICAL_CARS.forEach((car) => {
      const make = getCarMake(car);
      groups.set(make, [...(groups.get(make) || []), car]);
    });

    return Array.from(groups.entries())
      .map(([make, cars]) => ({ make, cars: cars.sort((a, b) => a.localeCompare(b)) }))
      .sort((a, b) => a.make.localeCompare(b.make));
  }, []);

  useEffect(() => {
    capture('all_cars_viewed', { count: CANONICAL_CARS.length });
  }, []);

  const itemListSchema = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'All Used Car Buying Guides',
    numberOfItems: CANONICAL_CARS.length,
    itemListElement: CANONICAL_CARS.map((car, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: car,
      url: `https://autoscout.fyi${carPathFromName(car)}`,
    })),
  };

  return (
    <div className="min-h-screen bg-white">
      <SEOMeta
        title="All Used Car Buying Guides | AutoScout UK"
        description="Browse every AutoScout used car buying guide by make and model, with UK reliability, price, MOT, and depreciation analysis."
        canonical="https://autoscout.fyi/cars"
        schema={itemListSchema}
      />

      <div className="bg-white border-b border-gray-100 sticky top-0 z-40">
        <div className="max-w-[1280px] mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <BrandLogo size="sm" onClick={() => navigate('/')} />
          <nav className="flex items-center gap-4 text-sm text-gray-500">
            <Link to="/budget-recommendations" className="hover:text-[#1c3c95] transition-colors">Budgets</Link>
            <Link to="/top-cars" className="hover:text-[#1c3c95] transition-colors">Top cars</Link>
          </nav>
        </div>
      </div>

      <main className="max-w-[1280px] mx-auto px-6 py-10">
        <div className="max-w-3xl mb-10">
          <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-[#1c3c95] mb-4">
            <Search size={14} />
            {CANONICAL_CARS.length} guides
          </div>
          <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-3">All Used Car Buying Guides</h1>
          <p className="text-gray-600 leading-relaxed">
            Every model-level AutoScout guide in one crawlable index. Pick a make, then open the buying guide for target price, best year, reliability signals, running costs, and faults to check.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {groupedCars.map(({ make, cars }) => (
            <section key={make} className="border border-gray-200 rounded-[8px] bg-white">
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                <h2 className="font-bold text-gray-900">{make}</h2>
                <span className="text-xs text-gray-400">{cars.length}</span>
              </div>
              <ul className="p-4 columns-1 sm:columns-2 md:columns-1 lg:columns-2 gap-6">
                {cars.map((car) => (
                  <li key={car} className="break-inside-avoid mb-2">
                    <Link
                      to={carPathFromName(car)}
                      className="text-sm text-gray-700 hover:text-[#1c3c95] hover:underline underline-offset-2"
                    >
                      {car}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </main>

      <SiteFooter />
    </div>
  );
};

export default AllCarsPage;
