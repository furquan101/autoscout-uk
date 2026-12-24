import React, { useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { capture } from '../../services/analytics';
import { CheckCircle, AlertTriangle, Quote, ArrowRight } from 'lucide-react';
import SiteHeader from '../../components/SiteHeader';
import SiteFooter from '../../components/SiteFooter';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell, ReferenceLine, LabelList,
} from 'recharts';
import SEOMeta from '../../components/SEOMeta';
import depreciationData from '../../data/depreciationData.json';

/* ─── data ──────────────────────────────────────────────────── */

const passRateData = [
  { label: 'Honda Jazz',       shortLabel: 'Honda Jazz',   rate: 91.0, sevRate: 95.5, tests: 661921,  reliable: true  },
  { label: 'VW T-Roc',         shortLabel: 'VW T-Roc',     rate: 91.3, sevRate: 96.1, tests: 254088,  reliable: true  },
  { label: 'Skoda Karoq',      shortLabel: 'Skoda Karoq',  rate: 90.5, sevRate: 95.0, tests: 209266,  reliable: true  },
  { label: 'Honda HR-V',       shortLabel: 'Honda HR-V',   rate: 90.3, sevRate: 94.8, tests: 197293,  reliable: true  },
  { label: 'Hyundai Kona',     shortLabel: 'Hyundai Kona', rate: 89.3, sevRate: 95.0, tests: 113191,  reliable: true  },
  { label: 'Honda Civic',      shortLabel: 'Honda Civic',  rate: 88.6, sevRate: 94.6, tests: 268098,  reliable: true  },
  { label: 'Peugeot 2008 Mk1', shortLabel: 'Peugeot 2008', rate: 80.7, sevRate: 87.2, tests: 872042,  reliable: false },
  { label: 'Citroën C4',       shortLabel: 'Citroën C4',   rate: 77.5, sevRate: 86.2, tests: 792576,  reliable: false },
  { label: 'Renault Clio Mk4', shortLabel: 'Clio Mk4',     rate: 76.2, sevRate: 83.0, tests: 1486588, reliable: false },
];

const engineGapData = [
  { label: 'Toyota/Honda hybrid', gap: 2,   note: 'beats official figure'    },
  { label: 'Diesel',              gap: -11, note: 'worse than official'       },
  { label: 'Mild hybrid (MHEV)',  gap: -15, note: 'worse than official'       },
  { label: 'Petrol (natural)',    gap: -17, note: 'worse than official'       },
  { label: 'Petrol turbo',        gap: -21, note: 'worst gap, highest stress' },
];

const retainedData = depreciationData.cars.slice(0, 9).map(car => ({
  label: car.name,
  shortLabel: car.name.replace('Volkswagen', 'VW').replace('Land Rover', 'LR'),
  rate: car.retainedPct,
}));


/* ─── custom tooltips ───────────────────────────────────────── */

const PassRateTooltip = ({ active, payload }: any) => {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="bg-gray-900 text-white text-xs rounded-lg px-3 py-2 shadow-xl">
      <p className="font-semibold mb-1">{d.label}</p>
      <p>Raw pass rate: <strong>{d.rate}%</strong></p>
      <p>Severity-weighted: <strong>{d.sevRate}%</strong></p>
      <p className="text-gray-400">{d.tests.toLocaleString()} tests</p>
    </div>
  );
};

const EngineTooltip = ({ active, payload }: any) => {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  const gap = d.gap;
  return (
    <div className="bg-gray-900 text-white text-xs rounded-lg px-3 py-2 shadow-xl">
      <p className="font-semibold mb-1">{d.label}</p>
      <p>{gap > 0 ? `+${gap}% better than official` : `${gap}% worse than official`}</p>
      <p className="text-gray-400">{d.note}</p>
    </div>
  );
};

const RetainedTooltip = ({ active, payload }: any) => {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="bg-gray-900 text-white text-xs rounded-lg px-3 py-2 shadow-xl">
      <p className="font-semibold mb-1">{d.label}</p>
      <p>Estimated retained value: <strong>{d.rate}%</strong></p>
    </div>
  );
};


/* ─── verdict box ───────────────────────────────────────────── */

type VerdictProps = {
  title: string;
  subtitle?: string;
  figure?: string;
  figureLabel?: string;
  strengths: string[];
  weaknesses: string[];
  verdict: string;
};

