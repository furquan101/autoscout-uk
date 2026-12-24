/**
 * Generate a single test cache file to verify the system works
 * This is faster than generating all 40 cars - use for quick testing
 * 
 * Usage: npx tsx scripts/generateTestCache.ts
 */

// Load environment variables
import { config } from 'dotenv';
config();

import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { fetchCarReportCombined } from '../services/geminiService';
import { slugify } from '../utils/slugify';

const TEST_CAR = 'Toyota Yaris'; // Featured car on homepage

const CACHE_DIR = join(process.cwd(), 'public', 'cache', 'reports');

async function generateTestCache() {
  console.log('Generating test cache for:', TEST_CAR);
  console.log('This will take ~5-10 seconds...\n');

  // Create cache directory
  mkdirSync(CACHE_DIR, { recursive: true });

  try {
    // Fetch the report
    const startTime = Date.now();
    const result = await fetchCarReportCombined(TEST_CAR);
    const duration = ((Date.now() - startTime) / 1000).toFixed(1);

    // Save to JSON
    const slug = slugify(TEST_CAR);
    const fileName = slug + '.json';
    const filePath = join(CACHE_DIR, fileName);

    const cacheData = {
      carName: TEST_CAR,
      slug,
      generatedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      isHomepage: true,
      data: {
        verdict: result.verdict,
        details: result.details
      }
    };

    writeFileSync(filePath, JSON.stringify(cacheData, null, 2), 'utf-8');

    console.log('SUCCESS! Generated in', duration, 'seconds');
    console.log('File:', filePath);
    console.log('\nNow test:');
    console.log('1. Restart your dev server');
    console.log('2. Click on "Toyota Yaris" on homepage');
    console.log('3. Should load instantly (<100ms)\n');
    console.log('To generate all homepage cars: npm run pregenerate');

    process.exit(0);
  } catch (error: any) {
    console.error('FAILED:', error.message);
    console.error('\nTroubleshooting:');
    console.error('1. Check .env has OPENROUTER_API_KEY');
    console.error('2. Check API key is valid');
    console.error('3. Try again in a few minutes (rate limit)');
    process.exit(1);
  }
}

generateTestCache();
