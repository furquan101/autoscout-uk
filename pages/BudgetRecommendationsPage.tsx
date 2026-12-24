import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, ShieldCheck, AlertCircle } from 'lucide-react';
import { fetchCarsByBudget, parseBudgetFromUrl } from '../services/budgetService';
import { fetchCarImage } from '../services/geminiService';
import { TopCar, BudgetCarsResponse } from '../types';
import { slugify } from '../utils/slugify';
import SEOMeta from '../components/SEOMeta';
import BrandLogo from '../components/BrandLogo';
import { capture } from '../services/analytics';
import CarImage from '../components/CarImage';

// Fallback car images
const FALLBACK_CAR_IMAGES = [
  "https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&q=80&w=800",
  "https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?auto=format&fit=crop&q=80&w=800",
  "https://images.unsplash.com/photo-1503376763036-066120622c74?auto=format&fit=crop&q=80&w=800",
  "https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&q=80&w=800",
];

// Budget Car Card Component
interface BudgetCarCardProps {
  car: TopCar;
  index: number;
}

const BudgetCarCard: React.FC<BudgetCarCardProps> = ({ car, index }) => {
  const { budgetRange } = useParams<{ budgetRange: string }>();
  const [geminiImageUrl, setGeminiImageUrl] = useState<string | null>(null);

  // Strip suffixes so the URL hits the shared model cache key.
  const baseName = car.name.split('(')[0].trim();
  const carSlug = slugify(baseName);
  const params = new URLSearchParams();
  if (budgetRange) {
    params.set('budget', parseBudgetFromUrl(budgetRange));
  }
  if (car.priceRange) {
    params.set('priceRange', car.priceRange);
  }
  const qs = params.toString();
  const href = `/cars/${carSlug}${qs ? `?${qs}` : ''}`;

  // Fetch Gemini image as fallback when component mounts
  useEffect(() => {
    let isMounted = true;

    const loadGeminiImage = async () => {
      try {
        const imageUrl = await fetchCarImage(car.name);
        if (isMounted && imageUrl && (imageUrl.startsWith('http://') || imageUrl.startsWith('https://') || imageUrl.startsWith('blob:'))) {
          setGeminiImageUrl(imageUrl);
        }
      } catch (error) {
        // Silently fail, CarImage will handle fallback
      }
    };

    loadGeminiImage();

    return () => {
      isMounted = false;
    };
  }, [car.name]);

  // Get primary tag — guard against missing tags array from API
  const primaryTag = (car.tags && car.tags[0]) || 'Recommended';
  const tagColor = primaryTag.toLowerCase().includes('reliable') 
    ? 'bg-emerald-50 text-emerald-700 font-bold'
    : primaryTag.toLowerCase().includes('budget') || primaryTag.toLowerCase().includes('value')
    ? 'bg-blue-50 text-blue-700 font-bold'
    : 'bg-gray-100 text-gray-600';

  // Get price display
  const currentPrice = car.financialBreakdown?.currentPrice;
  const priceRange = car.priceRange;
  const priceDisplay = currentPrice && currentPrice > 0 
    ? `£${currentPrice.toLocaleString('en-GB')}` 
    : priceRange || 'Price on request';

  // Build display name
  const recommendedYear = car.recommendedYear || car.bestYear;
  const displayName = recommendedYear 
    ? `${car.name} (${recommendedYear})`
    : car.name;

  return (
    <a
      href={href}
      className="bg-white rounded-[8px] border border-gray-200 hover:shadow-lg transition-all cursor-pointer group flex flex-col h-full animate-card-entrance"
      style={{ animationDelay: `${index * 60}ms` }}
    >
      <div className="relative w-full aspect-[16/10] overflow-hidden rounded-t-[8px]">
        <CarImage
          carName={car.name}
          fallbackUrl={geminiImageUrl || FALLBACK_CAR_IMAGES[index % FALLBACK_CAR_IMAGES.length]}
          alt={car.name}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          staticImage
        />
      </div>

      <div className="p-4 flex-1 flex flex-col">
        <div className="mb-3">
          <h3 className="font-bold text-gray-900 text-base mb-1">{displayName}</h3>
          <div className="mt-2">
            <span className={`text-[10px] px-2 py-1 rounded font-semibold ${tagColor}`}>
              {primaryTag}
            </span>
          </div>
          {car.reliabilityScore && (
            <p className="text-xs text-gray-500 mt-2">
              Reliability: {car.reliabilityScore.toFixed(1)}/10
            </p>
          )}
        </div>

        <div className="mt-auto pt-3 border-t border-gray-100">
          <p className="text-[11px] text-gray-500 font-medium mb-0.5">From</p>
          <div className="flex items-baseline gap-1">
            <span className="text-base font-medium text-gray-900 tracking-tight">{priceDisplay}</span>
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <p className="text-[10px] text-gray-400">Inc VAT</p>
            <div className="w-1 h-1 rounded-full bg-gray-300"></div>
            <p className="text-[10px] text-gray-400 font-medium flex items-center gap-0.5">
              <ShieldCheck size={10} className="text-gray-400" /> VSS: {car.score.toFixed(1)}/10
            </p>
          </div>
        </div>
      </div>
    </a>
  );
};

