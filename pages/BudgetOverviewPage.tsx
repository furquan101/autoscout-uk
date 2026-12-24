import React, { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Wallet } from 'lucide-react';
import BrandLogo from '../components/BrandLogo';
import SEOMeta from '../components/SEOMeta';
import SiteFooter from '../components/SiteFooter';
import { BUDGET_OPTIONS } from '../data/popularCars';
import { capture } from '../services/analytics';
import { formatBudgetForUrl } from '../services/budgetService';
import { BUDGET_HINTS } from '../data/budgetHints';

const budgets = BUDGET_OPTIONS.filter((budget) => budget !== 'All budgets');

const BudgetOverviewPage: React.FC = () => {
  const navigate = useNavigate();

  useEffect(() => {
    capture('budget_overview_viewed', { count: budgets.length });
  }, []);

  const itemListSchema = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Used Car Recommendations by Budget',
    numberOfItems: budgets.length,
    itemListElement: budgets.map((budget, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: budget,
      url: `https://autoscout.fyi/budget/${formatBudgetForUrl(budget)}`,
    })),
  };

  return (
    <div className="min-h-screen bg-white">
      <SEOMeta
        title="Used Car Recommendations by Budget | AutoScout UK"
        description="Browse AutoScout used car recommendations by budget, from sub-£2,500 runabouts to premium used cars over £75,000."
        canonical="https://autoscout.fyi/budget-recommendations"
        schema={itemListSchema}
      />

      <div className="bg-white border-b border-gray-100 sticky top-0 z-40">
        <div className="max-w-[1280px] mx-auto px-6 py-4 flex items-center justify-between gap-4">
          <BrandLogo size="sm" onClick={() => navigate('/')} />
          <nav className="flex items-center gap-4 text-sm text-gray-500">
            <Link to="/cars" className="hover:text-[#1c3c95] transition-colors">All cars</Link>
            <Link to="/top-cars" className="hover:text-[#1c3c95] transition-colors">Top cars</Link>
          </nav>
        </div>
      </div>

      <main className="max-w-[1280px] mx-auto px-6 py-10">
        <div className="max-w-3xl mb-10">
          <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-[#1c3c95] mb-4">
            <Wallet size={14} />
            {budgets.length} budget bands
          </div>
          <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-3">Used Car Recommendations by Budget</h1>
          <p className="text-gray-600 leading-relaxed">
            Pick a price band and AutoScout will filter for used cars with the best balance of reliability, depreciation, running costs, and realistic UK market prices.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {budgets.map((budget) => {
            const path = `/budget/${formatBudgetForUrl(budget)}`;
            return (
              <Link
                key={budget}
                to={path}
                className="rounded-[8px] border border-gray-200 bg-white p-5 hover:border-[#1c3c95] hover:shadow-md transition-all group"
              >
                <p className="font-bold text-gray-900 group-hover:text-[#1c3c95] transition-colors">{budget}</p>
                <p className="text-sm text-gray-500 mt-2 leading-relaxed">{BUDGET_HINTS[budget]}</p>
                <p className="text-xs font-semibold text-[#1c3c95] mt-4">See recommendations</p>
              </Link>
            );
          })}
        </div>
      </main>

      <SiteFooter />
    </div>
  );
};

export default BudgetOverviewPage;
