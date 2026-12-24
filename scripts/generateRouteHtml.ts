/**
 * Generate per-route HTML files by cloning dist/index.html and patching the
 * head metadata (title, description, canonical, og:*, twitter:*) for each
 * known route.
 *
 * Runs AFTER vite build, so dist/index.html exists. Vercel serves these per-
 * route files before applying the catch-all rewrite — so crawlers, social
 * scrapers, and AI bots see the correct title/canonical/OG immediately,
 * without waiting for client-side React to hydrate.
 *
 * Routes covered:
 *   - /cars/<slug>            (every car in TOP_500_UK_CARS)
 *   - /guides/<slug>          (every guide in GUIDE_CONTENT)
 *   - /faq
 *   - /top-cars, /worst-cars, /best-value-cars, /budget-recommendations,
 *     /top-electric           (category landing pages)
 *
 * The generated files preserve the SPA bundle scripts/styles, so React still
 * hydrates and renders the full interactive page client-side. Only the head
 * tags are different per route.
 */

import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'fs';
import { resolve, dirname, join } from 'path';
import {
  CANONICAL_CARS,
  canonicalizeCarSlug,
  carPathFromName,
  getCarMake,
  slugifyCarName,
} from '../utils/carSeo';
import { GUIDE_CONTENT } from './markdownGuides';
import { faqData } from '../pages/BuyingCarFAQ';
import { BUDGET_HINTS } from '../data/budgetHints';

const BASE_URL = process.env.BASE_URL || 'https://autoscout.fyi';
const DIST = resolve(process.cwd(), 'dist');
const SHELL_PATH = join(DIST, 'index.html');
const REPORTS_DIR = resolve(process.cwd(), 'public/cache/reports');
const DEFAULT_OG_IMAGE = `${BASE_URL}/og-default.jpg`;
const BUILD_DATE = new Date().toISOString().slice(0, 10);

interface CarRecommendation {
  alternatives?: string[];
  bestValueYear?: string | number;
  idealTrim?: string;
  idealMileage?: string;
  maxOwners?: number;
  targetPrice?: number;
  commonIssues?: string[];
  modelReasoning?: string;
  priceAnalysis?: string;
}

interface CacheReport {
  data?: {
    verdict?: {
      makeModel?: string;
      year?: number;
      recommendation?: CarRecommendation;
    };
  };
}

const loadCacheReport = (slug: string): CarRecommendation | null => {
  const path = join(REPORTS_DIR, `${slug}.json`);
  if (!existsSync(path)) return null;
  try {
    const data = JSON.parse(readFileSync(path, 'utf8')) as CacheReport;
    return data?.data?.verdict?.recommendation ?? null;
  } catch {
    return null;
  }
};

const pound = (n: number | undefined): string =>
  typeof n === 'number' ? `£${n.toLocaleString('en-GB')}` : '';

const PUBLISHER = {
  '@type': 'Organization',
  name: 'AutoScout',
  url: BASE_URL,
  logo: { '@type': 'ImageObject', url: `${BASE_URL}/logo.png` },
};

interface Route {
  path: string;
  outFile: string;
  title: string;
  description: string;
  ogType: 'article' | 'website';
  schema: Record<string, unknown>[];
  bodyHtml: string;
}

const escapeHtml = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const truncate = (s: string, max: number): string =>
  s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;

interface FallbackLink {
  href: string;
  label: string;
  hint?: string;
}

interface FallbackSection {
  heading: string;
  paragraphs?: string[];
  items?: string[];
}

// Cached analysis text sometimes starts with a warning emoji; it reads oddly
// in a plain-HTML paragraph, so drop leading emoji/symbols.
const cleanText = (s: string): string => s.replace(/^[\u2600-\u27BF\u{1F300}-\u{1FAFF}\uFE0F\s]+/u, '').trim();

