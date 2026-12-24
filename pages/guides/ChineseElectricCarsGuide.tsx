import React, { useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle, AlertTriangle, Zap, Shield, ArrowRight } from 'lucide-react';
import { capture } from '../../services/analytics';
import SEOMeta from '../../components/SEOMeta';
import SiteHeader from '../../components/SiteHeader';
import SiteFooter from '../../components/SiteFooter';

/* ─── data ──────────────────────────────────────────────────── */

const brandData = [
  {
    brand: 'BYD',
    fullName: 'Build Your Dreams',
    origin: 'Shenzhen, China',
    ukSince: 2023,
    warranty: '6 years / 150,000 miles',
    ncapModels: 'Atto 3 ★★★★★ (2022), Dolphin ★★★★★ (2023), Seal ★★★★★ (2023)',
    ukModels: ['BYD Atto 2', 'BYD Atto 3', 'BYD Dolphin', 'BYD Han', 'BYD Seal', 'BYD Seal U', 'BYD Tang'],
    priceRange: '£18,000–£50,000 new',
    usedFrom: '£14,000',
    dealerNetwork: 'Growing. 60+ UK dealers by end 2025.',
    tech: 'Blade Battery (LFP chemistry). Own semiconductor division. Vertical integration from lithium mining to finished car.',
    risk: 'Limited UK used data (<3 years). Parts and aftersales network still building.',
    reliable: true,
  },
  {
    brand: 'MG',
    fullName: 'Morris Garages (SAIC-owned)',
    origin: 'Shanghai, China (via SAIC)',
    ukSince: 2019,
    warranty: '7 years / 80,000 miles',
    ncapModels: 'MG4 ★★★★★ (2022), ZS EV ★★★★ (2022), Marvel R ★★★★ (2022)',
    ukModels: ['MG MG3', 'MG MG4', 'MG MG5', 'MG ZS', 'MG ZS EV', 'MG HS', 'MG Cyberster', 'MG Marvel R'],
    priceRange: '£16,000–£35,000 new',
    usedFrom: '£10,000',
    dealerNetwork: 'Largest Chinese brand network: 130+ UK dealers.',
    tech: 'Mix of Chinese SAIC platforms. MG4 uses Nebula platform with 135kW DC charging.',
    risk: 'Older MG ZS EV (pre-2022) had 50kW DC only. Used values dropped sharply 2023–2024.',
    reliable: true,
  },
  {
    brand: 'Smart',
    fullName: 'Smart (Mercedes-Benz × Geely JV)',
    origin: 'China / Germany joint venture',
    ukSince: 2023,
    warranty: '5 years / 100,000 miles',
    ncapModels: 'Smart #1 ★★★★★ (2023)',
    ukModels: ['Smart #1', 'Smart #3'],
    priceRange: '£29,000–£38,000 new',
    usedFrom: '£17,000',
    dealerNetwork: 'Mercedes dealer network: best aftersales of any Chinese-built brand.',
    tech: 'Geely SEA platform. 150kW DC charging. Co-developed with Mercedes-Benz engineers.',
    risk: 'Premium pricing for size. Some buyers surprised by Chinese manufacture.',
    reliable: true,
  },
  {
    brand: 'Omoda',
    fullName: 'Omoda (Chery sub-brand)',
    origin: 'Wuhu, China (Chery Automobile)',
    ukSince: 2024,
    warranty: '6 years / 150,000 miles',
    ncapModels: 'Not yet rated',
    ukModels: ['Omoda 5', 'Omoda E5'],
    priceRange: '£23,000–£30,000 new',
    usedFrom: '£17,000',
    dealerNetwork: '~30 UK dealers. Limited but growing.',
    tech: 'BYD-sourced blade batteries on E5. 80kW DC on E5.',
    risk: 'Very new to UK. No meaningful long-term reliability data yet.',
    reliable: null,
  },
  {
    brand: 'Leapmotor',
    fullName: 'Leapmotor (via Stellantis)',
    origin: 'Hangzhou, China',
    ukSince: 2024,
    warranty: '8 years / 100,000 miles (battery)',
    ncapModels: 'Not yet rated',
    ukModels: ['Leapmotor T03', 'Leapmotor C10'],
    priceRange: '£16,000–£27,000 new',
    usedFrom: '£10,000',
    dealerNetwork: 'Stellantis network (Vauxhall/Peugeot dealers): strongest distribution of any new entrant.',
    tech: 'Cell-to-chassis battery integration on C10. T03 is a city car with 45kW DC only.',
    risk: 'Very new. C10 launched 2025. T03 has limited range (~140 real-world miles).',
    reliable: null,
  },
];

