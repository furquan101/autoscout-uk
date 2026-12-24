import React, { useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle, AlertTriangle, ArrowRight } from 'lucide-react';
import { capture } from '../../services/analytics';
import SEOMeta from '../../components/SEOMeta';
import SiteHeader from '../../components/SiteHeader';
import SiteFooter from '../../components/SiteFooter';

const MileageGuide: React.FC = () => {
  const navigate = useNavigate();
  useEffect(() => { capture('guide_viewed', { guide_name: 'mileage' }); }, []);

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: 'Mileage and Battery Health: What Used Car Buyers Really Need to Know | AutoScout',
    description: 'High mileage isn\'t always bad, and for electric cars the odometer barely matters. Here\'s what UK buyers should actually be checking.',
    author: { '@type': 'Organization', name: 'AutoScout', url: 'https://autoscout.fyi' },
    publisher: { '@type': 'Organization', name: 'AutoScout', logo: { '@type': 'ImageObject', url: 'https://autoscout.fyi/logo.png' } },
    datePublished: '2026-01-26',
    dateModified: '2026-02-25',
    mainEntityOfPage: { '@type': 'WebPage', '@id': 'https://autoscout.fyi/guides/mileage' },
    inLanguage: 'en-GB',
    image: { '@type': 'ImageObject', url: 'https://autoscout.fyi/images/buying-guides/rivian-r1t-charging.webp', width: 1600, height: 1067, caption: 'EV battery health and used car mileage guide' },
    articleSection: 'Car Buying Guides',
    keywords: 'EV battery State of Health, used EV battery check, used car mileage UK, mileage clocking check, EV battery degradation, how to check MOT history, used electric car buying guide UK',
    wordCount: 1100,
  };

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: 'What is EV battery State of Health (SoH)?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'State of Health (SoH) is a percentage showing how much of an electric vehicle\'s original battery capacity remains. A new battery starts at 100%. Through normal use it degrades over time. Research from Geotab, drawing on more than 22,000 real-world EVs, found batteries typically lose around 2.3% capacity per year under normal use, meaning a five-year-old car might sit at roughly 88–90% SoH. Above 85% is good; below 80% on a car under seven years old is a warning sign.',
        },
      },
      {
        '@type': 'Question',
        name: 'How do I check a used EV\'s battery health?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Ask the seller or dealer for a battery health report before buying. Most modern EVs, including the Nissan Leaf, Renault Zoe, and all Teslas, can generate one via their onboard software or a diagnostic tool. Tesla shows battery capacity in the car\'s settings menu. For other brands, a dealer or independent EV specialist can run a diagnostic. If a seller can\'t or won\'t provide a battery health report, treat that as a red flag.',
        },
      },
      {
        '@type': 'Question',
        name: 'What SoH percentage should I look for in a used EV?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Above 90% is excellent: range loss will be barely noticeable. 85–90% is good and normal for a car three to five years old. 80–85% is acceptable on an older car (7+ years) but worth negotiating on price. Below 80% on any car under seven years old is a concern: factor the cost of a future battery replacement into your offer or walk away.',
        },
      },
      {
        '@type': 'Question',
        name: 'How fast do EV batteries degrade?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Geotab\'s study of 22,000+ EVs found batteries lose roughly 2.3% capacity per year on average under normal use. Degradation rate varies significantly by cooling type: liquid-cooled batteries (Tesla, Kia EV6, Hyundai Ioniq 5) degrade at around 1.8%/year; passive-cooled batteries (BMW i3) at about 2.5%/year; and air-cooled batteries like the older Nissan Leaf at around 4.2%/year. Frequent DC rapid charging and leaving the battery at 100% for long periods accelerates degradation.',
        },
      },
      {
        '@type': 'Question',
        name: 'What is the average UK car mileage per year?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'According to Department for Transport data, the average UK car covers around 7,000 miles per year, down from a peak of roughly 9,000 in the early 2000s, partly due to remote working and rising fuel costs. A five-year-old car with 35,000 miles is broadly typical. One with 70,000 miles has been driven hard. One with 15,000 miles should prompt questions about the type of journeys it has done.',
        },
      },
      {
        '@type': 'Question',
        name: 'How do I spot a clocked car?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'The most reliable free check is the DVSA MOT history at gov.uk/check-mot-history. Every MOT records the mileage at the time of the test: a genuine car shows a steady unbroken climb. A clocked car will often show a sudden implausible drop. Also check: service book stamps (mileages should match the odometer), interior wear (heavily worn pedals and steering wheel don\'t belong on a claimed low-mileage car), and suspicious gaps where the car changed hands frequently in a short period. Consumer group Which? estimates 1 in 14 used cars may have had its mileage tampered with.',
        },
      },
      {
        '@type': 'Question',
        name: 'Is 100,000 miles too much for a used car?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Not necessarily. A well-maintained Toyota Corolla or Honda Civic with 120,000 miles and full service history is often a safer buy than a prestige German saloon with 60,000 miles and patchy records. Modern engines, when serviced properly, are designed to last well beyond 150,000 miles. What matters is what the mileage represents: motorway miles are far easier on a car than the same distance in short urban stop-start journeys.',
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
      { '@type': 'ListItem', position: 3, name: 'Mileage Guide', item: 'https://autoscout.fyi/guides/mileage' },
    ],
  };

  return (
    <div className="min-h-screen bg-white">
      <SEOMeta
        title="Used Car Mileage & EV Battery Health Guide UK | AutoScout"
        description="UK average is 7,000 miles/year. For EVs, ignore the odometer and check battery State of Health instead. Geotab: 2.3% degradation per year. How to spot a clocked car."
        canonical="https://autoscout.fyi/guides/mileage"
        schema={[articleSchema, faqSchema, breadcrumbSchema]}
      />
      <SiteHeader />

      {/* Hero Image */}
      <div className="w-full h-[400px] relative overflow-hidden">
        <img
          src="/images/buying-guides/rivian-r1t-charging.webp"
          alt="Owner plugging a Rivian R1T into a home charger with snowy mountains behind"
          width={1600}
          height={400}
          className="w-full h-full object-cover"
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
          <span>Updated February 2026</span>
          <span>•</span>
          <span>6 min read</span>
        </div>

        <h1 className="text-4xl md:text-5xl font-bold text-gray-900 mb-6 leading-tight">
          The mileage myth: why the number on the clock tells less than you think
        </h1>

        <p className="text-xl text-gray-700 leading-relaxed mb-8 border-l-4 border-[#1c3c95] pl-5">
          When I first started looking at used cars, I fixated on the odometer like everyone else does. Low mileage felt safe. High mileage felt risky. Honestly, that instinct is mostly wrong — and for electric cars, it's almost completely irrelevant.
        </p>

        {/* Quick answer — featured-snippet & AI-answer eligible */}
        <div className="bg-gray-50 border-l-4 border-[#1c3c95] p-5 mb-10 rounded-r-lg">
          <p className="font-bold text-gray-900 mb-2 text-xs uppercase tracking-wider">Quick answer</p>
          <p className="text-gray-800 leading-relaxed">
            UK average mileage is around <strong>7,000 miles a year</strong>, so a 5-year-old car at ~35,000 miles is normal. For petrol or diesel, 100,000+ miles is fine if there's full service history. For electric cars, the odometer barely matters — check <strong>battery State of Health (SoH)</strong> instead. Above 85% is good; below 80% on a car under 7 years old is a warning sign.
          </p>
        </div>

        {/* Table of contents */}
        <nav aria-label="In this guide" className="bg-white border border-gray-200 rounded-lg p-5 mb-10">
          <p className="font-bold text-gray-900 mb-3 text-xs uppercase tracking-wider">In this guide</p>
          <ol className="space-y-2 text-[#1c3c95]">
            <li><a href="#mileage-benchmark" className="hover:underline">1. The 7,000-mile UK benchmark</a></li>
            <li><a href="#high-mileage" className="hover:underline">2. Why high mileage is often misunderstood</a></li>
            <li><a href="#ev-battery-health" className="hover:underline">3. For electric cars, check the battery (not the miles)</a></li>
            <li><a href="#clocking-fraud" className="hover:underline">4. How to spot a clocked car</a></li>
          </ol>
        </nav>

        {/* Section 1 */}
        <div className="mb-10">
          <h2 id="mileage-benchmark" className="text-2xl font-bold text-gray-900 mb-4">The 7,000-mile benchmark</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            Department for Transport data puts the average UK car at around 7,000 miles a year, down from roughly 9,000 in the early 2000s, driven by remote working and fuel costs. That's the number I use as my baseline. A five-year-old car with 35,000 miles is broadly typical. One with 70,000 has been driven hard. One with 15,000 should make you ask questions, not relax.
          </p>
          <p className="text-gray-700 leading-relaxed mb-4">
            But here's what I've learnt: the total mileage matters way less than what that mileage actually represents. A car with 90,000 miles mostly on motorways, long steady runs at consistent speeds, is in a fundamentally different mechanical state to one that's done 40,000 miles entirely on school runs and short cold starts.
          </p>

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-6 my-6">
            <h3 className="font-bold text-blue-900 mb-3">Expected mileage by age</h3>
            <table className="w-full text-sm text-blue-900">
              <thead>
                <tr className="border-b border-blue-200">
                  <th className="text-left py-2">Car age</th>
                  <th className="text-right py-2">Typical UK mileage</th>
                </tr>
              </thead>
              <tbody className="text-blue-800">
                <tr className="border-b border-blue-100"><td className="py-2">3 years</td><td className="text-right font-bold">~21,000 miles</td></tr>
                <tr className="border-b border-blue-100"><td className="py-2">5 years</td><td className="text-right font-bold">~35,000 miles</td></tr>
                <tr className="border-b border-blue-100"><td className="py-2">7 years</td><td className="text-right font-bold">~49,000 miles</td></tr>
                <tr className="border-b border-blue-100"><td className="py-2">10 years</td><td className="text-right font-bold">~70,000 miles</td></tr>
                <tr><td className="py-2">15 years</td><td className="text-right font-bold">~105,000 miles</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Section 2 */}
        <div className="mb-10">
          <h2 id="high-mileage" className="text-2xl font-bold text-gray-900 mb-4">Why high mileage is often misunderstood</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            I'd take a well-maintained <Link to="/cars/toyota-corolla" className="text-[#1c3c95] hover:underline">Toyota Corolla</Link> or <Link to="/cars/honda-civic" className="text-[#1c3c95] hover:underline">Honda Civic</Link> with 120,000 miles and a full <Link to="/guides/service-history" className="text-[#1c3c95] hover:underline">service history</Link> over a prestige German saloon with 60,000 miles and patchy records almost every time. Modern engines, when properly serviced, are genuinely built to last well beyond 150,000 miles. The mileage figure alone tells you very little.
          </p>
          <p className="text-gray-700 leading-relaxed mb-4">
            That said, high mileage does come with some things worth checking. If a car uses a timing belt rather than a chain, I'd always verify when it was last changed. A snapped belt is an expensive disaster. Clutches on manual cars wear with use. Suspension components on a city run-around that's done years of urban hammering will show it. None of that is automatically disqualifying, but each is a legitimate point to negotiate on.
          </p>

          <div className="bg-amber-50 border border-amber-200 rounded-lg p-5 my-6">
            <div className="flex gap-3">
              <AlertTriangle className="text-amber-600 shrink-0 mt-1" size={20} />
              <div>
                <p className="font-bold text-amber-900 mb-2">Low mileage can be a red flag</p>
                <p className="text-amber-800 text-sm leading-relaxed">
                  A car that's only ever done short, cold-start journeys is genuinely hard on engines. Diesel particulate filters clog up. Seals and rubber dry out on cars left standing. Brakes corrode. So if you see an unusually low odometer reading on an older car, be more suspicious — not more relieved.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Section 3 — EV */}
        <div className="mb-10">
          <h2 id="ev-battery-health" className="text-2xl font-bold text-gray-900 mb-4">For electric cars, forget the mileage. Check the battery.</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            This is honestly the biggest shift in how I think about used cars now. For a petrol or diesel, high mileage signals wear. For an EV, mileage is almost beside the point. A <Link to="/cars/nissan-leaf" className="text-[#1c3c95] hover:underline">Nissan Leaf</Link> with 80,000 miles that was charged sensibly overnight can be in better shape than one with 30,000 miles that spent its life plugged into a rapid charger at a motorway services every week.
          </p>
          <p className="text-gray-700 leading-relaxed mb-4">
            The number that actually matters for EVs is <strong>State of Health (SoH)</strong>, a percentage of the battery's original capacity that remains. A new battery starts at 100% and degrades over time. Geotab's research, drawing on more than 22,000 real-world EVs, found batteries typically lose around 2.3% capacity per year under normal use. So a five-year-old car sitting at 88–90% SoH is completely normal. That's fine.
          </p>
          <p className="text-gray-700 leading-relaxed mb-4">
            The problem is when degradation is steeper than it should be. An EV under five years old with SoH below 80% has deteriorated faster than expected. That means fewer miles per charge, and potentially a very expensive battery replacement coming sooner than you'd want.
          </p>

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-6 my-6">
            <h3 className="font-bold text-blue-900 mb-3">EV battery health: what the numbers mean</h3>
            <div className="space-y-3 text-sm">
              <div className="flex items-start gap-3">
                <span className="inline-block w-3 h-3 rounded-full bg-green-500 mt-1 shrink-0"></span>
                <p className="text-blue-900"><strong>Above 90%:</strong> Excellent. Degradation is minimal and range loss will be barely noticeable in day-to-day use.</p>
              </div>
              <div className="flex items-start gap-3">
                <span className="inline-block w-3 h-3 rounded-full bg-yellow-400 mt-1 shrink-0"></span>
                <p className="text-blue-900"><strong>85–90%:</strong> Good. Normal for a car three to five years old. Factor in a modest range reduction from the advertised figure.</p>
              </div>
              <div className="flex items-start gap-3">
                <span className="inline-block w-3 h-3 rounded-full bg-orange-400 mt-1 shrink-0"></span>
                <p className="text-blue-900"><strong>80–85%:</strong> Acceptable on an older car (7+ years), but worth negotiating on price.</p>
              </div>
              <div className="flex items-start gap-3">
                <span className="inline-block w-3 h-3 rounded-full bg-red-500 mt-1 shrink-0"></span>
                <p className="text-blue-900"><strong>Below 80%:</strong> A concern on any car under seven years old. Walk away or factor the cost of a future battery replacement into your offer.</p>
              </div>
            </div>
          </div>

          <p className="text-gray-700 leading-relaxed mb-4">
            The causes of accelerated degradation are well-documented: frequent rapid DC charging, leaving the battery at 100% for extended periods, and (counterintuitively) long stretches of inactivity at a low state of charge. A high-mileage EV owned by a commuter who charged overnight to 80% is likely in way better shape than a low-mileage city car that sat at 20% in a car park for months.
          </p>
          <p className="text-gray-700 leading-relaxed mb-4">
            Before buying any used EV, I'd always ask the seller or dealer for a battery health report. Most modern EVs, including the <Link to="/cars/nissan-leaf" className="text-[#1c3c95] hover:underline">Nissan Leaf</Link>, <Link to="/cars/renault-zoe" className="text-[#1c3c95] hover:underline">Renault Zoe</Link>, and all Teslas, can generate one via onboard software or a diagnostic tool. And if they can't or won't provide one? That tells you something important right there.
          </p>
        </div>

        {/* Section 4 */}
        <div className="mb-10">
          <h2 id="clocking-fraud" className="text-2xl font-bold text-gray-900 mb-4">Clocking: the fraud that hasn't gone away</h2>
          <p className="text-gray-700 leading-relaxed mb-4">
            Despite digital odometers, mileage fraud is still very much alive in the used car market. Which? has estimated that as many as one in fourteen used cars may have had its mileage tampered with. That's a huge number, representing hundreds of millions of pounds transferred from buyers to dishonest sellers every year.
          </p>
          <p className="text-gray-700 leading-relaxed mb-4">
            The best defence is completely free. Check the car's MOT history on GOV.UK. Every MOT records the mileage at the time of the test, so a genuine car shows a steady, unbroken climb year after year. A clocked car will often show a sudden, implausible drop. This check takes about 30 seconds. I do it on every car I look at seriously, no exceptions.
          </p>
          <p className="text-gray-700 leading-relaxed mb-4">
            For extra reassurance, a paid <Link to="/guides/check-paperwork" className="text-[#1c3c95] hover:underline">history check</Link> through HPI or Experian (around £20) cross-references the car against write-offs, outstanding finance, theft records, and mileage data from multiple sources. On anything above £5,000, it's so worth it. And under the Consumer Rights Act 2015, if you unknowingly buy a clocked car, you're entitled to reject it and get your money back.
          </p>

          <div className="bg-gray-50 border border-gray-200 rounded-lg p-5 my-6">
            <h3 className="font-bold text-gray-900 mb-3">Spotting a clocked car</h3>
            <ul className="text-gray-700 text-sm space-y-2">
              <li>• <strong>MOT history:</strong> mileage should increase steadily year on year. Any fall is a red flag.</li>
              <li>• <strong>Service stamps:</strong> compare stamped mileages in the service book with the current odometer reading.</li>
              <li>• <strong>Wear and tear:</strong> heavily worn pedal rubbers, a shiny steering wheel rim, and a scuffed gear knob don't belong on a car with 25,000 miles.</li>
              <li>• <strong>Suspicious gaps:</strong> a car that's changed hands frequently in a short period deserves scrutiny.</li>
            </ul>
          </div>
        </div>

        {/* Key takeaways */}
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-6 my-8">
          <h3 className="text-xl font-bold text-gray-900 mb-4">What to remember</h3>
          <ul className="space-y-3 text-gray-800">
            <li className="flex gap-3">
              <CheckCircle className="text-blue-600 shrink-0 mt-1" size={20} />
              <span>The UK average is 7,000 miles a year. Use it as a benchmark, not a ceiling.</span>
            </li>
            <li className="flex gap-3">
              <CheckCircle className="text-blue-600 shrink-0 mt-1" size={20} />
              <span>A high-mileage car with a full service history is usually a better bet than a low-mileage one with gaps.</span>
            </li>
            <li className="flex gap-3">
              <CheckCircle className="text-blue-600 shrink-0 mt-1" size={20} />
              <span>For electric cars, ignore the odometer and ask for the battery State of Health report. Above 85% is good; below 80% on a young car is a warning.</span>
            </li>
            <li className="flex gap-3">
              <CheckCircle className="text-blue-600 shrink-0 mt-1" size={20} />
              <span>Always check the free MOT history on GOV.UK before you buy. It takes 30 seconds and can save you thousands.</span>
            </li>
          </ul>
        </div>

        {/* CTA — push to higher-intent /top-cars */}
        <div className="bg-[#1c3c95] text-white rounded-lg p-6 my-8">
          <h3 className="text-xl font-bold mb-2">Next: pick a model</h3>
          <p className="mb-4 text-blue-100 leading-relaxed">
            AutoScout covers 561 used UK models — each with target price, common faults and MOT pass rates pulled from 33M DVSA tests. Start with the most reliable.
          </p>
          <Link
            to="/top-cars"
            className="inline-flex items-center gap-2 bg-white text-[#1c3c95] font-semibold px-5 py-2 rounded hover:bg-blue-50 transition"
          >
            See the most reliable used cars <ArrowRight size={16} />
          </Link>
        </div>

        {/* Related guides — internal linking + lower bounce rate */}
        <div className="border-t border-gray-200 pt-8 mt-12">
          <h3 className="text-xl font-bold text-gray-900 mb-4">Related guides</h3>
          <ul className="space-y-3">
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
              <Link to="/guides/reliability-data" className="text-[#1c3c95] hover:underline font-medium">
                How AutoScout's reliability scores work →
              </Link>
            </li>
            <li>
              <Link to="/guides/chinese-electric-cars" className="text-[#1c3c95] hover:underline font-medium">
                Chinese electric cars on the UK market: buyer's guide →
              </Link>
            </li>
          </ul>
        </div>

        <div className="border-t border-gray-200 pt-8 mt-12">
          <h4 className="text-sm font-bold text-gray-900 mb-3">Sources</h4>
          <ul className="text-sm text-gray-600 space-y-1">
            <li>
              <a href="https://www.gov.uk/government/statistical-data-sets/vehicle-licensing-statistics-data-files" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">
                Department for Transport: National Travel Survey, vehicle mileage statistics
              </a>
            </li>
            <li>
              <a href="https://www.geotab.com/blog/ev-battery-degradation/" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">
                Geotab: EV battery degradation study (22,000+ vehicles)
              </a>
            </li>
            <li>
              <a href="https://www.which.co.uk/news/article/mileage-clocking-still-rife-in-uk-used-car-market" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">
                Which?: Mileage clocking in the UK used car market
              </a>
            </li>
            <li>
              <a href="https://www.gov.uk/check-mot-history" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">
                GOV.UK: Check MOT history (free)
              </a>
            </li>
          </ul>
        </div>
      </article>
      <SiteFooter />
    </div>
  );
};

export default MileageGuide;
