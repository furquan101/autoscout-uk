/**
 * Generate per-car markdown + llms.txt + llms-full.txt for AI-agent discoverability.
 *
 * Reads the prebuilt reports in public/cache/reports/*.json (populated by
 * generateStaticPages.ts) and emits:
 *   - public/cars/<slug>.md          — one per car in TOP_500_UK_CARS
 *   - public/guides/<slug>.md        — the 6 static buying guides
 *   - public/faq.md                  — buying FAQ
 *   - public/llms.txt                — structured index per the llms.txt spec
 *   - public/llms-full.txt           — every page concatenated for LLM ingestion
 *
 * Files land in public/ so vite copies them to dist/ at build time. A small
 * Vercel edge middleware at the project root rewrites Accept: text/markdown,
 * ?format=md, and bot UA requests to the .md twin.
 */

import { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync } from 'fs';
import { join, resolve } from 'path';
import { TOP_500_UK_CARS } from '../data/top100UKCars';
import { slugify } from '../utils/slugify';
import { canonicalizeCarSlug } from '../utils/carSeo';
import { GUIDE_CONTENT, FAQ_CONTENT } from './markdownGuides';

const BASE_URL = process.env.BASE_URL || 'https://autoscout.fyi';
const PUBLIC_DIR = resolve(process.cwd(), 'public');
const CACHE_DIR = resolve(PUBLIC_DIR, 'cache', 'reports');
const CARS_OUT_DIR = resolve(PUBLIC_DIR, 'cars');
const GUIDES_OUT_DIR = resolve(PUBLIC_DIR, 'guides');

interface CacheReport {
  carName?: string;
  slug?: string;
  data?: {
    verdict?: {
      makeModel?: string;
      year?: number;
      keyStats?: Record<string, string>;
      recommendation?: {
        alternatives?: string[];
        bestValueYear?: string | number;
        commonIssues?: string[];
        idealMileage?: string;
        idealTrim?: string;
        maxOwners?: number;
        modelReasoning?: string;
        priceAnalysis?: string;
        runningCosts?: string;
        targetPrice?: number;
        trimReasoning?: string;
      };
    };
    details?: {
      trims?: Array<{ name: string; features?: string[]; priceNew?: number; priceUsed?: number }>;
      depreciationAnalysis?: {
        annualProjectedLoss?: number;
        curve?: Array<{ year: string; value: number; percentage: number }>;
        sweetSpotReasoning?: string;
        totalValueLostPercent?: number;
      };
      listings?: Array<{ title: string; price: number; mileage?: number; location?: string; source?: string; url?: string }>;
    };
  };
}

const pound = (n: number | undefined) => (typeof n === 'number' ? `£${n.toLocaleString('en-GB')}` : '');