const modelComparison = [
  { model: 'MG MG4 Standard', battery: '49 kWh', wltp: '217 mi', dc: '135kW', used: '~£10,000–£13,000', warranty: '7yr/80k', ncap: '★★★★★' },
  { model: 'BYD Dolphin', battery: '44 kWh', wltp: '193 mi', dc: '60kW', used: '~£14,000–£18,000', warranty: '6yr/150k', ncap: '★★★★★' },
  { model: 'BYD Atto 3', battery: '49 kWh', wltp: '199 mi', dc: '70kW', used: '~£17,000–£22,000', warranty: '6yr/150k', ncap: '★★★★★' },
  { model: 'BYD Seal', battery: '61 kWh', wltp: '286 mi', dc: '110kW', used: '~£19,000–£25,000', warranty: '6yr/150k', ncap: '★★★★★' },
  { model: 'Smart #1', battery: '62 kWh', wltp: '273 mi', dc: '150kW', used: '~£17,000–£22,000', warranty: '5yr/100k', ncap: '★★★★★' },
  { model: 'MG ZS EV', battery: '50.3 kWh', wltp: '198 mi', dc: '76kW', used: '~£11,000–£15,000', warranty: '7yr/80k', ncap: '★★★★' },
];

/* ─── component ─────────────────────────────────────────────── */

