import React, { useState, useEffect, useRef } from 'react';
import SiteFooter from '../components/SiteFooter';
import { useParams, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { Search, AlertCircle, Wallet, AlertTriangle, Fuel, Split, CheckCircle2, Info, TrendingDown, History, X, ChevronDown, ChevronUp, Car, Wrench, Droplets, Filter, Zap, Settings, Disc, CircleDot, Flame, Camera, Shield, Monitor, ShieldAlert, MonitorCog, BatteryWarning, PlugZap } from 'lucide-react';
import { CircleWavyCheck } from 'phosphor-react';
import { fetchCarReportCombined } from '../services/geminiService';
import { VerdictData, DetailsData } from '../types';
import DepreciationChart from '../components/DepreciationChart';
import AlternativesCarousel from '../components/AlternativesCarousel';
import PriceGauge from '../components/PriceGauge';
import Accordion from '../components/Accordion';
import CarSpecsGrid from '../components/CarSpecsGrid';
import CarImage from '../components/CarImage';
import LoadingMessage from '../components/LoadingMessage';
import BrandLogo from '../components/BrandLogo';
import { unslugify, slugify } from '../utils/slugify';
import SEOMeta from '../components/SEOMeta';
import { POPULAR_CARS } from '../data/popularCars';
import { BRAND_DESCRIPTIONS } from '../data/brandDescriptions';
import { getCarImageUrl } from '../services/imageService';
import { getEVSpecs } from '../data/evData';
import { parseBudgetString } from '../services/budgetService';
import { humanizeRecallConcern, isGenericFallback, recallPriority, recallPriorityCopy } from '../utils/humanizeRecall';
import type { ServiceSchedule } from '../data/serviceSchedules';
import { capture } from '../services/analytics';
import { lookupRegPlate, type MOTHistory } from '../services/regPlateService';
import { keeperFactor, mileageFactor } from '../utils/carDepreciation';
import { ulezVerdict } from '../utils/ulezVerdict';
import { daysUntil, formatCountdown, riskFlags } from '../utils/vesDerived';
import { areCompatibleCarSlugs } from '../utils/regIdentity';

const isExactRegisteredVehicleLabel = (value: string | null | undefined): boolean =>
  /^exact registered vehicle$/i.test((value || '').trim());

// Tab types for organizing car information
type TabId = 'overview' | 'running-costs' | 'look-out' | 'trims' | 'alternatives' | 'servicing' | 'mot';

interface Tab {
  id: TabId;
  label: string;
  icon: React.ReactNode;
}

// Quick stats returned by /api/quick-stats/:carName — available in ~50ms,
// long before the Gemini analysis completes (~8-15s).
interface QuickStats {
  mpg: number | null;
  co2: number | null;
  fuelType: string | null;
  insuranceGroup: number | null;
  motPassRate: number | null;
  petrolPerLitre: number | null;
  dieselPerLitre: number | null;
  fuelPriceDate: string | null;
}

// Skeleton Components
const SkeletonPulse = ({ className }: { className: string }) => (
  <div className={`animate-pulse bg-gray-200 rounded-[8px] ${className}`}></div>
);

const VERDICT_LOADING_MESSAGES = [
  'Checking WLTP fuel figures…',
  'Looking up insurance group…',
  'Running depreciation model…',
  'Analysing DVSA MOT history…',
  'Calculating real-world running costs…',
  'Cross-referencing UK market prices…',
  'Finalising AI recommendation…',
];

const MOT_LOADING_MESSAGES = [
  'Pinging the DVSA MOT API…',
  'Pulling test history…',
  'Tallying advisories and failures…',
  'Mapping faults to categories…',
  'Building your MOT timeline…',
];

const normalizeTrimLabel = (name: unknown): string =>
  String(name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

const trimLabelsMatch = (a: unknown, b: unknown): boolean => {
  const left = normalizeTrimLabel(a);
  const right = normalizeTrimLabel(b);
  return !!left && !!right && left === right;
};

const VerdictSkeleton = ({ quickStats, carName }: { quickStats: QuickStats | null; carName: string }) => (
  <div className="bg-white rounded-[8px] p-5 shadow-sm flex-1 min-h-[450px] flex flex-col">
    {/* Car name is known immediately from the URL */}
    {carName && <h1 className="text-2xl font-bold text-gray-900 mb-1">{carName}</h1>}
    <LoadingMessage messages={VERDICT_LOADING_MESSAGES} />
    <div className="mt-2 mb-5">
      <SkeletonPulse className="w-24 h-5 rounded-full" />
    </div>

    {/* Real numbers appear ~50ms after page load (fast backend endpoint) */}
    {quickStats && (quickStats.mpg || quickStats.insuranceGroup || quickStats.motPassRate) ? (
      <div className="grid grid-cols-3 gap-3 mb-5">
        {quickStats.mpg && (() => {
          const qsFt = (quickStats.fuelType || '').toLowerCase();
          const isQsPhev = qsFt.includes('plug-in') || qsFt.includes('phev');
          const isQsInflated = isQsPhev && Number(quickStats.mpg) > 80;
          return (
            <div className={`rounded-lg p-3 border ${isQsInflated ? 'bg-amber-50 border-amber-200' : 'bg-blue-50 border-blue-100'}`}>
              <div className={`text-[10px] font-bold uppercase tracking-wider mb-0.5 ${isQsInflated ? 'text-amber-700' : 'text-[#1c3c95]'}`}>Official MPG</div>
              <div className="text-xl font-bold text-gray-900">{quickStats.mpg}</div>
              <div className={`text-[10px] ${isQsInflated ? 'text-amber-600' : 'text-gray-400'}`}>
                {isQsInflated ? '⚠️ WLTP inflated (PHEV)' : 'WLTP certified'}
              </div>
            </div>
          );
        })()}
        {quickStats.insuranceGroup && (
          <div className="bg-green-50 rounded-lg p-3 border border-green-100">
            <div className="text-[10px] font-bold text-green-600 uppercase tracking-wider mb-0.5">Insurance Group</div>
            <div className="text-xl font-bold text-gray-900">{quickStats.insuranceGroup}<span className="text-sm text-gray-400">/50</span></div>
            <div className="text-[10px] text-gray-400">ABI rating</div>
          </div>
        )}
        {quickStats.motPassRate && (
          <div className="bg-blue-50 rounded-lg p-3 border border-blue-100">
            <div className="text-[10px] font-bold text-[#1c3c95] uppercase tracking-wider mb-0.5">MOT Pass Rate</div>
            <div className="text-xl font-bold text-gray-900">{quickStats.motPassRate}%</div>
            <div className="text-[10px] text-gray-400">DVSA data</div>
          </div>
        )}
      </div>
    ) : (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <SkeletonPulse className="h-20" />
        <SkeletonPulse className="h-20" />
        <SkeletonPulse className="h-20" />
        <SkeletonPulse className="h-20" />
      </div>
    )}

    <SkeletonPulse className="w-full h-24 mb-4" />
    <SkeletonPulse className="w-full h-32 mb-6" />
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-auto">
      <div className="space-y-2">
        <SkeletonPulse className="w-32 h-4 mb-1" />
        <SkeletonPulse className="w-full h-8" />
        <SkeletonPulse className="w-full h-8" />
      </div>
      <div className="space-y-2">
        <SkeletonPulse className="w-32 h-4 mb-1" />
        <SkeletonPulse className="w-full h-8" />
        <SkeletonPulse className="w-full h-8" />
      </div>
    </div>
  </div>
);

const DetailsSkeleton = () => (
  <div className="flex flex-col gap-3">
    <div className="bg-white rounded-[8px] p-5 shadow-sm h-[320px]">
      <div className="flex justify-between mb-4">
        <SkeletonPulse className="w-32 h-6" />
        <SkeletonPulse className="w-20 h-5 rounded-full" />
      </div>
      <SkeletonPulse className="w-full h-48" />
    </div>
    <div className="flex flex-col gap-3">
      <SkeletonPulse className="w-32 h-5 mb-1" />
      <SkeletonPulse className="w-full h-20" />
      <SkeletonPulse className="w-full h-20" />
      <SkeletonPulse className="w-full h-20" />
    </div>
  </div>
);


const NewsletterModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    try {
      const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:3001/api';
      await fetch(`${BACKEND_URL}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'newsletter', name: '', email, message: 'Newsletter signup' }),
      });
    } catch {}
    setSubmitted(true);
    setSubmitting(false);
    localStorage.setItem('newsletter_shown', '1');
  };

  const handleClose = () => {
    localStorage.setItem('newsletter_shown', '1');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={handleClose}>
      <div
        className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        {/* Hero image — gradient fallback so modal looks good even if image fails */}
        <div className="relative h-36 sm:h-56 shrink-0 overflow-hidden bg-gradient-to-br from-[#1c3c95] to-[#0f2260]">
          <img
            src="/hero-image.jpg"
            alt=""
            className="w-full h-full object-cover"
          />
          <button
            onClick={handleClose}
            className="absolute top-3 right-3 bg-black/30 hover:bg-black/50 text-white rounded-full p-1.5 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content */}
        {submitted ? (
          <div className="px-6 sm:px-8 py-8 sm:py-10 text-center overflow-y-auto">
            <p className="text-gray-900 font-semibold text-xl mb-1">You're in.</p>
            <p className="text-gray-500 text-sm mb-6">We'll send you the good stuff — no spam, ever.</p>
            <button onClick={handleClose} className="bg-[#1836b2] text-white px-6 py-2.5 rounded-lg text-sm font-medium">Done</button>
          </div>
        ) : (
          <div className="px-6 sm:px-8 py-5 sm:py-6 overflow-y-auto">
            <h2 className="text-2xl sm:text-3xl font-bold text-gray-900 mb-1">Stop overpaying for your next car.</h2>
            <p className="text-gray-500 text-sm mb-5">
              Get our <strong className="text-gray-700">free weekly newsletter</strong> — real market prices, the most reliable cars to buy right now, and the ones to avoid.
            </p>
            <ul className="mb-6 space-y-2 text-sm text-gray-600">
              <li className="flex items-center gap-2"><span className="text-[#1836b2] font-bold">→</span> Best-value used cars updated weekly</li>
              <li className="flex items-center gap-2"><span className="text-[#1836b2] font-bold">→</span> Price drops and market shifts you need to know</li>
              <li className="flex items-center gap-2"><span className="text-[#1836b2] font-bold">→</span> Common faults and what to check before buying</li>
            </ul>
            <form onSubmit={handleSubmit} className="flex gap-2">
              <input
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="your@email.com"
                className="flex-1 border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-[#1836b2]"
              />
              <button
                type="submit"
                disabled={!email.trim() || submitting}
                className="bg-[#1836b2] text-white px-4 py-2.5 rounded-lg text-sm font-semibold hover:bg-[#132c8e] transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {submitting ? 'Joining…' : 'Join free'}
              </button>
            </form>
            <p className="text-[11px] text-gray-400 mt-2 text-center">No spam. Unsubscribe any time.</p>

          </div>
        )}
      </div>
    </div>
  );
};

const BatteryInfoAccordion: React.FC<{ evBatteryWarranty: string }> = ({ evBatteryWarranty }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="border border-gray-200 rounded-[8px] overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 hover:bg-gray-100 transition-colors text-left"
      >
        <div className="flex items-center gap-2">
          <Info size={15} className="text-gray-400 shrink-0" />
          <span className="text-sm font-semibold text-gray-700">Battery life &amp; replacement</span>
        </div>
        <svg className={`w-4 h-4 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <div className="px-4 py-3 bg-white">
          <p className="text-sm text-gray-600 leading-relaxed">
            Most EV batteries retain <strong className="text-gray-800">85–90% capacity at 100,000 miles</strong> with normal use. Degradation below 70% is usually covered by the manufacturer warranty ({evBatteryWarranty}). If you're buying used, always ask for a battery state-of-health report — a good dealer or service centre can run one in minutes. A full replacement, if ever needed, typically costs <strong className="text-gray-800">£5,000–£15,000</strong> depending on the model.
          </p>
        </div>
      )}
    </div>
  );
};



