import React, { useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle, AlertTriangle, Wrench, ArrowRight } from 'lucide-react';
import { capture } from '../../services/analytics';
import SEOMeta from '../../components/SEOMeta';
import SiteHeader from '../../components/SiteHeader';
import SiteFooter from '../../components/SiteFooter';

const ServiceHistoryGuide: React.FC = () => {
  const navigate = useNavigate();
  useEffect(() => { capture('guide_viewed', { guide_name: 'service-history' }); }, []);

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: 'Why Service History Matters When Buying a Used Car | AutoScout UK',
    description: 'Learn why a full service history is essential when buying a used car, what good records look like, and how missing history affects value and reliability.',
    author: { '@type': 'Organization', name: 'AutoScout', url: 'https://autoscout.fyi' },
    publisher: { '@type': 'Organization', name: 'AutoScout', logo: { '@type': 'ImageObject', url: 'https://autoscout.fyi/logo.png' } },
    datePublished: '2026-01-26',
    dateModified: '2026-02-25',
    mainEntityOfPage: { '@type': 'WebPage', '@id': 'https://autoscout.fyi/guides/service-history' },
    inLanguage: 'en-GB',
    image: { '@type': 'ImageObject', url: 'https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&q=80&w=1200', width: 1200, height: 630, caption: 'Used car service history and maintenance records' },
    articleSection: 'Car Buying Guides',
    keywords: 'full service history used car, FSH value UK, service history used car buying, timing belt replacement, used car maintenance records',
    wordCount: 700,
  };

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: 'How much does full service history add to a used car\'s value?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'According to RAC research, cars with full service history can be worth up to 26% more than identical cars without it. On a £10,000 car, that\'s a potential £2,600 difference. Full service history (FSH) means every service completed and documented at the correct intervals, usually with physical stamps in a service book or electronic records at a franchised dealer.',
        },
      },
      {
        '@type': 'Question',
        name: 'What is full service history (FSH)?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Full Service History (FSH) means every scheduled service has been completed and documented throughout the car\'s life, typically with garage stamps in a physical service book. Services should be at the manufacturer\'s recommended intervals, usually every 12 months or 10,000–12,000 miles. Good FSH includes: regular oil and filter changes, a mix of minor and major services, fluid changes (brake fluid, coolant), and timing belt replacement if due. Services done at franchised dealers or reputable independents add more credibility than stamps from unknown garages.',
        },
      },
      {
        '@type': 'Question',
        name: 'What should I do if a used car has no service history?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Take these precautions: (1) Get a pre-purchase inspection from the RAC or AA for £100–£200 to check the car\'s current mechanical condition. (2) Budget for immediate maintenance: a full service, timing belt, and fluid changes typically costs £500–£1,500. (3) Negotiate the price down by at least 15–20% to reflect the unknown risk. (4) Contact the main dealer, as franchised dealers often have electronic records even if the physical service book is lost.',
        },
      },
      {
        '@type': 'Question',
        name: 'How often should a used car be serviced?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Most manufacturers recommend servicing every 12 months or 10,000–12,000 miles, whichever comes first. Variable service cars (which use an oil quality sensor) may go longer between services, but annual checks are still recommended. Service intervals longer than 24 months are a red flag regardless of mileage. Timing belt replacement is typically due every 5–10 years or 60,000–100,000 miles, so check the manufacturer\'s specific schedule.',
        },
      },
      {
        '@type': 'Question',
        name: 'What can go wrong if service history is missing?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Without service history, common expensive problems include: engine damage from missed oil changes (£2,000–£8,000 to repair); timing belt failure if it was never replaced, where a snapped belt can destroy the engine (£2,000–£5,000 to fix); gearbox problems from old transmission fluid (£1,500–£4,000 to replace); and head gasket failure from neglected coolant (£800–£2,000). A pre-purchase inspection for £100–£200 can catch these issues before you commit.',
        },
      },
    ],
  };

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://autoscout.fyi' },
      { '@type': 'ListItem', position: 2, name: 'Guides', item: 'https://autoscout.fyi/guides' },
      { '@type': 'ListItem', position: 3, name: 'Service History Guide', item: 'https://autoscout.fyi/guides/service-history' },
    ],
  };

  return (
    <div className="min-h-screen bg-white">
      <SEOMeta
        title="Why Service History Matters When Buying Used | AutoScout UK Guide"
        description="Full service history adds up to 26% to a used car's value (RAC). What FSH means, red flags to spot, and what to do if history is missing. UK buyer's guide."
        canonical="https://autoscout.fyi/guides/service-history"
        schema={[articleSchema, faqSchema, breadcrumbSchema]}
      />
      <SiteHeader />

      {/* Hero Image */}
      <div className="w-full h-[400px] bg-gradient-to-br from-green-100 to-emerald-50 relative overflow-hidden">
        <img
          src="https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&q=80&w=2000"
          alt="Used car service and maintenance records open on a workshop bench"
          width={2000}
          height={400}
          className="w-full h-full object-cover opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent"></div>
      </div>

      {/* Content */}
      <article className="max-w-[800px] mx-auto px-4 lg:px-6 py-12">
        <button
          onClick={() => navigate('/')}
          className="flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-6 transition-colors"
        >
          <ArrowLeft size={20} />
          <span className="font-medium">Back to guides</span>
        </button>

        <div className="flex items-center gap-x-4 gap-y-2 text-sm text-gray-500 mb-6 flex-wrap">
          <span className="font-semibold text-gray-700">By the AutoScout team</span>
          <span>•</span>
          <span>Backed by 33M DVSA MOT tests</span>
          <span>•</span>
          <span>Updated January 2026</span>
          <span>•</span>
          <span>4 min read</span>
        </div>

        <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-6 leading-tight">
          Why Service History is Crucial When Buying a Used Car
        </h1>

        <p className="text-xl text-gray-700 leading-relaxed mb-8">
          Service history is honestly the first thing I check when I'm looking at a used car. It tells you more about how a car's been treated than almost anything else. Here's what I look for and why I think it matters so much.
        </p>

        {/* Quick answer */}
        <div className="bg-gray-50 border-l-4 border-[#1c3c95] p-5 mb-10 rounded-r-lg">
          <p className="font-bold text-gray-900 mb-2 text-xs uppercase tracking-wider">Quick answer</p>
          <p className="text-gray-800 leading-relaxed">
            Full service history (FSH) — every scheduled service stamped, no gaps — adds <strong>up to 26%</strong> to a used car's value (RAC). Without it, you're at risk of £2,000–£8,000 engine repairs, £2,000–£5,000 timing-belt damage, or £1,500–£4,000 gearbox failure. If history is missing, get a £100–£200 pre-purchase inspection and negotiate at least <strong>15–20% off</strong> the asking price.
          </p>
        </div>

        {/* Table of contents */}
        <nav aria-label="In this guide" className="bg-white border border-gray-200 rounded-lg p-5 mb-10">
          <p className="font-bold text-gray-900 mb-3 text-xs uppercase tracking-wider">In this guide</p>
          <ol className="space-y-2 text-[#1c3c95]">
            <li><a href="#what-is-service-history" className="hover:underline">1. What is service history (and what FSH means)</a></li>
            <li><a href="#good-service-history" className="hover:underline">2. What a good service history looks like — green and red flags</a></li>
            <li><a href="#missing-service-history" className="hover:underline">3. Why missing service history matters: the real costs</a></li>
            <li><a href="#no-service-history" className="hover:underline">4. What to do if service history is missing</a></li>
          </ol>
        </nav>

        <div className="prose prose-lg max-w-none mb-8">
          <h2 id="what-is-service-history" className="text-2xl font-bold text-gray-900 mb-4 flex items-center gap-2">
            <Wrench className="text-[#1c3c95]" size={28} />
            What is Service History?
          </h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            Service history is the documented record of all maintenance carried out on a car throughout its life. It usually comes in two forms:
          </p>
          <ul className="space-y-3 text-gray-700 mb-6">
            <li><strong>Full Service History (FSH)</strong> - Every service completed and documented, usually with stamps in a physical service book</li>
            <li><strong>Partial Service History</strong> - Some services are there, but there are gaps. That's where it gets uncomfortable</li>
          </ul>
          <p className="text-gray-700 leading-relaxed mb-4">
            RAC research puts FSH at adding up to 26% to a car's value over an identical car without it. On a £10,000 car, that's a £2,600 difference. That's really not something you can ignore.
          </p>
        </div>

        <div className="prose prose-lg max-w-none mb-8">
          <h2 id="good-service-history" className="text-2xl font-bold text-gray-900 mb-4">What a Good Service History Looks Like</h2>
          <div className="bg-green-50 border border-green-200 rounded-lg p-6 my-6">
            <h3 className="font-bold text-green-900 mb-3">Green Flags</h3>
            <ul className="space-y-2 text-green-800 text-sm">
              <li>✓ Regular servicing at recommended intervals (usually every 12 months or 10,000-12,000 miles)</li>
              <li>✓ Mix of minor (oil & filter) and major services at appropriate times</li>
              <li>✓ Services done at main dealers or reputable independent garages</li>
              <li>✓ Stamps or invoices that match the car's mileage progression</li>
              <li>✓ Evidence of brake fluid, coolant, and other fluid changes</li>
              <li>✓ Timing belt/chain replacement if it's due (usually 60k-100k miles)</li>
            </ul>
          </div>
          <div className="bg-red-50 border border-red-200 rounded-lg p-6 my-6">
            <div className="flex gap-3">
              <AlertTriangle className="text-red-600 shrink-0" size={24} />
              <div>
                <h3 className="font-bold text-red-900 mb-3">Red Flags</h3>
                <ul className="space-y-2 text-red-800 text-sm">
                  <li>✗ Missing service book or "lost in house move" excuse</li>
                  <li>✗ Long gaps between services (2+ years)</li>
                  <li>✗ Mileage on stamps doesn't match current mileage</li>
                  <li>✗ Only receipts for repairs, no preventative maintenance</li>
                  <li>✗ No evidence of major service items (timing belt, brake fluid)</li>
                </ul>
              </div>
            </div>
          </div>
        </div>

        <div className="prose prose-lg max-w-none mb-8">
          <h2 id="missing-service-history" className="text-2xl font-bold text-gray-900 mb-4">Why Missing Service History Matters</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            When I see no service history, I genuinely walk away more often than not. You're not just buying a car, you're buying its past. And without that record, you have no idea what corners were cut.
          </p>
          <p className="text-gray-700 leading-relaxed mb-4">
            <strong>Common problems with poorly maintained cars:</strong>
          </p>
          <div className="grid md:grid-cols-2 gap-4 my-6">
            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="font-bold text-gray-900 mb-2">Engine Problems</h4>
              <p className="text-sm text-gray-700">
                Missed oil changes lead to sludge buildup, worn components, and potentially catastrophic engine failure. Repair cost: £2,000-£8,000+
              </p>
            </div>
            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="font-bold text-gray-900 mb-2">Timing Belt Failure</h4>
              <p className="text-sm text-gray-700">
                If the timing belt snaps (usually due every 5-10 years), it can destroy the engine. Prevention: £400-£800. Repair: £2,000-£5,000+
              </p>
            </div>
            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="font-bold text-gray-900 mb-2">Gearbox Issues</h4>
              <p className="text-sm text-gray-700">
                Old transmission fluid causes rough shifting and eventual failure. Gearbox replacement: £1,500-£4,000+
              </p>
            </div>
            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="font-bold text-gray-900 mb-2">Cooling System</h4>
              <p className="text-sm text-gray-700">
                Neglected coolant leads to overheating and head gasket failure. Head gasket repair: £800-£2,000+
              </p>
            </div>
          </div>
        </div>

        <div className="prose prose-lg max-w-none mb-8">
          <h2 id="no-service-history" className="text-2xl font-bold text-gray-900 mb-4">What to Do if Service History is Missing</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            If you still want the car despite patchy or missing history, there are a few things I'd always do before handing over any money.
          </p>
          <ol className="space-y-3 text-gray-700 mb-4">
            <li><strong>Get a pre-purchase inspection</strong> - Spend £100-£200 on a professional mechanic's inspection. RAC and AA offer these services.</li>
            <li><strong>Budget for immediate maintenance</strong> - Plan to do a full service, timing belt, and fluid changes immediately. Cost: £500-£1,500.</li>
            <li><strong>Negotiate the price down</strong> - Missing service history should reduce the value by at least 15-20%. Don't be shy about this.</li>
            <li><strong>Check if main dealer has records</strong> - If it was serviced at franchised dealers, they often have electronic records even if the physical book is gone.</li>
          </ol>
        </div>

        <div className="bg-blue-50 border border-blue-200 rounded-lg p-6 my-8">
          <h3 className="text-xl font-bold text-gray-900 mb-4">Key Takeaways</h3>
          <ul className="space-y-3 text-gray-800">
            <li className="flex gap-3">
              <CheckCircle className="text-blue-600 shrink-0 mt-1" size={20} />
              <span>Full service history can add 26% to a car's value. Always factor that in</span>
            </li>
            <li className="flex gap-3">
              <CheckCircle className="text-blue-600 shrink-0 mt-1" size={20} />
              <span>I always check that stamps match the mileage and were done at proper intervals</span>
            </li>
            <li className="flex gap-3">
              <CheckCircle className="text-blue-600 shrink-0 mt-1" size={20} />
              <span>Missing service history means you genuinely don't know what problems might be hiding</span>
            </li>
            <li className="flex gap-3">
              <CheckCircle className="text-blue-600 shrink-0 mt-1" size={20} />
              <span>Get a professional inspection if the history is incomplete. It's worth every penny</span>
            </li>
          </ul>
        </div>

        {/* CTA — push to higher-intent /top-cars */}
        <div className="bg-[#1c3c95] text-white rounded-lg p-6 my-8">
          <h3 className="text-xl font-bold mb-2">Next: pick a model</h3>
          <p className="mb-4 text-blue-100 leading-relaxed">
            AutoScout covers 561 used UK models, each with target price, common faults and MOT pass rates. Pick a model with strong reliability data and the service-history check becomes much shorter.
          </p>
          <Link
            to="/top-cars"
            className="inline-flex items-center gap-2 bg-white text-[#1c3c95] font-semibold px-5 py-2 rounded hover:bg-blue-50 transition"
          >
            See the most reliable used cars <ArrowRight size={16} />
          </Link>
        </div>

        {/* Related guides */}
        <div className="border-t border-gray-200 pt-8 mt-12">
          <h3 className="text-xl font-bold text-gray-900 mb-4">Related guides</h3>
          <ul className="space-y-3">
            <li>
              <Link to="/guides/check-paperwork" className="text-[#1c3c95] hover:underline font-medium">
                How to check the paperwork before you buy →
              </Link>
            </li>
            <li>
              <Link to="/guides/mileage" className="text-[#1c3c95] hover:underline font-medium">
                Used car mileage and EV battery health: what to actually check →
              </Link>
            </li>
            <li>
              <Link to="/guides/daylight-inspection" className="text-[#1c3c95] hover:underline font-medium">
                Daylight inspection — what to check on a used car in natural light →
              </Link>
            </li>
            <li>
              <Link to="/guides/reliability-data" className="text-[#1c3c95] hover:underline font-medium">
                How AutoScout's reliability scores work →
              </Link>
            </li>
          </ul>
        </div>

        <div className="border-t border-gray-200 pt-8 mt-12">
          <h4 className="text-sm font-bold text-gray-900 mb-3">Sources</h4>
          <ul className="text-sm text-gray-600 space-y-1">
            <li>
              <a href="https://www.rac.co.uk/drive/advice/buying-and-selling-guides/buying-a-used-car/" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">
                RAC - Service History Importance
              </a>
            </li>
            <li>
              <a href="https://www.aa.com/car-buying/service-history" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">
                AA - What to Look for in Service History
              </a>
            </li>
          </ul>
        </div>
      </article>
      <SiteFooter />
    </div>
  );
};

export default ServiceHistoryGuide;