const renderFallbackBody = (
  title: string,
  description: string,
  links: FallbackLink[] = [],
  facts: string[] = [],
  sections: FallbackSection[] = [],
): string => {
  const visibleLinks = links.slice(0, 36);
  const sectionHtml = sections
    .filter((sec) => sec.paragraphs?.length || sec.items?.length)
    .map((sec) => `
        <section style="max-width:760px;margin:0 0 28px">
          <h2 style="font-size:22px;margin:0 0 10px">${escapeHtml(sec.heading)}</h2>
          ${(sec.paragraphs || []).map((p) => `<p style="margin:0 0 12px;color:#374151">${escapeHtml(p)}</p>`).join('')}
          ${sec.items?.length ? `<ul style="margin:0;padding-left:20px;color:#374151">${sec.items.map((item) => `<li style="margin:0 0 6px">${escapeHtml(item)}</li>`).join('')}</ul>` : ''}
        </section>`)
    .join('');
  return `
    <main data-autoscout-static-fallback style="font-family:Inter,Roboto,Arial,sans-serif;max-width:1120px;margin:0 auto;padding:40px 24px;color:#111827;line-height:1.55">
      <nav aria-label="Primary" style="display:flex;flex-wrap:wrap;gap:16px;margin-bottom:32px;font-size:14px">
        <a href="/" style="color:#1c3c95;text-decoration:none;font-weight:700">AutoScout</a>
        <a href="/cars" style="color:#4b5563;text-decoration:none">All cars</a>
        <a href="/budget-recommendations" style="color:#4b5563;text-decoration:none">Budgets</a>
        <a href="/top-cars" style="color:#4b5563;text-decoration:none">Top cars</a>
        <a href="/faq" style="color:#4b5563;text-decoration:none">FAQ</a>
      </nav>
      <section>
        <h1 style="font-size:clamp(32px,5vw,56px);line-height:1.05;margin:0 0 16px;font-weight:800">${escapeHtml(title)}</h1>
        <p style="font-size:18px;max-width:760px;color:#4b5563;margin:0 0 28px">${escapeHtml(description)}</p>
        ${facts.length ? `<ul style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;padding:0;margin:0 0 28px;list-style:none">${facts.map((fact) => `<li style="border:1px solid #e5e7eb;border-radius:8px;padding:12px;background:#f9fafb">${escapeHtml(fact)}</li>`).join('')}</ul>` : ''}
        ${sectionHtml}
        ${visibleLinks.length ? `<div aria-label="Related links" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px">${visibleLinks.map((link) => `<a href="${escapeHtml(link.href)}" style="border:1px solid #e5e7eb;border-radius:8px;padding:12px;color:#1c3c95;text-decoration:none;background:white">${escapeHtml(link.label)}${link.hint ? `<span style="display:block;margin-top:6px;font-size:14px;color:#6b7280">${escapeHtml(link.hint)}</span>` : ''}</a>`).join('')}</div>` : ''}
      </section>
    </main>`;
};

const carIndexLinks = (limit = 24): FallbackLink[] =>
  CANONICAL_CARS.slice(0, limit).map((car) => ({ href: carPathFromName(car), label: car }));

const groupedCarIndexBody = (): string => {
  const groups = new Map<string, string[]>();
  CANONICAL_CARS.forEach((car) => {
    const make = getCarMake(car);
    groups.set(make, [...(groups.get(make) || []), car]);
  });

  const sections = Array.from(groups.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([make, cars]) => `
      <section style="border:1px solid #e5e7eb;border-radius:8px;padding:16px;background:white">
        <h2 style="font-size:18px;margin:0 0 10px">${escapeHtml(make)}</h2>
        <ul style="columns:2;gap:24px;margin:0;padding-left:18px">
          ${cars.sort((a, b) => a.localeCompare(b)).map((car) => `<li style="break-inside:avoid;margin:0 0 6px"><a href="${carPathFromName(car)}" style="color:#1c3c95;text-decoration:none">${escapeHtml(car)}</a></li>`).join('')}
        </ul>
      </section>`).join('');

  return `
    <main data-autoscout-static-fallback style="font-family:Inter,Roboto,Arial,sans-serif;max-width:1120px;margin:0 auto;padding:40px 24px;color:#111827;line-height:1.55">
      <nav aria-label="Primary" style="display:flex;flex-wrap:wrap;gap:16px;margin-bottom:32px;font-size:14px">
        <a href="/" style="color:#1c3c95;text-decoration:none;font-weight:700">AutoScout</a>
        <a href="/budget-recommendations" style="color:#4b5563;text-decoration:none">Budgets</a>
        <a href="/top-cars" style="color:#4b5563;text-decoration:none">Top cars</a>
        <a href="/faq" style="color:#4b5563;text-decoration:none">FAQ</a>
      </nav>
      <h1 style="font-size:clamp(32px,5vw,56px);line-height:1.05;margin:0 0 16px;font-weight:800">All Used Car Buying Guides</h1>
      <p style="font-size:18px;max-width:760px;color:#4b5563;margin:0 0 28px">Every model-level AutoScout guide in one crawlable index. Pick a make, then open the buying guide for target price, best year, reliability signals, running costs, and faults to check.</p>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px">${sections}</div>
    </main>`;
};

const itemListSchema = (name: string, items: FallbackLink[]): Record<string, unknown> => ({
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name,
  numberOfItems: items.length,
  itemListElement: items.map((item, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    name: item.label,
    url: `${BASE_URL}${item.href}`,
  })),
});

const breadcrumbSchema = (name: string, url: string): Record<string, unknown> => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: `${BASE_URL}/` },
    { '@type': 'ListItem', position: 2, name, item: url },
  ],
});

// A car page is a buying guide, not a listing. Vehicle is a schema.org Product
// subtype, which Google expects to carry offers, a review or a rating; the site
// sells nothing and has no ratings, so describe the page and name the car as a Thing.
const carGuideSchema = (carName: string, url: string, description: string): Record<string, unknown> => ({
  '@context': 'https://schema.org',
  '@type': 'WebPage',
  name: `${carName} Used Car Buying Guide`,
  description,
  url,
  about: { '@type': 'Thing', name: carName },
  inLanguage: 'en-GB',
  publisher: PUBLISHER,
});

const articleSchema = (title: string, description: string, url: string): Record<string, unknown> => ({
  '@context': 'https://schema.org',
  '@type': 'Article',
  headline: title,
  description,
  url,
  mainEntityOfPage: url,
  datePublished: BUILD_DATE,
  dateModified: BUILD_DATE,
  author: PUBLISHER,
  publisher: PUBLISHER,
  image: DEFAULT_OG_IMAGE,
});

const faqPageSchema = (url: string): Record<string, unknown> => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  url,
  mainEntity: faqData.map((item) => ({
    '@type': 'Question',
    name: item.question,
    acceptedAnswer: { '@type': 'Answer', text: item.answer },
  })),
});

// Build 4-5 model-specific Q&A pairs from the cached AutoScout analysis. Used
// as input to FAQPage schema on /cars/<slug>. Each pair is structured for
// AI-answer extraction (Perplexity, ChatGPT, Google AI Overviews) — concise,
// factual, with the data point in the first sentence.
const carFaqQuestions = (
  carName: string,
  url: string,
  rec: CarRecommendation,
): Array<{ question: string; answer: string }> => {
  const out: Array<{ question: string; answer: string }> = [];

  if (rec.bestValueYear) {
    const trim = rec.idealTrim ? ` in ${rec.idealTrim} trim` : '';
    const price = rec.targetPrice ? `, with a target price of ${pound(rec.targetPrice)}` : '';
    const mileage = rec.idealMileage ? ` and ${rec.idealMileage}` : '';
    out.push({
      question: `What's the best year to buy a used ${carName}?`,
      answer: `AutoScout's analysis points to the ${rec.bestValueYear} ${carName}${trim}${mileage}${price}. The full year-by-year price and reliability breakdown is at ${url}, drawing on 33M DVSA MOT tests and current UK trade values.`,
    });
  }

  if (rec.targetPrice) {
    const yearTxt = rec.bestValueYear ? ` for the ${rec.bestValueYear} model year` : '';
    const trimTxt = rec.idealTrim ? ` in ${rec.idealTrim} trim` : '';
    const mileageTxt = rec.idealMileage ? ` with ${rec.idealMileage}` : '';
    out.push({
      question: `What's a good price for a used ${carName}?`,
      answer: `Around ${pound(rec.targetPrice)}${yearTxt}${trimTxt}${mileageTxt}. Prices vary by £1,000–£1,500 either side depending on exact mileage, condition, service history and any optional extras. AutoScout's live pricing is calibrated against AutoTrader UK trade medians.`,
    });
  }

  if (rec.commonIssues && rec.commonIssues.length > 0) {
    const top = rec.commonIssues.slice(0, 4);
    out.push({
      question: `What are common faults to check on a used ${carName}?`,
      answer: `The main issues to verify before buying a ${carName}: ${top.join('; ')}. Always check the DVSA MOT history at gov.uk/check-mot-history for any recurring fail items — they confirm whether the previous owner addressed each fault.`,
    });
  }

  if (rec.idealMileage) {
    out.push({
      question: `What's the ideal mileage for a used ${carName}?`,
      answer: `${rec.idealMileage} is the sweet spot AutoScout recommends for the ${carName}, balancing depreciation already absorbed against remaining service life. UK average is ~7,000 miles a year, so cross-check the odometer against the car's age to spot heavy use or unusually low usage that may signal short-trip wear.`,
    });
  }

  if (typeof rec.maxOwners === 'number' && rec.maxOwners > 0) {
    out.push({
      question: `How many previous owners is too many for a used ${carName}?`,
      answer: `For the ${carName}, AutoScout recommends a maximum of ${rec.maxOwners} previous owner${rec.maxOwners === 1 ? '' : 's'}. Each additional owner increases the odds of inconsistent maintenance and undisclosed faults — the V5C section 6 shows the count.`,
    });
  }

  return out;
};

