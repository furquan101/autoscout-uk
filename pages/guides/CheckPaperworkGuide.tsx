import React, { useEffect, useState, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { CheckCircle, AlertTriangle, FileText, Wrench, ArrowRight } from 'lucide-react';
import { capture } from '../../services/analytics';
import SEOMeta from '../../components/SEOMeta';
import SiteHeader from '../../components/SiteHeader';
import SiteFooter from '../../components/SiteFooter';

const CheckPaperworkGuide: React.FC = () => {
  const navigate = useNavigate();
  const articleRef = useRef<HTMLElement>(null);
  const [readTime, setReadTime] = useState(7);

  useEffect(() => { capture('guide_viewed', { guide_name: 'check-paperwork' }); }, []);

  useEffect(() => {
    if (articleRef.current) {
      const text = articleRef.current.innerText;
      const words = text.trim().split(/\s+/).length;
      const minutes = Math.ceil(words / 238);
      setReadTime(minutes);
    }
  }, []);

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: 'How to Check Used Car Paperwork and Service History | AutoScout UK',
    description: "Complete guide to checking a used car's V5C logbook, service history, free MOT history, and vehicle history report before buying in the UK.",
    author: { '@type': 'Organization', name: 'AutoScout', url: 'https://autoscout.fyi' },
    publisher: { '@type': 'Organization', name: 'AutoScout', logo: { '@type': 'ImageObject', url: 'https://autoscout.fyi/logo.png' } },
    datePublished: '2026-01-26',
    dateModified: '2026-02-25',
    mainEntityOfPage: { '@type': 'WebPage', '@id': 'https://autoscout.fyi/guides/check-paperwork' },
    inLanguage: 'en-GB',
    image: { '@type': 'ImageObject', url: 'https://autoscout.fyi/images/buying-guides/rivian-r1s-beach.webp', width: 1600, height: 1067, caption: 'Used car paperwork and V5C logbook checking guide' },
    articleSection: 'Car Buying Guides',
    keywords: 'V5C logbook check, free MOT history check UK, vehicle history check, used car paperwork, HPI check, used car buying guide UK',
    wordCount: 1200,
  };

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: 'How do I check a car\'s MOT history for free?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Visit gov.uk/check-mot-history, enter the vehicle\'s registration number, and you\'ll see the full MOT history for free. It shows every test result going back years: pass, fail, every fault in between, and the mileage recorded at each test. The whole process takes about 30 seconds. A genuine car will show a steady, unbroken rise in mileage. A clocked car will often show a sudden implausible drop.',
        },
      },
      {
        '@type': 'Question',
        name: 'What is a V5C logbook and what should I check?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'The V5C (also called the registration document or logbook) is the most important document when buying a used car. It proves who the registered keeper is. Check: the seller\'s name and address match their ID; the Vehicle Identification Number (VIN) on the V5C matches the VIN on the car (found on the dashboard or door frame); the registration plate matches; and the engine number matches. If the V5C is missing, the seller claims it\'s "in the post", or any details don\'t match, walk away. It\'s a strong sign the car is stolen or has outstanding finance.',
        },
      },
      {
        '@type': 'Question',
        name: 'How much does a vehicle history check cost?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'A professional vehicle history check from HPI, Experian, or RAC costs around £20. It reveals whether the car has outstanding finance (meaning you could lose the car after paying), has been reported stolen, has been written off by an insurer (Category A, B, S, or N), or has mileage anomalies from multiple data sources. Industry data suggests 1 in 3 used cars has a hidden history problem. On any car above £5,000, a £20 check is money well spent.',
        },
      },
      {
        '@type': 'Question',
        name: 'What does full service history (FSH) mean?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Full Service History means every service has been completed and documented at the correct intervals, usually with garage stamps in a physical service book or printable dealer records. Good signs: regular servicing every 12 months or 10,000–12,000 miles; a mix of minor (oil and filter) and major services; stamps or invoices that match the car\'s mileage. According to RAC research, cars with full service history can be worth up to 26% more than identical cars without it.',
        },
      },
      {
        '@type': 'Question',
        name: 'What should I do if a used car has no service history?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'If service history is missing or incomplete: (1) Get a pre-purchase inspection from the RAC or AA (£100–£200) to check the car\'s current condition. (2) Budget for immediate maintenance: a full service, timing belt, and fluid changes typically costs £500–£1,500. (3) Negotiate the price down by at least 15–20%. (4) Contact the main dealer, as franchised dealers often hold electronic service records even if the physical book is lost.',
        },
      },
      {
        '@type': 'Question',
        name: 'What happens if I buy a car with outstanding finance?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'If you unknowingly buy a car with outstanding finance, the finance company can legally repossess it, even after you\'ve paid the seller. You would have no claim against the finance company. A £20 vehicle history check reveals outstanding finance before you hand over money. Under the Consumer Rights Act 2015, if the seller misrepresented the car\'s status, you may be able to claim against them, but only if you can find and pursue them.',
        },
      },
    ],
  };

  const howToSchema = {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: 'How to Check a Used Car\'s MOT History for Free',
    description: 'Use the free DVSA MOT history checker to verify a used car\'s mileage records and spot clocking or recurring faults before you buy.',
    totalTime: 'PT2M',
    step: [
      {
        '@type': 'HowToStep',
        position: 1,
        name: 'Go to the DVSA MOT checker',
        text: 'Visit gov.uk/check-mot-history on your phone or computer. It\'s free and requires no account.',
        url: 'https://www.gov.uk/check-mot-history',
      },
      {
        '@type': 'HowToStep',
        position: 2,
        name: 'Enter the registration number',
        text: 'Type in the vehicle\'s registration plate number exactly as it appears on the car.',
      },
      {
        '@type': 'HowToStep',
        position: 3,
        name: 'Check the mileage history',
        text: 'Look at the mileage recorded at each MOT test. It should increase steadily year on year. Any fall in recorded mileage is a major red flag for clocking.',
      },
      {
        '@type': 'HowToStep',
        position: 4,
        name: 'Review failures and advisories',
        text: 'Look for repeated failures of the same item (suggests ongoing neglect) and advisories (items that didn\'t cause a failure but need attention soon). Use advisories to negotiate.',
      },
      {
        '@type': 'HowToStep',
        position: 5,
        name: 'Note the MOT expiry date',
        text: 'Check when the current MOT runs out. Factor any imminent renewal cost into your negotiation.',
      },
    ],
  };

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://autoscout.fyi' },
      { '@type': 'ListItem', position: 2, name: 'Guides', item: 'https://autoscout.fyi/guides' },
      { '@type': 'ListItem', position: 3, name: 'Check the Paperwork', item: 'https://autoscout.fyi/guides/check-paperwork' },
    ],
  };

  return (
    <div className="min-h-screen bg-white">
      <SEOMeta
        title="How to Check Used Car Paperwork, V5C & MOT History | AutoScout UK"
        description="Free MOT history check at gov.uk takes 30 seconds. £20 history check reveals finance, theft, write-offs. Full service history adds 26% to value. Complete checklist."
        canonical="https://autoscout.fyi/guides/check-paperwork"
        schema={[articleSchema, faqSchema, howToSchema, breadcrumbSchema]}
      />
      <SiteHeader />

      {/* Hero Image */}
      <div className="w-full h-[400px] bg-gradient-to-br from-blue-100 to-blue-50 relative overflow-hidden">
        <img
          src="/images/buying-guides/rivian-r1s-beach.webp"
          alt="Family relaxing at the open boot of a Rivian R1S on a beach"
          width={1600}
          height={400}
          className="w-full h-full object-cover opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent"></div>
      </div>

      {/* Content */}
      <article ref={articleRef} className="max-w-[800px] mx-auto px-4 lg:px-6 py-12">
        {/* Meta info */}
        <div className="flex items-center gap-x-4 gap-y-2 text-sm text-gray-500 mb-6 flex-wrap">
          <span className="font-semibold text-gray-700">By the AutoScout team</span>
          <span>•</span>
          <span>Backed by 33M DVSA MOT tests</span>
          <span>•</span>
          <span>Updated February 2026</span>
          <span>•</span>
          <span>{readTime} min read</span>
        </div>

        {/* Title */}
        <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-6 leading-tight">
          Check the Paperwork and Service History: Your Essential Guide
        </h1>

        {/* Intro */}
        <p className="text-xl text-gray-700 leading-relaxed mb-8">
          Most people spend weeks researching which car to buy, then spend about five minutes on the paperwork. That's the bit that actually protects you. When I'm buying a used car, the documents tell me more than any test drive ever could.
        </p>

        {/* Quick answer */}
        <div className="bg-gray-50 border-l-4 border-[#1c3c95] p-5 mb-10 rounded-r-lg">
          <p className="font-bold text-gray-900 mb-2 text-xs uppercase tracking-wider">Quick answer</p>
          <p className="text-gray-800 leading-relaxed">
            Before you buy a used car, check four documents: the <strong>V5C logbook</strong> (must match seller's name + address + VIN on the car), the <strong>service history</strong> (FSH adds up to 26% to value), the free <strong>DVSA MOT history</strong> at gov.uk/check-mot-history (30 seconds), and a <strong>£20 vehicle history check</strong> (HPI / Experian) for outstanding finance, write-offs, and theft.
          </p>
        </div>

        {/* Table of contents */}
        <nav aria-label="In this guide" className="bg-white border border-gray-200 rounded-lg p-5 mb-10">
          <p className="font-bold text-gray-900 mb-3 text-xs uppercase tracking-wider">In this guide</p>
          <ol className="space-y-2 text-[#1c3c95]">
            <li><a href="#v5c-logbook" className="hover:underline">1. Start with the V5C logbook</a></li>
            <li><a href="#service-history" className="hover:underline">2. Check the service history</a></li>
            <li><a href="#mot-history-check" className="hover:underline">3. Free MOT history check (gov.uk)</a></li>
            <li><a href="#vehicle-history-check" className="hover:underline">4. Vehicle history check (£20)</a></li>
          </ol>
        </nav>

        {/* Section 1: V5C */}
        <div className="prose prose-lg max-w-none mb-10">
          <h2 id="v5c-logbook" className="text-2xl font-bold text-gray-900 mb-4 flex items-center gap-2">
            <FileText className="text-[#1c3c95]" size={28} />
            Start with the V5C Logbook
          </h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            The V5C (most people just call it the logbook or registration document) is the single most important piece of paper involved in buying a used car. It tells you who the registered keeper is and confirms the car's core details. I always ask to see it before I even look at anything else.
          </p>
          <p className="text-gray-700 leading-relaxed mb-3">
            <strong>What to check:</strong>
          </p>
          <ul className="space-y-2 text-gray-700 mb-4">
            <li>The seller's name and address match the V5C</li>
            <li>The Vehicle Identification Number (VIN) on the V5C matches the one on the car (usually found on the dashboard or door frame)</li>
            <li>The engine number matches</li>
            <li>The registration plate matches</li>
            <li>The number of previous keepers (fewer is generally better)</li>
          </ul>
          <div className="bg-gray-100 border-l-4 border-gray-400 p-4 my-6">
            <div className="flex gap-3">
              <AlertTriangle className="text-gray-700 shrink-0" size={24} />
              <div>
                <p className="font-bold text-gray-900 mb-2">Walk away if...</p>
                <p className="text-gray-700 text-sm">
                  The seller doesn't have the V5C, claims it's "in the post", or any of the details don't match. Honestly, this is the bit most people skip. It's the clearest sign a car is stolen or has outstanding finance sitting on it. No V5C means no deal. Full stop.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Section 2: Service History */}
        <div className="prose prose-lg max-w-none mb-10">
          <h2 id="service-history" className="text-2xl font-bold text-gray-900 mb-4 flex items-center gap-2">
            <Wrench className="text-[#1c3c95]" size={28} />
            Check the Service History
          </h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            Service history is the documented record of everything that's been done to the car throughout its life. According to RAC research, cars with full service history can be worth up to 26% more than identical cars without it. That's potentially thousands of pounds on the table.
          </p>
          <p className="text-gray-700 leading-relaxed mb-4">
            Service history comes in two forms:
          </p>
          <ul className="space-y-3 text-gray-700 mb-6">
            <li><strong>Full Service History (FSH):</strong> every service completed and documented, usually in the service book with garage stamps</li>
            <li><strong>Partial Service History:</strong> some services documented but not all, leaving gaps in the maintenance record</li>
          </ul>

          <div className="bg-gray-50 border border-gray-200 rounded-lg p-6 my-6">
            <h3 className="font-bold text-gray-900 mb-3">Good signs</h3>
            <ul className="space-y-2 text-gray-700 text-sm">
              <li>✓ Regular servicing at recommended intervals, every 12 months or 10,000–12,000 miles</li>
              <li>✓ A mix of minor (oil and filter) and major services at the right times</li>
              <li>✓ Services done at main dealers or reputable independent garages</li>
              <li>✓ Stamps or invoices that match the car's mileage progression</li>
              <li>✓ Evidence of brake fluid, coolant, and other fluid changes</li>
              <li>✓ Timing belt or chain replacement if it was due (usually 60k–100k miles)</li>
            </ul>
          </div>

          <div className="border border-gray-200 rounded-lg p-6 my-6">
            <div className="flex gap-3">
              <AlertTriangle className="text-gray-500 shrink-0" size={24} />
              <div>
                <h3 className="font-bold text-gray-900 mb-3">Red flags</h3>
                <ul className="space-y-2 text-gray-700 text-sm">
                  <li>✗ Missing service book ("lost in house move" is a really common excuse)</li>
                  <li>✗ Long gaps between services (two years or more)</li>
                  <li>✗ Mileage on stamps doesn't match the current odometer reading</li>
                  <li>✗ Only receipts for repairs, no evidence of preventative maintenance</li>
                  <li>✗ No sign of timing belt or major service items being done</li>
                </ul>
              </div>
            </div>
          </div>

          <h3 className="text-xl font-bold text-gray-900 mb-3 mt-8">What happens without service history</h3>
          <p className="text-gray-700 leading-relaxed mb-4">
            Without service history, you're taking a real gamble. The car might have been looked after brilliantly. Or it could be hiding problems that'll cost you more than you paid for the thing.
          </p>
          <div className="grid md:grid-cols-2 gap-4 my-6">
            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="font-bold text-gray-900 mb-2">Engine problems</h4>
              <p className="text-sm text-gray-700">
                Missed oil changes lead to sludge buildup and worn components. Repair cost: £2,000–£8,000+
              </p>
            </div>
            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="font-bold text-gray-900 mb-2">Timing belt failure</h4>
              <p className="text-sm text-gray-700">
                If the timing belt snaps, it can destroy the engine. Prevention: £400–£800. Repair: £2,000–£5,000+
              </p>
            </div>
            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="font-bold text-gray-900 mb-2">Gearbox issues</h4>
              <p className="text-sm text-gray-700">
                Old transmission fluid causes rough shifting and eventual failure. Replacement: £1,500–£4,000+
              </p>
            </div>
            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="font-bold text-gray-900 mb-2">Cooling system</h4>
              <p className="text-sm text-gray-700">
                Neglected coolant leads to overheating and head gasket failure. Repair: £800–£2,000+
              </p>
            </div>
          </div>

          <p className="text-gray-700 leading-relaxed mb-2">
            <strong>If the service history is incomplete:</strong>
          </p>
          <ol className="space-y-2 text-gray-700 mb-4">
            <li><strong>Get a pre-purchase inspection:</strong> spend £100–£200 on a professional mechanic. RAC and AA both offer this.</li>
            <li><strong>Budget for immediate maintenance:</strong> plan for a full service, timing belt, and fluid changes. Cost: £500–£1,500.</li>
            <li><strong>Negotiate the price down:</strong> missing service history should reduce the asking price by at least 15–20%.</li>
            <li><strong>Check if the main dealer has records:</strong> franchised dealers often have electronic records even if the physical book is lost.</li>
          </ol>
        </div>

        {/* Section 3: Free MOT history */}
        <div className="prose prose-lg max-w-none mb-10">
          <h2 id="mot-history-check" className="text-2xl font-bold text-gray-900 mb-4">Free MOT History Check</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            This one's free and takes about 30 seconds. I do it on my phone while I'm still standing in the seller's driveway. The DVSA MOT history checker shows you every test going back years: pass, fail, every recorded fault, and crucially, the mileage at each test.
          </p>
          <p className="text-gray-700 leading-relaxed mb-3">
            <strong>How to check:</strong>
          </p>
          <ol className="space-y-2 text-gray-700 mb-4">
            <li>Visit <a href="https://www.gov.uk/check-mot-history" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] underline">gov.uk/check-mot-history</a></li>
            <li>Enter the registration number</li>
            <li>Review the full MOT history going back years</li>
          </ol>
          <p className="text-gray-700 leading-relaxed mb-3">
            <strong>What to look for:</strong>
          </p>
          <ul className="space-y-2 text-gray-700 mb-4">
            <li><strong>Mileage discrepancies:</strong> the recorded mileage should increase steadily each year. Any gap or drop is a serious red flag for clocking</li>
            <li><strong>Repeated failures:</strong> the same item failing multiple MOTs suggests it keeps getting patched rather than properly fixed</li>
            <li><strong>Dangerous items:</strong> brakes, steering, anything safety-critical failing repeatedly tells you a lot about how this car's been treated</li>
            <li><strong>MOT expiry date:</strong> factor in the renewal cost if it's due soon. Use it to negotiate</li>
          </ul>
        </div>

        {/* Section 4: £20 history check */}
        <div className="prose prose-lg max-w-none mb-10">
          <h2 id="vehicle-history-check" className="text-2xl font-bold text-gray-900 mb-4">Vehicle History Check (£20)</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            So the MOT check is free, but this one costs £20. I'd argue it's non-negotiable on anything worth more than a few grand. Industry data says 1 in 3 used cars has a hidden history problem. That stat alone should make you reach for your card.
          </p>
          <div className="grid md:grid-cols-2 gap-4 my-6">
            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="font-bold text-gray-900 mb-2 flex items-center gap-2">
                <CheckCircle className="text-gray-600" size={20} />
                Outstanding finance
              </h4>
              <p className="text-sm text-gray-700">
                Whether the car still has money owed on it. If yes, you could lose the car even after paying for it.
              </p>
            </div>
            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="font-bold text-gray-900 mb-2 flex items-center gap-2">
                <CheckCircle className="text-gray-600" size={20} />
                Stolen status
              </h4>
              <p className="text-sm text-gray-700">
                Whether it's been reported stolen to police
              </p>
            </div>
            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="font-bold text-gray-900 mb-2 flex items-center gap-2">
                <CheckCircle className="text-gray-600" size={20} />
                Write-off status
              </h4>
              <p className="text-sm text-gray-700">
                If it's been written off by an insurer (Category A, B, S, or N)
              </p>
            </div>
            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="font-bold text-gray-900 mb-2 flex items-center gap-2">
                <CheckCircle className="text-gray-600" size={20} />
                Mileage anomalies
              </h4>
              <p className="text-sm text-gray-700">
                Cross-referenced mileage data to spot clocking from multiple sources
              </p>
            </div>
          </div>
        </div>

        {/* Key Takeaways */}
        <div className="bg-gray-50 border border-gray-200 rounded-lg p-6 my-8">
          <h3 className="text-xl font-bold text-gray-900 mb-4">Key Takeaways</h3>
          <ul className="space-y-3 text-gray-800">
            <li className="flex gap-3">
              <CheckCircle className="text-[#1c3c95] shrink-0 mt-1" size={20} />
              <span>Always verify the V5C matches the car's VIN and the seller's details</span>
            </li>
            <li className="flex gap-3">
              <CheckCircle className="text-[#1c3c95] shrink-0 mt-1" size={20} />
              <span>Full service history adds up to 26% to a car's value. Stamps should match the mileage</span>
            </li>
            <li className="flex gap-3">
              <CheckCircle className="text-[#1c3c95] shrink-0 mt-1" size={20} />
              <span>Use the free GOV.UK MOT history check to spot mileage fraud and recurring faults</span>
            </li>
            <li className="flex gap-3">
              <CheckCircle className="text-[#1c3c95] shrink-0 mt-1" size={20} />
              <span>Spend £20 on a proper history check: it tells you about finance, theft, and write-offs</span>
            </li>
            <li className="flex gap-3">
              <CheckCircle className="text-[#1c3c95] shrink-0 mt-1" size={20} />
              <span>If anything doesn't add up or feels wrong, walk away</span>
            </li>
          </ul>
        </div>

        {/* CTA — push to higher-intent /top-cars */}
        <div className="bg-[#1c3c95] text-white rounded-lg p-6 my-8">
          <h3 className="text-xl font-bold mb-2">Next: pick a model</h3>
          <p className="mb-4 text-blue-100 leading-relaxed">
            AutoScout covers 561 used UK models, each with target price, common faults and MOT pass rates pulled from 33M DVSA tests. Once you have the paperwork checks down, pick a model with strong reliability data.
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
              <Link to="/guides/service-history" className="text-[#1c3c95] hover:underline font-medium">
                Service history — why it's the single most important paperwork →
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

        {/* Sources */}
        <div className="border-t border-gray-200 pt-8 mt-12">
          <h4 className="text-sm font-bold text-gray-900 mb-3">Sources</h4>
          <ul className="text-sm text-gray-600 space-y-1">
            <li>
              <a href="https://www.gov.uk/check-mot-history" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">
                GOV.UK: Check MOT History
              </a>
            </li>
            <li>
              <a href="https://www.rac.co.uk/drive/advice/buying-and-selling-guides/buying-a-used-car/" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">
                RAC: Buying a Used Car Guide
              </a>
            </li>
            <li>
              <a href="https://www.citizensadvice.org.uk/consumer/buying-or-repairing-a-car/buying-a-used-car/" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">
                Citizens Advice: Buying a Used Car
              </a>
            </li>
            <li>
              <a href="https://www.aa.com/car-buying/service-history" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">
                AA: What to Look for in Service History
              </a>
            </li>
          </ul>
        </div>
      </article>
      <SiteFooter />
    </div>
  );
};

export default CheckPaperworkGuide;