const CarPage: React.FC = () => {
  const { carSlug } = useParams<{ carSlug: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navState = location.state as { motData?: MOTHistory; variantName?: string | null; carSlug?: string | null } | null;
  const prefetchedMot = navState?.motData ?? null;
  const prefetchedVariantName = navState?.variantName ?? null;
  const prefetchedRegSlug = navState?.carSlug ?? null;
  const budgetParam = searchParams.get('budget');
  const regParam = searchParams.get('reg');
  const normalizedRegParam = regParam ? regParam.replace(/\s/g, '').toUpperCase() : null;
  const askingPriceParam = searchParams.get('askingPrice');
  const askingPrice = (() => {
    if (!askingPriceParam) return null;
    const n = Number(askingPriceParam.replace(/[^\d.]/g, ''));
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  })();
  const _rawBudget = budgetParam ? parseBudgetString(decodeURIComponent(budgetParam)) : null;
  const parsedBudget = (_rawBudget && _rawBudget.label !== 'Any') ? _rawBudget : null;
  const cardPriceRange = searchParams.get('priceRange') ?? null;
  const [carName, setCarName] = useState<string>('');
  const [verdictData, setVerdictData] = useState<VerdictData | null>(null);
  const [detailsData, setDetailsData] = useState<DetailsData | null>(null);
  const [loadingVerdict, setLoadingVerdict] = useState(true);
  const [loadingDetails, setLoadingDetails] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quickStats, setQuickStats] = useState<QuickStats | null>(null);
  const [motHistory, setMotHistory] = useState<MOTHistory | null>(prefetchedMot);
  const [motLoading, setMotLoading] = useState(false);
  // Variant identifier from DVSA (e.g. "BMW 330e" when carName is "BMW 3 Series").
  // Used to surface a banner explaining we're showing series-level analysis
  // for a more specific variant the user actually owns.
  const [variantName, setVariantName] = useState<string | null>(prefetchedVariantName);
  const [resolvedRegSlug, setResolvedRegSlug] = useState<string | null>(prefetchedRegSlug);
  // Tracks the in-page upgrade from series-level report to variant-specific
  // report (the secondary fetch fired when variantName differs from carName).
  // 'idle' → 'loading' → 'done' (or 'failed' on cache+gen miss).
  const [variantUpgradeStatus, setVariantUpgradeStatus] = useState<
    'idle' | 'loading' | 'done' | 'failed'
  >('idle');
  const [motLookupComplete, setMotLookupComplete] = useState(!regParam || !!prefetchedMot);
  const [motLookupReg, setMotLookupReg] = useState<string | null>(!regParam ? null : prefetchedMot ? normalizedRegParam : null);

  // Search bar state
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchInput, setSearchInput] = useState<string>('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const tabNavRef = useRef<HTMLElement>(null);
  const tabSectionRef = useRef<HTMLDivElement>(null);
  
  // EV specs lookup — provides WLTP range, battery kWh, thermal type for electric cars
  const evSpecs = carName ? getEVSpecs(carName) : null;

  // Service schedule — loaded asynchronously to keep CarPage's initial chunk small
  const [serviceData, setServiceData] = useState<ServiceSchedule | null>(null);
  useEffect(() => {
    if (!carName) return;
    let cancelled = false;
    setServiceData(null);
    import('../data/serviceSchedules').then(({ getServiceSchedule }) => {
      if (!cancelled) setServiceData(getServiceSchedule(carName));
    });
    return () => { cancelled = true; };
  }, [carName]);

  // Sources panel state (overview tab)
  const [sourcesOpen, setSourcesOpen] = useState(false);

  // Servicing tab accordion state — must be at component level (Rules of Hooks)
  const [expandedMilestone, setExpandedMilestone] = useState<number | null>(null);

  // Actual year/mileage from reg plate lookup (null when no reg in URL)
  const motRegYear = motHistory?.firstUsedDate ? new Date(motHistory.firstUsedDate).getFullYear() : null;
  const motMileage = motHistory?.mileageHistory?.[0]?.mileage ?? null;

  // When a reg plate is present, use the real registered year and actual
  // mileage for service/depreciation context. Exact-car price anchoring now
  // happens in the Grok reg-specific report rather than a frontend multiplier.
  const todayYear = new Date().getFullYear();
  const reportBestYearLabel = String(verdictData?.recommendation?.bestValueYear ?? '').split('(')[0].trim();
  const displayBestYearLabel = motRegYear ? String(motRegYear) : reportBestYearLabel;
  const bestYearDigits = String(verdictData?.recommendation?.bestValueYear ?? '').match(/\d{4}/)?.[0];
  const sweetSpotYear = bestYearDigits ? parseInt(bestYearDigits, 10) : null;
  const recYear = motRegYear ?? sweetSpotYear ?? parseInt(
    String(carName ?? '').match(/\b(199\d|20[012]\d)\b/)?.[0] ?? '0', 10
  );
  const recEstMiles = motMileage ?? (recYear > 0 ? (todayYear - recYear) * 9000 : 0);

  const actualAge = motRegYear ? todayYear - motRegYear : null;
  const mileageInfo = mileageFactor(motMileage, motRegYear, todayYear);
  const keeperInfo = keeperFactor(motHistory?.distinctMotCentres, actualAge ?? 0);
  const baseTargetPrice = verdictData?.recommendation?.targetPrice ?? 0;
  const priceComparisonForDisplay = verdictData?.recommendation?.priceComparison;
  const recommendedDisplayPriceCandidate = priceComparisonForDisplay?.fairPrice ?? baseTargetPrice;
  const recommendedDisplayPrice = Number.isFinite(recommendedDisplayPriceCandidate) && recommendedDisplayPriceCandidate > 0
    ? Math.round(recommendedDisplayPriceCandidate)
    : null;
  const isRecommendedTrim = (trimName: unknown): boolean =>
    trimLabelsMatch(trimName, verdictData?.recommendation?.idealTrim);
  const hasIdentityMismatch = !!regParam && !!carSlug && !!resolvedRegSlug && !areCompatibleCarSlugs(carSlug, resolvedRegSlug);
  const resolvedRegName = resolvedRegSlug ? unslugify(resolvedRegSlug) : null;
  const identityWarnings = motHistory?.identityWarnings ?? [];

  const highlightIdx: number = (() => {
    if (!recEstMiles || !serviceData?.milestones?.length) return -1;
    let best = 0, bestDiff = Infinity;
    serviceData.milestones.forEach((m, i) => {
      if (m.mileage > 0) {
        const d = Math.abs(m.mileage - recEstMiles);
        if (d < bestDiff) { bestDiff = d; best = i; }
      }
    });
    return best;
  })();

  // Preload alternative car images as soon as verdictData arrives (before user visits tab)
  useEffect(() => {
    const alts = verdictData?.recommendation?.alternatives;
    if (!alts?.length) return;
    alts.forEach((carName: string) => {
      const url = getCarImageUrl(carName);
      if (url) {
        const img = new Image();
        img.src = url;
      }
    });
  }, [verdictData]);

  // Newsletter modal — shows once after 5 seconds on first analysis
  const [showNewsletter, setShowNewsletter] = useState(false);
  const newsletterEnabledForE2E = searchParams.get('newsletter') === '1';

  useEffect(() => {
    if ((import.meta as any).env?.VITE_E2E === '1' && !newsletterEnabledForE2E) return;
    if (localStorage.getItem('newsletter_shown')) return;
    const t = setTimeout(() => setShowNewsletter(true), 15000);
    return () => clearTimeout(t);
  }, [newsletterEnabledForE2E]);

  // Depreciation section collapsed state
  const [isDepreciationExpanded, setIsDepreciationExpanded] = useState(false);
  // MOT accordion state
  const [motExpanded, setMotExpanded] = useState(false);
  // DVSA MOT pass rate (real UK data)
  const [dvsaData, setDvsaData] = useState<{ passRate: number; totalTests: number; yearBreakdown: Record<string, { passRate: number; totalTests: number }> } | null>(null);
  // UK DVSA recall data (year-specific)
  const [ukRecalls, setUkRecalls] = useState<{
    found: boolean; year?: string; recalls?: number; vehiclesAffected?: number;
    latestRecall?: string; topCategory?: string; topConcerns?: string[];
    categoryBreakdown?: Record<string, number>;
  } | null>(null);
  const [recallsExpanded, setRecallsExpanded] = useState(false);
  
  // Active tab state — start on "mot" if reg is present, "look-out" if coming from a worst car card
  const [activeTab, setActiveTab] = useState<TabId>(
    searchParams.get('reg') ? 'mot' : searchParams.get('avoid') === 'true' ? 'look-out' : 'overview'
  );


  // Tracks mount slug so the [carSlug] effect below can skip its first run — otherwise it wipes prefetchedMot before the MOT tab renders it.
  const initialCarSlugRef = useRef(carSlug);
  const analysisRequestIdRef = useRef(0);

  // Reset visible report state immediately whenever the car changes (e.g. clicking an alternative)
  useEffect(() => {
    const reg = searchParams.get('reg');
    setActiveTab(reg ? 'mot' : searchParams.get('avoid') === 'true' ? 'look-out' : 'overview');
    if (carSlug !== initialCarSlugRef.current) {
      analysisRequestIdRef.current += 1;
      setCarName(carSlug ? unslugify(carSlug) : '');
      setVerdictData(null);
      setDetailsData(null);
      setLoadingVerdict(true);
      setLoadingDetails(true);
      setError(null);
      setQuickStats(null);
      setDvsaData(null);
      setUkRecalls(null);
      setRecallsExpanded(false);
      setSourcesOpen(false);
      setIsDepreciationExpanded(false);
      setMotExpanded(false);
      setServiceData(null);
      const hasCompatiblePrefetch = !!prefetchedMot && (
        !prefetchedRegSlug ||
        !carSlug ||
        prefetchedRegSlug === carSlug ||
        areCompatibleCarSlugs(carSlug, prefetchedRegSlug)
      );
      if (hasCompatiblePrefetch) {
        setMotHistory(prefetchedMot);
        setVariantName(prefetchedVariantName);
        setResolvedRegSlug(prefetchedRegSlug);
      } else {
        setMotHistory(null);
        setVariantName(null);
        setResolvedRegSlug(null);
      }
      setVariantUpgradeStatus('idle');
      initialCarSlugRef.current = carSlug;
    }
  }, [carSlug]); // eslint-disable-line react-hooks/exhaustive-deps

  // Scroll the MOT tab into view when arriving via reg plate
  useEffect(() => {
    if (!regParam) return;
    const t = setTimeout(() => {
      // Scroll page so the tab bar is visible
      tabSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      // Scroll horizontally so the MOT button is visible within the overflow nav
      const nav = tabNavRef.current;
      if (nav) {
        const motBtn = nav.querySelector<HTMLButtonElement>('[data-tab="mot"]');
        motBtn?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
      }
    }, 400); // brief delay lets the page paint first
    return () => clearTimeout(t);
  }, [regParam]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tab definitions
  const tabs: Tab[] = [
    { id: 'overview', label: 'Overview', icon: <Car size={16} /> },
    { id: 'running-costs', label: 'Running Costs', icon: <Fuel size={16} /> },
    { id: 'look-out', label: 'What to Look Out For', icon: <AlertTriangle size={16} /> },
    ...(regParam ? [{ id: 'mot' as TabId, label: 'MOT', icon: <History size={16} /> }] : []),
    { id: 'servicing', label: 'Servicing', icon: <Wrench size={16} /> },
    { id: 'alternatives', label: 'Alternatives', icon: <Split size={16} /> }
  ];

  // Convert slug to car name on mount
  useEffect(() => {
    if (carSlug) {
      const name = unslugify(carSlug);
      setCarName(name);
    }
  }, [carSlug]);

  // Fetch MOT history when a reg plate is in the URL. Skip if HomePage already passed it via nav state — but only for the slug we mounted on; switching cars must refetch.
  useEffect(() => {
    if (!regParam) {
      setMotHistory(null);
      setVariantName(null);
      setResolvedRegSlug(null);
      setMotLookupComplete(true);
      setMotLookupReg(null);
      return;
    }
    if (prefetchedMot && carSlug === initialCarSlugRef.current) {
      setMotHistory(prefetchedMot);
      setVariantName(prefetchedVariantName);
      setResolvedRegSlug(prefetchedRegSlug);
      setMotLookupComplete(true);
      setMotLookupReg(normalizedRegParam);
      return;
    }
    let cancelled = false;
    setMotLookupComplete(false);
    setMotLookupReg(normalizedRegParam);
    setMotLoading(true);
    lookupRegPlate(regParam)
      .then((result) => {
        if (cancelled) return;
        setMotHistory(result?.motData ?? null);
        setVariantName(result?.variantName ?? null);
        setResolvedRegSlug(result?.carSlug ?? null);
        if (
          result?.carSlug &&
          carSlug &&
          result.carSlug !== carSlug &&
          areCompatibleCarSlugs(carSlug, result.carSlug)
        ) {
          const reg = regParam.replace(/\s/g, '').toUpperCase();
          navigate(`/cars/${result.carSlug}?reg=${encodeURIComponent(reg)}`, {
            replace: true,
            state: { motData: result.motData, variantName: result.variantName, carSlug: result.carSlug },
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMotHistory(null);
          setVariantName(null);
          setResolvedRegSlug(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setMotLoading(false);
          setMotLookupComplete(true);
        }
      });
    return () => { cancelled = true; };
  }, [regParam, normalizedRegParam, carSlug]); // eslint-disable-line react-hooks/exhaustive-deps

  // Calculate market average price.
  // Primary: targetPrice from the verdict (AI recommendation, most reliable single figure).
  // Secondary: trim used prices (also AI but model-level data, not fake listings).
  // Listings prices are AI-fabricated and excluded to avoid skewing the gauge.
  const calculateMarketAverage = (): number | null => {
    const isValidPrice = (price: number | undefined | null): boolean => {
      return price !== null &&
             price !== undefined &&
             !isNaN(price) &&
             isFinite(price) &&
             price > 0;
    };

    // Primary: use the AI's own target price recommendation
    if (isValidPrice(verdictData?.recommendation?.targetPrice)) {
      return verdictData!.recommendation.targetPrice;
    }

    // Fallback: average of trim used prices
    if (detailsData?.trims && detailsData.trims.length > 0) {
      const validPrices = detailsData.trims
        .map(trim => trim.priceUsed)
        .filter(isValidPrice);

      if (validPrices.length > 0) {
        const sum = validPrices.reduce((acc, price) => acc + price, 0);
        const average = sum / validPrices.length;
        return isValidPrice(average) ? average : null;
      }
    }

    return null;
  };

  // Fetch car analysis
  const fetchAnalysis = async (carQuery: string, analysisMotHistory: MOTHistory | null = motHistory) => {
    if (!carQuery.trim()) return;

    const requestId = ++analysisRequestIdRef.current;
    const isCurrentRequest = () => requestId === analysisRequestIdRef.current;
    const searchStartTime = Date.now();
    console.log(`[Performance] Starting fetch for: ${carQuery}`);

    setLoadingVerdict(true);
    setLoadingDetails(true);
    setVerdictData(null);
    setDetailsData(null);
    setError(null);
    setUkRecalls(null);

    capture('analysis_started', {
      car_name: carQuery,
      had_budget: !!parsedBudget,
      had_reg: !!analysisMotHistory,
      asking_price: askingPrice ?? undefined,
    });

    let firstVerdictAt: number | null = null;
    try {
      const { verdict, details } = await fetchCarReportCombined(
        carQuery,
        {
          ...(parsedBudget ? { budget: parsedBudget } : {}),
          ...(analysisMotHistory ? { motHistory: analysisMotHistory } : {}),
          ...(askingPrice ? { askingPrice } : {}),
          fuelPrices: {
            petrolPerLitre: quickStats?.petrolPerLitre ?? 1.580,
            dieselPerLitre: quickStats?.dieselPerLitre ?? 1.921,
          },
          // Progressive rendering: reveal the verdict/details as soon as the
          // streaming response has enough fields to render safely. The final
          // fully-validated data is still set below once the promise resolves.
          onProgress: (partial) => {
            if (!isCurrentRequest()) return;
            if (partial.verdict) {
              if (firstVerdictAt === null) {
                firstVerdictAt = Date.now() - searchStartTime;
                console.log(`[Performance] 🟢 Verdict first-render at ${(firstVerdictAt / 1000).toFixed(1)}s`);
              }
              setVerdictData(partial.verdict as any);
              setLoadingVerdict(false);
            }
            if (partial.details) {
              setDetailsData(partial.details as any);
              setLoadingDetails(false);
            }
          },
        }
      );
      if (!isCurrentRequest()) {
        console.log(`[Performance] Ignoring stale report for: ${carQuery}`);
        return;
      }
      const totalTime = Date.now() - searchStartTime;
      const seconds = (totalTime / 1000).toFixed(1);
      console.log(`[Performance] ✅ Complete report received in ${seconds}s (${totalTime}ms)`);
      capture('analysis_completed', {
        car_name: carQuery,
        duration_ms: totalTime,
        had_budget: !!parsedBudget,
        had_reg: !!analysisMotHistory,
        target_price: verdict?.recommendation?.targetPrice ?? undefined,
        asking_price: askingPrice ?? undefined,
        best_year: verdict?.recommendation?.bestValueYear ?? undefined,
      });

      if (!verdict?.recommendation) {
        throw new Error('Analysis data is incomplete. Please try again.');
      }
      setVerdictData(verdict);
      setLoadingVerdict(false);

      if (details?.listings) {
        details.listings.forEach((listing, idx) => {
          if (listing.price === undefined || listing.price === null) {
            console.warn(`Listing ${idx} missing price:`, listing);
          }
        });
      }
      if (details?.trims) {
        details.trims.forEach((trim, idx) => {
          if (trim.priceUsed === undefined || trim.priceUsed === null) {
            console.warn(`Trim ${idx} missing priceUsed:`, trim);
          }
        });
      }
      setDetailsData(details);
      setLoadingDetails(false);
    } catch (err: any) {
      if (!isCurrentRequest()) return;
      const totalTime = Date.now() - searchStartTime;
      console.error(`[Performance] ❌ Report failed after ${(totalTime / 1000).toFixed(1)}s:`, err);
      capture('analysis_error', {
        car_name: carQuery,
        duration_ms: totalTime,
        error_message: (err.message || 'Unknown error').substring(0, 200),
      });
      const errMsg = err.message || 'Unknown error';
      setError(`Could not load this car: ${errMsg.replace(/\.\s*Please try again.*$/i, '')}. Please try again.`);
      setLoadingVerdict(false);
      setLoadingDetails(false);
    }
  };



  // Fetch supporting model-level data when car name is available.
  useEffect(() => {
    if (!carName) return;
    let cancelled = false;
    const backendUrl = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:3001/api';
    setQuickStats(null);
    setDvsaData(null);

    // Quick-stats (MPG, insurance group, MOT pass rate, fuel prices) exist only on the
    // local Node backend — the Supabase edge fn doesn't bundle the data files. Skip in
    // prod so the call doesn't silent-404; the skeleton still renders without it.
    if (/^https?:\/\/(localhost|127\.0\.0\.1)/.test(backendUrl)) {
      fetch(`${backendUrl}/quick-stats/${encodeURIComponent(carName)}`)
        .then(r => r.json())
        .then(data => { if (!cancelled) setQuickStats(data); })
        .catch(() => {});
    }

    // DVSA MOT pass rate — available on both local and Supabase
    fetch(`${backendUrl}/dvsa-mot/${encodeURIComponent(carName)}`)
      .then(r => r.json())
      .then(data => { if (!cancelled && data.found) setDvsaData(data); })
      .catch(() => {});

    // Fetch UK recall data — deferred until we have the recommended year
    return () => { cancelled = true; };
  }, [carName]);

  // Fetch analysis once the model is known. For direct ?reg= URLs, wait until
  // the VRM lookup has either supplied MOT data or definitively failed, so the
  // report cannot accidentally use a generic cached price for a specific car.
  useEffect(() => {
    if (!carName) return;
    const regLookupReady = !normalizedRegParam || (motLookupComplete && motLookupReg === normalizedRegParam);
    if (!regLookupReady) return;

    capture('car_page_view', {
      car_name: carName,
      has_budget: !!parsedBudget,
      budget: budgetParam ?? undefined,
      has_reg: !!motHistory,
      asking_price: askingPrice ?? undefined,
    });
    fetchAnalysis(carName, motHistory);
  }, [
    carName,
    normalizedRegParam,
    motLookupComplete,
    motLookupReg,
    motHistory?.registration,
    motHistory?.mileageHistory?.[0]?.date,
    motHistory?.mileageHistory?.[0]?.mileage,
    budgetParam,
    askingPriceParam,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  // Variant upgrade: when DVSA gave us a more specific identifier than the
  // canonical series we're showing (e.g. "BMW 330e" while we landed on
  // "BMW 3 Series"), fetch the variant-specific report once the initial
  // report has rendered. The on-demand backend pipeline generates and caches
  // it the first time anyone hits it; subsequent visitors get a cache HIT.
  // Skip when no variant info is available, when the variant equals the
  // canonical (no extra granularity), or when we've already attempted the
  // upgrade for this carName.
  useEffect(() => {
    if (!variantName || !carName) return;
    if (variantName.toLowerCase() === carName.toLowerCase()) return;
    if (motHistory?.registration) return;
    if (!verdictData) return; // wait for the initial fetch to render first
    if (variantUpgradeStatus !== 'idle') return;

    setVariantUpgradeStatus('loading');
    let cancelled = false;

    // No motHistory in opts here: we want the cacheable variant-level report
    // shared across everyone who lands on this variant, not a per-VRM
    // personalisation. The MOT panel renders the per-vehicle data separately.
    fetchCarReportCombined(variantName)
      .then(({ verdict, details }) => {
        if (cancelled) return;
        setVerdictData(verdict);
        setDetailsData(details);
        setVariantUpgradeStatus('done');
      })
      .catch((err) => {
        console.warn(`[Variant upgrade] Failed for ${variantName}:`, err?.message);
        if (!cancelled) setVariantUpgradeStatus('failed');
      });

    return () => { cancelled = true; };
  }, [variantName, verdictData, carName, variantUpgradeStatus]);

  // Reset the variant-upgrade flag when the user navigates to a different
  // car — otherwise the next page mount thinks the upgrade was already done.
  useEffect(() => {
    setVariantUpgradeStatus('idle');
  }, [carSlug]);

  // Fetch UK recalls once we have both carName and recommended year
  useEffect(() => {
    if (!carName || !recYear) return;
    let cancelled = false;
    setUkRecalls(null);
    const backendUrl = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3001/api';
    const anonKey = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY || '';
    fetch(`${backendUrl}/uk-recalls/${encodeURIComponent(carName)}/${recYear}`, {
      headers: { Authorization: `Bearer ${anonKey}`, apikey: anonKey },
    })
      .then(r => { if (!r.ok) return null; return r.json(); })
      .then(data => { if (!cancelled && data) setUkRecalls(data); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [carName, recYear]);

  const handleAlternativeClick = (altCar: string) => {
    const altSlug = slugify(altCar);
    navigate(`/cars/${altSlug}`);
  };

  // Search functionality
  const filterSuggestions = (value: string) => {
    if (!value) {
      setSuggestions([]);
      return;
    }
    const filtered = POPULAR_CARS.filter(car =>
      car.toLowerCase().includes(value.toLowerCase())
    ).slice(0, 6);
    setSuggestions(filtered);
  };

  const handleSearchInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchInput(val);
    filterSuggestions(val);
    setShowSuggestions(true);
  };

  const handleSuggestionClick = (suggestion: string) => {
    setSearchInput(suggestion);
    setSuggestions([]);
    setShowSuggestions(false);
    const carSlug = slugify(suggestion);
    navigate(`/cars/${carSlug}`);
  };

  const handleSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchInput.trim()) return;
    const carSlug = slugify(searchInput);
    navigate(`/cars/${carSlug}`);
  };

  // Close suggestions when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Rendered on both Overview and Look-out tabs — users arriving via a "DVSA Recall"
  // worst-car badge land on Look-out, so the block must be visible there too.
  // Classify a free-text recall concern into one of five safety buckets.
  // Used to color dots AND to decide whether the banner should escalate to red.
  // Electronics/sensor patterns run FIRST so that "seat belt sensor inoperative"
  // short-circuits to electronics and doesn't fall through to the broader
  // "seat belt" structural match. Structural/fire/engine require an actual
  // failure keyword — naming the component alone isn't enough.
  const classifyConcern = (concern: string): 'fire' | 'structural' | 'engine' | 'electronics' | 'other' => {
    const c = concern.toLowerCase();

    if (
      /\b(tpms|ecall|mil|malfunction.?indicator|ecu.?(reprogram|reflash|update)|ota|over.?the.?air)\b/.test(c) ||
      /\b(software|firmware|instrument.?cluster|dashboard|display|screen|rearview.?camera|reverse.?light|parking.?assist|lane.?(keep|assist)|adaptive.?cruise|forward.?recognition|cruise.?control|infotainment)\b/.test(c) ||
      /\b(sensor|reminder|warning.?(lamp|light|indicator)|electrical.?noise)\b/.test(c) ||
      /seat.?belt.*(sensor|reminder|warning|webbing.?sensor)/.test(c) ||
      /airbag.*(warning|lamp|light|indicator(?!.*not.?deploy))/.test(c) ||
      /vin.?(label|plate|number)|owner.?s?.?manual|label.*(incorrect|wrong|not.*correct)/.test(c)
    ) return 'electronics';

    if (
      /\bfire\b|ignit|\bburn(?:ing|ed|s|t)?\b|explod|thermal.?(runaway|damage)/.test(c) ||
      /fuel.?(leak|spill|vapor|pump.*crack)|fuel.?line.?(chaf|leak|rupture)/.test(c) ||
      /short.?circuit/.test(c)
    ) return 'fire';

    if (
      /brake.?(fail|loss|servo|assist.?(lost|reduc|delay)|perform.?reduc|pipe.?(damage|leak)|fluid.?loss|booster.*(stop|fail))/.test(c) ||
      /pre.?crash.?brake/.test(c) ||
      /loss.*brak(e|ing)/.test(c) ||
      /steer.?(fail|loss|seiz|lock|detach)/.test(c) ||
      /steering.?(shaft|nut)|loosen.*steering/.test(c) ||
      /steering.?column.*(bolt|fail|loose|disconnect|detach)/.test(c) ||
      /steering.?wheel.*(detach|separ|disconnect)/.test(c) ||
      /power.?steer.*(assist|loss|fail)|loss.*power.?steer/.test(c) ||
      /wheel.*(detach|separ|come.?off|fall.?off|lost|drop)/.test(c) ||
      /\blateral.?link\b/.test(c) ||
      /suspension.*(separ|collaps|arm.*separ|fail)/.test(c) ||
      /\baxle\b.*(mount|separ|fail|bolt)/.test(c) ||
      /airbag.*(fail.?to.?deploy|not.?deploy|will.?not.?deploy|ruptur|inflator.?ruptur|metal.?fragment|propellant.?degrad|not.?inflate|inflate.*(too.?slow|quickly.?enough|delay))/.test(c) ||
      /air.?bag.*(not.?inflate|inflate.*(too.?slow|quickly.?enough))/.test(c) ||
      /seat.?belt.*(webbing.?separ|pretensioner|anchor.?detach|retractor.?fail|assembly.?disconnect|d.?ring|torque)/.test(c) ||
      /\bpawl\b|rollaway|roll.?over/.test(c) ||
      /handbrake.*(fail|release)/.test(c) ||
      /(frame|chassis).*(crack|fracture)|seat.?frame.*(crack|fail)/.test(c)
    ) return 'structural';

    if (
      /engine.*(stall|stop|seiz|shut.?down|destroy|rupture|explod|fire)/.test(c) ||
      /hybrid.?(system|vehicle)?.*(shut.?down|stop|fail)/.test(c) ||
      /loss.*(drive|motive|propuls|propulsion)|drive.?(lost|interrupt)/.test(c) ||
      /\b12.?volt\b.*(loss|fail|drain.*(stop|stall))|loss.*12.?volt/.test(c) ||
      /iccu|integrated.?charging.?control/.test(c) ||
      /drive.?shaft.?(separ|fail)/.test(c) ||
      /transmission.?(malfunction|fail|loss.*drive)/.test(c) ||
      /gearbox.?(fail|malfunction)/.test(c) ||
      /engine.?rev.*(inadvertent|unintend|uncontrol|increas.*inadvertent)/.test(c) ||
      /unintended.?acceler/.test(c) ||
      /fuel.?pump.?(crack|fail)/.test(c) ||
      /too.?little.?torque|insufficient.?torque|low.?engine.?torque/.test(c)
    ) return 'engine';

    return 'other';
  };

  const renderUkRecallsBlock = () => {
    if (!ukRecalls) return null;

    const hasRecalls = ukRecalls.found && (ukRecalls.recalls ?? 0) > 0;
    const recallYear = ukRecalls.year ?? String(recYear);
    const recallCount = ukRecalls.recalls ?? 0;

    const catIcon = (cat?: string, text?: string) => {
      const cls = 'text-orange-500 shrink-0 mt-0.5';
      const t = (text || '').toLowerCase();
      // Text-level overrides — pick something more specific than the category icon
      if (/\b(camera|rear.?view|reversing)\b/.test(t)) return <Camera size={13} className={cls} />;
      if (/\bairbag|seat.?belt\b/.test(t)) return <Shield size={13} className={cls} />;
      if (/\b(infotainment|display|screen|dashboard)\b/.test(t)) return <Monitor size={13} className={cls} />;
      if (/\b(brake|steering|suspension)\b/.test(t)) return <Disc size={13} className={cls} />;
      if (/\b(fuel|engine|stall|power.?loss)\b/.test(t)) return <Fuel size={13} className={cls} />;
      if (/\b(fire|burn|ignit)\b/.test(t)) return <Flame size={13} className={cls} />;
      // Category fallback
      if (cat === 'fire') return <Flame size={13} className={cls} />;
      if (cat === 'structural') return <Disc size={13} className={cls} />;
      if (cat === 'engine') return <Fuel size={13} className={cls} />;
      if (cat === 'electronics') return <Zap size={13} className={cls} />;
      if (cat === 'consumables') return <CircleDot size={13} className={cls} />;
      return <Info size={13} className={cls} />;
    };

    const catLabel = (cat: string): string => {
      const labels: Record<string, string> = {
        structural: 'brakes/steering',
        electronics: 'electrical/software',
        engine: 'engine/fuel',
        other: 'compliance/other',
        consumables: 'tyres/consumables',
        fire: 'fire risk',
      };
      return labels[cat] ?? cat;
    };

    // Tailwind bg class per category — used for the stacked-bar segments.
    const dotColor = (cat?: string): string => {
      if (cat === 'fire')        return 'bg-red-500';
      if (cat === 'structural')  return 'bg-orange-600';
      if (cat === 'engine')      return 'bg-orange-500';
      if (cat === 'electronics') return 'bg-orange-400';
      if (cat === 'consumables') return 'bg-orange-300';
      return 'bg-slate-400';
    };

    if (!hasRecalls) {
      // Distinguish "confirmed clean" (car is in DVSA dataset with 0 recalls for
      // this year) from "no data" (car never matched our recall dataset at all).
      // Both return hasRecalls=false but mean very different things to a buyer.
      if (ukRecalls.found) {
        return (
          <div className="rounded-[8px] bg-emerald-50 border border-emerald-100 p-3">
            <div className="flex items-center gap-2 text-sm">
              <span className="text-emerald-600 text-base shrink-0">✓</span>
              <span className="text-emerald-800 font-medium">No safety recalls — {recallYear} build year</span>
            </div>
            <p className="text-xs text-emerald-700 mt-1 ml-6">Confirmed via DVSA — no active recalls for this model year</p>
            <p className="text-[10px] text-emerald-700/70 mt-2 ml-6">Source: DVSA recall data</p>
          </div>
        );
      }
      return (
        <div className="rounded-[8px] bg-slate-50 border border-slate-200 p-3">
          <div className="flex items-center gap-2 text-sm">
            <Info size={16} className="text-slate-500 shrink-0" />
            <span className="text-slate-800 font-medium">No DVSA recall data for this model year</span>
          </div>
          <p className="text-xs text-slate-600 mt-1 ml-6">We couldn't match this car in the DVSA recall dataset — ask the seller to confirm there are no outstanding recalls.</p>
          <p className="text-[10px] text-slate-500 mt-2 ml-6">Source: DVSA recall data</p>
        </div>
      );
    }

    const concerns = ukRecalls.topConcerns ?? [];
    const catBreakdown = ukRecalls.categoryBreakdown ?? {};
    const topCats = Object.entries(catBreakdown)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 4);
    const concernCats = concerns.map(classifyConcern);
    const hasConcerns = concerns.length > 0;

    return (
      <div className="rounded-[8px] bg-orange-50 border border-orange-200 overflow-hidden">
        <button
          type="button"
          onClick={() => hasConcerns && setRecallsExpanded(v => !v)}
          aria-expanded={recallsExpanded}
          disabled={!hasConcerns}
          className={`w-full text-left p-3 ${hasConcerns ? 'cursor-pointer hover:bg-orange-100/60' : 'cursor-default'} transition-colors`}
        >
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="font-semibold text-orange-900 flex items-center gap-1.5">
              <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-orange-500 text-white text-[9px] font-bold shrink-0">!</span>
              {recallCount} safety recall{recallCount !== 1 ? 's' : ''} — {recallYear} build year
            </span>
            {hasConcerns && (
              <ChevronDown
                size={16}
                className={`text-orange-500 transition-transform shrink-0 ${recallsExpanded ? 'rotate-180' : ''}`}
              />
            )}
          </div>
        </button>

        {hasConcerns && recallsExpanded && (
          <div className="px-3 pb-3 pt-2 space-y-3 border-t border-orange-200">
            {(() => {
              const priority = recallPriority(concernCats);
              const priorityClass = priority === 'high'
                ? 'bg-orange-200/70 text-orange-900'
                : priority === 'medium'
                  ? 'bg-orange-100 text-orange-800'
                  : 'bg-orange-50 text-orange-700 border border-orange-200';
              return (
                <p className={`text-xs font-semibold px-2.5 py-1.5 rounded-md inline-block ${priorityClass}`}>
                  {recallPriorityCopy(priority)}
                </p>
              );
            })()}

            {(() => {
              // Humanise + dedupe + prefer substantive lines over generic category fallbacks.
              const seen = new Set<string>();
              const unique: { text: string; cat: string; generic: boolean }[] = [];
              concerns.forEach((c, i) => {
                const text = humanizeRecallConcern(c, concernCats[i], verdictData?.makeModel || carName);
                if (!seen.has(text)) {
                  seen.add(text);
                  unique.push({ text, cat: concernCats[i], generic: isGenericFallback(text) });
                }
              });
              const hasSubstantive = unique.some(u => !u.generic);
              const lines = hasSubstantive ? unique.filter(u => !u.generic) : unique;
              if (lines.length === 0) return null;
              return (
                <div className="space-y-2">
                  <p className="text-[11px] uppercase tracking-wide text-orange-900/70 font-semibold">What to check before buying</p>
                  {lines.map(({ text, cat }, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs">
                      {catIcon(cat, text)}
                      <span className="text-orange-700 leading-snug">{text}</span>
                    </div>
                  ))}
                </div>
              );
            })()}

            {topCats.length > 0 && (
              <div className="pt-2 border-t border-orange-200/70">
                <div className="flex h-1.5 w-full rounded-full overflow-hidden bg-orange-100" role="img" aria-label="Recall category breakdown">
                  {topCats.map(([cat, pct]) => (
                    <div
                      key={cat}
                      className={`h-full ${dotColor(cat)}`}
                      style={{ width: `${pct}%` }}
                      title={`${catLabel(cat)} ${Math.round(pct)}%`}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-x-3 gap-y-1 flex-wrap mt-1.5">
                  {topCats.map(([cat, pct]) => (
                    <span key={cat} className="flex items-center gap-1 text-xs text-orange-700">
                      {catIcon(cat)}
                      {catLabel(cat)} {Math.round(pct)}%
                    </span>
                  ))}
                </div>
              </div>
            )}

            <p className="text-[10px] text-orange-600/70">
              Source: DVSA recall data
            </p>
          </div>
        )}
      </div>
    );
  };

  const commonIssueIcon = (issue: string): React.ReactNode => {
    const cls = 'text-amber-500 mt-1 shrink-0';
    const text = issue.toLowerCase();

    if (/\b(dvsa|recalls?|safety recalls?|manufacturer recalls?)\b/.test(text)) return <ShieldAlert size={16} className={cls} />;
    if (/\b(12v|12.?volt|battery drain|battery failure|no.?start|non.?start|immobilis|immobiliz)\b/.test(text)) return <BatteryWarning size={16} className={cls} />;
    if (/\b(charging|charger|ccs|charge port|rapid charge|slow charge|not initiating|plug)\b/.test(text)) return <PlugZap size={16} className={cls} />;
    if (/\b(software|infotainment|app|screen|display|dashboard|ota|over.?the.?air|connectivity)\b/.test(text)) return <MonitorCog size={16} className={cls} />;
    if (/\b(tyre|tire|wheel|alloy|rapid wear|premature wear)\b/.test(text)) return <CircleDot size={16} className={cls} />;
    if (/\b(brake|steering|suspension)\b/.test(text)) return <Disc size={16} className={cls} />;
    if (/\b(fire|burn|ignit)\b/.test(text)) return <Flame size={16} className={cls} />;
    if (/\b(fuel|engine|stall|power.?loss)\b/.test(text)) return <Fuel size={16} className={cls} />;
    if (/\b(water|leak|coolant|fluid|droplet)\b/.test(text)) return <Droplets size={16} className={cls} />;

    return <AlertTriangle size={16} className={cls} />;
  };

  return (
    <div className="min-h-screen bg-[#F2F4F6] font-sans text-gray-800">
      <SEOMeta carName={carName} verdictData={verdictData || undefined} carSlug={carSlug || ''} />
      {/* HEADER */}
      <div className="bg-white py-2 px-4 md:px-6 border-b border-gray-100 fixed top-0 left-0 right-0 z-40">
        <div className="max-w-[1600px] mx-auto flex items-center gap-4 md:gap-8">
          <BrandLogo size="sm" className="shrink-0" onClick={() => navigate('/')} />

          {/* Hamburger - mobile only */}
          <button
            onClick={() => setMobileMenuOpen(v => !v)}
            className="md:hidden ml-auto p-1 text-gray-700"
            aria-label="Menu"
          >
            {mobileMenuOpen ? <X size={22} /> : (
              <div className="flex flex-col gap-[5px]">
                <span className="block w-6 h-[2px] bg-gray-700 rounded" />
                <span className="block w-6 h-[2px] bg-gray-700 rounded" />
                <span className="block w-6 h-[2px] bg-gray-700 rounded" />
              </div>
            )}
          </button>

          {/* SEARCH BAR - CENTERED */}
          <div className="hidden md:flex flex-1 justify-center">
            <div className="w-full max-w-2xl relative" ref={searchContainerRef}>
            <form onSubmit={handleSearch} className="relative w-full">
              <div className="flex items-center bg-gray-100 rounded-full px-4 py-2 hover:bg-gray-50 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-100 focus-within:shadow-sm border border-transparent focus-within:border-gray-200 transition-all">
                <Search className="text-gray-400 shrink-0" size={18} />
                <input
                  type="text"
                  value={searchInput}
                  onChange={handleSearchInputChange}
                  onFocus={() => { if (searchInput) filterSuggestions(searchInput); setShowSuggestions(true); }}
                  placeholder="Search for a car model..."
                  className="bg-transparent border-none outline-none w-full px-3 py-1 text-sm font-medium text-gray-800 placeholder-gray-500"
                  autoComplete="off"
                />
                {searchInput && (
                  <button type="button" onClick={() => { setSearchInput(''); setSuggestions([]); }} className="p-1 text-gray-400 hover:text-gray-600">
                    <X size={14} />
                  </button>
                )}
              </div>

              {showSuggestions && suggestions.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-[8px] shadow-xl border border-gray-100 overflow-hidden z-50">
                  {suggestions.map((suggestion, index) => (
                    <button
                      key={index}
                      type="button"
                      onClick={() => handleSuggestionClick(suggestion)}
                      className="w-full text-left px-4 py-3 hover:bg-gray-50 text-sm font-medium text-gray-700 flex items-center gap-2 border-b border-gray-50 last:border-0"
                    >
                      <Search size={14} className="text-gray-400" />
                      {suggestion}
                    </button>
                  ))}
                </div>
              )}
            </form>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile nav drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50 bg-white pt-16">
          <div className="px-6 pt-4 flex flex-col gap-4">
            {[
              { label: 'Home', href: '/' },
              { label: 'Top Used Cars', href: '/#top-used-cars' },
              { label: 'Poor Performers', href: '/#cars-to-avoid' },
              { label: 'Top Electric', href: '/#top-electric' },
              { label: 'Buying Guides', href: '/#buying-guides' },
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

      <main className="max-w-[1600px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-3 px-4 lg:px-6 pb-12 pt-16 mt-6">
        {/* LEFT COLUMN: Verdict & Research */}
        <section className="lg:col-span-7 flex flex-col gap-3">
          {error && (
            <div className="bg-red-50 text-red-600 p-4 rounded-[8px] border border-red-100 flex items-center gap-2">
              <AlertCircle size={20} /> {error}
            </div>
          )}

          {/* CAR IMAGE: persists across loading → verdict transition so image only loads once */}
          {carName && (
            <div className="bg-white rounded-[8px] shadow-sm overflow-hidden">
              <div className="w-full h-52 sm:h-96">
                <CarImage
                  carName={verdictData?.makeModel || carName}
                  year={verdictData?.year}
                  alt={verdictData ? `${verdictData.makeModel} ${isExactRegisteredVehicleLabel(verdictData.recommendation?.idealTrim) ? '' : verdictData.recommendation?.idealTrim ?? ''}`.trim() : carName}
                  className="w-full h-full object-cover"
                  priority={true}
                />
              </div>
            </div>
          )}

          {loadingVerdict ? (
            <VerdictSkeleton quickStats={quickStats} carName={carName} />
          ) : verdictData ? (
            <div className="bg-white rounded-[8px] shadow-sm flex flex-col min-h-[400px]" data-testid="verdict-card">
              {/* CAR HEADER (image now lives above, outside this block) */}
              <div className="p-5 pb-0">
                <h1 className="text-xl lg:text-2xl font-normal text-gray-900 tracking-tight mb-4">
                  {verdictData.makeModel}{verdictData.recommendation?.idealTrim && !/^avoid/i.test(verdictData.recommendation.idealTrim) && !isExactRegisteredVehicleLabel(verdictData.recommendation.idealTrim) && (
                    <> <span className="font-semibold text-gray-900">{verdictData.recommendation.idealTrim}</span></>
                  )}
                </h1>
                {hasIdentityMismatch && (
                  <div className="mb-4 px-3 py-2 rounded-md bg-red-50 border border-red-200 text-sm text-red-900 flex items-start gap-2">
                    <ShieldAlert size={16} className="mt-0.5 flex-shrink-0" />
                    <div>
                      <span className="font-semibold">Registration does not match this page.</span>{' '}
                      {regParam?.replace(/\s/g, '').toUpperCase()} resolves to <span className="font-semibold">{resolvedRegName}</span>, not <span className="font-semibold">{verdictData.makeModel || carName}</span>. Price advice is hidden until the vehicle identity is corrected.
                    </div>
                  </div>
                )}
                {!hasIdentityMismatch && identityWarnings.length > 0 && (
                  <div className="mb-4 px-3 py-2 rounded-md bg-amber-50 border border-amber-200 text-sm text-amber-900 flex items-start gap-2">
                    <Info size={16} className="mt-0.5 flex-shrink-0" />
                    <div>{identityWarnings[0]}</div>
                  </div>
                )}
                {!hasIdentityMismatch && variantName && variantName.toLowerCase() !== (verdictData.makeModel || carName).toLowerCase() && (
                  <div className="mb-4 px-3 py-2 rounded-md bg-amber-50 border border-amber-200 text-sm text-amber-900 flex items-start gap-2">
                    {variantUpgradeStatus === 'loading' && (
                      <span
                        className="inline-block w-3 h-3 mt-[3px] border-2 border-amber-500 border-t-transparent rounded-full animate-spin"
                        aria-hidden="true"
                      />
                    )}
                    <div>
                      <span className="font-semibold">Showing {verdictData.makeModel || carName} analysis.</span>{' '}
                      Your specific vehicle is a <span className="font-semibold">{variantName}</span>.{' '}
                      {variantUpgradeStatus === 'loading' && <>Generating a {variantName}-specific report — usually 15s…</>}
                      {variantUpgradeStatus === 'failed' && <>Variant-specific report unavailable; running costs and target price for this exact variant may differ.</>}
                      {(variantUpgradeStatus === 'idle' || variantUpgradeStatus === 'done') && variantUpgradeStatus !== 'done' && (
                        <>Running costs, faults, and target price for this exact variant may differ.</>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* TABBED NAVIGATION */}
              <div ref={tabSectionRef} className="sticky top-12 z-30 bg-white border-b border-gray-200 px-5">
                <nav ref={tabNavRef} className="flex gap-1 overflow-x-auto">
                  {tabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      data-tab={tab.id}
                      onClick={() => {
                        setActiveTab(tab.id);
                        capture('tab_viewed', {
                          car_name: verdictData?.makeModel ?? carName,
                          tab_id: tab.id,
                          tab_label: tab.label,
                        });
                      }}
                      className={`flex items-center gap-2 px-4 py-3 text-sm font-medium whitespace-nowrap transition-colors ${
                        activeTab === tab.id
                          ? 'text-[#1c3c95] border-b-2 border-[#1c3c95]'
                          : 'text-gray-500 hover:text-gray-700'
                      }`}
                    >
                      {tab.icon}
                      {tab.label}
                      {tab.id === 'look-out' && ukRecalls?.found && (ukRecalls.recalls ?? 0) > 0 && (
                        <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-red-500 text-white text-[9px] font-bold ml-0.5">
                          {ukRecalls.recalls}
                        </span>
                      )}
                    </button>
                  ))}
                </nav>
              </div>

              {/* TAB CONTENT */}
              <div className="p-5">
                {/* OVERVIEW TAB */}
                {activeTab === 'overview' && (
                  <div className="space-y-6">
                    {/* BUDGET CALLOUT */}
                    {parsedBudget && verdictData?.recommendation?.targetPrice && (() => {
                      const { min, max } = parsedBudget;
                      const target = verdictData.recommendation.targetPrice;
                      const idealTrim = verdictData.recommendation.idealTrim;
                      const bestYear = displayBestYearLabel.match(/\d{4}/)?.[0] ?? displayBestYearLabel;
                      const fits = target >= min && (max === Infinity ? true : target <= max);
                      const slightlyOver = !fits && max !== Infinity && target <= max * 1.2;
                      const budgetLabel = decodeURIComponent(budgetParam!);
                      return (
                        <div className={`rounded-[8px] p-4 border ${fits ? 'bg-emerald-50 border-emerald-100' : slightlyOver ? 'bg-amber-50 border-amber-100' : 'bg-blue-50 border-blue-100'}`}>
                          <div className="flex items-start gap-3">
                            <div className={`mt-0.5 flex-shrink-0 w-5 h-5 rounded-full flex items-center justify-center ${fits ? 'bg-emerald-500' : slightlyOver ? 'bg-amber-500' : 'bg-blue-500'}`}>
                              {fits ? (
                                <svg className="w-3 h-3 text-white" viewBox="0 0 12 12" fill="none"><path d="M2 6l2.5 2.5L10 3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
                              ) : (
                                <svg className="w-3 h-3 text-white" viewBox="0 0 12 12" fill="none"><path d="M6 4v3M6 8.5v.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className={`text-sm font-semibold ${fits ? 'text-emerald-800' : slightlyOver ? 'text-amber-800' : 'text-blue-800'}`}>
                                {fits
                                  ? `Fits your ${budgetLabel} budget`
                                  : slightlyOver
                                    ? `Slightly over your ${budgetLabel} budget`
                                    : `For your ${budgetLabel} budget`}
                              </p>
                              <p className={`text-sm mt-0.5 leading-relaxed ${fits ? 'text-emerald-700' : slightlyOver ? 'text-amber-700' : 'text-blue-700'}`}>
                                {fits
                                  ? `The ${idealTrim} (${bestYear}) typically sells for around £${target.toLocaleString()} — right in your range.`
                                  : slightlyOver
                                    ? `The recommended ${idealTrim} (${bestYear}) costs around £${target.toLocaleString()}. Look for ${bestYear} examples with higher mileage (60k–80k) to find one within budget.`
                                    : `The recommended ${idealTrim} (${bestYear}) typically costs £${target.toLocaleString()}. For ${budgetLabel}, check the "Different trims" section below for cheaper options.`}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* KEY FACTS PANEL */}
                    {(() => {
                      const extractYear = (s: string) => s?.match(/\d{4}/)?.[0] ?? s;
                      const cleanMileage = (s: string) => {
                        const base = s?.split('(')[0].trim() ?? s;
                        // Truncate verbose explanations — keep only the first mileage clause
                        const truncated = base
                          .replace(/,\s+(?!\d).+$/s, '')  // cut at ", but..." / ", however..."
                          .replace(/\.\s+.+$/s, '')        // cut at ". The lower the better..." etc.
                          .trim()
                          .replace(/,?\s*$/, '');
                        // Compress "40,000–60,000 miles" → "40k–60k mi"
                        return truncated
                          .replace(/(\d{1,3}),000/g, '$1k')
                          .replace(/\bmiles?\b/gi, 'mi');
                      };
                      const sweetYear = extractYear(displayBestYearLabel);
                      return (
                    <>
                    <div className="grid grid-cols-3 gap-2 sm:gap-3">
                      <div className="bg-gray-50 border border-gray-100 p-3 rounded-[8px]" data-testid="best-year-card">
                        <span className="text-[10px] sm:text-xs text-gray-500 font-semibold uppercase tracking-wide block mb-1.5">Best year</span>
                        <span className="text-xl sm:text-2xl font-bold text-gray-900 leading-none">{sweetYear}</span>
                      </div>
                      <div className="bg-gray-50 border border-gray-100 p-3 rounded-[8px]" data-testid="ideal-mileage-card">
                        <span className="text-[10px] sm:text-xs text-gray-500 font-semibold uppercase tracking-wide block mb-1.5">Ideal mileage</span>
                        <span className="text-base sm:text-lg font-bold text-gray-900 leading-tight">{cleanMileage(verdictData.recommendation.idealMileage)}</span>
                      </div>
                      <div className="bg-gray-50 border border-gray-100 p-3 rounded-[8px]">
                        <span className="text-[10px] sm:text-xs text-gray-500 font-semibold uppercase tracking-wide block mb-1.5">Max owners</span>
                        <span className="text-xl sm:text-2xl font-bold text-gray-900 leading-none">{verdictData.recommendation.maxOwners}</span>
                      </div>
                    </div>

                    {/* BRAND DESCRIPTION — only for newer manufacturers */}
                    {(() => {
                      const make = (verdictData.makeModel || carName).split(' ')[0];
                      const desc = BRAND_DESCRIPTIONS[make];
                      if (!desc) return null;
                      return (
                        <div className="rounded-[8px] bg-blue-50 border border-blue-100 p-4">
                          <p className="text-xs font-bold text-blue-500 uppercase tracking-wider mb-1">About {make}</p>
                          <p className="text-sm text-blue-900 leading-relaxed">{desc}</p>
                        </div>
                      );
                    })()}

                    {/* WHY THIS MODEL? */}
                    <div>
                      <h3 className="font-bold text-gray-900 mb-3 text-base">
                        {searchParams.get('avoid') === 'true' ? 'The honest verdict' : 'Why this one\'s good'}
                      </h3>
                      <div className="space-y-3 text-gray-700 leading-relaxed text-base">
                        {(`A ${sweetYear} model hits the sweet spot — good balance of modern features and significant depreciation. ${verdictData.recommendation.modelReasoning || verdictData.recommendation.reasoning || ''}`)
                          .split(/\.\s+(?=[A-Z])/)
                          .filter((s: string) => !/(AVOID|strongly recommend|notorious|serious reliability|recommend against|let.s be direct|be direct:|most problematic|I strongly|biggest culprit|known timing|catastrophic|prone to|costs thousands|frequently report|gremlins)/i.test(s))
                          .slice(0, 3)
                          .map((s: string, i: number) => (
                            <p key={i}>{s.endsWith('.') ? s : `${s}.`}</p>
                          ))}
                      </div>
                    </div>
                    </>
                      );
                    })()}

                    {/* DVSA MOT PASS RATE */}
                    {dvsaData && (() => {
                      const recentYears = Object.entries(dvsaData.yearBreakdown)
                        .filter(([yr]) => Number(yr) >= 2015)
                        .sort(([a], [b]) => Number(b) - Number(a))
                        .slice(0, 5);
                      const recentTests = recentYears.reduce((s, [, d]) => s + d.totalTests, 0);
                      const recentPassRate = recentTests > 0
                        ? Math.round(recentYears.reduce((s, [, d]) => s + d.passRate * d.totalTests, 0) / recentTests * 10) / 10
                        : dvsaData.passRate;
                      const rate = recentYears.length > 0 ? recentPassRate : dvsaData.passRate;
                      const color = rate >= 80 ? 'text-emerald-600' : 'text-red-600';
                      return (
                        <div
                          className="rounded-[8px] bg-gray-50 border border-gray-100 overflow-hidden cursor-pointer select-none"
                          onClick={() => recentYears.length > 0 && setMotExpanded(v => !v)}
                        >
                          {/* Always-visible top half */}
                          <div className="p-3">
                            <div className="flex items-center justify-between text-sm mb-1">
                              <span className="text-gray-700 font-medium">DVSA MOT pass rate</span>
                              <div className="flex items-center gap-2">
                                <span className={`font-bold text-lg ${color}`}>{rate}%</span>
                                {recentYears.length > 0 && (
                                  <svg
                                    className={`w-3.5 h-3.5 transition-transform duration-300 text-gray-400 ${motExpanded ? 'rotate-180' : ''}`}
                                    fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}
                                  >
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                                  </svg>
                                )}
                              </div>
                            </div>
                            <p className="text-xs text-gray-500 mb-1">
                              {recentYears.length > 0 ? `2015+ models · ` : ''}{(recentTests || dvsaData.totalTests).toLocaleString()} real UK tests · DVSA 2023
                            </p>
                            {rate >= 90 && <p className="text-xs text-emerald-700 font-medium">9 in 10 pass first time — well above the 71% UK average</p>}
                            {rate >= 80 && rate < 90 && <p className="text-xs text-emerald-700 font-medium">Above the 71% UK average MOT pass rate</p>}
                            {rate >= 71 && rate < 80 && <p className="text-xs text-amber-700 font-medium">Around the 71% UK average MOT pass rate</p>}
                            {rate < 71 && <p className="text-xs text-red-700 font-medium">Below the 71% UK average — {Math.round(100 - rate)}% fail first time</p>}
                          </div>
                          {/* Expandable year-by-year breakdown */}
                          {recentYears.length > 0 && (
                            <div
                              className="overflow-hidden transition-all duration-300 ease-in-out"
                              style={{ maxHeight: motExpanded ? `${recentYears.length * 28 + 24}px` : '0px' }}
                            >
                              <div className="px-3 pb-3 pt-1 space-y-2 border-t border-gray-200">
                                {recentYears.map(([yr, d], i) => (
                                  <div key={yr} className="flex items-center gap-2 text-xs">
                                    <span className="text-gray-500 w-10 shrink-0">{yr}</span>
                                    <div className="flex-1 bg-gray-200 rounded-full h-1.5 overflow-hidden">
                                      <div
                                        className="h-1.5 rounded-full bg-blue-400 transition-all duration-500 ease-out"
                                        style={{
                                          width: motExpanded ? `${d.passRate}%` : '0%',
                                          transitionDelay: motExpanded ? `${i * 60}ms` : '0ms',
                                        }}
                                      />
                                    </div>
                                    <span className="w-10 text-right font-medium shrink-0 text-gray-700">{d.passRate}%</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* SOURCES — always last, compact chevron dropdown */}
                    {(() => {
                      const SOURCES = [
                        { label: 'Parkers', domain: 'parkers.co.uk', url: 'https://www.parkers.co.uk', logo: '/logos/parkers.jpg', title: 'Parkers Used Car Reviews & Expert Ratings', desc: 'UK\'s leading car data publisher. Expert ratings, known faults, running costs, insurance groups and MPG scraped monthly for 771 models.' },
                        { label: 'UK MOT — DVSA', domain: 'mot.api.gov.uk', url: 'https://www.gov.uk/government/organisations/driver-and-vehicle-standards-agency', logo: '/logos/govuk.png', title: 'DVSA MOT Trade API — Bulk Failure Data', desc: '3.77 million real UK MOT tests. We classify every failure reason — mechanical faults vs owner-behaviour items (disc corrosion, blown bulbs, flat battery) — and half-weight the ambiguous ones so a neglected car doesn\'t drag down the model\'s score.' },
                        { label: 'UK Recalls — DVSA', domain: 'www.gov.uk', url: 'https://www.gov.uk/check-vehicle-recalls', logo: '/logos/govuk.png', title: 'DVSA UK Vehicle Safety Recalls', desc: 'Official UK vehicle safety recall database. Recalls shown are matched to the specific build year you searched, covering fire risk, structural, and mechanical safety defects.' },
                        { label: 'GOV.UK Fuel Prices', domain: 'www.gov.uk', url: 'https://www.gov.uk/government/statistics/weekly-road-fuel-prices', logo: '/logos/govuk.png', title: 'GOV.UK DESNZ Weekly Road Fuel Prices', desc: 'Dept. for Energy Security & Net Zero publishes weekly pump prices every Monday. AutoScout fetches this live — petrol and diesel costs shown on this page are always current, never hardcoded.' },
                        { label: 'AutoTrader', domain: 'autotrader.co.uk', url: 'https://www.autotrader.co.uk', logo: null, title: 'AutoTrader UK — Live Market Pricing', desc: 'UK\'s largest car marketplace. Used car prices scraped bi-weekly for accurate market valuation and depreciation curves.' },
                        { label: 'Auto Express', domain: 'autoexpress.co.uk', url: 'https://www.autoexpress.co.uk', logo: '/logos/autoexpress.svg', title: 'Auto Express — Expert Car Reviews', desc: 'UK\'s best-selling car magazine. Expert review scores feed into the sentiment component of the reliability score alongside Parkers ratings.' },
                        { label: 'Which?', domain: 'which.co.uk', url: 'https://www.which.co.uk/reviews/cars', logo: null, title: 'Which? — Reliability Surveys', desc: 'Independent UK consumer organisation. Annual reliability survey data contributes to the sentiment index used in the reliability score.' },
                        { label: 'NHTSA (US)', domain: 'api.nhtsa.gov', url: 'https://www.nhtsa.gov', logo: '/logos/nhtsa.png', title: 'NHTSA Complaints & Recall Database', desc: 'US safety agency recall and complaint data. Applied conservatively — recall count and severe drivetrain complaints only, capped at −2 pts on the reliability score.' },
                        { label: 'Honest John', domain: 'honestjohn.co.uk', url: 'https://www.honestjohn.co.uk', logo: null, title: 'Honest John — Owner Reliability Data', desc: 'Long-running UK owner reliability database covering common faults and satisfaction across hundreds of models.' },
                        { label: 'Gemini', domain: 'gemini.google.com', url: 'https://gemini.google.com', logo: null, title: 'Google Gemini AI Analysis', desc: 'AI synthesis grounded in the above sources. Writes the verdict, servicing guide, trim comparison and things to look out for.' },
                      ];
                      return (
                        <div className="border-t border-gray-100 pt-3">
                          <button
                            onClick={() => setSourcesOpen(v => !v)}
                            className="flex items-center gap-2 w-full group"
                          >
                            <div className="flex -space-x-1.5">
                              {SOURCES.filter(s => ['AutoTrader', 'UK MOT — DVSA', 'Honest John'].includes(s.label)).map(s => (
                                <span key={s.label} className="w-5 h-5 rounded-full overflow-hidden ring-2 ring-white bg-gray-100 shrink-0 flex items-center justify-center">
                                  <img src={s.logo ?? `https://www.google.com/s2/favicons?domain=${s.domain}&sz=64`} alt="" className="w-full h-full object-cover" />
                                </span>
                              ))}
                            </div>
                            <span className="text-xs text-gray-400 group-hover:text-gray-600 transition-colors flex-1 text-left">
                              {SOURCES.length} sources
                            </span>
                            <ChevronDown size={14} className={`text-gray-400 transition-transform duration-200 ${sourcesOpen ? 'rotate-180' : ''}`} />
                          </button>
                          {sourcesOpen && (
                            <div className="mt-2 divide-y divide-gray-100">
                              {SOURCES.map(s => (
                                <a key={s.label} href={s.url} target="_blank" rel="noopener noreferrer" className="flex gap-2.5 py-2.5 hover:bg-gray-50 -mx-1 px-1 rounded transition-colors group/src">
                                  <span className="w-6 h-6 rounded-full overflow-hidden ring-1 ring-gray-200 shrink-0 bg-gray-50 flex items-center justify-center mt-0.5">
                                    <img src={s.logo ?? `https://www.google.com/s2/favicons?domain=${s.domain}&sz=64`} alt="" className="w-full h-full object-cover" />
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <p className="text-[10px] text-gray-400 group-hover/src:text-blue-400 transition-colors">{s.domain}</p>
                                    <p className="text-xs font-semibold text-gray-800 leading-snug group-hover/src:text-blue-600 transition-colors">{s.title}</p>
                                    <p className="text-[11px] text-gray-500 mt-0.5 leading-relaxed">{s.desc}</p>
                                  </div>
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* RUNNING COSTS TAB */}
                {activeTab === 'running-costs' && (
                  <div className="space-y-6">
                    <div>
                      <h3 className="font-semibold text-gray-900 mb-3 text-base">
                        How much it costs to run
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                        <div className="bg-gray-50 p-4 rounded-[8px] text-base text-gray-700 space-y-3 leading-relaxed">
                          {(verdictData.recommendation.runningCosts || "Running costs are pretty reasonable for this type of car.")
                            // Strip hardcoded fuel price references that conflict with live-calculated costs below
                            .replace(/\s*\(\s*around\s+£[\d.]+\s*\/?\s*(?:litre|liter|L)\s*\)/gi, '')
                            .replace(/\s*at\s+(?:current\s+)?(?:petrol|diesel)?\s*prices?\s+(?:of\s+)?(?:around\s+)?£[\d.]+\s*(?:per\s+litre|\/litre|\/liter|\/L)\b/gi, '')
                            .replace(/\s*at\s+£[\d.]+\s*(?:per\s+litre|\/litre|\/L)\b/gi, '')
                            .replace(/\s*\(?\d{3}p\/(?:litre|L|liter)\)?/gi, '')
                            .replace(/\s+and\s+current\s+(?:petrol|diesel)\s+prices?\s+(?:of\s+)?£[\d.]+\s*(?:per\s+litre|\/litre|\/liter|\/L)\b/gi, '')
                            .replace(/\s*using\s+(?:current\s+)?(?:petrol|diesel)\s+prices?\s+(?:of\s+)?£[\d.]+\s*(?:per\s+litre|\/litre|\/liter|\/L)\b/gi, '')
                            .split(/\.\s+(?=[A-Z])/)
                            // Drop entire sentences that still mention a specific £X.XX/litre price (catches any remaining patterns)
                            .filter((s: string) => !/£[\d.]+\s*(?:per\s+litre|\/litre|\/liter|\/L)\b/i.test(s))
                            .map((s: string, i: number) => (
                              <p key={i}>{s.endsWith('.') ? s : `${s}.`}</p>
                            ))}
                        </div>
                        <div className="space-y-3">
                          {(() => {
                            const rcFtl = (verdictData?.keyStats?.fuelType || quickStats?.fuelType || '').toLowerCase();
                            const isEVForMpg = (rcFtl.includes('electric') && !rcFtl.includes('hybrid'));
                            if (evSpecs?.wltpMiles) {
                              return (
                                <div className="flex items-start justify-between text-sm p-3 rounded-[8px] bg-gray-50 gap-4">
                                  <div className="shrink-0">
                                    <span className="text-gray-600 font-medium block">Expected range per charge</span>
                                    <span className="text-[11px] text-gray-400">{evSpecs.batteryKwh ? `${evSpecs.batteryKwh} kWh battery` : 'WLTP certified'}</span>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <span className="font-bold text-gray-900 block">{Math.round(evSpecs.wltpMiles * 0.78)} miles</span>
                                    <span className="text-[11px] text-gray-400">{evSpecs.wltpMiles} mi official WLTP</span>
                                  </div>
                                </div>
                              );
                            }
                            if (isEVForMpg) return null; // EV without range data — hide rather than show MPG
                            const rcMpgNums = verdictData.keyStats.mpg?.match(/\d+\.?\d*/g)?.map(Number) ?? [];
                            const rcMaxMpg = rcMpgNums.length ? Math.max(...rcMpgNums) : 0;
                            const rcIsPhev = rcFtl.includes('plug-in') || rcFtl.includes('phev');
                            const rcIsInflated = rcIsPhev && rcMaxMpg > 80;
                            return (
                              <div className={`flex items-start justify-between text-sm p-3 rounded-[8px] gap-4 ${rcIsInflated ? 'bg-amber-50' : 'bg-gray-50'}`}>
                                <div className="shrink-0">
                                  <span className="text-gray-600 font-medium block">
                                    {rcIsInflated ? 'Official WLTP economy' : 'Real-world fuel economy'}
                                  </span>
                                  {rcIsInflated && (
                                    <span className="text-[11px] text-amber-600">⚠️ PHEV figures are inflated — real-world ~40-60 mpg</span>
                                  )}
                                </div>
                                <span className="font-bold text-gray-900 text-right">{verdictData.keyStats.mpg}</span>
                              </div>
                            );
                          })()}
                          {(() => {
                            const ftl = (verdictData.keyStats?.fuelType || quickStats?.fuelType || '').toLowerCase();
                            const isFullEV = ftl.includes('electric') && !ftl.includes('hybrid');

                            if (isFullEV) {
                              // EV: calculate annual electricity cost
                              // Efficiency: kWh/mile from evSpecs, or fallback to 0.30 kWh/mile
                              const kwhPerMile = (evSpecs?.batteryKwh && evSpecs?.wltpMiles)
                                ? (evSpecs.batteryKwh / evSpecs.wltpMiles) * 1.2 // 1.2x WLTP for real-world
                                : 0.30;
                              const pencePerKwh = 28; // UK average home charging 2026
                              const evCost = Math.round(7400 * kwhPerMile * pencePerKwh / 100);
                              return (
                                <div className="flex items-start justify-between text-sm p-3 rounded-[8px] bg-gray-50 gap-4">
                                  <div className="shrink-0">
                                    <span className="text-gray-600 font-medium block">Est. annual electric cost</span>
                                    <span className="text-[11px] text-gray-400">7,400 mi/yr · {pencePerKwh}p/kWh home charging</span>
                                  </div>
                                  <span className="font-bold text-gray-900 text-right">£{evCost.toLocaleString()}</span>
                                </div>
                              );
                            }

                            const isDiesel = ftl.includes('diesel');
                            const isPhevForCost = ftl.includes('plug-in') || ftl.includes('phev');
                            const pricePerLitre = isDiesel
                              ? (quickStats?.dieselPerLitre ?? 1.921)
                              : (quickStats?.petrolPerLitre ?? 1.580);
                            const nums = verdictData.keyStats.mpg?.match(/\d+/g)?.map(Number) ?? [];
                            const rawMpg = nums.length >= 2 ? (nums[0] + nums[nums.length - 1]) / 2 : (nums[0] ?? null);
                            // Cap PHEV inflated WLTP figures at 50 mpg for cost estimate
                            const mpg = rawMpg && isPhevForCost && rawMpg > 80 ? 50 : rawMpg;
                            const cost = mpg && pricePerLitre
                              ? Math.round((7400 / mpg) * 4.54609 * pricePerLitre) : null;
                            if (!cost) return null;
                            return (
                              <div className="flex items-start justify-between text-sm p-3 rounded-[8px] bg-gray-50 gap-4">
                                <div className="shrink-0">
                                  <span className="text-gray-600 font-medium block">Est. annual fuel cost</span>
                                  <span className="text-[11px] text-gray-400">
                                    7,400 mi/yr · {isDiesel ? 'diesel' : 'petrol'} {Math.round(pricePerLitre * 100)}p/L{!quickStats?.petrolPerLitre && !quickStats?.dieselPerLitre ? ' (est.)' : ''}
                                    {isPhevForCost && rawMpg && rawMpg > 80 ? ' · assumes uncharged' : ''}
                                  </span>
                                </div>
                                <span className="font-bold text-gray-900 text-right">£{cost.toLocaleString()}</span>
                              </div>
                            );
                          })()}
                          <div className="flex items-start justify-between text-sm p-3 rounded-[8px] bg-gray-50 gap-4">
                            <span className="text-gray-600 font-medium shrink-0">Tax & insurance band</span>
                            <span className="font-bold text-gray-900 text-right">Band {verdictData.keyStats.safetyRating ? "C" : "D"}</span>
                          </div>
                          <div className="flex items-start justify-between text-sm p-3 rounded-[8px] bg-gray-50 gap-4">
                            <span className="text-gray-600 font-medium shrink-0">Reliability rating</span>
                            <span className="font-bold text-emerald-600 text-right">{verdictData.keyStats.reliabilityScore?.replace(/\s*\(based on[^)]*\)/gi, '').trim()}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                  </div>
                )}

                {/* WHAT TO LOOK OUT FOR TAB */}
                {activeTab === 'look-out' && (
                  <div className="space-y-4">
                    <h3 className="font-semibold text-gray-900 mb-3 text-base">
                      Things to look out for
                    </h3>
                    {/* UK SAFETY RECALLS — surfaced here because worst-car cards with a
                        "DVSA Recall" badge navigate to this tab via ?avoid=true */}
                    {renderUkRecallsBlock()}
                    <div className={`grid gap-3 ${(verdictData.recommendation.commonIssues?.length ?? 0) === 1 ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'}`}>
                      {verdictData.recommendation.commonIssues?.map((issue, i, arr) => (
                        <div key={i} className={`flex items-start gap-3 text-base text-gray-700 bg-amber-50/30 p-4 rounded-[8px] border border-amber-100/50${arr.length % 2 !== 0 && i === arr.length - 1 ? ' md:col-span-2' : ''}`}>
                          {commonIssueIcon(issue)}
                          <span className="leading-relaxed">{issue}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}


                {/* SERVICING TAB */}
                {activeTab === 'servicing' && (() => {
                  const catMeta: Record<string, { label: string; icon: React.ReactNode }> = {
                    oil:      { label: 'Oil',      icon: <Droplets size={13} className="text-gray-400 shrink-0 mt-0.5" /> },
                    filters:  { label: 'Filters',  icon: <Filter size={13} className="text-gray-400 shrink-0 mt-0.5" /> },
                    fluids:   { label: 'Fluids',   icon: <Droplets size={13} className="text-gray-400 shrink-0 mt-0.5" /> },
                    ignition: { label: 'Ignition', icon: <Zap size={13} className="text-gray-400 shrink-0 mt-0.5" /> },
                    timing:   { label: 'Timing',   icon: <Settings size={13} className="text-gray-400 shrink-0 mt-0.5" /> },
                    brakes:   { label: 'Brakes',   icon: <Disc size={13} className="text-gray-400 shrink-0 mt-0.5" /> },
                    tyres:    { label: 'Tyres',    icon: <CircleDot size={13} className="text-gray-400 shrink-0 mt-0.5" /> },
                    general:  { label: 'General',  icon: <CheckCircle2 size={13} className="text-gray-400 shrink-0 mt-0.5" /> },
                  };

                  if (!serviceData) {
                    // Use EV-appropriate fallback if we know this is an electric car (evSpecs OR fuelType)
                    const fallbackFtl = (verdictData?.keyStats?.fuelType || quickStats?.fuelType || '').toLowerCase();
                    const isKnownEV = !!evSpecs || (fallbackFtl.includes('electric') && !fallbackFtl.includes('hybrid'));
                    if (isKnownEV) {
                      return (
                        <div className="space-y-4">
                          <p className="text-sm text-gray-500">We don't have manufacturer-specific data for this model yet. Here's a typical EV service guide — no engine oil, spark plugs, or timing belt required.</p>
                          <div className="divide-y divide-gray-100 border border-gray-100 rounded-[8px] overflow-hidden">
                            {[
                              { mi: 'Annual', text: 'Tyre pressures & condition check, lights, washer fluid, battery state of health check' },
                              { mi: 'Every 2 years', text: 'Brake fluid replacement — safety critical, absorbs moisture even with regenerative braking' },
                              { mi: 'Every 2 years', text: 'Cabin / pollen air filter replacement' },
                              { mi: 'Every 2–4 years', text: 'Brake pads & discs inspection (regenerative braking extends pad life significantly)' },
                              { mi: 'Every 4–5 years', text: 'Drive unit coolant change (if applicable to this model)' },
                              { mi: 'As needed', text: 'Software/firmware updates — often applied at service visits or over-the-air' },
                            ].map((row, i) => (
                              <div key={i} className="flex items-start gap-4 px-4 py-3 text-sm bg-white">
                                <span className="font-medium text-gray-500 w-32 shrink-0">{row.mi}</span>
                                <span className="text-gray-700">{row.text}</span>
                              </div>
                            ))}
                          </div>
                          <p className="text-xs text-gray-400">The main ongoing cost for EVs is tyres — heavier than equivalent ICE cars, they wear faster. No engine oil, no spark plugs, no timing belt.</p>
                        </div>
                      );
                    }
                    return (
                      <div className="space-y-4">
                        <p className="text-sm text-gray-500">We don't have manufacturer-specific data for this model yet. Here's a typical UK service guide.</p>
                        <div className="divide-y divide-gray-100 border border-gray-100 rounded-[8px] overflow-hidden">
                          {[
                            { mi: '10,000 mi / annual', text: 'Engine oil & filter, fluid top-ups, tyre check, lights' },
                            { mi: '20,000 mi', text: 'Cabin air filter, brake inspection, diagnostic scan' },
                            { mi: '30,000 mi', text: 'Engine air filter, spark plug check, fuel filter' },
                            { mi: '60,000 mi', text: 'Timing belt if applicable, spark plugs, coolant flush' },
                            { mi: 'Every 2 years', text: 'Brake fluid — safety critical regardless of mileage' },
                          ].map((row, i) => (
                            <div key={i} className="flex items-start gap-4 px-4 py-3 text-sm bg-white">
                              <span className="font-medium text-gray-500 w-32 shrink-0">{row.mi}</span>
                              <span className="text-gray-700">{row.text}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  }

                  const isEV = serviceData.timingSystem === 'none';
                  const hasBelt = serviceData.timingSystem === 'belt';
                  const intervalLabel = serviceData.intervalMiles > 0
                    ? `Every ${serviceData.intervalMiles.toLocaleString()} miles or ${serviceData.intervalMonths} months`
                    : `Annual check (${serviceData.intervalMonths} months)`;

                  // EV battery warranty lookup by make
                  const evBatteryWarranty = (() => {
                    if (!isEV || !carName) return '';
                    const n = carName.toLowerCase();
                    if (n.includes('tesla model s') || n.includes('tesla model x')) return '8 yrs / 150,000 mi';
                    if (n.includes('tesla')) return '8 yrs / 100,000–120,000 mi';
                    if (n.includes('hyundai')) return '8 yrs / 125,000 mi';
                    if (n.includes('kia')) return '7 yrs / 100,000 mi';
                    if (n.includes('toyota')) return '10 yrs / 150,000 mi';
                    if (n.includes('mg')) return '7 yrs / 80,000 mi';
                    if (n.includes('byd') || n.includes('gwm')) return '8 yrs / 93,000 mi';
                    return '8 yrs / 100,000 mi';
                  })();

                  return (
                    <div className="space-y-4">

                      {/* TIMING BELT WARNING — shown first for ICE */}
                      {hasBelt && (
                        <div className="flex items-start gap-3 bg-orange-50 border border-orange-200 rounded-[8px] p-4">
                          <AlertTriangle size={16} className="text-orange-500 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-semibold text-orange-800 text-sm mb-1">Timing belt</p>
                            <p className="text-sm text-orange-700 leading-relaxed">
                              If this belt fails it can destroy the engine entirely, with bills of £3,000 to £8,000 or more. Replace by <strong>{serviceData.beltMiles?.toLocaleString()} miles</strong>{serviceData.beltYears ? <> or <strong>{serviceData.beltYears} years</strong> (whichever comes first)</> : ''}. Always book the tensioner and water pump at the same time.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* EV BATTERY HEALTH INFO — shown instead of belt warning for EVs */}
                      {isEV && (
                        <BatteryInfoAccordion evBatteryWarranty={evBatteryWarranty} />
                      )}

                      {/* STATS ROW */}
                      <div className="grid grid-cols-2 gap-3">
                        <div className="bg-gray-50 border border-gray-100 rounded-[8px] px-4 py-3">
                          <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-0.5">Service interval</p>
                          <p className="text-sm font-semibold text-gray-900">{intervalLabel}</p>
                        </div>
                        <div className="bg-gray-50 border border-gray-100 rounded-[8px] px-4 py-3">
                          {isEV ? (
                            <>
                              <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-0.5">Battery warranty</p>
                              <p className="text-sm font-semibold text-gray-900">{evBatteryWarranty}</p>
                            </>
                          ) : (
                            <>
                              <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-0.5">Timing system</p>
                              <p className="text-sm font-semibold text-gray-900">
                                {hasBelt
                                  ? `Belt — replace at ${serviceData.beltMiles?.toLocaleString()} mi${serviceData.beltYears ? ` / ${serviceData.beltYears} yrs` : ''}`
                                  : 'Chain — no replacement'}
                              </p>
                            </>
                          )}
                        </div>
                      </div>

                      {/* MODEL NOTES */}
                      {serviceData.notes && (
                        <p className="text-sm text-gray-600 border-l-2 border-gray-200 pl-3">{serviceData.notes}</p>
                      )}

                      {/* MILEAGE MILESTONES */}
                      <div>
                        <div className="border-t border-gray-200 pt-4">
                          <h4 className="font-semibold text-gray-900 text-sm mb-3">Service milestones</h4>
                        </div>
                        <div className="space-y-3">
                          {serviceData.milestones.map((milestone, idx) => (
                            <div key={idx} className={`rounded-[8px] overflow-hidden ${idx === highlightIdx ? 'border border-[#1c3c95]/20' : 'border border-gray-100'}`}>
                              <button
                                onClick={() => setExpandedMilestone(expandedMilestone === idx ? null : idx)}
                                className={`w-full flex items-center justify-between px-4 py-3 transition-colors text-left ${idx === highlightIdx ? 'bg-[#f0f4ff] hover:bg-[#e6ecff]' : 'bg-gray-50 hover:bg-gray-100'}`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <span className="text-sm font-bold text-gray-900 shrink-0">
                                    {milestone.mileage > 0 ? `${milestone.mileage.toLocaleString()} miles` : 'Annual'}
                                  </span>
                                  <span className="text-xs font-medium text-gray-600">{milestone.label}</span>
                                  {idx === highlightIdx && recYear > 0 && (
                                    <span className="text-[10px] font-semibold text-[#1c3c95] bg-white border border-[#1c3c95]/20 px-1.5 py-0.5 rounded-full shrink-0">
                                      {recYear} model
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  {expandedMilestone === idx
                                    ? <ChevronUp size={14} className="text-gray-400" />
                                    : <ChevronDown size={14} className="text-gray-400" />
                                  }
                                </div>
                              </button>

                              {expandedMilestone === idx && (
                                <div className="divide-y divide-gray-100 bg-white">
                                  {milestone.items.map((item, itemIdx) => {
                                    const meta = catMeta[item.category] ?? catMeta.general;
                                    return (
                                      <div key={itemIdx} className="flex items-start gap-3 px-4 py-3.5 text-sm">
                                        {meta.icon}
                                        <div className="flex-1 min-w-0">
                                          <span className="text-gray-800">{item.item}</span>
                                          {item.note && <p className="text-xs text-gray-400 mt-1 leading-snug">{item.note}</p>}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* TIME-BASED MAINTENANCE */}
                      <div className="border-t border-gray-200 pt-4">
                        <h4 className="font-semibold text-gray-900 text-sm mb-1">Time-based maintenance</h4>
                        <p className="text-xs text-gray-400 mb-3">Due by time regardless of mileage — important for low-mileage cars.</p>
                        <div className="divide-y divide-gray-100 border border-gray-100 rounded-[8px] overflow-hidden">
                          {serviceData.timeBased.map((tb, i) => (
                            <div key={i} className="flex items-start gap-4 px-4 py-3 text-sm bg-white">
                              <span className="font-medium text-gray-500 w-24 shrink-0">{tb.interval}</span>
                              <div>
                                <span className="text-gray-800">{tb.item}</span>
                                {tb.note && <p className="text-xs text-gray-400 mt-0.5 leading-snug">{tb.note}</p>}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                    </div>
                  );
                })()}

                {/* MOT TAB */}
                {activeTab === 'mot' && (
                  <div className="py-6 px-1">
                    {motLoading && (
                      <div className="flex flex-col gap-4">
                        <LoadingMessage messages={MOT_LOADING_MESSAGES} className="text-xs text-gray-400 mb-1" />
                        <div className="animate-pulse bg-gray-200 rounded-xl h-24 w-full" />
                        <div className="animate-pulse bg-gray-200 rounded-xl h-40 w-full" />
                        <div className="animate-pulse bg-gray-200 rounded-xl h-32 w-full" />
                      </div>
                    )}

                    {!motLoading && !motHistory && (
                      <div className="text-center py-12 text-gray-400">
                        <History size={40} className="mx-auto mb-3 opacity-40" />
                        <p className="font-semibold text-gray-600 mb-1">MOT history not available</p>
                        <p className="text-sm">We couldn't retrieve data for this registration.</p>
                      </div>
                    )}

                    {!motLoading && motHistory && (() => {
                      // Only reformat modern 2001+ plates (AA00AAA pattern), leave all other formats as-is
                      const raw = regParam ?? '';
                      const isModern = /^[A-Z]{2}\d{2}[A-Z]{3}$/.test(raw);
                      const reg = isModern ? raw.replace(/^(.{2})(.{2})(.{3})$/, '$1$2 $3') : raw;
                      const firstYear = motHistory.firstUsedDate
                        ? new Date(motHistory.firstUsedDate).getFullYear()
                        : null;
                      const titleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
                      const make = motHistory.make ? titleCase(motHistory.make) : '';
                      const model = motHistory.model ? titleCase(motHistory.model) : '';

                      const categoryIcons: Record<string, string> = {
                        structural: '🔧',
                        engine: '⚙️',
                        electronics: '💡',
                        consumables: '🔄',
                      };

                      const ves = motHistory.vesDetails;
                      const engineCapacity = motHistory.engineSize ?? ves?.engineCapacity ?? null;
                      const flags = riskFlags(motHistory);
                      const latestMotEntry = motHistory.mileageHistory?.[0] ?? null;
                      const currentAdvisories = latestMotEntry?.advisories ?? [];
                      const ulez = ves
                        ? ulezVerdict({
                            fuelType: motHistory.fuelType,
                            euroStatus: ves.euroStatus,
                            monthOfFirstRegistration: ves.monthOfFirstRegistration,
                          })
                        : null;
                      const taxDays = daysUntil(ves?.taxDueDate ?? null);
                      const motDays = daysUntil(ves?.motExpiryDate ?? null);
                      const formatUkDate = (iso: string | null) =>
                        iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : null;
                      const countdownTone = (days: number | null) => {
                        if (days == null) return 'text-gray-400';
                        if (days < 0) return 'text-red-600';
                        if (days <= 14) return 'text-amber-600';
                        return 'text-gray-900';
                      };

                      return (
                        <div className="flex flex-col gap-6" data-testid="mot-tab-content">
                          {/* Risk flags — only when something to flag */}
                          {flags.length > 0 && (
                            <div className="flex flex-col gap-2" data-testid="ves-risk-flags">
                              {flags.map((f, i) => {
                                const tone = f.severity === 'red'
                                  ? 'bg-red-50 border-red-200 text-red-800'
                                  : 'bg-amber-50 border-amber-200 text-amber-800';
                                return (
                                  <div key={i} className={`rounded-2xl border px-5 py-4 ${tone}`} data-severity={f.severity}>
                                    <div className="flex items-start gap-3">
                                      <AlertTriangle size={18} className="mt-0.5 shrink-0" />
                                      <div>
                                        <p className="text-sm font-bold">{f.label}</p>
                                        <p className="text-xs mt-0.5 opacity-90">{f.detail}</p>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Vehicle identity */}
                          <div className="bg-gray-50 rounded-2xl px-5 py-4">
                            <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-1">This vehicle</p>
                            <p className="text-lg font-bold text-gray-900">{make} {model}</p>
                            <p className="text-sm text-gray-500">
                              {firstYear ? `First used ${firstYear} · ` : ''}Reg {reg}
                              {motHistory.colour ? ` · ${motHistory.colour}` : ''}
                              {engineCapacity ? ` · ${engineCapacity}cc` : ''}
                              {ves?.co2Emissions != null ? ` · ${ves.co2Emissions} g/km CO₂` : ''}
                            </p>
                            {(motHistory.taxStatus || motHistory.motStatus || ulez) && (
                              <div className="flex flex-wrap gap-2 mt-2">
                                {motHistory.taxStatus && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white text-gray-700 border border-gray-200">
                                    Tax: {motHistory.taxStatus}
                                  </span>
                                )}
                                {motHistory.motStatus && (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white text-gray-700 border border-gray-200">
                                    MOT: {motHistory.motStatus}
                                  </span>
                                )}
                                {ulez && ulez.compliant !== null && (
                                  <span
                                    title={ulez.detail}
                                    data-testid="ulez-chip"
                                    data-compliant={ulez.compliant ? 'true' : 'false'}
                                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                      ulez.compliant
                                        ? 'bg-green-50 text-green-700 border-green-200'
                                        : 'bg-amber-50 text-amber-800 border-amber-200'
                                    }`}
                                  >
                                    {ulez.label}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Current advisories */}
                          {currentAdvisories.length > 0 && (
                            <div className="bg-amber-50 border border-amber-200 rounded-2xl px-5 py-4" data-testid="current-mot-advisories">
                              <div className="flex items-start gap-3">
                                <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-700" />
                                <div>
                                  <p className="text-sm font-bold text-amber-900">Current MOT advisories</p>
                                  <ul className="mt-2 space-y-1">
                                    {currentAdvisories.map((advisory, i) => (
                                      <li key={i} className="text-xs text-amber-900 leading-snug">{advisory}</li>
                                    ))}
                                  </ul>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Tax + MOT countdown */}
                          {(ves?.taxDueDate || ves?.motExpiryDate) && (
                            <div className="grid grid-cols-2 gap-3" data-testid="ves-countdown">
                              <div className="bg-white border border-gray-100 rounded-2xl px-5 py-4 shadow-sm">
                                <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-1">Tax</p>
                                <p className={`text-lg font-bold ${countdownTone(taxDays)}`}>{formatCountdown(taxDays)}</p>
                                <p className="text-xs text-gray-400 mt-0.5">{formatUkDate(ves?.taxDueDate ?? null) ?? '—'}</p>
                              </div>
                              <div className="bg-white border border-gray-100 rounded-2xl px-5 py-4 shadow-sm">
                                <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-1">MOT expires</p>
                                <p className={`text-lg font-bold ${countdownTone(motDays)}`}>{formatCountdown(motDays)}</p>
                                <p className="text-xs text-gray-400 mt-0.5">{formatUkDate(ves?.motExpiryDate ?? null) ?? '—'}</p>
                              </div>
                            </div>
                          )}

                          {/* Pass rate */}
                          {(() => {
                            const headline = motHistory.firstTimePassRate ?? motHistory.passRate;
                            const showRetestNote =
                              typeof motHistory.firstTimePassRate === 'number' &&
                              Math.abs(motHistory.firstTimePassRate - motHistory.passRate) > 0.5;
                            return (
                              <div className="bg-white border border-gray-100 rounded-2xl px-5 py-5 text-center shadow-sm" data-testid="ves-pass-rate">
                                <p className="text-5xl font-extrabold text-[#1836b2]">{headline}%</p>
                                <p className="text-sm text-gray-500 mt-1">First-time MOT pass rate</p>
                                <p className="text-xs text-gray-400 mt-0.5">
                                  {motHistory.totalTests} test{motHistory.totalTests !== 1 ? 's' : ''} on record
                                  {showRetestNote ? ` · raw rate ${motHistory.passRate}% incl. retests` : ''}
                                </p>
                              </div>
                            );
                          })()}

                          {/* Failure categories */}
                          {Object.values(motHistory.failureTypes).some(v => v > 0) && (
                            <div className="bg-white border border-gray-100 rounded-2xl px-5 py-5 shadow-sm">
                              <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-3">Failure categories</p>
                              <div className="grid grid-cols-2 gap-3">
                                {(Object.entries(motHistory.failureTypes) as [string, number][]).map(([cat, count]) => (
                                  <div key={cat} className="bg-gray-50 rounded-xl px-4 py-3">
                                    <span className="text-lg">{categoryIcons[cat] ?? '•'}</span>
                                    <p className="text-sm font-semibold text-gray-800 capitalize mt-1">{cat}</p>
                                    <p className="text-xs text-gray-400">{count} failure{count !== 1 ? 's' : ''}</p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Common issues */}
                          {motHistory.commonIssues.length > 0 && (
                            <div className="bg-white border border-gray-100 rounded-2xl px-5 py-5 shadow-sm">
                              <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-3">Common issues on this car</p>
                              <div className="flex flex-col gap-2">
                                {motHistory.commonIssues.map((item, i) => (
                                  <div key={i} className="flex items-center justify-between py-2 border-b border-gray-100 last:border-0">
                                    <span className="text-sm text-gray-700">{item.issue}</span>
                                    <span className="text-xs font-bold text-[#1836b2] bg-blue-50 px-2 py-0.5 rounded-full">
                                      {item.count}×
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Mileage history */}
                          {motHistory.mileageHistory.length > 0 && (
                            <div className="bg-white border border-gray-100 rounded-2xl px-5 py-5 shadow-sm" data-testid="mot-mileage-history">
                              <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-3">Mileage history</p>
                              <div className="flex flex-col gap-0">
                                {motHistory.mileageHistory.map((entry, i) => {
                                  const isFail = entry.result === 'FAILED';
                                  const reasons = entry.failureReasons ?? [];
                                  const advisories = entry.advisories ?? [];
                                  const retestDays = entry.retestPassedAfterDays;
                                  return (
                                    <div key={i} className="py-2.5 border-b border-gray-100 last:border-0">
                                      <div className="flex items-center justify-between">
                                        <div>
                                          <p className="text-sm text-gray-700">{entry.date ? new Date(entry.date).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) : '—'}</p>
                                          <p className="text-xs text-gray-400">{entry.mileage != null ? `${entry.mileage.toLocaleString()} miles` : 'Mileage not recorded'}</p>
                                        </div>
                                        <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${entry.result === 'PASSED' ? 'bg-green-50 text-green-600' : 'bg-red-50 text-red-500'}`}>
                                          {entry.result === 'PASSED' ? 'Pass' : 'Fail'}
                                        </span>
                                      </div>
                                      {isFail && reasons.length > 0 && (
                                        <ul className="mt-2 space-y-1 pl-1">
                                          {reasons.map((r, j) => (
                                            <li key={j} className="text-xs text-gray-600 leading-snug">• {r}</li>
                                          ))}
                                        </ul>
                                      )}
                                      {advisories.length > 0 && (
                                        <ul className="mt-2 space-y-1 pl-1">
                                          {advisories.map((advisory, j) => (
                                            <li key={j} className="text-xs text-amber-700 leading-snug">Advisory: {advisory}</li>
                                          ))}
                                        </ul>
                                      )}
                                      {isFail && typeof retestDays === 'number' && retestDays >= 0 && (
                                        <div className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-green-700 bg-green-50 border border-green-200 rounded-full px-2 py-0.5">
                                          <CheckCircle2 size={11} />
                                          Retest passed {retestDays === 0 ? 'same day' : retestDays === 1 ? 'next day' : `${retestDays} days later`}
                                        </div>
                                      )}
                                      {isFail && retestDays == null && (
                                        <p className="mt-2 text-[11px] text-gray-400">No retest within the free-retest window — may have been resolved later or at another centre.</p>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Data source note */}
                          <p className="text-xs text-gray-400 text-center pb-2">
                            MOT history sourced from DVSA. Reflects this specific vehicle ({reg}).
                          </p>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* ALTERNATIVES TAB */}
                {activeTab === 'alternatives' && (
                  <div className="space-y-4">
                    <h3 className="font-semibold text-gray-900 mb-3 text-base">
                      Other cars worth checking out
                    </h3>
                    <AlternativesCarousel
                      alternatives={verdictData.recommendation.alternatives || []}
                      onCarClick={handleAlternativeClick}
                    />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col justify-center h-full text-gray-400 text-center min-h-[400px]">
              <Search size={48} className="mb-4 opacity-20 mx-auto" />
              <p className="text-lg font-medium text-gray-600">Hang tight, we're checking everything...</p>
            </div>
          )}
        </section>

        {/* RIGHT COLUMN: Data & Stats */}
        <section className="lg:col-span-5 flex flex-col gap-3">
          {loadingDetails ? (
            <DetailsSkeleton />
          ) : detailsData ? (
            <>
              {/* COMBINED PRICE & VALUE CARD */}
              {hasIdentityMismatch ? (
                <div className="bg-white rounded-[8px] shadow-sm border border-red-200 p-5">
                  <div className="flex items-start gap-3">
                    <ShieldAlert size={20} className="text-red-600 mt-0.5 flex-shrink-0" />
                    <div>
                      <h3 className="text-lg font-bold text-gray-900">Price estimate paused</h3>
                      <p className="mt-1 text-sm text-gray-600 leading-relaxed">
                        This page is for {verdictData.makeModel || carName}, but the registration resolves to {resolvedRegName}. Use the matched vehicle page before trusting any valuation.
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
              <div className="bg-white rounded-[8px] shadow-sm overflow-hidden">
                {/* PRICE GAUGE SECTION */}
                {verdictData?.recommendation?.targetPrice &&
	                 verdictData.recommendation.targetPrice > 0 &&
	                 !isNaN(verdictData.recommendation.targetPrice) && (() => {
	                  const priceComparison = verdictData.recommendation.priceComparison;
	                  const hasExactVehicleValue = !!motHistory;
	                  const displayPrice = priceComparison?.fairPrice ?? verdictData.recommendation.targetPrice;
                  const marketRef = priceComparison
                    ? displayPrice
                    : verdictData.recommendation.targetPrice;
                  const genericMarketRef = calculateMarketAverage() || verdictData.recommendation.targetPrice;
                  const rangeMin = priceComparison?.fairLow
                    ? priceComparison.fairLow
                    : Math.round((priceComparison ? marketRef * 0.93 : genericMarketRef * 0.85));
	                  const rangeMax = priceComparison?.fairHigh
	                    ? priceComparison.fairHigh
	                    : Math.round((priceComparison ? marketRef * 1.07 : genericMarketRef * 1.25));
	                  const rawPos = (displayPrice - rangeMin) / Math.max(1, rangeMax - rangeMin);
                  const pricePos = Math.min(Math.max(rawPos, 0.02), 0.98);
                  const pricePct = Math.round(pricePos * 100);
                  const listingVerdict = priceComparison?.verdict;
                  const verdictTone = listingVerdict === 'Good'
                    ? 'bg-green-50 text-green-700 border-green-200'
                    : listingVerdict === 'High'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-blue-50 text-[#1c3c95] border-blue-200';

                  const priceHeading = hasExactVehicleValue ? 'Fair value for this car' : 'What you\'d expect to pay';
                  let priceSubtext: string;
                  if (hasExactVehicleValue && priceComparison?.askingPrice) {
                    priceSubtext = `The £${priceComparison.askingPrice.toLocaleString()} asking price looks ${listingVerdict || 'Fair'} against this car's fair range.`;
                  } else if (hasExactVehicleValue) {
                    const milesPart = motMileage ? ` and ${motMileage.toLocaleString()} miles` : '';
                    priceSubtext = `This estimate is based on the registered ${motRegYear || ''} vehicle${milesPart}, including its MOT history.`;
                  } else if (pricePos < 0.35) {
                    priceSubtext = 'This listing is below the typical asking price — you\'re getting a good deal.';
                  } else if (pricePos < 0.62) {
                    priceSubtext = 'This is a fair price. It\'s in the middle of what similar cars sell for.';
                  } else {
                    priceSubtext = 'This is toward the top of the typical range. There may be room to negotiate.';
                  }

                  const labelYear = displayBestYearLabel;

                  return (
                  <div className="p-5 pb-3 border-b border-gray-100">
                    <div className="mb-2">
                      <h3 className="text-xl font-bold text-gray-900 mb-2">
                        {priceHeading}
                      </h3>
                      {hasExactVehicleValue && priceComparison?.askingPrice && (
                        <div className="mb-2">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-bold ${verdictTone}`}
                            data-testid="listing-price-verdict"
                          >
                            {listingVerdict || 'Fair'} listing
                          </span>
                        </div>
                      )}
                      <p className="text-base text-gray-600 leading-relaxed">
                        {priceSubtext} {hasExactVehicleValue ? (
                          <>Fair range: <span className="font-semibold text-gray-800">£{rangeMin.toLocaleString()} – £{rangeMax.toLocaleString()}</span>.</>
                        ) : (
                          <>The typical price range for the <span className="font-semibold text-gray-800">{verdictData.recommendation.idealTrim || 'recommended trim'}{labelYear ? ` ${labelYear}` : ''}</span> is £{rangeMin.toLocaleString()} – £{rangeMax.toLocaleString()}.</>
                        )}
                        {keeperInfo && (
                          <span className="block mt-1 text-sm text-gray-500">
                            {keeperInfo.note}
                          </span>
                        )}
                        {cardPriceRange && (
                          <span className="block mt-1 text-sm text-gray-500">
                            Market asking prices: {cardPriceRange}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="relative w-full mt-6" style={{ height: '98px' }}>
                      {/* Today label with price */}
                      <div className="absolute transform -translate-x-1/2 flex flex-col items-center z-10" style={{ top: '0px', left: `${pricePct}%` }}>
                        <div className="text-xs text-gray-500 font-semibold uppercase tracking-wide mb-1">{hasExactVehicleValue ? 'FAIR VALUE' : 'TODAY'}</div>
                        <div className="text-lg font-bold text-gray-900" data-testid="fair-value-price">
                          £{displayPrice.toLocaleString()}
                        </div>
                      </div>

                      {/* Arrow pointing down */}
                      <div className="absolute transform -translate-x-1/2 flex flex-col items-center z-10" style={{ top: '50px', left: `${pricePct}%` }}>
                        <div className="w-0 h-0 border-l-[6px] border-r-[6px] border-t-[8px] border-transparent border-t-[#1c3c95]"></div>
                      </div>

                      {/* Price bar */}
                      <div className="absolute left-0 right-0 flex h-6 rounded-[4px] overflow-hidden" style={{ top: '60px' }}>
                        <div className="h-full" style={{ width: '40%', backgroundColor: '#bfdbfe' }} />
                        <div className="h-full" style={{ width: '30%', backgroundColor: '#60a5fa' }} />
                        <div className="h-full" style={{ width: '30%', backgroundColor: '#1c3c95' }} />
                      </div>

                      {/* Price range labels */}
                      <div className="absolute left-0 right-0 flex justify-between" style={{ top: '88px' }}>
                        <div className="text-xs font-medium text-gray-700">
                          £{rangeMin.toLocaleString()}
                        </div>
                        <div className="text-xs font-medium text-gray-700">
                          £{rangeMax.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  </div>
                  );
                })()}

                {/* DEPRECIATION SECTION */}
                {detailsData.depreciationAnalysis && (
                <div className="p-5">
                  <button
                    onClick={() => setIsDepreciationExpanded(!isDepreciationExpanded)}
                    className="w-full flex justify-between items-start mb-4 text-left hover:opacity-80 transition-opacity"
                  >
                    <div className="flex-1">
                      <h3 className="text-xl font-bold text-gray-900">What it'll be worth</h3>
                      <p className="text-sm text-gray-500 mt-1.5">Projected resale value 2026–2030</p>
                    </div>
                    <div className="flex items-center">
                      {isDepreciationExpanded ? (
                        <ChevronUp size={20} className="text-gray-400 shrink-0" />
                      ) : (
                        <ChevronDown size={20} className="text-gray-400 shrink-0" />
                      )}
                    </div>
                  </button>

                  {isDepreciationExpanded && (() => {
                    const baseCurve = detailsData.depreciationAnalysis.curve ?? [];
                    const mileageNote = mileageInfo?.note || null;
                    return (
                    <>
                      <DepreciationChart data={baseCurve} />
                      <div className="mt-2 flex items-center gap-1.5 justify-center">
                        <Info size={12} className="text-gray-400" />
                        <p className="text-xs text-gray-500 font-medium">
                          {mileageNote ?? 'Based on current UK market prices & typical retention curves'}
                        </p>
                      </div>

                      <div className="mt-4 space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                          <div className="bg-gray-50 rounded-[8px] p-4">
                            <span className="text-xs text-gray-500 font-semibold uppercase tracking-wide block mb-2">Already lost</span>
                            <span className="text-2xl font-bold text-gray-900 block mb-1">{detailsData.depreciationAnalysis.totalValueLostPercent ?? '—'}%</span>
                            <span className="text-xs text-gray-500">from new price</span>
                          </div>
                          <div className="bg-gray-50 rounded-[8px] p-4">
                            <span className="text-xs text-gray-500 font-semibold uppercase tracking-wide block mb-2">Will lose roughly</span>
                            <span className="text-xl font-bold text-gray-900 block mb-1">£{detailsData.depreciationAnalysis.annualProjectedLoss?.toLocaleString() ?? '—'}</span>
                            <span className="text-xs text-gray-500">each year</span>
                          </div>
                        </div>
                        <div className="bg-gray-50 p-4 rounded-[8px] border border-gray-100">
                          <p className="text-base text-gray-700 leading-relaxed">
                            <span className="font-bold">Depreciation insight:</span> {detailsData.depreciationAnalysis.sweetSpotReasoning}
                          </p>
                        </div>
                      </div>
                    </>
                    );
                  })()}
                </div>
                )}
              </div>
              )}

              {/* TRIM COMPARISON SECTION */}
              {detailsData && detailsData.trims && detailsData.trims.length > 0 && (
                <div className="bg-white rounded-[8px] shadow-sm p-5" data-testid="details-trims-grid">
                  <div className="flex justify-between items-center mb-4">
                    <h3 className="text-xl font-bold text-gray-900">Different trims</h3>
                    <span className="text-xs bg-gray-100 text-gray-500 px-2 py-1 rounded-md">Typical prices</span>
                  </div>
                  <div className="space-y-3">
                    {detailsData.trims.slice(0, 5).map((trim, idx) => {
                      const recommended = isRecommendedTrim(trim.name);
                      const displayedTrimPrice = recommended && recommendedDisplayPrice
                        ? recommendedDisplayPrice
                        : trim.priceUsed;
                      const hasDisplayedTrimPrice = Number.isFinite(displayedTrimPrice) && displayedTrimPrice > 0;

                      return (
                      <div key={idx} className={`p-3 rounded-[4px] ${recommended ? 'bg-blue-50/70 border border-blue-100' : 'border border-transparent'}`}>
                        <div className="flex justify-between items-center mb-1">
                          <div className="flex items-center gap-2">
                            {recommended && (
                              <CircleWavyCheck size={16} weight="regular" color="#60a5fa" className="shrink-0" />
                            )}
                            <span className="font-bold text-gray-800 text-sm">{trim.name}</span>
                          </div>
                          <span className="text-sm font-semibold text-gray-900">
                            {hasDisplayedTrimPrice
                              ? `£${displayedTrimPrice.toLocaleString()}`
                              : 'Price not available'}
                          </span>
                        </div>
                        <div className="flex gap-2 mt-2 flex-wrap">
                          {(trim.features ?? []).slice(0, 3).map((feat, i) => (
                            <span key={i} className="text-[10px] text-gray-500 border border-gray-200 bg-white px-1.5 py-0.5 rounded-md">{feat}</span>
                          ))}
                        </div>
                      </div>
                      );
                    })}
                  </div>

                  {verdictData?.recommendation?.trimReasoning && (
                    <div className="mt-4 pt-4 border-t border-gray-100">
                      <h3 className="font-bold text-gray-900 mb-3 text-base">
                        {searchParams.get('avoid') === 'true' ? 'If you must, this trim' : 'Why this trim\'s the one'}
                      </h3>
                      <ul className="space-y-2">
                        {(verdictData.recommendation.trimReasoning || '')
                          .split(/\.\s+(?=[A-Z])/)
                          .map(s => s.replace(/\.$/, '').trim())
                          .filter(s => s.length > 0)
                          .map((point, i) => (
                            <li key={i} className="flex items-start gap-2.5 text-gray-700 text-base leading-relaxed">
                              <svg className="mt-1 flex-shrink-0 w-4 h-4 text-[#1c3c95]" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 8l3.5 3.5L13 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                              <span>{point}.</span>
                            </li>
                          ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

            </>
          ) : (
            <div className="h-full bg-white/50 rounded-[8px] border-2 border-dashed border-gray-200 flex items-center justify-center p-8">
              <div className="text-center max-w-xs">
                <History className="mx-auto text-gray-300 mb-4" size={48} />
                <p className="text-gray-400 font-medium">We'll show you price history and value predictions here in a sec.</p>
              </div>
            </div>
          )}
        </section>
      </main>
      <SiteFooter />
      {showNewsletter && <NewsletterModal onClose={() => setShowNewsletter(false)} />}
    </div>
  );
};

export default CarPage;