const carFaqSchema = (
  carName: string,
  url: string,
  rec: CarRecommendation,
): Record<string, unknown> | null => {
  const questions = carFaqQuestions(carName, url, rec);
  if (questions.length === 0) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    url,
    mainEntity: questions.map((q) => ({
      '@type': 'Question',
      name: q.question,
      acceptedAnswer: { '@type': 'Answer', text: q.answer },
    })),
  };
};

const parseGuideMeta = (md: string): { title: string; description: string } => {
  const lines = md.split('\n');
  const h1Line = lines.find((l) => l.startsWith('# ')) ?? '';
  const title = h1Line.slice(2).trim();

  let pastLiveLink = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('Live version:')) {
      pastLiveLink = true;
      continue;
    }
    if (pastLiveLink && trimmed && !trimmed.startsWith('#') && !trimmed.startsWith('-')) {
      return { title, description: trimmed };
    }
  }
  return { title, description: title };
};

const buildRoutes = (): Route[] => {
  const routes: Route[] = [];
  const seenOut = new Set<string>();

  // /cars
  routes.push({
    path: '/cars',
    outFile: 'cars.html',
    title: 'All Used Car Buying Guides | AutoScout UK',
    description:
      'Browse every AutoScout used car buying guide by make and model, with UK reliability, price, MOT, and depreciation analysis.',
    ogType: 'website',
    schema: [
      breadcrumbSchema('All Used Car Buying Guides', `${BASE_URL}/cars`),
      itemListSchema(
        'All Used Car Buying Guides',
        CANONICAL_CARS.map((car) => ({ href: carPathFromName(car), label: car })),
      ),
    ],
    bodyHtml: groupedCarIndexBody(),
  });

  // /cars/<slug>
  for (const car of CANONICAL_CARS) {
    const slug = slugifyCarName(car);
    const outFile = `cars/${slug}.html`;
    if (seenOut.has(outFile)) continue;
    seenOut.add(outFile);
    const url = `${BASE_URL}/cars/${slug}`;
    const rec = loadCacheReport(slug);
    // Same wording the React page's SEOMeta uses once the verdict loads, so the
    // server and rendered descriptions match and each car gets its own text.
    const description = truncate(
      rec?.bestValueYear && rec?.idealTrim && rec?.targetPrice
        ? `Complete ${car} buying guide: best year ${rec.bestValueYear}, ideal trim ${rec.idealTrim}, target price ${pound(rec.targetPrice)}, depreciation analysis, and common issues to check.`
        : `${car} used car analysis: best year, target price, common faults, MOT pass rates from 33M DVSA tests. AutoScout UK buying guide.`,
      158,
    );
    const schemas: Record<string, unknown>[] = [
      carGuideSchema(car, url, description),
      breadcrumbSchema(car, url),
    ];
    const facts = [
      rec?.bestValueYear ? `Best value year: ${rec.bestValueYear}` : null,
      rec?.idealTrim ? `Ideal trim: ${rec.idealTrim}` : null,
      rec?.idealMileage ? `Target mileage: ${rec.idealMileage}` : null,
      rec?.targetPrice ? `Target price: ${pound(rec.targetPrice)}` : null,
    ].filter((fact): fact is string => Boolean(fact));
    const relatedLinks = [
      ...(rec?.alternatives || [])
        .map((alt) => {
          const altSlug = canonicalizeCarSlug(slugifyCarName(alt));
          return altSlug ? { href: `/cars/${altSlug}`, label: alt } : null;
        })
        .filter((link): link is FallbackLink => Boolean(link)),
      { href: '/cars', label: 'All car guides' },
      { href: '/top-cars', label: 'Best used cars' },
      { href: '/budget-recommendations', label: 'Cars by budget' },
    ];
    if (rec) {
      const faq = carFaqSchema(car, url, rec);
      if (faq) schemas.push(faq);
    }
    routes.push({
      path: `/cars/${slug}`,
      outFile,
      title: `${car} — Used Car Buying Guide | AutoScout`,
      description,
      ogType: 'article',
      schema: schemas,
      bodyHtml: renderFallbackBody(`${car} Used Car Buying Guide`, description, relatedLinks, facts, [
        { heading: `Is the ${car} a good used buy?`, paragraphs: rec?.modelReasoning ? [cleanText(rec.modelReasoning)] : [] },
        { heading: `What to pay for a used ${car}`, paragraphs: rec?.priceAnalysis ? [cleanText(rec.priceAnalysis)] : [] },
        { heading: `Common faults to check on a used ${car}`, items: (rec?.commonIssues || []).map(cleanText).filter(Boolean) },
      ]),
    });
  }

  // /guides/<slug>
  for (const [slug, md] of Object.entries(GUIDE_CONTENT)) {
    const { title, description } = parseGuideMeta(md);
    const url = `${BASE_URL}/guides/${slug}`;
    const fullTitle = `${title} | AutoScout`;
    const truncatedDesc = truncate(description, 158);
    routes.push({
      path: `/guides/${slug}`,
      outFile: `guides/${slug}.html`,
      title: fullTitle,
      description: truncatedDesc,
      ogType: 'article',
      schema: [articleSchema(title, truncatedDesc, url), breadcrumbSchema(title, url)],
      bodyHtml: renderFallbackBody(fullTitle, truncatedDesc, [
        { href: '/guides/check-paperwork', label: 'Check paperwork' },
        { href: '/guides/daylight-inspection', label: 'Daylight inspection' },
        { href: '/guides/mileage', label: 'Mileage guide' },
        { href: '/guides/reliability-data', label: 'Reliability data' },
        { href: '/guides/service-history', label: 'Service history' },
        { href: '/guides/chinese-electric-cars', label: 'Chinese electric cars' },
      ].filter((link) => link.href !== `/guides/${slug}`)),
    });
  }

  // /faq
  {
    const url = `${BASE_URL}/faq`;
    routes.push({
      path: '/faq',
      outFile: 'faq.html',
      title: 'Used Car Buying FAQ — AutoScout',
      description:
        "Answers to the questions buyers most commonly ask before picking up a used car in the UK. AutoScout's buying-FAQ guide.",
      ogType: 'article',
      schema: [faqPageSchema(url), breadcrumbSchema('Used Car Buying FAQ', url)],
      bodyHtml: renderFallbackBody(
        'Used Car Buying FAQ',
        "Answers to the questions buyers most commonly ask before picking up a used car in the UK.",
        [
          { href: '/cars', label: 'All car guides' },
          { href: '/budget-recommendations', label: 'Cars by budget' },
          { href: '/guides/check-paperwork', label: 'Check paperwork' },
          { href: '/guides/mileage', label: 'Mileage guide' },
        ],
        faqData.slice(0, 4).map((item) => item.question),
      ),
    });
  }

  // Category / list pages
  const categoryPages: Array<{
    path: string;
    outFile: string;
    title: string;
    description: string;
    crumb: string;
    heading?: string;
    intro?: string;
  }> = [
    {
      path: '/top-cars',
      outFile: 'top-cars.html',
      title: 'Top Used Cars in the UK — AutoScout',
      description:
        'The most reliable, best-value used cars on the UK market — picked from 33M DVSA MOT tests and live pricing data.',
      crumb: 'Top Used Cars',
    },
    {
      path: '/worst-cars',
      outFile: 'worst-cars.html',
      title: 'Used Cars to Avoid in the UK — AutoScout',
      description:
        'Used car models with the worst reliability, highest fault rates, or steep depreciation. Backed by 33M DVSA MOT tests.',
      crumb: 'Used Cars to Avoid',
    },
    {
      path: '/best-value-cars',
      outFile: 'best-value-cars.html',
      title: 'Best Value Used Cars in the UK — AutoScout',
      description:
        'Used cars where the depreciation curve, reliability, and running costs land in the value sweet spot. AutoScout analysis.',
      crumb: 'Best Value Used Cars',
    },
    {
      path: '/budget-recommendations',
      outFile: 'budget-recommendations.html',
      title: 'Used Car Recommendations by Budget | AutoScout UK',
      description:
        'Browse AutoScout used car recommendations by budget, from sub-£2,500 runabouts to premium used cars over £75,000.',
      crumb: 'Used Car Recommendations by Budget',
      heading: 'Used Car Recommendations by Budget',
      intro:
        'Pick a price band and AutoScout will filter for used cars with the best balance of reliability, depreciation, running costs, and realistic UK market prices.',
    },
    {
      path: '/top-electric',
      outFile: 'top-electric.html',
      title: 'Top Used Electric Cars in the UK — AutoScout',
      description:
        'Best used EVs in the UK — battery health, depreciation and reliability scored from real-world data. AutoScout buying guide.',
      crumb: 'Top Used Electric Cars',
    },
  ];

  const budgetBands: FallbackLink[] = [
    { href: '/budget/under-2500', label: 'Under £2,500' },
    { href: '/budget/2500-5000', label: '£2,500 - £5,000' },
    { href: '/budget/5000-7500', label: '£5,000 - £7,500' },
    { href: '/budget/7500-10000', label: '£7,500 - £10,000' },
    { href: '/budget/10000-12500', label: '£10,000 - £12,500' },
    { href: '/budget/12500-15000', label: '£12,500 - £15,000' },
    { href: '/budget/15000-20000', label: '£15,000 - £20,000' },
    { href: '/budget/20000-25000', label: '£20,000 - £25,000' },
    { href: '/budget/25000-30000', label: '£25,000 - £30,000' },
    { href: '/budget/30000-40000', label: '£30,000 - £40,000' },
    { href: '/budget/40000-50000', label: '£40,000 - £50,000' },
    { href: '/budget/50000-75000', label: '£50,000 - £75,000' },
    { href: '/budget/over-75000', label: 'Over £75,000' },
  ].map((band) => ({ ...band, hint: BUDGET_HINTS[band.label] }));

  for (const cp of categoryPages) {
    const url = `${BASE_URL}${cp.path}`;
    const isBudget = cp.path === '/budget-recommendations';
    const links = isBudget ? budgetBands : carIndexLinks(24);
    routes.push({
      path: cp.path,
      outFile: cp.outFile,
      title: cp.title,
      description: cp.description,
      ogType: 'website',
      schema: isBudget
        ? [breadcrumbSchema(cp.crumb, url), itemListSchema('Used Car Recommendations by Budget', budgetBands)]
        : [breadcrumbSchema(cp.crumb, url)],
      bodyHtml: renderFallbackBody(
        cp.heading ?? cp.title.replace(/ — AutoScout$/, ''),
        cp.intro ?? cp.description,
        links,
      ),
    });
  }

  // /budget/<range>: the band pages load their car list client-side. Without a
  // per-route file they were served the homepage shell, whose canonical points
  // at "/", so the links from /budget-recommendations led to pages that told
  // Google they were duplicates of the homepage. Give each one its own head
  // tags, matching what BudgetRecommendationsPage sets after hydration.
  for (const band of budgetBands) {
    const url = `${BASE_URL}${band.href}`;
    routes.push({
      path: band.href,
      outFile: `${band.href.slice(1)}.html`,
      title: `Best Used Cars for ${band.label} | AutoScout`,
      description: `Find the best used cars in your budget (${band.label}). Expert recommendations based on reliability, value, and total cost of ownership.`,
      ogType: 'website',
      schema: [breadcrumbSchema(`Cars for ${band.label}`, url)],
      bodyHtml: renderFallbackBody(
        `Best Cars for ${band.label}`,
        band.hint ?? `Used car recommendations for ${band.label}.`,
        [
          { href: '/budget-recommendations', label: 'All budget bands' },
          ...budgetBands.filter((b) => b.href !== band.href).map(({ href, label }) => ({ href, label })),
        ],
      ),
    });
  }

  return routes;
};