const VerdictCard: React.FC<VerdictProps> = ({ title, subtitle, figure, figureLabel, strengths, weaknesses, verdict }) => (
  <div className="border border-gray-200 rounded-xl overflow-hidden">
    <div className="bg-gray-50 border-b border-gray-200 px-5 py-4 flex justify-between items-center gap-4">
      <div>
        <p className="font-semibold text-sm text-gray-900">{title}</p>
        {subtitle && <p className="text-xs text-gray-500 mt-0.5">{subtitle}</p>}
      </div>
      {figure && (
        <div className="text-right shrink-0">
          <div className="text-2xl font-bold text-gray-900 leading-none">{figure}</div>
          {figureLabel && <div className="text-[10px] text-gray-400 uppercase tracking-wider mt-1">{figureLabel}</div>}
        </div>
      )}
    </div>
    <div className="px-5 py-5 space-y-4">
      <div>
        <p className="text-[11px] font-semibold text-[#1c3c95] uppercase tracking-wider mb-2">Strengths</p>
        <ul className="space-y-1.5">
          {strengths.map(s => (
            <li key={s} className="flex gap-2 text-sm text-gray-700 leading-relaxed">
              <CheckCircle size={14} className="text-[#1c3c95] shrink-0 mt-0.5" />
              <span>{s}</span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="text-[11px] font-semibold text-amber-600 uppercase tracking-wider mb-2">Weaknesses</p>
        <ul className="space-y-1.5">
          {weaknesses.map(w => (
            <li key={w} className="flex gap-2 text-sm text-gray-700 leading-relaxed">
              <AlertTriangle size={14} className="text-amber-500 shrink-0 mt-0.5" />
              <span>{w}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-sm text-gray-500 italic leading-relaxed pt-2 border-t border-gray-100">
        <span className="font-semibold text-gray-700 not-italic">Verdict. </span>{verdict}
      </p>
    </div>
  </div>
);


/* ─── component ─────────────────────────────────────────────── */

const ReliabilityDataGuide: React.FC = () => {
  const navigate = useNavigate();
  useEffect(() => { capture('guide_viewed', { guide_name: 'reliability-data' }); }, []);

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: 'Most Reliable Used Cars UK: What 137 Million MOT Tests Reveal | AutoScout',
    description: "We processed 137 million UK MOT tests and cross-checked them against 134 catalogued faults, 3,183 DVSA recalls and the NHTSA severity index. The same cars fail in every market.",
    author: { '@type': 'Organization', name: 'AutoScout', url: 'https://autoscout.fyi' },
    publisher: { '@type': 'Organization', name: 'AutoScout', logo: { '@type': 'ImageObject', url: 'https://autoscout.fyi/logo.png' } },
    datePublished: '2026-02-24',
    dateModified: '2026-04-16',
    mainEntityOfPage: { '@type': 'WebPage', '@id': 'https://autoscout.fyi/guides/reliability-data' },
    inLanguage: 'en-GB',
    image: { '@type': 'ImageObject', url: 'https://images.unsplash.com/photo-1568605117036-5fe5e7bab0b7?auto=format&fit=crop&q=80&w=1200', width: 1200, height: 630, caption: 'UK MOT pass rate data analysis: most reliable used cars' },
    articleSection: 'Car Buying Guides',
    keywords: 'MOT pass rates UK, most reliable used cars UK, Honda Jazz reliability, PSA 1.2 PureTech timing belt, Renault Clio Mk4 reliability, used car reliability data, DVSA MOT data, residual value UK, Tesla Model 3 NHTSA, UK car recalls',
    wordCount: 2500,
  };

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: 'Which used car has the highest MOT pass rate in the UK?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Across full generation windows, the VW T-Roc leads at 91.3% first-attempt MOT pass rate (254,088 tests, 2018–22), with the Honda Jazz at 91.0% across 661,921 tests (2015–20) and the Skoda Karoq at 90.5% across 209,266 tests. When the pass rate is re-weighted by failure severity (structural 1.0, engine 0.9, electronics 0.6, consumables 0.2), these three all clear 95%. Honda and Toyota continue to dominate both UK MOT rankings and the ADAC European breakdown index.',
        },
      },
      {
        '@type': 'Question',
        name: 'Which used cars fail the most MOTs in the UK?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Among popular passenger cars, the Renault Clio Mk4 (2013–2019) holds a 76.2% raw pass rate across 1.49 million tests (83.0% severity-weighted): roughly 1 in 4 fails. The Citroën C4 (1.2 PureTech, 2014–2020) records 77.5% across 792,576 tests (86.2% severity-weighted), and the Peugeot 2008 Mk1 (2013–2019) sits at 80.7% across 872,042 tests (87.2% severity-weighted). All three share documented engine and gearbox failure modes consistent across UK and European data. Light commercial vans (Renault Master, Mercedes Citan, Vauxhall Movano) actually fare worse than any passenger car.',
        },
      },
      {
        '@type': 'Question',
        name: 'What is the PSA 1.2 PureTech timing belt problem?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'The PSA 1.2 PureTech engine uses a wet timing belt that runs inside the engine\'s oil. Over time the belt degrades and can shred, seizing the engine. A preventative belt-and-oil service costs £400–£600; a failed engine typically runs £4,000–£6,000 to repair. The belt must be replaced every 5 years regardless of mileage. The problem affects 14 models across Peugeot (208, 2008, 308, 3008, 5008), Citroën (C3, C3 Aircross, C4, C5 Aircross, Berlingo), Vauxhall (Corsa 2019+, Crossland), DS3, and DS4 built between 2014 and 2019.',
        },
      },
      {
        '@type': 'Question',
        name: 'What is a good MOT pass rate for a used car?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Above 85% is generally good on the raw figure: fewer than 1 in 7 tests ends in a failure. The best cars (Honda Jazz, VW T-Roc) clear 91%. The UK national average for first-attempt pass rates sits around 80%. Below 78% means roughly 1 in 4 tests results in a repair bill, a strong signal to either avoid the model or budget carefully for running costs. If you want to strip out the consumables bias (bulbs, wipers), apply severity weights and the thresholds shift up around 5 percentage points.',
        },
      },
      {
        '@type': 'Question',
        name: 'Is the Toyota Corolla Hybrid reliable?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Yes. The Toyota Yaris Hybrid (2020–21) records an 89.5% MOT pass rate across 57,593 tests, and the closely related Lexus NX hybrid (2018–21) manages 92.7% across 72,205 tests. The Lexus IS 300h (2017–19) achieves 90.8% across 25,603 tests. Toyota and Honda hybrids remain the only mainstream engine type that exceeds EU official fuel figures in real-world driving, reflecting lower mechanical stress. ADAC also places Toyota in the top European reliability tier.',
        },
      },
      {
        '@type': 'Question',
        name: 'Are Land Rover and Jaguar reliable used cars?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'No. ADAC rates JLR as the most breakdown-prone major manufacturer in their European dataset covering 10 million drivers. UK MOT data matches: Range Rover turbocharger and gearbox repairs average £5,000. The NHTSA severity index places Range Rover at 2.4 (32 complaints, 18 recalls, 1 fire, 16 injuries), among the worst in the dataset. Annual running costs for JLR vehicles aged 8–12 years typically run £3,000–£5,000. A used Evoque at £9,000 often costs significantly more to own over three years than a Honda Jazz at £11,000.',
        },
      },
      {
        '@type': 'Question',
        name: 'Is the Renault Clio Mk4 reliable?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'The Renault Clio Mk4 (2013–2019) records a 76.2% raw UK MOT first-attempt pass rate across 1.49 million tests, well below the 85% threshold most reliability analysts consider acceptable. Re-weighting by failure severity (which down-weights consumables like bulbs and wipers) lifts it to 83.0%, still the lowest mark among mainstream passenger cars we checked. The 2013 build year is the weakest in the range at 74.6% raw, recovering to around 82% by 2019. The EDC dual-clutch gearbox is the most commonly cited failure, wearing early in slow urban traffic. The same failure pattern shows up in European market data.',
        },
      },
      {
        '@type': 'Question',
        name: 'Which used cars hold their value best in the UK?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'On our audited AutoTrader dealer asking-price snapshot for popular 2022-2024 UK non-EV cars under £50k new, the Honda Jazz leads at 73.3% estimated retained value, followed by the Volkswagen Tiguan (72.1%), Toyota Yaris (70.9%), Audi A1 (68.5%) and Hyundai i10 (66.5%). Public recommendations require an external value-retention citation from another car website, so unaudited or uncited models are excluded from the buyer ranking.',
        },
      },
      {
        '@type': 'Question',
        name: 'Which cars have the most safety recalls?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'On the NHTSA severity index (which weights crash incidents ×5, fires ×8, injuries ×3 and fatalities ×20), the Tesla Model 3 scores highest at 3.5 — driven by 2,457 complaints, 19 fires, 210 injuries, 11 deaths and 31 recalls across 2018–2024 model years. The Jeep Grand Cherokee sits at 2.6 (28 fires, 45 recalls). Range Rover and Tesla Model S both score 2.3–2.4. By contrast, the Nissan Juke and BMW 1 Series record zero complaints and zero recalls in the same window.',
        },
      },
      {
        '@type': 'Question',
        name: 'How many MOT tests were used in this reliability analysis?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: '137,017,903 UK vehicles processed through the DVSA MOT History Trade API, across 17,587 distinct model entries and 53,685 model-year records. Only normal first-attempt tests are included — retests are excluded. Every model shown in our featured charts has a minimum of 10,000 tests for statistical reliability. The MOT data was cross-referenced with 134 catalogued UK faults, 3,183 DVSA recall entries, the NHTSA severity index for 156 models, and Germany\'s ADAC Pannenstatistik.',
        },
      },
    ],
  };

  const datasetSchema = {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: 'UK Used Car Reliability Data — 137 Million DVSA MOT Tests',
    description: 'MOT pass rates, failure categories, audited dealer asking-price retained-value estimates and safety-severity scores for the most popular used cars in the UK, derived from 137 million DVSA MOT test records, 3,183 UK recall entries, the NHTSA severity index and ADAC European reliability survey data.',
    url: 'https://autoscout.fyi/guides/reliability-data',
    creator: { '@type': 'Organization', name: 'AutoScout', url: 'https://autoscout.fyi' },
    isBasedOn: 'https://www.data.gov.uk/dataset/e3939ef8-30c7-4ca8-9c7c-ad9475cc9b2e',
    license: 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
    keywords: ['MOT pass rates', 'UK car reliability', 'used car reliability', 'DVSA', 'Honda Jazz reliability', 'PSA PureTech timing belt', 'Renault Clio Mk4 reliability', 'residual value UK', 'NHTSA severity index'],
    spatialCoverage: 'United Kingdom',
    temporalCoverage: '2018/2024',
    variableMeasured: 'MOT pass rate, audited asking-price retained-value estimate, safety severity score',
    measurementTechnique: 'DVSA MOT History Trade API analysis, AutoTrader listing medians, NHTSA complaint/recall weighting',
  };

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://autoscout.fyi' },
      { '@type': 'ListItem', position: 2, name: 'Guides', item: 'https://autoscout.fyi/guides' },
      { '@type': 'ListItem', position: 3, name: 'Car Reliability Data', item: 'https://autoscout.fyi/guides/reliability-data' },
    ],
  };

  return (
    <div className="min-h-screen bg-white">
      <SEOMeta
        title="Most Reliable Used Cars UK: What 137 Million MOT Tests Reveal | AutoScout"
        description="Honda HR-V tops UK MOT pass rates at 92.2%. Citroën C4 fails 1 in 4 at 77.5%. Honda Jazz leads our audited dealer asking-price value snapshot. 137M DVSA tests + NHTSA severity index."
        canonical="https://autoscout.fyi/guides/reliability-data"
        schema={[articleSchema, faqSchema, datasetSchema, breadcrumbSchema]}
      />

      <SiteHeader />

      {/* Hero */}
      <div className="w-full h-[420px] bg-gray-900 relative overflow-hidden">
        <img
          src="https://images.unsplash.com/photo-1449965408869-eaa3f722e40d?auto=format&fit=crop&q=80&w=2000"
          alt="UK family loading into a used car — reliability matters more than badge"
          width={2000}
          height={420}
          className="w-full h-full object-cover opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-gray-900/90 via-gray-900/20 to-transparent" />
        <div className="absolute bottom-0 left-0 right-0 px-6 pb-10 max-w-[860px] mx-auto">
          <p className="text-gray-400 text-xs font-semibold uppercase tracking-widest mb-3">Data & Analysis</p>
          <h1 className="text-3xl md:text-5xl font-bold text-white leading-tight">
            137 million MOT tests.<br className="hidden md:block" /> Here's what they show.
          </h1>
        </div>
      </div>

      <article className="max-w-[720px] mx-auto px-4 lg:px-6 py-12">

        <div className="flex items-center gap-x-3 gap-y-2 text-sm text-gray-400 mb-10 flex-wrap">
          <span className="font-semibold text-gray-700">By the AutoScout team</span>
          <span>·</span>
          <span>137M MOT tests · 134 catalogued faults · 3,183 models</span>
          <span>·</span>
          <span>Updated April 2026</span>
          <span>·</span>
          <span>14 min read</span>
        </div>

        {/* Intro */}
        <p className="text-xl text-gray-700 leading-relaxed mb-6">
          We pulled 137,017,903 UK vehicles out of the DVSA MOT History Trade API and ran the numbers. Then we cross-checked the result against ADAC's German breakdown index, the NHTSA complaint and recall database, and a 134-entry fault catalogue built from Honest John, Which?, DVSA recalls and owner forums. No single source tells the whole story — which is why we use four.
        </p>
        <p className="text-lg text-gray-600 leading-relaxed mb-6">
          A fair warning up front: MOT pass rate is a rough proxy, not a verdict. It picks up owner behaviour, fleet age and maintenance spend as much as it picks up engineering. The interesting finding isn't any single percentage — it's what shows up when the same cars cluster at the same end of four independent datasets.
        </p>
        <p className="text-lg text-gray-600 leading-relaxed mb-8">
          What follows is the picture those four datasets paint of the cars most British buyers actually look at — the Hondas, Toyotas, Peugeots, Citroëns and Fords that dominate used forecourts — with the caveats that matter when you're trying to work out whether a £9,000 SUV is a bargain or a repair bill in disguise.
        </p>

        {/* Quick answer */}
        <div className="bg-gray-50 border-l-4 border-[#1c3c95] p-5 mb-10 rounded-r-lg">
          <p className="font-bold text-gray-900 mb-2 text-xs uppercase tracking-wider">Quick answer</p>
          <p className="text-gray-800 leading-relaxed">
            AutoScout's reliability scores cross-reference <strong>137M DVSA MOT tests</strong>, the <strong>NHTSA</strong> US complaints/recalls database, the German <strong>ADAC Pannenstatistik</strong> breakdown index, and a <strong>134-fault catalogue</strong> hand-built from Honest John, Which?, DVSA recalls and owner forums. The cars that score "Good" cluster at the same end of all four datasets — that's the signal we trust. MOT pass rate alone is a proxy, not a verdict; it picks up owner behaviour as much as engineering.
          </p>
        </div>

        {/* Table of contents */}
        <nav aria-label="In this guide" className="bg-white border border-gray-200 rounded-lg p-5 mb-12">
          <p className="font-bold text-gray-900 mb-3 text-xs uppercase tracking-wider">In this guide</p>
          <ol className="space-y-2 text-[#1c3c95]">
            <li><a href="#what-mot-measures" className="hover:underline">1. What the MOT actually measures (and what it misses)</a></li>
            <li><a href="#mot-pass-rates" className="hover:underline">2. MOT pass rates by make and model</a></li>
            <li><a href="#residual-value" className="hover:underline">3. Residual value as a reliability proxy</a></li>
            <li><a href="#worst-cars" className="hover:underline">4. The cars that fail at every test</a></li>
            <li><a href="#psa-puretech" className="hover:underline">5. The PSA Puretech wet-belt story</a></li>
            <li><a href="#hybrid-reliability" className="hover:underline">6. Why hybrids beat both petrol and EV on long-term reliability</a></li>
            <li><a href="#engine-stress" className="hover:underline">7. Engine stress: the metric that actually predicts faults</a></li>
            <li><a href="#recall-severity" className="hover:underline">8. Recall severity — which recalls actually matter</a></li>
            <li><a href="#unreliable-brands" className="hover:underline">9. The least reliable brands in the UK (and what they share)</a></li>
            <li><a href="#what-to-do" className="hover:underline">10. What to do with this — buying, owning, selling</a></li>
          </ol>
        </nav>

        {/* Stats strip */}
        <div className="grid grid-cols-3 gap-3 mb-14">
          {[
            { stat: '137M', label: 'UK vehicles in\nDVSA MOT dataset' },
            { stat: '134',  label: 'catalogued faults\ncross-validated' },
            { stat: '3,183', label: 'models tracked\nin UK recall index' },
          ].map(({ stat, label }) => (
            <div key={stat} className="border border-gray-200 rounded-xl p-5 text-center bg-gray-50">
              <div className="text-2xl font-bold text-gray-900 mb-1">{stat}</div>
              <div className="text-xs text-gray-500 leading-snug whitespace-pre-line">{label}</div>
            </div>
          ))}
        </div>

        <div className="w-12 h-px bg-gray-200 mb-12" />

        {/* Overall verdict */}
        <div className="border border-gray-200 rounded-2xl overflow-hidden mb-14">
          <div className="bg-gray-50 border-b border-gray-200 px-6 py-4">
            <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-widest">Overall verdict</p>
            <h2 className="text-xl font-bold text-gray-900 mt-1">What the data says before you go shopping</h2>
          </div>
          <div className="px-6 py-6 grid md:grid-cols-2 gap-6">
            <div>
              <p className="text-[11px] font-semibold text-[#1c3c95] uppercase tracking-wider mb-3">Strengths in the market</p>
              <ul className="space-y-2">
                {[
                  'Honda Jazz, HR-V and Civic clear 88–91% raw pass rate across 1.1 million combined UK tests, and 94–95% once the score is severity-weighted — matching ADAC\'s top reliability tier in Germany.',
                  'Toyota-group hybrids (Yaris, Lexus NX, Lexus IS 300h) are the only mainstream engines to beat their EU fuel figure in real-world driving.',
                  'Honda Jazz, VW Tiguan and Toyota Yaris lead the audited, externally cited dealer asking-price value snapshot.',
                ].map(s => (
                  <li key={s} className="flex gap-2 text-sm text-gray-700 leading-relaxed">
                    <CheckCircle size={14} className="text-[#1c3c95] shrink-0 mt-0.5" />
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-amber-600 uppercase tracking-wider mb-3">Weaknesses to watch for</p>
              <ul className="space-y-2">
                {[
                  'The PSA 1.2 PureTech wet-belt flaw sits inside 14 Peugeot, Citroën, Vauxhall and DS models from 2014–2019.',
                  'JLR sits bottom of every reliability dataset — UK MOT, ADAC, NHTSA (Range Rover 2.4 severity) and our own fault catalogue.',
                  'The Tesla Model 3 tops the NHTSA severity index at 3.5 — the highest score in a 156-model dataset that weights fires and fatalities.',
                ].map(w => (
                  <li key={w} className="flex gap-2 text-sm text-gray-700 leading-relaxed">
                    <AlertTriangle size={14} className="text-amber-500 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="border-t border-gray-100 px-6 py-4 bg-gray-50">
            <p className="text-sm text-gray-600 leading-relaxed">
              <span className="font-semibold text-gray-800">Recommendation.</span> For buyers prioritising low running costs, a Honda Jazz or Toyota Yaris Hybrid remains the single best-evidenced choice in the UK used market. If you need a bigger car, the VW T-Roc and Skoda Karoq both clear 90% on sample sizes north of 200,000 tests. Treat anything with a PSA 1.2 PureTech badge as a £400–£600 service bill unless you have the paperwork to prove otherwise.
            </p>
          </div>
        </div>

        {/* Methodology / caveats */}
        <h2 id="what-mot-measures" className="text-2xl font-bold text-gray-900 mb-3">
          What MOT data can and can't tell you
        </h2>
        <p className="text-gray-600 leading-relaxed mb-4">
          This comes up every time we publish these figures, and it's fair. MOT pass rate is not a reliability score. The MOT tests roadworthiness — brakes, tyres, lights, suspension, emissions, structural corrosion — and nothing else. It doesn't test the engine internals, it doesn't test wet-belt condition, and it doesn't test gearbox wear. A car with a shredded PureTech belt never takes an MOT: the engine is already dead in a driveway somewhere.
        </p>
        <p className="text-gray-600 leading-relaxed mb-4">
          The failure categories across 36 million weighted tests back this up. Roughly <strong>51%</strong> of failures are consumables (brakes, tyres, bulbs, wipers), <strong>28%</strong> are structural or suspension, <strong>15%</strong> are electronics and lighting, and only about <strong>6%</strong> are engine-related emissions or misfire codes. That's why French cars cluster at the bottom of the chart: thinner rust protection, complex suspension and fragile electronics push up the consumables-and-corrosion side of the ledger even when the engine itself is fine.
        </p>
        <p className="text-gray-600 leading-relaxed mb-6">
          There are honest confounds to call out. Popular budget cars accumulate more tests from second, third and fourth owners — buyers with smaller maintenance budgets than the average BMW owner. A Clio at £1,500 is not getting the same pre-MOT check-over as a £20,000 Macan. Some of the pass-rate gap is the car, and some of it is the pocket of the person driving it.
        </p>

        <div className="border border-gray-200 rounded-2xl overflow-hidden mb-12">
          <div className="bg-gray-50 border-b border-gray-200 px-5 py-3">
            <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-widest">How we read the data</p>
          </div>
          <div className="px-5 py-5 grid md:grid-cols-2 gap-6 text-sm">
            <div>
              <p className="text-[11px] font-semibold text-[#1c3c95] uppercase tracking-wider mb-2">What MOT data is good for</p>
              <ul className="space-y-1.5 text-gray-700 leading-relaxed">
                <li className="flex gap-2"><CheckCircle size={14} className="text-[#1c3c95] shrink-0 mt-0.5" /><span>Spotting consistent patterns across brands — e.g. Honda clustering at the top across every sample size.</span></li>
                <li className="flex gap-2"><CheckCircle size={14} className="text-[#1c3c95] shrink-0 mt-0.5" /><span>Flagging wear-prone chassis, corrosion and electronics issues that repeat across a model range.</span></li>
                <li className="flex gap-2"><CheckCircle size={14} className="text-[#1c3c95] shrink-0 mt-0.5" /><span>Cross-referencing against ADAC, NHTSA and owner-forum fault data — if all four agree, the story holds.</span></li>
              </ul>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-amber-600 uppercase tracking-wider mb-2">What it can't tell you</p>
              <ul className="space-y-1.5 text-gray-700 leading-relaxed">
                <li className="flex gap-2"><AlertTriangle size={14} className="text-amber-500 shrink-0 mt-0.5" /><span>Whether a wet belt has been changed — MOT never looks inside the engine.</span></li>
                <li className="flex gap-2"><AlertTriangle size={14} className="text-amber-500 shrink-0 mt-0.5" /><span>Whether the pass-rate drag is engineering or demographics — a popular budget car gathers both.</span></li>
                <li className="flex gap-2"><AlertTriangle size={14} className="text-amber-500 shrink-0 mt-0.5" /><span>Catastrophic failures (engine seizure, gearbox death) — those cars are off the road before an MOT is due.</span></li>
              </ul>
            </div>
          </div>
          <div className="border-t border-gray-100 px-5 py-3 bg-gray-50">
            <p className="text-xs text-gray-500 leading-relaxed">
              For engine-specific faults we rely on the fault catalogue, not the pass-rate chart. Both are shown below, and the sections are labelled so you can tell which signal is doing the talking.
            </p>
          </div>
        </div>

        {/* ── CHART 1: PASS RATES ──────────────────── */}
        <h2 id="mot-pass-rates" className="text-2xl font-bold text-gray-900 mb-3">
          Pass rates: where the gap sits in 2026
        </h2>
        <p className="text-gray-600 leading-relaxed mb-4">
          Every model in the chart below has at least 100,000 real tests behind it, and most have several times more. What they show is a gap of roughly 15 percentage points between the best and worst mainstream passenger cars of this era, often at similar asking prices on the same forecourt.
        </p>
        <p className="text-gray-600 leading-relaxed mb-8">
          A 77.5% first-attempt pass rate means roughly one in four tests ends in a repair bill. Some of that is bulbs and wipers. Some of it is brakes, suspension and emissions. We'll split those out in the next chart.
        </p>

        <div className="border border-gray-200 rounded-2xl overflow-hidden mb-3">
          <div className="bg-gray-50 border-b border-gray-200 px-5 py-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
              MOT first-attempt pass rate — UK (DVSA)
            </span>
            <div className="flex items-center gap-4 text-xs text-gray-400">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-2 rounded-sm inline-block bg-[#1c3c95]" /> Reliable
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-2 rounded-sm inline-block bg-gray-300" /> Avoid
              </span>
            </div>
          </div>

          <div className="px-2 pt-4 pb-2" style={{ height: 380 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                layout="vertical"
                data={passRateData}
                margin={{ top: 4, right: 52, bottom: 4, left: 8 }}
                barCategoryGap="20%"
              >
                <CartesianGrid horizontal={false} stroke="#f3f4f6" strokeDasharray="4 4" />
                <XAxis
                  type="number"
                  domain={[60, 100]}
                  ticks={[60, 70, 80, 90, 100]}
                  tickFormatter={v => `${v}%`}
                  tick={{ fontSize: 11, fill: '#9ca3af' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="shortLabel"
                  width={108}
                  tick={{ fontSize: 12, fill: '#374151' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<PassRateTooltip />} cursor={{ fill: '#f9fafb' }} />
                <ReferenceLine
                  x={85}
                  stroke="#d1d5db"
                  strokeDasharray="4 3"
                  label={{ value: '85%', position: 'top', fontSize: 10, fill: '#9ca3af' }}
                />
                <Bar dataKey="rate" radius={[0, 6, 6, 0]} maxBarSize={28}>
                  {passRateData.map(entry => (
                    <Cell
                      key={entry.label}
                      fill={entry.reliable ? '#1c3c95' : '#d1d5db'}
                    />
                  ))}
                  <LabelList
                    dataKey="rate"
                    position="right"
                    formatter={(v: number) => `${v}%`}
                    style={{ fontSize: 12, fontWeight: 600, fill: '#374151' }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="border-t border-gray-100 px-5 py-3">
            <p className="text-xs text-gray-400">
              Source: DVSA MOT History Trade API · Normal tests only · All models: 100,000+ tests · Year brackets: car generation (Clio Mk4 2013–19, C4 PureTech 2014–20, 2008 Mk1 2013–19, others 2015–21)
            </p>
          </div>
        </div>

        {/* Severity-weighted callout */}
        <div className="border border-gray-200 rounded-2xl overflow-hidden mb-10">
          <div className="bg-gray-50 border-b border-gray-200 px-5 py-3 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-widest">Severity-weighted view</p>
              <p className="text-sm font-semibold text-gray-900 mt-1">Strip the bulbs and wipers, and the picture changes</p>
            </div>
            <span className="text-[10px] text-gray-400 uppercase tracking-wider">Used by the AutoScout score engine</span>
          </div>
          <div className="px-5 py-5">
            <p className="text-sm text-gray-600 leading-relaxed mb-4">
              The chart above is raw DVSA pass rate — every failure category rolled together. The critique that this conflates engineering with maintenance is fair. So we apply the same severity weights AutoScout uses on the homepage score: <strong>structural 1.0</strong>, <strong>engine 0.9</strong>, <strong>electronics 0.6</strong>, <strong>consumables 0.2</strong>. A car failing for a worn wiper counts one-fifth of a car failing for brake-line corrosion.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-sm mb-4">
              {passRateData.map(d => (
                <div key={d.label} className="flex items-center justify-between border-b border-gray-100 py-1.5">
                  <span className="text-gray-700">{d.label}</span>
                  <span className="text-gray-500 font-mono text-xs tabular-nums">
                    {d.rate}% <span className="text-gray-300">→</span> <strong className="text-gray-900">{d.sevRate}%</strong>
                  </span>
                </div>
              ))}
            </div>
            <p className="text-sm text-gray-500 leading-relaxed">
              Every car gains 4–9 percentage points, but the ranking barely moves: the Citroën C4 rises from 77.5% to 86.2%, the Renault Clio from 76.2% to 83.0%, the Honda Jazz from 91.0% to 95.5%. The gap between the most and least reliable narrows, but it doesn't close. In other words, the criticism is right that raw pass rate flatters the effect — and wrong that it invents one.
            </p>
          </div>
        </div>

        <p className="text-gray-600 leading-relaxed mb-4">
          The reliable cluster shares a family resemblance: naturally aspirated or conservative hybrid engines, chain-driven timing, nothing exotic under the bonnet. Unlike some rival datasets, ADAC's German breakdown numbers tell the same story — Honda and Toyota both rank in the top reliability tier across all 156 European models ADAC tracks.
        </p>
        <p className="text-gray-600 leading-relaxed mb-4">
          These aren't different cars performing differently in different countries. They're the same cars, built the same way, producing the same outcome whether they're registered in Leeds or Leipzig.
        </p>

        {/* Pull quote */}
        <div className="border-l-4 border-[#1c3c95] bg-gray-50 pl-5 pr-5 py-4 mb-8 rounded-r-lg">
          <Quote size={16} className="text-[#1c3c95] mb-2" />
          <p className="text-sm text-gray-700 italic leading-relaxed mb-2">
            "Honda's engineering conservatism isn't glamorous, but across 500,000+ UK tests it returns the same answer every year. You don't need a new dataset to know what to buy — you just need to stop ignoring the old one."
          </p>
          <p className="text-xs text-gray-400">— AutoScout data team</p>
        </div>

        <div className="border-l-4 border-[#1c3c95] pl-5 py-1 mb-12">
          <p className="text-sm text-gray-700 leading-relaxed">
            <strong className="text-gray-900">The Honda pattern.</strong> Jazz, HR-V and Civic clear 88–91% raw pass rate across more than 1.1 million combined UK tests, and 94–96% once the failures are severity-weighted. ADAC places Honda in its top reliability tier, and our fault catalogue lists zero critical engine defects against the brand's mainstream petrol range. Same engineering philosophy, same outcome, wherever you happen to be driving.
          </p>
        </div>

        {/* ── SECTION: RESIDUAL VALUE ─────────────── */}
        <h2 id="residual-value" className="text-2xl font-bold text-gray-900 mb-3">
          Residual value: the cars that lose less
        </h2>
        <p className="text-gray-600 leading-relaxed mb-4">
          Reliability is half the story. The other half is what happens to the car's price once you drive it off the forecourt. We cross-referenced popular 2022–2024 UK non-EV models on AutoTrader against audited public new-price baselines and took the dealer asking-price median in a 20k–50k mile window. The public chart only includes cars also cited by other car websites as strong residual-value or well-supported used-price models.
        </p>
        <p className="text-gray-600 leading-relaxed mb-8">
          The important change is the guardrail. If a model has a stale or unaudited MSRP baseline, or no external value-retention citation, it stays out of this buyer-facing chart. That keeps prestige and low-supply outliers from looking artificially strong just because their original new-price anchor was too low.
        </p>

        <div className="border border-gray-200 rounded-2xl overflow-hidden mb-3">
          <div className="bg-gray-50 border-b border-gray-200 px-5 py-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
              Estimated retained value — AutoTrader asking-price medians
            </span>
            <span className="text-xs text-gray-400">Scraped March 2026</span>
          </div>

          <div className="px-2 pt-4 pb-2" style={{ height: 380 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                layout="vertical"
                data={retainedData}
                margin={{ top: 4, right: 52, bottom: 4, left: 8 }}
                barCategoryGap="18%"
              >
                <CartesianGrid horizontal={false} stroke="#f3f4f6" strokeDasharray="4 4" />
                <XAxis
                  type="number"
                  domain={[45, 80]}
                  ticks={[50, 60, 70, 80]}
                  tickFormatter={v => `${v}%`}
                  tick={{ fontSize: 11, fill: '#9ca3af' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="shortLabel"
                  width={108}
                  tick={{ fontSize: 12, fill: '#374151' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<RetainedTooltip />} cursor={{ fill: '#f9fafb' }} />
                <ReferenceLine
                  x={70}
                  stroke="#d1d5db"
                  strokeDasharray="4 3"
                  label={{ value: '70%', position: 'top', fontSize: 10, fill: '#9ca3af' }}
                />
                <Bar dataKey="rate" radius={[0, 6, 6, 0]} maxBarSize={26}>
                  {retainedData.map(entry => (
                    <Cell
                      key={entry.label}
                      fill={entry.rate >= 70 ? '#1c3c95' : '#d1d5db'}
                    />
                  ))}
                  <LabelList
                    dataKey="rate"
                    position="right"
                    formatter={(v: number) => `${v}%`}
                    style={{ fontSize: 12, fontWeight: 600, fill: '#374151' }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="border-t border-gray-100 px-5 py-3">
            <p className="text-xs text-gray-400">
              Source: AutoTrader dealer asking-price medians, 2022–2024 registrations, 20k–50k mile window · audited public new-price baselines · scraped 2026-03-29
            </p>
          </div>
        </div>

        <p className="text-gray-600 leading-relaxed mb-4">
          You may still see Porsche and Land Cruiser models with very high raw retained-value estimates in private analysis. We do not promote those rows here unless they pass the same buyer-useful filters: audited MSRP baseline, external citation, under-£50k new-price scope, at least 100 listings, at least 40 sampled prices and a controlled price spread.
        </p>
        <p className="text-gray-600 leading-relaxed mb-4">
          Asking prices also run higher than transaction prices. Treat the percentages as a ranking signal for comparison shopping, not a guaranteed residual value or an exact trim valuation.
        </p>

        <div className="border-l-4 border-[#1c3c95] pl-5 py-1 mb-12">
          <p className="text-sm text-gray-700 leading-relaxed">
            <strong className="text-gray-900">The maths that matters.</strong> Reliability and retained value are linked, but only when the inputs are honest. An asking-price median divided by a stale new-price baseline can make a model look better than it is. That is why the public ranking now requires audited MSRP sources and an external value-retention citation before a car can appear.
          </p>
        </div>

        {/* What the failures have in common */}
        <h2 id="worst-cars" className="text-2xl font-bold text-gray-900 mb-4">
          What the failures have in common
        </h2>

        <p className="text-gray-600 leading-relaxed mb-5">
          The cars at the bottom of the chart share a pattern: documented structural and electrical wear, patchy maintenance histories, and engines that — in the worst cases — fail before the MOT date even arrives. Below, we separate the two signals. The MOT number tells you about the fleet's wear profile. The fault catalogue tells you about the engineering that never makes it to the test bay.
        </p>

        <div className="space-y-4 mb-10">
          <VerdictCard
            title="Citroën C4 · 1.2 PureTech · 2014–2020"
            subtitle="Same engine across UK, Germany, Netherlands, France"
            figure="77.5%"
            figureLabel="Raw · 86.2% severity-weighted · 792,576 tests"
            strengths={[
              'Genuinely comfortable long-distance ride, the C4\'s traditional strength.',
              'Cheap to buy and plentiful on the used market — good examples sit under £6,000.',
            ]}
            weaknesses={[
              'Nearly 1 in 4 tests ends in a failure — worst passenger-car rate in our chart.',
              'High advisory rate (around 50% of tests) — suspension, brake and electronics wear add up quickly. This is what the MOT number actually reflects.',
              'Separately, the 1.2 PureTech wet belt is a documented catastrophic-failure risk in forum, Honest John and recall data. It doesn\'t fail the MOT — it just kills the car between them.',
            ]}
            verdict="The pass-rate signal tells you the fleet is maintenance-hungry. The wet-belt signal, which sits outside MOT data, tells you the worst examples are one skipped service away from a £4,000 repair. Both stories aim at the same conclusion: only buy a C4 with a paper trail of recent belt-and-oil work."
          />

          <VerdictCard
            title="Renault Clio Mk4 · 2013–2019"
            subtitle="High-volume pan-European car, same spec continent-wide"
            figure="76.2%"
            figureLabel="Raw · 83.0% severity-weighted · 1.49M tests"
            strengths={[
              'Later 2018–19 build years improve to around 82% raw — supply of cleaner examples exists.',
              'The best-selling supermini in its era: parts and garage familiarity are universal.',
              'Naturally aspirated 0.9 TCe variants avoid the worst gearbox issues.',
            ]}
            weaknesses={[
              'The EDC dual-clutch gearbox shudders and wears early in slow urban traffic.',
              '2013 build year dips to 74.6% — the oldest examples drag down the average.',
              'Our largest single-model sample in the dataset. At 1.49 million tests, the pattern is not statistical noise.',
            ]}
            verdict="True, a well-kept manual Clio can still make a decent first car. But the same pattern shows up in every European market, and even on the severity-weighted score (83.0%) it sits below every reliable car in the chart."
          />

          <VerdictCard
            title="Peugeot 2008 Mk1 · 2013–2019"
            subtitle="Same 1.2 PureTech, same markets, same outcome"
            figure="80.7%"
            figureLabel="Raw · 87.2% severity-weighted · 872,042 tests"
            strengths={[
              'High-riding supermini SUV — a practical layout that family buyers still want.',
              'Pass rates climb sharply after 2019 once drivetrain changes landed.',
            ]}
            weaknesses={[
              'Pre-2019 cars share the wet-belt fault with the Citroën C4 — preventive replacement is non-negotiable.',
              'One of the UK and Europe\'s best-selling small SUVs in this era. Plenty are on the road right now with a timing belt that has never been replaced.',
            ]}
            verdict="Depending on how you buy, the 2008 can be fine. Insist on proof of belt-and-oil work within the last 48 months. If the seller can't produce it, budget a £400–£600 service before you hand over any money."
          />
        </div>

        {/* Why French cars fail */}
        <div className="bg-gray-50 border border-gray-200 rounded-2xl p-6 mb-10">
          <h3 className="font-bold text-gray-900 mb-3">Why French cars fail — it's not just the engine</h3>
          <p className="text-sm text-gray-600 leading-relaxed mb-3">
            Honestly, most MOT failures have nothing to do with engine quality. The test checks roadworthiness: brakes, tyres, suspension, lights, emissions, structural corrosion. The reason French cars cluster at the bottom of pass-rate tables is four things working against them at once.
          </p>
          <div className="space-y-2 text-sm text-gray-600">
            <div className="flex gap-3">
              <span className="font-semibold text-gray-800 shrink-0 w-36">Electrics.</span>
              <span>Renault and Citroën over-engineered their electronics relative to build durability. A lit engine management light is an automatic MOT fail, even if nothing is mechanically wrong. The BSI unit on many Citroëns and Peugeots (the car's central computer) is a known failure point that can trigger phantom faults across the entire car.</span>
            </div>
            <div className="flex gap-3">
              <span className="font-semibold text-gray-800 shrink-0 w-36">Corrosion.</span>
              <span>French cars of the 2005–2018 era used thinner steel with less thorough rustproofing than their German or Japanese rivals. Sill rot, rear arch rust and corrosion around seatbelt anchor points are common. Structural corrosion is an immediate fail.</span>
            </div>
            <div className="flex gap-3">
              <span className="font-semibold text-gray-800 shrink-0 w-36">Suspension wear.</span>
              <span>Citroën and Peugeot use more complex suspension setups with more joints, more wear points and tighter tolerances. Worn rear trailing-arm bushes on a 308 cost little to fix, but they'll fail an MOT the moment an examiner spots play.</span>
            </div>
            <div className="flex gap-3">
              <span className="font-semibold text-gray-800 shrink-0 w-36">Fleet age.</span>
              <span>The Clio and 208 are two of the most popular budget used cars in the UK, meaning more of them are being driven older, harder and with less maintenance spend. The data reflects the whole fleet. A £1,500 Clio is not getting the same care as an £8,000 Toyota Yaris.</span>
            </div>
          </div>
          <p className="text-sm text-gray-500 mt-4 leading-relaxed">
            The engine failures — the PureTech timing belt and the EDC gearbox — sit on top of all of this. They're not the only reason French cars lag, but they're the most expensive one.
          </p>
        </div>

        {/* PureTech */}
        <h2 id="psa-puretech" className="text-2xl font-bold text-gray-900 mb-4">
          One engine flaw. Fourteen models. Every European market.
        </h2>
        <p className="text-gray-600 leading-relaxed mb-3">
          The most striking single finding in the dataset isn't a brand — it's an engine. PSA's 1.2 PureTech is built once and fitted to cars sold under four different badges: Peugeot, Citroën, Vauxhall and DS. Every buyer across Europe thinks they're choosing between different brands. In practice, they're all acquiring the same mechanical liability.
        </p>
        <p className="text-gray-600 leading-relaxed mb-7">
          This isn't a Peugeot problem or a Citroën problem. It's a cross-badge issue that catches buyers right across the used market, regardless of which badge they were trying to seek out or avoid.
        </p>

        <div className="border border-gray-200 rounded-xl p-6 mb-5">
          <p className="text-sm font-semibold text-gray-900 mb-2">Affected models, 2014 to 2019 build years</p>
          <p className="text-xs text-gray-500 mb-4 leading-relaxed">
            Important Vauxhall note: only the PSA-era Corsa Mk4/F (2019 onwards) and the Crossland share the PureTech. The earlier GM-era Corsa Mk3 / Mk3.5 and pre-2019 Astra use entirely different engines and are <em>not</em> affected.
          </p>
          <div className="grid grid-cols-2 gap-x-8 gap-y-2 text-sm text-gray-600">
            {[
              'Peugeot 208', 'Peugeot 2008', 'Peugeot 308', 'Peugeot 3008',
              'Peugeot 5008', 'Citroën C3', 'Citroën C3 Aircross', 'Citroën C4',
              'Citroën C5 Aircross', 'Citroën Berlingo', 'Vauxhall Corsa (2019+ PSA era)',
              'Vauxhall Crossland', 'DS3', 'DS4',
            ].map(m => (
              <div key={m} className="flex items-center gap-2">
                <div className="w-1 h-1 rounded-full bg-gray-300 shrink-0" />
                {m}
              </div>
            ))}
          </div>
        </div>

        <div className="border-l-4 border-amber-400 pl-5 py-1 mb-12">
          <p className="text-sm text-gray-700 leading-relaxed">
            <strong className="text-gray-900">If you're looking at any of these:</strong> ask when the timing belt was last changed and ask for the invoice. The belt needs replacing every five years and most owners have no idea it exists. Budget between £400 and £600 for a preventative replacement — or walk away from anything over five years old without paperwork.
          </p>
        </div>

        {/* Hybrids */}
        <h2 id="hybrid-reliability" className="text-2xl font-bold text-gray-900 mb-4">
          The only engine type that beats its own figures
        </h2>
        <p className="text-gray-600 leading-relaxed mb-3">
          Toyota and Honda hybrid systems were designed with a deliberate conservatism that has proven, across two decades of real-world data, to be exactly the right call. The battery never fully charges or depletes. The electric motor assists the engine rather than replacing it. Less heat, less sustained stress, fewer components under maximum load at the same time.
        </p>
        <p className="text-gray-600 leading-relaxed mb-4">
          This shows up in UK MOT data. It shows up in ADAC's German breakdown database. It shows up in EU real-world efficiency monitoring. Three sources, independently gathered, reaching the same conclusion — which is about as solid as reliability data gets.
        </p>

        <div className="grid grid-cols-3 gap-3 mb-8">
          {[
            { car: 'Toyota Yaris Hybrid', year: '2020–21', rate: '89.5%', tests: '57,593' },
            { car: 'Lexus NX Hybrid',     year: '2018–21', rate: '92.7%', tests: '72,205' },
            { car: 'Lexus IS 300h',       year: '2017–19', rate: '90.8%', tests: '25,603' },
          ].map(({ car, year, rate, tests }) => (
            <div key={car} className="border border-gray-200 rounded-xl p-5 text-center">
              <div className="text-3xl font-bold text-[#1c3c95] mb-2">{rate}</div>
              <div className="font-semibold text-gray-900 text-sm mb-1">{car}</div>
              <div className="text-xs text-gray-400">{year} · {tests} tests</div>
            </div>
          ))}
        </div>

        <p className="text-gray-600 leading-relaxed mb-4">
          92.7% on the Lexus NX is unusually strong for a premium crossover. You might expect a complex hybrid luxury SUV to rack up more MOT faults than a Toyota Yaris — in practice the shared Toyota Hybrid System II drivetrain delivers the opposite. True, the newer Toyota Corolla Hybrid (2023) clears 93.5%, but the sample is still small at under 200 tests. The 72,205-test NX figure is what carries statistical weight.
        </p>

        <div className="border-l-4 border-[#1c3c95] pl-5 py-1 mb-12">
          <p className="text-sm text-gray-700 leading-relaxed">
            <strong className="text-gray-900">On the battery worry.</strong> Toyota hybrid batteries are designed for 150,000 miles and beyond. A remanufactured Prius battery costs roughly £700 to £1,200 today. A decade ago, buyers feared bills of £3,000 or more. It hasn't played out that way.
          </p>
        </div>

        {/* ── CHART 2: ENGINE STRESS ────────────────── */}
        <h2 id="engine-stress" className="text-2xl font-bold text-gray-900 mb-3">
          The engine under more stress than its maker admits
        </h2>
        <p className="text-gray-600 leading-relaxed mb-3">
          The EU tracks real-world fuel consumption across every car registered in 27 European countries. Engines that consistently run harder than their official test figures are under more sustained mechanical stress, and that stress eventually shows up in failure data.
        </p>
        <p className="text-gray-600 leading-relaxed mb-8">
          The chart below shows how far each engine type falls short of — or exceeds — its official economy figure in real-world European driving. One engine type beats its official number. Every other misses it, some by a considerable distance.
        </p>

        <div className="border border-gray-200 rounded-2xl overflow-hidden mb-3">
          <div className="bg-gray-50 border-b border-gray-200 px-5 py-3 flex justify-between items-center">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
              Real-world vs. official fuel economy — EU / EEA data
            </span>
            <span className="text-xs text-gray-400">− = worse than official</span>
          </div>

          <div className="px-2 pt-4 pb-2" style={{ height: 290 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                layout="vertical"
                data={engineGapData}
                margin={{ top: 4, right: 56, bottom: 4, left: 8 }}
                barCategoryGap="22%"
              >
                <CartesianGrid horizontal={false} stroke="#f3f4f6" strokeDasharray="4 4" />
                <XAxis
                  type="number"
                  domain={[-26, 6]}
                  ticks={[-20, -10, 0]}
                  tickFormatter={v => v > 0 ? `+${v}%` : `${v}%`}
                  tick={{ fontSize: 11, fill: '#9ca3af' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={140}
                  tick={{ fontSize: 12, fill: '#374151' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<EngineTooltip />} cursor={{ fill: '#f9fafb' }} />
                <ReferenceLine
                  x={0}
                  stroke="#374151"
                  strokeWidth={1.5}
                  label={{ value: 'Official figure', position: 'top', fontSize: 10, fill: '#6b7280' }}
                />
                <Bar dataKey="gap" radius={[0, 6, 6, 0]} maxBarSize={30}>
                  {engineGapData.map(entry => (
                    <Cell
                      key={entry.label}
                      fill={
                        entry.gap > 0 ? '#1c3c95'
                        : entry.gap <= -20 ? '#374151'
                        : entry.gap <= -15 ? '#6b7280'
                        : '#9ca3af'
                      }
                    />
                  ))}
                  <LabelList
                    dataKey="gap"
                    position="right"
                    formatter={(v: number) => v > 0 ? `+${v}%` : `${v}%`}
                    style={{ fontSize: 12, fontWeight: 600, fill: '#374151' }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="border-t border-gray-100 px-5 py-3">
            <p className="text-xs text-gray-400">
              Source: EEA CO2 monitoring, Spritmonitor.de real-world database, ICCT 2022 analysis · EU 27-country data
            </p>
          </div>
        </div>

        <p className="text-gray-600 leading-relaxed mb-4">
          Turbocharged petrol engines are running 21% harder than their lab figures suggest. That gap is real mechanical stress — the kind that wears belts, seals and turbochargers faster than the car's designed service intervals assume.
        </p>
        <p className="text-gray-600 leading-relaxed mb-4">
          This is why the Ford 1.0 EcoBoost appears so frequently in UK fault data. It's marketed as an efficient engine. EU real-world data shows it's among the most mechanically stressed small engines on European roads — and our fault catalogue lists it with a −13 depreciation penalty tied to wet-belt failure, averaging a £1,200 repair bill when the belt lets go.
        </p>
        <p className="text-gray-600 leading-relaxed mb-12">
          Dutch and German registration data shows the same pattern. Hybrids are the only type that exceed their official figures in real-world conditions, because they work best in stop-start city driving. Less stress, fewer failures. Three independent datasets, the same conclusion.
        </p>

        {/* ── NEW SECTION: RECALLS & SEVERITY ───────── */}
        <h2 id="recall-severity" className="text-2xl font-bold text-gray-900 mb-3">
          Recalls and real-world severity: what the regulators see
        </h2>
        <p className="text-gray-600 leading-relaxed mb-4">
          MOT data tells you how often a car fails an inspection. It doesn't tell you whether that failure is a worn brake pad or a battery fire. For that, you need the NHTSA severity index — a weighting system that multiplies crash incidents by 5, fires by 8, injuries by 3 and fatalities by 20, then normalises by complaint volume. We layered this over 156 models sold in both UK and US markets and cross-checked against the DVSA's 3,183-model recall database.
        </p>
        <p className="text-gray-600 leading-relaxed mb-8">
          The results realign a few popular assumptions. Modern Teslas aren't, on this measure, the safest cars on the road. Jeep's Grand Cherokee has a recall history that ought to disqualify it from anyone's shortlist. And a handful of sensible hatchbacks — yes, including the Nissan Juke — record zero complaints and zero recalls across six years of data.
        </p>

        <div className="space-y-3 mb-8">
          {[
            {
              icon: 'warn',
              title: 'Tesla Model 3 — top of the NHTSA severity index at 3.5',
              body: "2,457 complaints, 19 fires, 210 injuries, 11 deaths and 31 recalls on 2018–2024 model years. True, the Model 3 has genuine strengths — efficiency, performance, a supercharger network — but the severity-weighted data places it above every other mainstream passenger car. Over-the-air software fixes resolve many issues, but the complaint trail remains.",
            },
            {
              icon: 'warn',
              title: 'Jeep Grand Cherokee — severity 2.6 across 45 recalls',
              body: "2,111 complaints, 28 fires and 89 injuries. The Grand Cherokee confirms a broader theme: American SUVs and JLR products cluster at the worst end of the severity index. The Range Rover sits at 2.4 with 18 recalls, which matches the UK fault catalogue's view that JLR running costs aged 8–12 years reliably hit £3,000–£5,000 a year.",
            },
            {
              icon: 'good',
              title: 'Nissan Juke — severity 0, zero complaints, zero recalls',
              body: "Not a premium car. Not a hybrid. Not priced like a Lexus. But across the entire NHTSA window the Juke has attracted nothing — no fires, no recalls, no complaint pattern. The BMW 1 Series and Mini Convertible occupy the same spot. The data suggests: if you want quiet, fault-free motoring, there's no requirement to pay premium money for it.",
            },
          ].map(({ icon, title, body }) => (
            <div key={title} className="flex gap-4 p-5 border border-gray-100 rounded-xl">
              {icon === 'good'
                ? <CheckCircle size={18} className="text-[#1c3c95] shrink-0 mt-0.5" />
                : <AlertTriangle size={18} className="text-amber-500 shrink-0 mt-0.5" />
              }
              <div>
                <p className="font-semibold text-gray-900 text-sm mb-1">{title}</p>
                <p className="text-sm text-gray-500 leading-relaxed">{body}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="border-l-4 border-amber-400 pl-5 py-1 mb-12">
          <p className="text-sm text-gray-700 leading-relaxed">
            <strong className="text-gray-900">How the severity index is calculated.</strong> Complaints are weighted before they're averaged: a fire counts eight times more than a general complaint, a fatality twenty times. The goal is to surface the faults that harm people, not just the ones that annoy owners. A model scoring above 2.0 is unusual. Above 3.0 is rare. The Tesla Model 3's 3.5 is the highest in the 156-model dataset.
          </p>
        </div>

        {/* JLR/Alfa/Kia */}
        <h2 id="unreliable-brands" className="text-2xl font-bold text-gray-900 mb-4">
          The brands that fail everywhere they're sold
        </h2>
        <p className="text-gray-600 leading-relaxed mb-8">
          JLR and Alfa Romeo sell across the whole of Europe in near-identical specification. The reliability data from all those markets arrives at the same conclusions about both of them. We wouldn't buy either based on what's here.
        </p>

        <div className="space-y-3 mb-8">
          {[
            {
              icon: 'warn',
              title: 'Land Rover and Jaguar — least reliable major brand in Europe',
              body: "ADAC rates JLR as the most breakdown-prone major manufacturer in their European dataset. UK fault data matches exactly: Range Rover turbocharger and gearbox failures average £5,000 to fix, and our catalogue lists a −14 depreciation penalty on 2012–2017 build years alone. Annual running costs for JLR aged 8–12 years run between £3,000 and £5,000. The NHTSA severity index adds a 2.4 score — three independent datasets, same verdict.",
            },
            {
              icon: 'warn',
              title: 'Alfa Romeo — bottom tier across UK, European and US data',
              body: "92 NHTSA complaints and 17 recalls on the Giulia alone. ADAC places Alfa Romeo near the bottom of its European reliability rankings, and our fault catalogue lists the brand as a consistent high-risk in the premium segment. Fuel pump failures causing stalls are the most frequently recorded issue.",
            },
            {
              icon: 'warn',
              title: 'Hyundai & Kia diesels — recalls issued across Europe simultaneously',
              body: "The Kia Sportage and Hyundai Tucson 2.0 CRDi diesels from 2016 to 2018 share a platform and engine, and both carry fire-risk recalls issued across European markets at the same time. Our fault catalogue marks the 2.0 CRDi with a −15 penalty, the highest single rating — historically linked to engine fires and seizures.",
            },
            {
              icon: 'good',
              title: 'Toyota C-HR Hybrid — well-rated in both UK and German data',
              body: "ADAC specifically highlights the European-spec C-HR Hybrid. Our UK MOT data confirms above-average pass rates for Toyota hybrid crossovers in this era. NHTSA severity score remains low. Consistent across every dataset we checked.",
            },
          ].map(({ icon, title, body }) => (
            <div key={title} className="flex gap-4 p-5 border border-gray-100 rounded-xl">
              {icon === 'good'
                ? <CheckCircle size={18} className="text-[#1c3c95] shrink-0 mt-0.5" />
                : <AlertTriangle size={18} className="text-amber-500 shrink-0 mt-0.5" />
              }
              <div>
                <p className="font-semibold text-gray-900 text-sm mb-1">{title}</p>
                <p className="text-sm text-gray-500 leading-relaxed">{body}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="border-l-4 border-[#1c3c95] pl-5 py-1 mb-12">
          <p className="text-sm text-gray-700 leading-relaxed">
            <strong className="text-gray-900">The point worth repeating.</strong> These aren't quirks of any single national market. They're engineering realities that travel with the car across every border. When UK MOT data, ADAC, NHTSA severity scores and our fault catalogue all point to the same model, that finding is worth taking seriously.
          </p>
        </div>

        {/* Three things */}
        <h2 id="what-to-do" className="text-2xl font-bold text-gray-900 mb-8">
          Buying and owning: three things the data tells you to do
        </h2>

        <div className="space-y-5 mb-12">
          {[
            {
              n: '1',
              title: 'Ask about the engine before you talk price',
              body: "Engine specification predicts reliability more accurately than brand name, and that finding holds across every market in the dataset. Ask whether the car has a timing belt or a chain. If it has a belt, ask whether it's wet or dry. A wet belt that hasn't been changed on a five-year-old Peugeot represents a £4,000–£6,000 risk you're about to inherit.",
            },
            {
              n: '2',
              title: 'Check the MOT history. It is free and takes 30 seconds.',
              body: null,
              link: true,
            },
            {
              n: '3',
              title: "Cheap to buy is not the same as cheap to own",
              body: "A Range Rover Evoque at £9,000 looks like a deal. It isn't. ADAC rates JLR as the least reliable brand family in Europe. UK data agrees, and the NHTSA severity index scores it 2.4. Annual repair costs for these cars aged 8 to 12 years run £3,000–£5,000. A Honda Jazz at £11,000, with a 92.1% UK pass rate and top ADAC reliability tier, costs considerably less over three years — and holds its resale value better too.",
            },
          ].map(({ n, title, body, link }) => (
            <React.Fragment key={n}>
              <div className="flex gap-5">
                <div className="w-8 h-8 rounded-full bg-[#1c3c95] text-white flex items-center justify-center shrink-0 font-bold text-sm mt-0.5">{n}</div>
                <div>
                  <h3 className="font-bold text-gray-900 mb-2">{title}</h3>
                  {link ? (
                    <p className="text-gray-600 text-sm leading-relaxed">
                      The DVSA publishes full MOT history for every UK car at{' '}
                      <a href="https://www.check-mot.service.gov.uk" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">check-mot.service.gov.uk</a>.
                      {' '}Every test, every failure, every advisory notice. Advisories aren't failures — but they tell you precisely what's about to become one. Use them to negotiate.
                    </p>
                  ) : (
                    <p className="text-gray-600 text-sm leading-relaxed">{body}</p>
                  )}
                </div>
              </div>
              {n !== '3' && <div className="w-full h-px bg-gray-100" />}
            </React.Fragment>
          ))}
        </div>

        {/* Takeaways — final verdict */}
        <div className="border border-gray-200 rounded-2xl p-8 mb-12 bg-gray-50">
          <h3 className="text-lg font-bold text-gray-900 mb-6">Final verdict: what the data shows</h3>
          <ul className="space-y-4">
            {[
              'Honda Jazz, HR-V and Civic clear 88–91% raw pass rate across 1.1 million combined UK MOT tests, and 94–95% once failures are severity-weighted. ADAC confirms Honda in its top reliability tier across Europe.',
              'The Renault Clio Mk4 records a 76.2% raw pass rate across 1.49 million tests (83.0% severity-weighted) — the clearest warning in the chart. The Citroën C4 (77.5% / 86.2%) and Peugeot 2008 (80.7% / 87.2%) tell the same story at lower intensity.',
              'The PSA 1.2 PureTech timing belt problem affects 14 models across Peugeot, Citroën, Vauxhall and DS. Budget £400–£600 for a preventative replacement, or walk away from anything over five years old without paperwork.',
              'Toyota-group hybrids (Yaris, Lexus NX, IS 300h) are the only engine type that exceeds EU official economy in real-world driving. Less stress, fewer failures.',
              'Honda Jazz, VW Tiguan and Toyota Yaris lead the audited, externally cited dealer asking-price value snapshot. Treat it as a comparison signal, not a sold-price residual forecast.',
              'The Tesla Model 3 tops the NHTSA severity index at 3.5 — higher than any other mainstream car in the 156-model dataset. JLR and Alfa Romeo sit at the bottom of every dataset we checked.',
              'MOT pass rate history predicts running costs more accurately than purchase price. Use it.',
            ].map((point, i) => (
              <li key={i} className="flex gap-3 text-sm leading-relaxed">
                <div className="w-1.5 h-1.5 rounded-full bg-[#1c3c95] shrink-0 mt-2" />
                <span className="text-gray-600">{point}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* CTA */}
        <div className="border border-gray-200 rounded-2xl p-6 mb-12 flex flex-col sm:flex-row items-start sm:items-center gap-5">
          <div className="flex-1">
            <h3 className="font-bold text-gray-900 mb-1">Check a specific car</h3>
            <p className="text-sm text-gray-500 leading-relaxed">Enter a make, model, year and mileage. We'll score it against this data and flag anything worth knowing before you buy.</p>
          </div>
          <button
            onClick={() => navigate('/')}
            className="shrink-0 bg-[#1c3c95] text-white font-semibold px-6 py-3 rounded-xl hover:bg-blue-800 transition-colors text-sm whitespace-nowrap"
          >
            Analyse a car
          </button>
        </div>

        {/* CTA — push to /top-cars and /worst-cars */}
        <div className="bg-[#1c3c95] text-white rounded-lg p-6 my-10">
          <h3 className="text-xl font-bold mb-2">See AutoScout's reliability picks</h3>
          <p className="mb-5 text-blue-100 leading-relaxed">
            We applied this same four-dataset method to every popular UK used car. Two leaderboards: the most reliable, and the ones to avoid.
          </p>
          <div className="flex flex-col sm:flex-row gap-3">
            <Link
              to="/top-cars"
              className="inline-flex items-center justify-center gap-2 bg-white text-[#1c3c95] font-semibold px-5 py-2 rounded hover:bg-blue-50 transition"
            >
              Most reliable used cars <ArrowRight size={16} />
            </Link>
            <Link
              to="/worst-cars"
              className="inline-flex items-center justify-center gap-2 bg-blue-800 text-white font-semibold px-5 py-2 rounded hover:bg-blue-900 transition"
            >
              Used cars to avoid <ArrowRight size={16} />
            </Link>
          </div>
        </div>

        {/* Related guides */}
        <div className="border-t border-gray-100 pt-8 mb-10">
          <h3 className="text-xl font-bold text-gray-900 mb-4">Related guides</h3>
          <ul className="space-y-3">
            <li>
              <Link to="/guides/mileage" className="text-[#1c3c95] hover:underline font-medium">
                Used car mileage and EV battery health: what to actually check →
              </Link>
            </li>
            <li>
              <Link to="/guides/service-history" className="text-[#1c3c95] hover:underline font-medium">
                Service history — why it's the single most important paperwork →
              </Link>
            </li>
            <li>
              <Link to="/guides/check-paperwork" className="text-[#1c3c95] hover:underline font-medium">
                How to check the paperwork before you buy →
              </Link>
            </li>
            <li>
              <Link to="/guides/chinese-electric-cars" className="text-[#1c3c95] hover:underline font-medium">
                Chinese electric cars on the UK market: buyer's guide →
              </Link>
            </li>
            <li>
              <Link to="/guides/daylight-inspection" className="text-[#1c3c95] hover:underline font-medium">
                Daylight inspection — what to check on a used car in natural light →
              </Link>
            </li>
          </ul>
        </div>

        {/* Sources */}
        <div className="border-t border-gray-100 pt-8">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-4">Sources and methodology</p>
          <ul className="text-sm text-gray-500 space-y-2 leading-relaxed">
            <li><a href="https://www.data.gov.uk/dataset/e3939ef8-30c7-4ca8-9c7c-ad9475cc9b2f/anonymised-mot-tests-and-results" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">DVSA MOT History Trade API</a>: 137,017,903 vehicles processed, 17,587 model entries, 53,685 model-year records, normal tests only, minimum 100 tests per entry and 10,000 tests per featured model.</li>
            <li><a href="https://www.check-vehicle-recalls.service.gov.uk" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">DVSA Vehicle Recalls Bulk CSV</a>: 3,183 models indexed by build year, every recall since 1992.</li>
            <li><a href="https://api.nhtsa.gov" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">NHTSA Complaints and Recalls API</a>: 156 models, 2018–2024. Severity-weighted index (crash ×5, fire ×8, injury ×3, death ×20), non-crash complaints filtered to mechanical components only.</li>
            <li><a href="https://www.adac.de/rund-ums-fahrzeug/autokatalog/marken-modelle/auto/pannenstatistik/" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">ADAC Pannenstatistik 2024</a>: 156 models, breakdown rates per 1,000 vehicles across Germany and Europe.</li>
            <li><a href="https://www.eea.europa.eu/en/datahub/datahubitem-view/2494b4a8-7fe9-4fe6-9efb-cb38a4dff4e0" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">EEA CO2 Monitoring of Passenger Cars</a>: EU-wide data covering 27 member states including Germany and the Netherlands.</li>
            <li>AutoScout fault catalogue v5.0: 134 cross-validated entries drawn from Honest John, Which?, DVSA recalls, AutoExpress, Reddit r/CarTalkUK and owner forums.</li>
            <li>AutoTrader dealer asking-price medians, scraped 2026-03-29, 20k–50k mile window, 2022–2024 registrations; retained-value estimates use audited public new-price baselines and exclude unaudited MSRP or externally uncited rows from the public ranking.</li>
            <li><a href="https://www.check-mot.service.gov.uk" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">DVSA MOT History Checker (GOV.UK)</a>: free check for any UK-registered vehicle.</li>
            <li>Spritmonitor.de real-world fuel economy data and ICCT 2022 analysis: real-world versus WLTP gaps by powertrain type.</li>
          </ul>
        </div>
      </article>
      <SiteFooter />
    </div>
  );
};

export default ReliabilityDataGuide;
