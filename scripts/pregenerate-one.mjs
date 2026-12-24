/**
 * One-off pregeneration for a single model slug.
 * Usage: npx tsx scripts/pregenerate-one.mjs "Ford Explorer EV"
 */
import 'dotenv/config';
import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { fetchCarReportCombined } from '../services/geminiService';
import { slugify } from '../utils/slugify';

process.env.LLM_REASONING_BUDGET = '8000';

const carName = process.argv[2];
if (!carName) {
  console.error('Usage: npx tsx scripts/pregenerate-one.mjs "Car Name"');
  process.exit(1);
}

const slug = slugify(carName);
const CACHE_DIR = join(process.cwd(), 'public', 'cache', 'reports');
const filePath = join(CACHE_DIR, `${slug}.json`);

console.log(`[pregenerate-one] ${carName} → ${slug}.json`);
mkdirSync(CACHE_DIR, { recursive: true });

const start = Date.now();
const result = await fetchCarReportCombined(carName);
const duration = ((Date.now() - start) / 1000).toFixed(1);

const cacheData = {
  carName,
  slug,
  generationContext: null,
  generatedAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  isHomepage: true,
  data: { verdict: result.verdict, details: result.details },
};
writeFileSync(filePath, JSON.stringify(cacheData, null, 2), 'utf-8');
console.log(`[pregenerate-one] wrote ${filePath} in ${duration}s`);