const ChineseElectricCarsGuide: React.FC = () => {
  const navigate = useNavigate();
  useEffect(() => { capture('guide_viewed', { guide_name: 'chinese-electric-cars' }); }, []);

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: 'Chinese Electric Cars UK: BYD, MG, Smart — Complete Buyer\'s Guide 2026',
    description: 'Complete guide to Chinese electric cars available in the UK. BYD 6yr warranty, MG4 from £10k used, all 5-star Euro NCAP. What to check before you buy.',
    author: { '@type': 'Organization', name: 'AutoScout', url: 'https://autoscout.fyi' },
    publisher: { '@type': 'Organization', name: 'AutoScout', logo: { '@type': 'ImageObject', url: 'https://autoscout.fyi/logo.png' } },
    datePublished: '2026-02-25',
    dateModified: '2026-02-25',
    mainEntityOfPage: { '@type': 'WebPage', '@id': 'https://autoscout.fyi/guides/chinese-electric-cars' },
    inLanguage: 'en-GB',
    image: { '@type': 'ImageObject', url: 'https://images.unsplash.com/photo-1593941707882-a5bba14938c7?auto=format&fit=crop&q=80&w=1200', width: 1200, height: 630, caption: 'Chinese electric cars available in the UK: BYD, MG, Smart' },
    articleSection: 'Car Buying Guides',
    keywords: 'Chinese electric cars UK, BYD UK, MG electric car UK, best Chinese EV UK 2026, BYD Dolphin UK, MG4 review, Chinese EV warranty UK, are Chinese electric cars reliable, BYD vs MG',
    wordCount: 2200,
  };

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: 'Are Chinese electric cars reliable?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Long-term UK data is limited because most Chinese EVs have been on UK roads for under three years. What we do know: BYD Atto 3, BYD Dolphin, BYD Seal, and MG4 all scored ★★★★★ in Euro NCAP safety testing. BYD offers a 6-year/150,000-mile warranty and MG offers 7 years/80,000 miles, both significantly longer than most European brands. BYD\'s Blade Battery (LFP chemistry) is known to degrade less than conventional NMC cells under heavy use. Early UK owner surveys are broadly positive, though aftersales network coverage varies by brand.',
        },
      },
      {
        '@type': 'Question',
        name: 'What Chinese electric cars can I buy in the UK?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'As of 2026, Chinese EVs available in the UK include: BYD (Atto 2, Atto 3, Dolphin, Han, Seal, Seal U, Tang); MG (MG3 hybrid, MG4, MG5, ZS EV, HS, Cyberster, Marvel R); Smart #1 and #3 (Geely × Mercedes-Benz joint venture); Omoda E5 (Chery sub-brand); Leapmotor T03 and C10 (via Stellantis dealers); Xpeng G6; Deepal S07; and Jaecoo 7 (PHEV). MG has the largest used market presence as the longest-established brand.',
        },
      },
      {
        '@type': 'Question',
        name: 'What warranty do BYD cars come with in the UK?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'BYD offers a 6-year/150,000-mile vehicle warranty and a 6-year/150,000-mile high-voltage battery warranty in the UK, among the longest in the market. For comparison, Volkswagen offers 3 years, BMW 3 years, and Tesla 4 years on vehicle warranty. BYD\'s warranty length reflects their confidence in the Blade Battery (LFP chemistry) and aligns with BYD\'s strategy to build trust in a new market.',
        },
      },
      {
        '@type': 'Question',
        name: 'What warranty does MG offer in the UK?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'MG offers a 7-year/80,000-mile vehicle warranty on new cars sold in the UK, the longest standard warranty of any mainstream car brand available here. The battery warranty on EVs (MG4, ZS EV, MG5) matches this at 7 years/80,000 miles. Note: the mileage cap is lower than BYD\'s 150,000 miles, so for high-mileage drivers, BYD\'s warranty may offer better long-term coverage.',
        },
      },
      {
        '@type': 'Question',
        name: 'Which Chinese EVs have 5-star Euro NCAP safety ratings?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'BYD Atto 3 scored ★★★★★ in 2022, BYD Dolphin scored ★★★★★ in 2023, BYD Seal scored ★★★★★ in 2023, MG4 scored ★★★★★ in 2022, and Smart #1 scored ★★★★★ in 2023. The MG ZS EV and MG Marvel R both scored ★★★★. Omoda, Leapmotor, Xpeng, and Deepal models have not yet been Euro NCAP tested as of early 2026.',
        },
      },
      {
        '@type': 'Question',
        name: 'Is the MG4 a good used electric car to buy?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Yes. The MG4 is currently the most affordable used Chinese EV in the UK. 2022/2023 examples with 30,000–50,000 miles start from around £10,000–£13,000. It scored ★★★★★ in Euro NCAP (2022), offers 135kW DC rapid charging, and comes with a 7-year/80,000-mile warranty (transferable to used buyers if the car is within the warranty period). The main limitations are real-world range (around 180 miles from the Standard battery) and the significant used value depreciation, which means early buyers lost money but now makes it excellent value for the next owner.',
        },
      },
      {
        '@type': 'Question',
        name: 'How does BYD compare to MG for used EVs?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'BYD and MG are the two dominant Chinese EV brands in the UK used market. MG wins on price (MG4 from ~£10k used vs BYD Dolphin from ~£14k), dealer network size (130+ vs 60+ dealers), and longest time in market (MG since 2019, BYD since 2023). BYD wins on warranty length (6yr/150k miles vs 7yr/80k miles, with BYD allowing more mileage), battery chemistry (Blade Battery LFP is more heat-stable), and DC charging speed (BYD Seal: 110kW vs MG4: 135kW, roughly comparable). Both brands scored 5-star Euro NCAP across their core EV range.',
        },
      },
      {
        '@type': 'Question',
        name: 'What should I check before buying a used Chinese electric car?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Follow the same checks as any used EV: (1) Request a battery State of Health report, targeting above 85% on a car under 5 years old. (2) Verify whether the manufacturer warranty is still active and transferable to a new owner. (3) Check the free MOT history at gov.uk/check-mot-history (though most Chinese EVs are new enough to have minimal history). (4) Confirm your nearest service dealer for the brand. Some brands like Leapmotor use Stellantis dealer networks while others have limited independent coverage. (5) For BYD specifically, confirm the car has received any outstanding software updates via BYD\'s OTA system.',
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
      { '@type': 'ListItem', position: 3, name: 'Chinese Electric Cars UK', item: 'https://autoscout.fyi/guides/chinese-electric-cars' },
    ],
  };

  return (
    <div className="min-h-screen bg-white">
      <SEOMeta
        title="Chinese Electric Cars UK 2026: BYD, MG, Smart — Complete Buyer's Guide | AutoScout"
        description="BYD 6yr/150k warranty. MG4 from £10k used. All 5-star Euro NCAP. Which Chinese EV to buy, what to check on a used one, and how BYD compares to MG."
        canonical="https://autoscout.fyi/guides/chinese-electric-cars"
        schema={[articleSchema, faqSchema, breadcrumbSchema]}
      />

      <SiteHeader />

      {/* Hero */}
      <div className="w-full h-[420px] bg-gray-900 relative overflow-hidden">
        <img
          src="https://images.unsplash.com/photo-1593941707882-a5bba14938c7?auto=format&fit=crop&q=80&w=2000"
          alt="Electric car charging at a UK rapid charging station"
          width={2000}
          height={420}
          className="w-full h-full object-cover opacity-25"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-gray-900/90 via-gray-900/20 to-transparent" />
        <div className="absolute bottom-0 left-0 right-0 px-6 pb-10 max-w-[860px] mx-auto">
          <p className="text-gray-400 text-xs font-semibold uppercase tracking-widest mb-3">Buying Guide</p>
          <h1 className="text-3xl md:text-5xl font-bold text-white leading-tight">
            Chinese electric cars in the UK.<br className="hidden md:block" /> What buyers need to know.
          </h1>
        </div>
      </div>

      <article className="max-w-[720px] mx-auto px-4 lg:px-6 py-12">
        <button
          onClick={() => navigate('/')}
          className="flex items-center gap-2 text-gray-500 hover:text-gray-900 mb-8 transition-colors text-sm"
        >
          <ArrowLeft size={16} />
          Back to guides
        </button>

        <div className="flex items-center gap-x-3 gap-y-2 text-sm text-gray-400 mb-8 flex-wrap">
          <span className="font-semibold text-gray-700">By the AutoScout team</span>
          <span>·</span>
          <span>Backed by 33M DVSA MOT tests</span>
          <span>·</span>
          <span>Updated February 2026</span>
          <span>·</span>
          <span>10 min read</span>
        </div>

        {/* Intro */}
        <p className="text-xl text-gray-700 leading-relaxed mb-4">
          Chinese EVs are genuinely interesting right now. I've been digging into them properly — not because of hype, but because the numbers kept surprising me. <Link to="/cars/byd-atto-3" className="text-[#1c3c95] hover:underline">BYD</Link> is now the world's largest EV manufacturer. <Link to="/cars/mg-mg4" className="text-[#1c3c95] hover:underline">MG</Link>, owned by SAIC, sells more EVs in the UK than Audi. These aren't niche imports any more.
        </p>
        <p className="text-lg text-gray-600 leading-relaxed mb-4">
          What surprised me most was the warranty and safety story. The BYD Atto 3, Dolphin, Seal, and MG4 all scored five stars in Euro NCAP. BYD covers you for 6 years and 150,000 miles. MG goes 7 years. Both beat every mainstream European brand I could find.
        </p>
        <p className="text-lg text-gray-600 leading-relaxed mb-8">
          But honestly — most of these cars have been on UK roads for under three years. The long-term reliability picture is still forming. What we know so far is encouraging. And "so far" is doing a lot of work in that sentence.
        </p>

        {/* Quick answer */}
        <div className="bg-gray-50 border-l-4 border-[#1c3c95] p-5 mb-10 rounded-r-lg">
          <p className="font-bold text-gray-900 mb-2 text-xs uppercase tracking-wider">Quick answer</p>
          <p className="text-gray-800 leading-relaxed">
            Chinese EVs in the UK are a real value play in 2026. <strong>BYD, MG, Smart, Omoda, GWM, Leapmotor, Jaecoo</strong> all sell here. Crash safety is excellent — the BYD Atto 3, Dolphin, Seal and MG4 all scored <strong>5 stars in Euro NCAP</strong>. Warranties beat European brands: <strong>BYD 6yr/150k miles</strong>, <strong>MG 7yr/80k miles</strong>. Used MG4 from £10k. Long-term reliability data is still thin (most models &lt;3 years on UK roads), so prioritise battery State-of-Health checks before buying.
          </p>
        </div>

        {/* Table of contents */}
        <nav aria-label="In this guide" className="bg-white border border-gray-200 rounded-lg p-5 mb-12">
          <p className="font-bold text-gray-900 mb-3 text-xs uppercase tracking-wider">In this guide</p>
          <ol className="space-y-2 text-[#1c3c95]">
            <li><a href="#chinese-ev-brands-uk" className="hover:underline">1. The Chinese EV brands now selling in the UK</a></li>
            <li><a href="#chinese-ev-comparison" className="hover:underline">2. How they compare against European EVs</a></li>
            <li><a href="#chinese-ev-warranty" className="hover:underline">3. Warranty and after-sales — the real story</a></li>
            <li><a href="#used-chinese-ev-checks" className="hover:underline">4. What to check on a used Chinese EV</a></li>
            <li><a href="#chinese-ev-concerns" className="hover:underline">5. The legitimate concerns (and what doesn't matter)</a></li>
          </ol>
        </nav>

        {/* Stats strip */}
        <div className="grid grid-cols-3 gap-3 mb-14">
          {[
            { stat: '5★', label: 'Euro NCAP\nBYD Atto 3, Dolphin, Seal\nMG4, Smart #1' },
            { stat: '7yr', label: 'MG warranty\nlongest standard\nwarranty in UK' },
            { stat: '150k', label: 'BYD warranty miles\nvs. 3yr VW\n3yr BMW' },
          ].map(({ stat, label }) => (
            <div key={stat} className="bg-gray-900 text-white rounded-xl p-5 text-center">
              <div className="text-2xl font-bold mb-1">{stat}</div>
              <div className="text-xs text-gray-400 leading-snug whitespace-pre-line">{label}</div>
            </div>
          ))}
        </div>

        <div className="w-12 h-px bg-gray-200 mb-12" />

        {/* Brand breakdown */}
        <h2 id="chinese-ev-brands-uk" className="text-2xl font-bold text-gray-900 mb-4">
          The Chinese EV brands now selling in the UK
        </h2>
        <p className="text-gray-600 leading-relaxed mb-8">
          There are five established Chinese EV brands in the UK and several newer arrivals. Here's what I found that actually distinguishes each one.
        </p>

        <div className="space-y-5 mb-12">
          {brandData.map(brand => (
            <div key={brand.brand} className="border border-gray-200 rounded-xl overflow-hidden">
              <div className="bg-gray-50 border-b border-gray-200 px-5 py-4 flex justify-between items-start gap-4">
                <div>
                  <p className="font-bold text-gray-900">{brand.brand}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{brand.fullName} · UK since {brand.ukSince}</p>
                </div>
                {brand.reliable === true && (
                  <span className="text-xs bg-blue-50 text-[#1c3c95] font-semibold px-2 py-1 rounded-full shrink-0">Established</span>
                )}
                {brand.reliable === null && (
                  <span className="text-xs bg-gray-100 text-gray-500 font-semibold px-2 py-1 rounded-full shrink-0">Very new</span>
                )}
              </div>
              <div className="px-5 py-5 grid md:grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs text-gray-400 font-semibold uppercase tracking-wide mb-2">Warranty</p>
                  <p className="text-gray-800 font-medium">{brand.warranty}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-400 font-semibold uppercase tracking-wide mb-2">Euro NCAP</p>
                  <p className="text-gray-700 text-xs leading-relaxed">{brand.ncapModels}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-400 font-semibold uppercase tracking-wide mb-2">Dealer network</p>
                  <p className="text-gray-700 text-xs leading-relaxed">{brand.dealerNetwork}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-400 font-semibold uppercase tracking-wide mb-2">Used from</p>
                  <p className="text-gray-800 font-medium">{brand.usedFrom}</p>
                </div>
                <div className="md:col-span-2">
                  <p className="text-xs text-gray-400 font-semibold uppercase tracking-wide mb-2">Technology</p>
                  <p className="text-gray-600 text-xs leading-relaxed">{brand.tech}</p>
                </div>
                <div className="md:col-span-2 bg-amber-50 rounded-lg px-3 py-2">
                  <p className="text-xs text-amber-800 leading-relaxed"><strong>Watch out:</strong> {brand.risk}</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Model comparison table */}
        <h2 id="chinese-ev-comparison" className="text-2xl font-bold text-gray-900 mb-4">
          Side-by-side: the most common used Chinese EVs
        </h2>
        <p className="text-gray-600 leading-relaxed mb-6">
          These are the models you'll actually find in the UK used market. All prices are approximate for a 2022–2023 example with 20,000–50,000 miles on the clock.
        </p>

        <div className="border border-gray-200 rounded-2xl overflow-hidden mb-3">
          <div className="bg-gray-50 border-b border-gray-200 px-5 py-3">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Used Chinese EV comparison — UK Feb 2026</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Model</th>
                  <th className="text-center px-3 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Battery</th>
                  <th className="text-center px-3 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">WLTP</th>
                  <th className="text-center px-3 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">DC charge</th>
                  <th className="text-center px-3 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">Used price</th>
                  <th className="text-center px-3 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wide">NCAP</th>
                </tr>
              </thead>
              <tbody>
                {modelComparison.map((m, i) => (
                  <tr key={m.model} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50/50'}>
                    <td className="px-4 py-3 font-semibold text-gray-900">{m.model}</td>
                    <td className="px-3 py-3 text-center text-gray-600">{m.battery}</td>
                    <td className="px-3 py-3 text-center text-gray-600">{m.wltp}</td>
                    <td className="px-3 py-3 text-center text-gray-600">{m.dc}</td>
                    <td className="px-3 py-3 text-center text-gray-700 font-medium">{m.used}</td>
                    <td className="px-3 py-3 text-center text-[#1c3c95] font-semibold">{m.ncap}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-gray-100 px-5 py-3">
            <p className="text-xs text-gray-400">Source: AutoTrader UK, Feb 2026 · WLTP is official figure; real-world typically 10–20% lower</p>
          </div>
        </div>

        <p className="text-gray-600 leading-relaxed mb-4 mt-6">
          The MG4 is the obvious starting point on price. If you want the lowest entry into a five-star-rated Chinese EV that still has manufacturer warranty running, it's hard to argue with. The trade-off is range — you're realistically looking at 175–185 miles from the Standard battery in mixed conditions.
        </p>
        <p className="text-gray-600 leading-relaxed mb-12">
          The BYD Seal is the one that kept catching my eye for longer trips: 61kWh, 286-mile WLTP, five stars, from around £19,000 used. The 110kW DC charging isn't class-leading but it's perfectly usable on the motorway network.
        </p>

        {/* Warranty deep-dive */}
        <h2 id="chinese-ev-warranty" className="text-2xl font-bold text-gray-900 mb-4">
          The warranty story: what it actually means for buyers
        </h2>
        <p className="text-gray-600 leading-relaxed mb-4">
          Chinese EV brands are using warranty length as a real competitive lever here. Smart move, honestly. But when you're buying used, what matters is whether any of that remaining coverage actually transfers to you.
        </p>

        <div className="space-y-3 mb-8">
          {[
            {
              brand: 'BYD',
              detail: '6 years / 150,000 miles on vehicle and battery. Warranty is transferable to subsequent owners within the original period. OTA software updates delivered automatically.',
              good: true,
            },
            {
              brand: 'MG',
              detail: '7 years / 80,000 miles on vehicle and battery. Transferable to used buyers. Note the lower mileage cap vs BYD: if the previous owner covered 60,000 miles, you inherit only 20,000 miles of remaining coverage.',
              good: true,
            },
            {
              brand: 'Smart (#1 and #3)',
              detail: '5 years / 100,000 miles. Backed by Mercedes-Benz dealer network, the most reassuring aftersales support of any Chinese-origin EV in the UK.',
              good: true,
            },
            {
              brand: 'Leapmotor',
              detail: '8 years / 100,000 miles on battery (via Stellantis). Vehicle warranty: 5 years / 62,500 miles. Stellantis distribution means this can be honoured at Peugeot and Vauxhall dealers.',
              good: true,
            },
            {
              brand: 'Omoda / Jaecoo / Xpeng / Deepal',
              detail: 'All offer 6-year warranties on paper. The practical risk: aftersales networks are small and still building. Confirm your nearest authorised service point before committing.',
              good: false,
            },
          ].map(({ brand, detail, good }) => (
            <div key={brand} className="flex gap-4 p-4 border border-gray-100 rounded-xl">
              {good
                ? <CheckCircle size={16} className="text-[#1c3c95] shrink-0 mt-0.5" />
                : <AlertTriangle size={16} className="text-gray-400 shrink-0 mt-0.5" />
              }
              <div>
                <p className="font-semibold text-gray-900 text-sm mb-1">{brand}</p>
                <p className="text-sm text-gray-500 leading-relaxed">{detail}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="border-l-4 border-[#1c3c95] pl-5 py-1 mb-12">
          <p className="text-sm text-gray-700 leading-relaxed">
            <strong className="text-gray-900">The used warranty check.</strong> Before buying any used Chinese EV, get the original purchase date from the seller and verify remaining warranty coverage directly with the manufacturer using the VIN. BYD, MG, and Smart all let you look this up online or through their dealer apps.
          </p>
        </div>

        {/* What to check */}
        <h2 id="used-chinese-ev-checks" className="text-2xl font-bold text-gray-900 mb-4">
          What to check when buying a used Chinese EV
        </h2>
        <p className="text-gray-600 leading-relaxed mb-6">
          The standard used EV checklist applies here. But there are a few things specific to Chinese brands that are worth paying attention to.
        </p>

        <div className="space-y-5 mb-12">
          {[
            {
              n: '1',
              icon: <Zap size={16} className="text-[#1c3c95] shrink-0 mt-0.5" />,
              title: 'Battery State of Health report',
              body: 'Ask for a printout or screenshot. BYD and MG both support SoH reporting through their dealer systems. Target above 85% on any car under five years old. BYD\'s Blade Battery (LFP) and MG\'s NMC cells behave differently. LFP degrades more gracefully but can mask the drop until it actually matters.',
            },
            {
              n: '2',
              icon: <Shield size={16} className="text-[#1c3c95] shrink-0 mt-0.5" />,
              title: 'Verify warranty transferability and remaining coverage',
              body: 'Get the original purchase invoice to confirm the start date. Work out remaining mileage: MG\'s 80,000-mile cap gets eaten quickly by a commercial user. Confirm the VIN matches all documents. BYD and MG both allow warranty registration transfers online.',
            },
            {
              n: '3',
              icon: <CheckCircle size={16} className="text-[#1c3c95] shrink-0 mt-0.5" />,
              title: 'Check the MOT history, especially for early models',
              body: 'Free at gov.uk/check-mot-history. Most Chinese EVs are young enough that there isn\'t much history yet, but look at advisory items: they become failures fast on EVs that sit between tests. Brakes, suspension, and tyres are the common ones.',
            },
            {
              n: '4',
              icon: <AlertTriangle size={16} className="text-gray-400 shrink-0 mt-0.5" />,
              title: 'Confirm your nearest authorised service point',
              body: 'For BYD, MG, and Smart this is straightforward: the dealer networks are real. For Omoda, Xpeng, Deepal, and Jaecoo, locate your nearest authorised service point before you buy. If it\'s 80 miles away, that changes the calculus.',
            },
            {
              n: '5',
              icon: <AlertTriangle size={16} className="text-gray-400 shrink-0 mt-0.5" />,
              title: 'Software updates: check the vehicle is current',
              body: 'BYD, Smart, and MG all deliver OTA software updates. Ask when the car last received one. A car that hasn\'t been connected for a year may be missing efficiency improvements, charging optimisations, or ADAS firmware. For BYD specifically: check the current OTA version in the car\'s info menu.',
            },
          ].map(({ n, icon, title, body }) => (
            <div key={n} className="flex gap-4">
              <div className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center shrink-0 font-bold text-sm text-gray-700 mt-0.5">{n}</div>
              <div>
                <div className="flex items-center gap-2 mb-1">
                  {icon}
                  <h3 className="font-bold text-gray-900 text-sm">{title}</h3>
                </div>
                <p className="text-gray-500 text-sm leading-relaxed">{body}</p>
              </div>
            </div>
          ))}
        </div>

        {/* The honest concerns */}
        <h2 id="chinese-ev-concerns" className="text-2xl font-bold text-gray-900 mb-4">
          The honest concerns
        </h2>
        <p className="text-gray-600 leading-relaxed mb-6">
          I think the enthusiasm is warranted. But so is some caution. These are the risks I'd actually weigh before buying.
        </p>

        <div className="space-y-3 mb-8">
          {[
            {
              title: 'Aftersales network maturity',
              body: 'MG has 130+ UK dealers. BYD has ~60. Leapmotor goes through Stellantis, giving access to hundreds of service points. But Xpeng, Deepal, Jaecoo, and Omoda have small, still-building networks. A complex fault requiring specialist parts can mean long waits.',
            },
            {
              title: 'Parts availability for newer models',
              body: 'Chinese brands manufacture most parts domestically. Body panels, sensors, and less common components have seen reported supply delays in some European markets. This is improving as distribution matures, but it\'s worth knowing.',
            },
            {
              title: 'Residual values still settling',
              body: 'Chinese EVs depreciated sharply in 2023–2024, partly an industry-wide EV correction and partly brand unfamiliarity in the UK market. That\'s actually great news if you\'re buying now. But it means financing one may require a larger deposit or produce higher monthly payments from a PCP provider.',
            },
            {
              title: 'Software-first approach, not always UK-optimised',
              body: 'BYD\'s touchscreen-centric UI and MG\'s connected services app have had mixed UK reviews for usability. Some early software versions had functions sitting in non-English. OTA updates have generally addressed this over time, but it\'s a trade-off worth knowing about upfront.',
            },
          ].map(({ title, body }) => (
            <div key={title} className="flex gap-4 p-5 bg-gray-50 rounded-xl">
              <AlertTriangle size={16} className="text-gray-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-gray-900 text-sm mb-1">{title}</p>
                <p className="text-sm text-gray-600 leading-relaxed">{body}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Quick verdict */}
        <div className="bg-gray-900 text-white rounded-2xl p-8 mb-12">
          <h3 className="text-lg font-bold mb-6">The short version</h3>
          <ul className="space-y-4">
            {[
              'MG4 is the best-value entry point into Chinese EVs: from ~£10,000 used, 5-star NCAP, 7-year warranty, and the largest dealer network of any Chinese brand in the UK.',
              'BYD\'s Blade Battery (LFP) is genuinely different: more heat stable and better suited to frequent rapid charging than conventional NMC cells. The 6yr/150k warranty reflects real confidence in the chemistry.',
              'Smart #1 and #3 offer Chinese manufacturing with Mercedes-Benz dealer backing, making them the easiest path to Chinese EV ownership if aftersales peace of mind matters most to you.',
              'Leapmotor via Stellantis is the one to watch: Peugeot/Vauxhall dealer access, 8-year battery warranty, and competitive pricing. Very new, but structurally well-supported.',
              'For Xpeng, Deepal, Jaecoo, and Omoda: interesting technology, long warranties on paper, but limited UK data and small dealer networks. I\'d wait another 2–3 years for the used market to mature, unless you\'re buying new with full warranty coverage.',
            ].map((point, i) => (
              <li key={i} className="flex gap-3 text-sm leading-relaxed">
                <div className="w-1.5 h-1.5 rounded-full bg-gray-500 shrink-0 mt-2" />
                <span className="text-gray-300">{point}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* CTA */}
        <div className="border border-gray-200 rounded-2xl p-6 mb-12 flex flex-col sm:flex-row items-start sm:items-center gap-5">
          <div className="flex-1">
            <h3 className="font-bold text-gray-900 mb-1">Check a specific Chinese EV</h3>
            <p className="text-sm text-gray-500 leading-relaxed">Enter a make, model, year, and mileage. We'll score it against reliability and pricing data and flag anything worth knowing before you buy.</p>
          </div>
          <button
            onClick={() => navigate('/')}
            className="shrink-0 bg-[#1c3c95] text-white font-semibold px-6 py-3 rounded-xl hover:bg-blue-800 transition-colors text-sm whitespace-nowrap"
          >
            Analyse a car
          </button>
        </div>

        {/* Model links */}
        <div className="border border-gray-200 rounded-xl p-6 mb-12">
          <p className="text-sm font-semibold text-gray-900 mb-4">Jump to a specific model</p>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
            {[
              { name: 'MG MG4', slug: 'mg-mg4' },
              { name: 'BYD Dolphin', slug: 'byd-dolphin' },
              { name: 'BYD Atto 3', slug: 'byd-atto-3' },
              { name: 'BYD Seal', slug: 'byd-seal' },
              { name: 'MG ZS EV', slug: 'mg-zs-ev' },
              { name: 'Smart #1', slug: 'smart-1' },
              { name: 'BYD Han', slug: 'byd-han' },
              { name: 'MG Marvel R', slug: 'mg-marvel-r' },
              { name: 'BYD Tang', slug: 'byd-tang' },
            ].map(({ name, slug }) => (
              <Link
                key={slug}
                to={`/cars/${slug}`}
                className="text-left text-sm text-[#1c3c95] hover:underline py-1 px-2 rounded hover:bg-blue-50 transition-colors"
              >
                {name} →
              </Link>
            ))}
          </div>
        </div>

        {/* CTA — push to higher-intent /top-electric */}
        <div className="bg-[#1c3c95] text-white rounded-lg p-6 my-10">
          <h3 className="text-xl font-bold mb-2">See AutoScout's used EV picks</h3>
          <p className="mb-4 text-blue-100 leading-relaxed">
            All used EVs in the UK ranked by depreciation, battery health and reliability — not just Chinese ones. Find the model that fits the budget and the use case.
          </p>
          <Link
            to="/top-electric"
            className="inline-flex items-center gap-2 bg-white text-[#1c3c95] font-semibold px-5 py-2 rounded hover:bg-blue-50 transition"
          >
            Top used electric cars in the UK <ArrowRight size={16} />
          </Link>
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
              <Link to="/guides/reliability-data" className="text-[#1c3c95] hover:underline font-medium">
                How AutoScout's reliability scores work →
              </Link>
            </li>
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
          </ul>
        </div>

        {/* Sources */}
        <div className="border-t border-gray-100 pt-8">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-4">Sources</p>
          <ul className="text-sm text-gray-500 space-y-2 leading-relaxed">
            <li><a href="https://www.euroncap.com/en/results/byd/atto-3/46637/" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">Euro NCAP: BYD Atto 3, Dolphin, Seal, MG4, Smart #1 test results</a></li>
            <li><a href="https://www.byd.com/en-gb/warranty" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">BYD UK: Vehicle and battery warranty terms</a></li>
            <li><a href="https://www.mg.co.uk/warranty" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">MG UK: 7-year warranty terms</a></li>
            <li><a href="https://www.geotab.com/blog/ev-battery-degradation/" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">Geotab: EV battery degradation study (22,000+ vehicles)</a></li>
            <li>AutoTrader UK listing analysis: used Chinese EV pricing, February 2026.</li>
            <li><a href="https://www.gov.uk/check-mot-history" target="_blank" rel="noopener noreferrer" className="text-[#1c3c95] hover:underline">GOV.UK: Free MOT history check</a></li>
          </ul>
        </div>
      </article>
      <SiteFooter />
    </div>
  );
};

export default ChineseElectricCarsGuide;