const patchShell = (shell: string, route: Route): string => {
  const url = `${BASE_URL}${route.path}`;
  const title = escapeHtml(route.title);
  const description = escapeHtml(route.description);
  const ogImage = DEFAULT_OG_IMAGE;

  const patchedHead = shell
    .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
    .replace(
      /<meta name="description" content="[^"]*"\s*\/?>/,
      `<meta name="description" content="${description}" />`,
    )
    .replace(
      /<link rel="canonical" href="[^"]*"\s*\/?>/,
      `<link rel="canonical" href="${url}" />`,
    )
    .replace(
      /<meta property="og:title" content="[^"]*"\s*\/?>/,
      `<meta property="og:title" content="${title}" />`,
    )
    .replace(
      /<meta property="og:description" content="[^"]*"\s*\/?>/,
      `<meta property="og:description" content="${description}" />`,
    )
    .replace(
      /<meta property="og:url" content="[^"]*"\s*\/?>/,
      `<meta property="og:url" content="${url}" />`,
    )
    .replace(
      /<meta property="og:type" content="[^"]*"\s*\/?>/,
      `<meta property="og:type" content="${route.ogType}" />`,
    )
    .replace(
      /<meta property="og:image" content="[^"]*"\s*\/?>/,
      `<meta property="og:image" content="${ogImage}" />`,
    )
    .replace(
      /<meta name="twitter:title" content="[^"]*"\s*\/?>/,
      `<meta name="twitter:title" content="${title}" />`,
    )
    .replace(
      /<meta name="twitter:description" content="[^"]*"\s*\/?>/,
      `<meta name="twitter:description" content="${description}" />`,
    )
    .replace(
      /<meta name="twitter:image" content="[^"]*"\s*\/?>/,
      `<meta name="twitter:image" content="${ogImage}" />`,
    );

  return patchedHead.replace('<div id="root"></div>', `<div id="root">${route.bodyHtml}</div>`);
};