const BudgetRecommendationsPage: React.FC = () => {
  const { budgetRange } = useParams<{ budgetRange: string }>();
  const navigate = useNavigate();
  const [budgetData, setBudgetData] = useState<BudgetCarsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (budgetRange) {
      capture('budget_page_viewed', { budget_range: budgetRange });
    }
  }, [budgetRange]);

  useEffect(() => {
    
    const loadBudgetCars = async () => {
      if (!budgetRange) {
        setError('No budget range specified');
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setError(null);
        const data = await fetchCarsByBudget(budgetRange);
        setBudgetData(data);
      } catch (err: any) {
        console.warn('Error fetching budget cars:', err);
        setError(err.message || 'Failed to load recommendations');
      } finally {
        setLoading(false);
      }
    };

    loadBudgetCars();
  }, [budgetRange]);

  // Get budget display label
  const budgetLabel = budgetRange ? parseBudgetFromUrl(budgetRange) : 'Any Budget';
  
  // SEO title and description
  const seoTitle = `Best Used Cars for ${budgetLabel} | AutoScout`;
  const seoDescription = `Find the best used cars in your budget (${budgetLabel}). Expert recommendations based on reliability, value, and total cost of ownership.`;
  const seoCanonical = `https://autoscout.fyi/budget/${budgetRange || ''}`;

  const budgetBreadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://autoscout.fyi' },
      { '@type': 'ListItem', position: 2, name: `Cars for ${budgetLabel}`, item: seoCanonical },
    ],
  };

  return (
    <div className="min-h-screen bg-white font-sans text-gray-800">
      <SEOMeta
        title={seoTitle}
        description={seoDescription}
        canonical={seoCanonical}
        schema={budgetBreadcrumbSchema}
      />

      {/* MAIN HEADER */}
      <div className="bg-white/95 backdrop-blur-sm py-4 lg:py-5 border-b border-gray-100 sticky top-0 z-50 transition-all">
        <div className="max-w-[1280px] mx-auto px-4 lg:px-6 flex justify-between items-center">
          <div className="flex items-center gap-8">
            {/* Logo */}
            <BrandLogo size="lg" onClick={() => navigate('/')} />
          </div>
        </div>
      </div>

      {/* CONTENT */}
      <div className="max-w-[1280px] mx-auto px-4 lg:px-6 py-8">
        {/* Back button */}
        <button
          onClick={() => navigate('/')}
          className="flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-6 transition-colors"
        >
          <ArrowLeft size={20} />
          <span className="font-medium">Back to Home</span>
        </button>

        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl md:text-4xl font-bold text-gray-900 mb-3">
            Best Cars for {budgetLabel}
          </h1>
          {loading ? (
            <p className="text-gray-600">Loading recommendations...</p>
          ) : error ? (
            <p className="text-red-600 flex items-center gap-2">
              <AlertCircle size={20} />
              {error}
            </p>
          ) : budgetData && budgetData.count > 0 ? (
            <>
              {(budgetData as any).nearbyMatches && (budgetData as any).message && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-4">
                  <p className="text-blue-900 text-sm font-medium">
                    ℹ️ {(budgetData as any).message}
                  </p>
                </div>
              )}
              <div className="flex items-center gap-3 flex-wrap">
                <p className="text-gray-600">
                  Found <span className="font-bold text-gray-900">{budgetData.count}</span> excellent {budgetData.count === 1 ? 'option' : 'options'}
                </p>
                {budgetData.geminiValidated && (
                <span className="inline-flex items-center gap-1 px-2 py-1 bg-blue-100 text-blue-800 text-xs font-semibold rounded-full">
                  <ShieldCheck size={12} />
                  AI Validated
                </span>
              )}
              {budgetData.lastUpdated && (
                <span className="text-xs text-gray-500">
                  Updated: {new Date(budgetData.lastUpdated).toLocaleDateString('en-GB', { 
                    month: 'short', 
                    day: 'numeric' 
                  })}
                </span>
              )}
              </div>
            </>
          ) : (
            <p className="text-gray-600">No cars found in this budget range</p>
          )}
        </div>

        {/* Loading State */}
        {loading && (
          <div className="flex justify-center items-center py-20">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#1c3c95]"></div>
          </div>
        )}

        {/* Error State */}
        {error && !loading && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-6 text-center">
            <AlertCircle size={48} className="mx-auto mb-4 text-red-500" />
            <h3 className="text-lg font-bold text-gray-900 mb-2">Failed to Load Recommendations</h3>
            <p className="text-gray-600 mb-4">{error}</p>
            <button
              onClick={() => navigate('/')}
              className="bg-[#1c3c95] text-white px-6 py-2 rounded-lg font-medium hover:bg-[#132c8e] transition-colors"
            >
              Return to Home
            </button>
          </div>
        )}

        {/* No Results State */}
        {!loading && !error && budgetData && budgetData.count === 0 && (
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-8 text-center">
            <AlertCircle size={48} className="mx-auto mb-4 text-gray-400" />
            <h3 className="text-lg font-bold text-gray-900 mb-2">No Cars Found</h3>
            <p className="text-gray-600 mb-4">
              We couldn't find any cars in the {budgetLabel} range with our current data.
            </p>
            <div className="flex gap-3 justify-center">
              <button
                onClick={() => navigate('/')}
                className="bg-[#1c3c95] text-white px-6 py-2 rounded-lg font-medium hover:bg-[#132c8e] transition-colors"
              >
                Browse All Cars
              </button>
            </div>
          </div>
        )}

        {/* Cars Grid */}
        {!loading && !error && budgetData && budgetData.count > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {budgetData.cars.map((car, index) => (
              <BudgetCarCard key={`${car.name}-${index}`} car={car} index={index} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default BudgetRecommendationsPage;