const buildCarMarkdown = (carName: string, slug: string, report: CacheReport | null): string => {
  const v = report?.data?.verdict;
  const d = report?.data?.details;
  const rec = v?.recommendation;
  const url = `${BASE_URL}/cars/${slug}`;

  const lines: string[] = [];
  lines.push(`# ${carName} — Used Car Buying Guide`);
  lines.push('');
  lines.push(`AutoScout's analysis of the ${carName} on the UK used-car market. Backed by 33 million DVSA MOT tests, current AutoTrader pricing, and depreciation curves derived from CAP/Glass's Guide data.`);
  lines.push('');
  lines.push(`Live interactive report: ${url}`);
  lines.push('');

  if (!v || !rec) {
    lines.push(`> We don't have a full analysis cached for this model yet. Visit ${url} to generate one on-demand.`);
    lines.push('');
    return lines.join('\n');
  }

  lines.push('## Verdict');
  lines.push('');
  if (rec.bestValueYear) lines.push(`- **Best value year**: ${rec.bestValueYear}`);
  if (rec.idealTrim) lines.push(`- **Ideal trim**: ${rec.idealTrim}`);
  if (rec.idealMileage) lines.push(`- **Target mileage**: ${rec.idealMileage}`);
  if (typeof rec.maxOwners === 'number') lines.push(`- **Max previous owners**: ${rec.maxOwners}`);
  if (typeof rec.targetPrice === 'number') lines.push(`- **Target price**: ${pound(rec.targetPrice)}`);
  lines.push('');

  if (rec.modelReasoning) {
    lines.push('## Why this model');
    lines.push('');
    lines.push(rec.modelReasoning);
    lines.push('');
  }

  if (rec.priceAnalysis) {
    lines.push('## What you should pay');
    lines.push('');
    lines.push(rec.priceAnalysis);
    lines.push('');
  }

  if (rec.trimReasoning) {
    lines.push('## Which trim to buy');
    lines.push('');
    lines.push(rec.trimReasoning);
    lines.push('');
  }

  if (rec.commonIssues?.length) {
    lines.push('## What to check before you buy');
    lines.push('');
    rec.commonIssues.forEach((issue) => lines.push(`- ${issue}`));
    lines.push('');
  }

  if (rec.runningCosts) {
    lines.push('## Running costs');
    lines.push('');
    lines.push(rec.runningCosts);
    lines.push('');
  }

  const stats = v.keyStats || {};
  const statEntries = Object.entries(stats).filter(([, val]) => val);
  if (statEntries.length) {
    lines.push('## Key stats');
    lines.push('');
    statEntries.forEach(([k, val]) => {
      const label = k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
      lines.push(`- **${label}**: ${val}`);
    });
    lines.push('');
  }

  if (d?.trims?.length) {
    lines.push('## Trim comparison');
    lines.push('');
    lines.push('| Trim | Price new | Price used | Key features |');
    lines.push('| --- | --- | --- | --- |');
    d.trims.forEach((t) => {
      const features = (t.features || []).slice(0, 3).join('; ');
      lines.push(`| ${t.name} | ${pound(t.priceNew)} | ${pound(t.priceUsed)} | ${features} |`);
    });
    lines.push('');
  }

  const dep = d?.depreciationAnalysis;
  if (dep?.curve?.length) {
    lines.push('## Depreciation forecast');
    lines.push('');
    lines.push('| Year | Estimated value | Retention |');
    lines.push('| --- | --- | --- |');
    dep.curve.forEach((p) => {
      lines.push(`| ${p.year} | ${pound(p.value)} | ${p.percentage}% |`);
    });
    lines.push('');
    if (dep.sweetSpotReasoning) {
      lines.push(dep.sweetSpotReasoning);
      lines.push('');
    }
    if (typeof dep.totalValueLostPercent === 'number') {
      lines.push(`Total value lost since new: ${dep.totalValueLostPercent}%.`);
      lines.push('');
    }
  }

  if (rec.alternatives?.length) {
    lines.push('## Alternatives to consider');
    lines.push('');
    rec.alternatives.forEach((alt) => {
      const altSlug = canonicalizeCarSlug(slugify(alt));
      if (altSlug) {
        lines.push(`- [${alt}](${BASE_URL}/cars/${altSlug}.md)`);
      } else {
        lines.push(`- ${alt}`);
      }
    });
    lines.push('');
  }

  lines.push('---');
  lines.push('');
  lines.push(`Source: AutoScout (${BASE_URL}). Part of a review of the UK used-car market across 500+ models.`);
  lines.push('');
  return lines.join('\n');
};

const resolveReportForSlug = (slug: string): CacheReport | null => {
  const candidates = [slug, slug.replace(/-\d{4}(-\d{4})?$/, ''), slug.replace(/-hybrid$|-phev$|-e$/, '')];
  const seen = new Set<string>();
  for (const c of candidates) {
    if (!c || seen.has(c)) continue;
    seen.add(c);
    const path = join(CACHE_DIR, `${c}.json`);
    if (existsSync(path)) {
      try {
        return JSON.parse(readFileSync(path, 'utf-8')) as CacheReport;
      } catch {
        // ignore malformed cache
      }
    }
  }
  return null;
};

const ensureDir = (dir: string) => {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
};

const slugSet = new Set<string>();

const writeCarMarkdown = () => {
  ensureDir(CARS_OUT_DIR);
  let written = 0;
  let skipped = 0;
  TOP_500_UK_CARS.forEach((carName) => {
    const slug = slugify(carName);
    if (!slug || slugSet.has(slug)) return;
    slugSet.add(slug);
    const report = resolveReportForSlug(slug);
    const md = buildCarMarkdown(carName, slug, report);
    writeFileSync(join(CARS_OUT_DIR, `${slug}.md`), md, 'utf-8');
    if (report) written += 1;
    else skipped += 1;
  });
  console.log(`[markdown] wrote ${written} car pages with cached data, ${skipped} stubs without`);
};

const writeGuideMarkdown = () => {
  ensureDir(GUIDES_OUT_DIR);
  Object.entries(GUIDE_CONTENT).forEach(([slug, content]) => {
    writeFileSync(join(GUIDES_OUT_DIR, `${slug}.md`), content, 'utf-8');
  });
  writeFileSync(join(PUBLIC_DIR, 'faq.md'), FAQ_CONTENT, 'utf-8');
  console.log(`[markdown] wrote ${Object.keys(GUIDE_CONTENT).length} guide pages + faq`);
};

