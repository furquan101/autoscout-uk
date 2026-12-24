import React, { useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle, AlertTriangle, Eye, ArrowRight } from 'lucide-react';
import { capture } from '../../services/analytics';
import SEOMeta from '../../components/SEOMeta';
import SiteHeader from '../../components/SiteHeader';
import SiteFooter from '../../components/SiteFooter';

const DaylightInspectionGuide: React.FC = () => {
  const navigate = useNavigate();
  useEffect(() => { capture('guide_viewed', { guide_name: 'daylight-inspection' }); }, []);

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: 'Used Car Visual Inspection Checklist: Always View in Daylight | AutoScout UK',
    description: 'A complete checklist for inspecting a used car in daylight: exterior paint, rust, tyres, glass, interior condition, and signs of hidden accident damage.',
    author: { '@type': 'Organization', name: 'AutoScout', url: 'https://autoscout.fyi' },
    publisher: { '@type': 'Organization', name: 'AutoScout', logo: { '@type': 'ImageObject', url: 'https://autoscout.fyi/logo.png' } },
    datePublished: '2026-01-26',
    dateModified: '2026-02-25',
    mainEntityOfPage: { '@type': 'WebPage', '@id': 'https://autoscout.fyi/guides/daylight-inspection' },
    inLanguage: 'en-GB',
    image: { '@type': 'ImageObject', url: 'https://autoscout.fyi/images/buying-guides/rivian-r2-sunset.webp', width: 1600, height: 1067, caption: 'Inspecting a used car in natural daylight' },
    articleSection: 'Car Buying Guides',
    keywords: 'used car inspection checklist, used car daylight inspection, how to check a used car, used car rust check, mismatched paint accident damage, used car buying checklist UK',
    wordCount: 750,
  };

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: 'Why should you always view a used car in daylight?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Natural daylight reveals paintwork defects that artificial light or shade conceals. Water makes paint look uniform, hiding scratches, dents, and mismatched panels. Poor lighting masks paint repairs and panel gaps. Evening viewings rush your decision and reduce what you can see. Sellers who insist on evening viewings or won\'t let you see the car in daylight are a red flag. Good sellers have nothing to hide.',
        },
      },
      {
        '@type': 'Question',
        name: 'What does mismatched paint mean on a used car?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Mismatched paint or different-coloured panels indicates the car has been in an accident and panels have been resprayed. This matters because: it suggests possible structural damage underneath; accident history reduces resale value by 10–30%; some insurers charge more or refuse cover for accident-damaged cars; and poor repairs can affect crumple zones and airbag deployment. Use it to negotiate at least £500–£1,500 off the asking price, or walk away.',
        },
      },
      {
        '@type': 'Question',
        name: 'What is the 20p coin tyre test?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Insert a 20p coin into the tyre tread grooves. If the outer band of the coin is hidden, tread depth is above the legal minimum (1.6mm). If you can see the outer band, tread depth is below 1.6mm and the tyre is illegal: an MOT failure and an immediate safety risk. The AA and police recommend replacing tyres when they reach 3mm, which gives you more stopping distance in wet weather.',
        },
      },
      {
        '@type': 'Question',
        name: 'Where should I check for rust on a used car?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'The highest-risk rust areas on UK used cars are: wheel arches (where road salt and debris collect); door bottoms and sills; underneath the car (look with a torch if possible, as rust spreads upward); the exhaust system; and areas around windscreen and rear screen seals. Bubbling paint over metal is a sign rust is forming beneath the surface. Surface rust on brake discs after standing is normal; structural rust on sills or chassis rails is serious.',
        },
      },
      {
        '@type': 'Question',
        name: 'What should interior wear tell you about a used car?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Interior wear should roughly match the claimed mileage. Heavily worn pedal rubbers, a shiny steering wheel rim, and a scuffed gear knob on a car claimed to have 25,000 miles are strong signs of mileage clocking. Conversely, pristine pedals and an untouched steering wheel on a high-mileage car suggest recent replacements, which is fine but worth noting. Also check all seats for rips, burns, and stains; smell for damp or mould (hard to fix); and test all electronics before committing.',
        },
      },
      {
        '@type': 'Question',
        name: 'What electronics should I test when buying a used car?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Test everything before you buy: all windows up and down; electric mirrors; all seat adjustments; air conditioning (it should blow cold: recharging costs £60–£100, a full compressor replacement £500–£1,000); radio, sat nav, and Bluetooth; all lights (dip, main beam, indicators, brake lights, fog lights); dashboard warning lights (they should all illuminate briefly on ignition then go out, and any that stay on need investigating); boot release; and spare wheel or puncture repair kit.',
        },
      },
    ],
  };

  const howToSchema = {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: 'How to Inspect a Used Car in Daylight',
    description: 'A step-by-step checklist for checking a used car\'s exterior and interior condition in natural daylight before you buy.',
    totalTime: 'PT30M',
    step: [
      {
        '@type': 'HowToStep',
        position: 1,
        name: 'Check overall panel alignment',
        text: 'Stand back and look at the car from all four corners. Panels should align perfectly with even gaps. Any misaligned bonnet, boot, or doors suggest accident damage or poor repair.',
      },
      {
        '@type': 'HowToStep',
        position: 2,
        name: 'Inspect paintwork and look for respray signs',
        text: 'Look along each panel from a low angle in bright light. Check for "orange peel" texture (sign of a cheap respray), colour variation between panels, and overspray on rubber seals, door shuts, or bolts.',
      },
      {
        '@type': 'HowToStep',
        position: 3,
        name: 'Check wheel arches, sills, and door bottoms for rust',
        text: 'Crouch down and look at each wheel arch, the sills along the bottom of the car, and the lower sections of each door. Bubbling paint means rust is forming underneath.',
      },
      {
        '@type': 'HowToStep',
        position: 4,
        name: 'Do the 20p tyre tread test',
        text: 'Insert a 20p coin into each tyre\'s main tread groove. If the outer band is visible, the tyre is below the legal 1.6mm minimum. Check all four tyres for even wear across the width, as uneven wear indicates alignment or suspension problems.',
      },
      {
        '@type': 'HowToStep',
        position: 5,
        name: 'Check all glass for chips and cracks',
        text: 'Any windscreen chip larger than a £2 coin in the driver\'s line of sight causes an MOT failure. Check all windows for cracks and look inside headlights for condensation (seal failure).',
      },
      {
        '@type': 'HowToStep',
        position: 6,
        name: 'Inspect the interior and test all electronics',
        text: 'Check that wear on pedal rubbers, steering wheel, and gear knob matches the claimed mileage. Turn on ignition and verify no warning lights stay on. Test windows, air con, lights, and all tech features.',
      },
    ],
  };

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://autoscout.fyi' },
      { '@type': 'ListItem', position: 2, name: 'Guides', item: 'https://autoscout.fyi/guides' },
      { '@type': 'ListItem', position: 3, name: 'Daylight Inspection Guide', item: 'https://autoscout.fyi/guides/daylight-inspection' },
    ],
  };

  return (
    <div className="min-h-screen bg-white">
      <SEOMeta
        title="Used Car Visual Inspection Checklist: Always Buy in Daylight | AutoScout UK"
        description="Mismatched paint = accident damage. Bubbling wheel arches = rust. 20p coin tyre test. What interior wear reveals about mileage. Complete UK used car inspection checklist."
        canonical="https://autoscout.fyi/guides/daylight-inspection"
        schema={[articleSchema, faqSchema, howToSchema, breadcrumbSchema]}
      />
      <SiteHeader />

      {/* Hero Image */}
      <div className="w-full h-[400px] bg-gradient-to-br from-amber-100 to-yellow-50 relative overflow-hidden">
        <img
          src="/images/buying-guides/rivian-r2-sunset.webp"
          alt="Rivian R2 parked on a dirt track at sunset with a family walking alongside"
          width={1600}
          height={400}
          className="w-full h-full object-cover opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent"></div>
      </div>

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
          <span>6 min read</span>
        </div>

        <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-6 leading-tight">
          Always View in Daylight: The Visual Inspection Checklist
        </h1>

        <p className="text-xl text-gray-700 leading-relaxed mb-8">
          Here's why I always view cars in daylight. Honestly, it's saved me from making some really bad purchases. The wrong viewing conditions can hide serious problems that cost you thousands to fix.
        </p>

        {/* Quick answer */}
        <div className="bg-gray-50 border-l-4 border-[#1c3c95] p-5 mb-10 rounded-r-lg">
          <p className="font-bold text-gray-900 mb-2 text-xs uppercase tracking-wider">Quick answer</p>
          <p className="text-gray-800 leading-relaxed">
            Always view a used car in <strong>natural daylight on a dry day</strong> — never under street lights, in a covered showroom, or in the rain. Wet paint hides scratches, and artificial light masks <strong>colour mismatches</strong> that signal accident repairs. Walk slowly around the car checking panel gaps, paint depth, rust around wheel arches and sills, and tyre wear patterns. The whole inspection takes 10–15 minutes and can save you thousands.
          </p>
        </div>

        {/* Table of contents */}
        <nav aria-label="In this guide" className="bg-white border border-gray-200 rounded-lg p-5 mb-10">
          <p className="font-bold text-gray-900 mb-3 text-xs uppercase tracking-wider">In this guide</p>
          <ol className="space-y-2 text-[#1c3c95]">
            <li><a href="#why-daylight" className="hover:underline">1. Why daylight viewing matters (and what artificial light hides)</a></li>
            <li><a href="#inspection-checklist" className="hover:underline">2. The visual inspection checklist — exterior, paint, tyres, glass</a></li>
            <li><a href="#mismatched-paint" className="hover:underline">3. What mismatched paint really means (and how to spot it)</a></li>
          </ol>
        </nav>

        <div className="prose prose-lg max-w-none mb-8">
          <h2 id="why-daylight" className="text-2xl font-bold text-gray-900 mb-4 flex items-center gap-2">
            <Eye className="text-[#1c3c95]" size={28} />
            Why Daylight Matters
          </h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            When I viewed my last car, the seller suggested meeting after work. I insisted on the weekend, midday. Good thing I did: there was a badly resprayed front wing I'd have completely missed under a street lamp.
          </p>
          <ul className="space-y-3 text-gray-700 mb-6">
            <li><strong>Wet cars hide damage</strong> - Water makes paintwork look uniform, hiding scratches, dents, and mismatched panels</li>
            <li><strong>Poor lighting masks defects</strong> - Artificial light or shade makes it hard to spot paint repairs, rust, and panel gaps</li>
            <li><strong>Evening viewing rushes decisions</strong> - You can't see properly as the sun sets, and sellers know this</li>
          </ul>
          <div className="bg-amber-50 border-l-4 border-amber-500 p-4 my-6">
            <div className="flex gap-3">
              <AlertTriangle className="text-amber-600 shrink-0" size={24} />
              <div>
                <p className="font-bold text-amber-900 mb-2">Honest warning</p>
                <p className="text-amber-800 text-sm">
                  If a seller insists on an evening viewing or won't let you see the car in daylight, walk away. I'm serious. Good sellers have nothing to hide. The ones who push back usually do.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="prose prose-lg max-w-none mb-8">
          <h2 id="inspection-checklist" className="text-2xl font-bold text-gray-900 mb-4">The Visual Inspection Checklist</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            Work methodically around the car. Don't rush. This is the biggest purchase most people make after a house, so take the 30 minutes it deserves.
          </p>

          <h3 className="text-xl font-bold text-gray-900 mb-3 mt-6">Exterior Inspection</h3>
          <div className="space-y-4 mb-6">
            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="font-bold text-gray-900 mb-2">1. Paintwork & Panels</h4>
              <ul className="text-sm text-gray-700 space-y-1 ml-4">
                <li>• Look for mismatched colours between panels (indicates resprays after accidents)</li>
                <li>• Check for "orange peel" texture (sign of cheap respray)</li>
                <li>• Run your hand along panel edges - they should align perfectly</li>
                <li>• Look at the car from different angles to spot ripples or dents</li>
                <li>• Check door shuts and bonnet/boot edges for overspray</li>
              </ul>
            </div>

            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="font-bold text-gray-900 mb-2">2. Rust & Corrosion</h4>
              <ul className="text-sm text-gray-700 space-y-1 ml-4">
                <li>• Check wheel arches, door bottoms, and sills carefully</li>
                <li>• Look under the car if possible - rust spreads from underneath</li>
                <li>• Bubbling paint means rust is forming beneath</li>
                <li>• Check the exhaust system for holes and rust</li>
              </ul>
            </div>

            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="font-bold text-gray-900 mb-2">3. Tyres & Wheels</h4>
              <ul className="text-sm text-gray-700 space-y-1 ml-4">
                <li>• Legal tread depth is 1.6mm, but 3mm is safer (check with 20p coin test)</li>
                <li>• Uneven wear indicates alignment problems or worn suspension</li>
                <li>• Check all four tyres are same brand and similar age ideally</li>
                <li>• Look for cracks in sidewalls (age deterioration)</li>
                <li>• Check wheels for kerb damage and buckles</li>
              </ul>
            </div>

            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="font-bold text-gray-900 mb-2">4. Glass & Lights</h4>
              <ul className="text-sm text-gray-700 space-y-1 ml-4">
                <li>• Chips larger than £2 coin in driver's view = MOT failure</li>
                <li>• Check all glass for cracks (expensive to replace)</li>
                <li>• Test all lights work (brake lights, indicators, fog lights)</li>
                <li>• Look for condensation inside light units (seal failure)</li>
              </ul>
            </div>
          </div>

          <h3 className="text-xl font-bold text-gray-900 mb-3 mt-6">Interior Inspection</h3>
          <div className="space-y-4 mb-6">
            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="font-bold text-gray-900 mb-2">1. General Condition</h4>
              <ul className="text-sm text-gray-700 space-y-1 ml-4">
                <li>• Wear on steering wheel, pedals, and gear knob should match mileage</li>
                <li>• Heavy wear on a "low mileage" car suggests clocking</li>
                <li>• Check all seats for rips, burns, and stains</li>
                <li>• Smell for damp, mould, or smoke (hard to remove)</li>
              </ul>
            </div>

            <div className="bg-gray-50 p-4 rounded-lg">
              <h4 className="font-bold text-gray-900 mb-2">2. Test Everything</h4>
              <ul className="text-sm text-gray-700 space-y-1 ml-4">
                <li>• Turn on ignition and check for warning lights on dashboard</li>
                <li>• Test all windows, mirrors, and seat adjustments</li>
                <li>• Check air conditioning blows cold (£500-£1,000 to repair)</li>
                <li>• Test radio, sat nav, and any tech features</li>
                <li>• Check boot and spare wheel/repair kit</li>
              </ul>
            </div>
          </div>
        </div>

        <div className="prose prose-lg max-w-none mb-8">
          <h2 id="mismatched-paint" className="text-2xl font-bold text-gray-900 mb-4">What Mismatched Paint Really Means</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            Mismatched paint isn't just an aesthetic thing. It's telling you the car has been in an accident. And that matters way more than most buyers realise.
          </p>
          <ul className="space-y-3 text-gray-700 mb-4">
            <li><strong>Structural damage</strong> - If panels needed repainting, what's underneath? Bent chassis?</li>
            <li><strong>Resale value</strong> - Accident history reduces value by 10-30%</li>
            <li><strong>Insurance</strong> - Some insurers charge more or refuse cover for accident-damaged cars</li>
            <li><strong>Safety</strong> - Poor repairs can affect crumple zones and airbag deployment</li>
          </ul>
          <p className="text-gray-700 leading-relaxed mb-4">
            So if you spot poor paintwork, either walk away or use it to negotiate at least £500-£1,500 off. Don't let the seller brush it off as "just a small repair."
          </p>
        </div>

        <div className="bg-blue-50 border border-blue-200 rounded-lg p-6 my-8">
          <h3 className="text-xl font-bold text-gray-900 mb-4">Key Takeaways</h3>
          <ul className="space-y-3 text-gray-800">
            <li className="flex gap-3">
              <CheckCircle className="text-blue-600 shrink-0 mt-1" size={20} />
              <span>Only view cars in dry, daylight conditions</span>
            </li>
            <li className="flex gap-3">
              <CheckCircle className="text-blue-600 shrink-0 mt-1" size={20} />
              <span>Check for rust in wheel arches, sills, and door bottoms</span>
            </li>
            <li className="flex gap-3">
              <CheckCircle className="text-blue-600 shrink-0 mt-1" size={20} />
              <span>Mismatched paint means accident damage - negotiate or walk away</span>
            </li>
            <li className="flex gap-3">
              <CheckCircle className="text-blue-600 shrink-0 mt-1" size={20} />
              <span>Interior wear should match the mileage - if not, it might be clocked</span>
            </li>
          </ul>
        </div>

        {/* CTA — push to higher-intent /top-cars */}
        <div className="bg-[#1c3c95] text-white rounded-lg p-6 my-8">
          <h3 className="text-xl font-bold mb-2">Next: pick a model</h3>
          <p className="mb-4 text-blue-100 leading-relaxed">
            AutoScout covers 561 used UK models, each with target price, common faults and MOT pass rates from 33M DVSA tests. Pick a model with strong reliability data before you book the viewing.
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
                RAC - Visual Inspection Guide
              </a>
            </li>
            <li>
              <a href="https://www.honestjohn.co.uk/carbycar/" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">
                Honest John - Common Problems Database
              </a>
            </li>
          </ul>
        </div>
      </article>
      <SiteFooter />
    </div>
  );
};

export default DaylightInspectionGuide;