const renderSchemaBlocks = (schemas: Record<string, unknown>[]): string =>
  schemas
    .map(
      (s) =>
        `  <script type="application/ld+json">${JSON.stringify(s).replace(
          /</g,
          '\\u003c',
        )}</script>`,
    )
    .join('\n');

const injectSchema = (html: string, schemas: Record<string, unknown>[]): string => {
  if (!schemas.length) return html;
  const block = renderSchemaBlocks(schemas);
  return html.replace('</head>', `${block}\n</head>`);
};

const main = (): void => {
  if (!existsSync(SHELL_PATH)) {
    console.error(`ERROR: ${SHELL_PATH} not found. Run vite build first.`);
    process.exit(1);
  }

  const shell = readFileSync(SHELL_PATH, 'utf8');
  const routes = buildRoutes();

  console.log(`Generating ${routes.length} per-route HTML files from ${SHELL_PATH}...`);

  for (const route of routes) {
    const outPath = join(DIST, route.outFile);
    mkdirSync(dirname(outPath), { recursive: true });
    const patched = patchShell(shell, route);
    const withSchema = injectSchema(patched, route.schema);
    writeFileSync(outPath, withSchema);
  }

  console.log(`✅ Wrote ${routes.length} HTML files to ${DIST}/`);
  console.log(`   Sample: ${routes[0].outFile} → ${BASE_URL}${routes[0].path}`);
};

main();