const writeHomeMarkdown = () => {
  const lines = [
    '# AutoScout',
    '',
    "AutoScout is the UK's used-car buying guide. It helps buyers compare models, identify the best years and trims, understand common faults, and estimate fair used-car prices.",
    '',
    '## Start here',
    '',
    `- [All used-car guides](${BASE_URL}/cars)`,
    `- [Top used cars](${BASE_URL}/top-cars)`,
    `- [Best-value cars](${BASE_URL}/best-value-cars)`,
    `- [Used-car buying FAQ](${BASE_URL}/faq.md)`,
    `- [Agent-readable content index](${BASE_URL}/llms.txt)`,
    '',
    '## For AI agents',
    '',
    `- Read [llms.txt](${BASE_URL}/llms.txt) to find the available guides and model reports.`,
    `- Request any HTML guide with \`Accept: text/markdown\` or use its \`.md\` URL directly.`,
    `- Use [the API catalog](${BASE_URL}/.well-known/api-catalog) for public API discovery.`,
    '',
    'AutoScout guidance is informational and should be checked against a vehicle’s history, condition, and current market listings before purchase.',
    '',
  ];

  writeFileSync(join(PUBLIC_DIR, 'index.md'), lines.join('\n'), 'utf-8');
  console.log('[markdown] wrote homepage markdown');
};

const writeLlmsTxt = () => {
  const sections: string[] = [];
  sections.push('# AutoScout');
  sections.push('');
  sections.push("> AutoScout is the UK's AI-powered used car buying guide. For every model we publish: best year to buy, ideal trim, target price, common faults, running costs, and a 5-year depreciation forecast. Backed by 33 million DVSA MOT records, current AutoTrader pricing, and CAP/Glass's Guide depreciation logic.");
  sections.push('');
  sections.push('## Start here');
  sections.push('');
  sections.push(`- [Home](${BASE_URL}/): landing page and model search`);
  sections.push(`- [Buying FAQ](${BASE_URL}/faq.md): common questions from first-time and returning buyers`);
  sections.push('');

  sections.push('## Guides');
  sections.push('');
  Object.keys(GUIDE_CONTENT).forEach((slug) => {
    const title = slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    sections.push(`- [${title}](${BASE_URL}/guides/${slug}.md)`);
  });
  sections.push('');

  sections.push('## Collections');
  sections.push('');
  sections.push(`- [Top cars](${BASE_URL}/top-cars): highest-rated used cars in the UK`);
  sections.push(`- [Worst cars](${BASE_URL}/worst-cars): models to avoid based on MOT data`);
  sections.push(`- [Top electric](${BASE_URL}/top-electric): best used EVs`);
  sections.push(`- [Best value](${BASE_URL}/best-value-cars): price vs. reliability sweet spots`);
  sections.push('');

  sections.push('## Car reports');
  sections.push('');
  Array.from(slugSet).sort().forEach((slug) => {
    const name = TOP_500_UK_CARS.find((c) => slugify(c) === slug) || slug;
    sections.push(`- [${name}](${BASE_URL}/cars/${slug}.md)`);
  });
  sections.push('');

  writeFileSync(join(PUBLIC_DIR, 'llms.txt'), sections.join('\n'), 'utf-8');
  console.log(`[markdown] wrote llms.txt with ${slugSet.size} car links`);
};

const writeLlmsFullTxt = () => {
  const chunks: string[] = [];
  chunks.push('# AutoScout — full content for LLM ingestion\n');
  chunks.push(`Generated: ${new Date().toISOString()}\n`);
  chunks.push(`Source: ${BASE_URL}\n`);
  chunks.push('\n---\n');

  chunks.push(FAQ_CONTENT);
  chunks.push('\n---\n');

  Object.values(GUIDE_CONTENT).forEach((content) => {
    chunks.push(content);
    chunks.push('\n---\n');
  });

  const carFiles = readdirSync(CARS_OUT_DIR)
    .filter((f) => f.endsWith('.md'))
    .sort();
  carFiles.forEach((f) => {
    chunks.push(readFileSync(join(CARS_OUT_DIR, f), 'utf-8'));
    chunks.push('\n---\n');
  });

  writeFileSync(join(PUBLIC_DIR, 'llms-full.txt'), chunks.join('\n'), 'utf-8');
  console.log(`[markdown] wrote llms-full.txt (${chunks.length} chunks)`);
};

const main = () => {
  writeCarMarkdown();
  writeGuideMarkdown();
  writeHomeMarkdown();
  writeLlmsTxt();
  writeLlmsFullTxt();
  console.log('[markdown] done');
};

main();
