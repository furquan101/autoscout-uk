import React, { Suspense } from 'react';
import posthog from 'posthog-js';
import ReactDOM from 'react-dom/client';
import './index.css';
import { BrowserRouter, Routes, Route, useLocation } from 'react-router-dom';
import ScrollToTop from './components/ScrollToTop';
import { ErrorBoundary } from './components/ErrorBoundary';
import { registerAutoScoutWebMcpTools } from './utils/webMcp';
import HomePage from './pages/HomePage';
const AllCarsPage = React.lazy(() => import('./pages/AllCarsPage'));
const CarPage = React.lazy(() => import('./pages/CarPage'));
const BudgetOverviewPage = React.lazy(() => import('./pages/BudgetOverviewPage'));
const BudgetRecommendationsPage = React.lazy(() => import('./pages/BudgetRecommendationsPage'));
const CheckPaperworkGuide = React.lazy(() => import('./pages/guides/CheckPaperworkGuide'));
const DaylightInspectionGuide = React.lazy(() => import('./pages/guides/DaylightInspectionGuide'));
const MileageGuide = React.lazy(() => import('./pages/guides/MileageGuide'));
const BuyingCarFAQ = React.lazy(() => import('./pages/BuyingCarFAQ'));
const ReliabilityDataGuide = React.lazy(() => import('./pages/guides/ReliabilityDataGuide'));
const ServiceHistoryGuide = React.lazy(() => import('./pages/guides/ServiceHistoryGuide'));
const ChineseElectricCarsGuide = React.lazy(() => import('./pages/guides/ChineseElectricCarsGuide'));
const TopCarsPage = React.lazy(() => import('./pages/TopCarsPage'));
const TopElectricPage = React.lazy(() => import('./pages/TopElectricPage'));
const BestValueCarsPage = React.lazy(() => import('./pages/BestValueCarsPage'));
const WorstCarsPage = React.lazy(() => import('./pages/WorstCarsPage'));

const PageSkeleton = () => (
  <div className="min-h-screen bg-white">
    <div className="h-[57px] bg-white border-b border-gray-100 flex items-center px-6">
      <div className="h-8 w-28 bg-gray-200 rounded animate-pulse" />
    </div>
    <div className="mx-4 lg:mx-6 mt-6 rounded-xl bg-gray-200 animate-pulse" style={{ height: '320px' }} />
    <div className="max-w-[1000px] mx-auto mt-4 px-4">
      <div className="h-16 bg-gray-200 rounded-lg animate-pulse" />
    </div>
    <div className="max-w-[1280px] mx-auto px-6 mt-16">
      <div className="h-8 w-80 bg-gray-200 rounded animate-pulse mx-auto mb-8" />
      <div className="flex gap-4 overflow-hidden">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="min-w-[260px] h-[280px] bg-gray-200 rounded-xl animate-pulse flex-shrink-0" />
        ))}
      </div>
    </div>
  </div>
);

// Wraps ErrorBoundary inside BrowserRouter so it can use location as a reset key
const LocationAwareErrorBoundary: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname } = useLocation();
  return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>;
};

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

// Initialise PostHog synchronously so events fired on first interaction
// (car search, page view) are never lost to a race with an idle callback.
const posthogKey = (import.meta as any).env?.VITE_POSTHOG_KEY;
if (posthogKey) posthog.init(posthogKey, {
  api_host: 'https://eu.i.posthog.com',
  person_profiles: 'identified_only',
  capture_exceptions: true,
  loaded: (ph) => {
    const host = window.location.hostname;
    const isDevOrPreview =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.vercel.app');
    if (isDevOrPreview) {
      ph.opt_out_capturing();
    }
  },
});

// Warm up the backend edge function to reduce cold-start latency on first search.
// VITE_BACKEND_URL is e.g. "http://localhost:3001/api" — health endpoint is at the root,
// so strip the trailing "/api" path segment before appending "/health".
const warmBackend = () => {
  const url = (import.meta as any).env?.VITE_BACKEND_URL;
  if (!url) return;
  const baseUrl = url.replace(/\/api\/?$/, '');
  fetch(`${baseUrl}/health`, { method: 'GET', keepalive: true }).catch(() => {});
};
if ('requestIdleCallback' in window) {
  requestIdleCallback(warmBackend, { timeout: 5000 });
} else {
  setTimeout(warmBackend, 2000);
}

registerAutoScoutWebMcpTools();

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <BrowserRouter>
      <ScrollToTop />
      <LocationAwareErrorBoundary>
        <Suspense fallback={<PageSkeleton />}>
          <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/cars" element={<AllCarsPage />} />
          <Route path="/cars/:carSlug" element={<CarPage />} />
          <Route path="/budget-recommendations" element={<BudgetOverviewPage />} />
          <Route path="/budget/:budgetRange" element={<BudgetRecommendationsPage />} />
          <Route path="/guides/check-paperwork" element={<CheckPaperworkGuide />} />
          <Route path="/guides/daylight-inspection" element={<DaylightInspectionGuide />} />
          <Route path="/guides/mileage" element={<MileageGuide />} />
          <Route path="/faq" element={<BuyingCarFAQ />} />
          <Route path="/guides/reliability-data" element={<ReliabilityDataGuide />} />
          <Route path="/guides/service-history" element={<ServiceHistoryGuide />} />
          <Route path="/guides/chinese-electric-cars" element={<ChineseElectricCarsGuide />} />
          <Route path="/top-cars" element={<TopCarsPage />} />
          <Route path="/top-electric" element={<TopElectricPage />} />
          <Route path="/best-value-cars" element={<BestValueCarsPage />} />
          <Route path="/worst-cars" element={<WorstCarsPage />} />
          </Routes>
        </Suspense>
      </LocationAwareErrorBoundary>
    </BrowserRouter>
  </React.StrictMode>
);
