/**
 * Generate static pages for all top 100 UK cars
 * This script pre-fetches AI analysis for all cars to enable SSG
 * 
 * Usage: 
 *   npm run generate:pages
 *   or
 *   node scripts/generateStaticPages.ts
 */

// Load environment variables FIRST before any other imports
import { config } from 'dotenv';
import { resolve } from 'path';

// Load environment variables from .env file
const envResult = config({ path: resolve(process.cwd(), '.env') });
config({ path: resolve(process.cwd(), '.env.local') });

// Verify API key is loaded
if (!process.env.OPENROUTER_API_KEY && !process.env.VITE_OPENROUTER_API_KEY) {
  console.error('ERROR: OPENROUTER_API_KEY not found in environment variables.');
  console.error('   Please ensure OPENROUTER_API_KEY is set in .env file');
  process.exit(1);
}

console.log('✅ Environment variables loaded');
console.log(`   OpenRouter API key present: ${!!(process.env.OPENROUTER_API_KEY || process.env.VITE_OPENROUTER_API_KEY)}`);

// Now import services after env is loaded
import { TOP_500_UK_CARS, TOP_100_UK_CARS } from '../data/top100UKCars';
import { fetchCarReportCombined } from '../services/geminiService';
import { slugify } from '../utils/slugify';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

const RATE_LIMIT_DELAY_MS = 2500; // 2.5 seconds between requests to respect API limits

/**
 * Sleep utility for rate limiting
 */
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Load most and least recommended cars from monthly recommendations file
 */
const loadRecommendedCars = (): string[] => {
  try {
    const recommendationsFile = join(process.cwd(), 'backend', 'data', 'precomputed', 'monthly-recommendations.json');
    
    if (existsSync(recommendationsFile)) {
      const content = readFileSync(recommendationsFile, 'utf8');
      const data = JSON.parse(content);
      
      const recommendedCars: string[] = [];

      // Prefer baseName (model-only) over name (which now carries a "(Gen)"
      // suffix like "Toyota Yaris (4th Generation)"). Static pages are keyed
      // by the shared model slug.
      const basenameOf = (car: any) =>
        car.baseName || (car.name ? car.name.replace(/\s*\([^)]*\)\s*$/, '').trim() : null);

      // Add top cars
      if (data.topCars && Array.isArray(data.topCars)) {
        data.topCars.forEach((car: any) => {
          const b = basenameOf(car);
          if (b) recommendedCars.push(b);
        });
      }

      // Add worst cars
      if (data.worstCars && Array.isArray(data.worstCars)) {
        data.worstCars.forEach((car: any) => {
          const b = basenameOf(car);
          if (b) recommendedCars.push(b);
        });
      }
      
      if (recommendedCars.length > 0) {
        console.log(`📋 Loaded ${recommendedCars.length} recommended cars from monthly recommendations`);
        return recommendedCars;
      }
    }
  } catch (error: any) {
    console.warn(`⚠️  Could not load monthly recommendations: ${error.message}`);
  }
  
  return [];
};

/**
 * Generate static pages for all cars
 * Fetches AI analysis with rate limiting
 * Includes most and least recommended cars from monthly recommendations
 */
export const generateStaticPages = async () => {
  // Load recommended cars and combine with TOP_500_UK_CARS
  const recommendedCars = loadRecommendedCars();
  
  // Combine all cars, removing duplicates (case-insensitive)
  const allCarsSet = new Set<string>();
  
  // Add recommended cars first (prioritize them)
  recommendedCars.forEach(car => {
    allCarsSet.add(car);
  });
  
  // Add top 500 cars
  TOP_500_UK_CARS.forEach(car => {
    allCarsSet.add(car);
  });
  
  const allCars = Array.from(allCarsSet);
  const recommendedCount = recommendedCars.length;
  const top500Count = TOP_500_UK_CARS.length;
  const totalCount = allCars.length;
  
  console.log(`🚀 Starting static page generation...`);
  console.log(`📊 Total cars to generate: ${totalCount}`);
  console.log(`   - Most/Least Recommended: ${recommendedCount}`);
  console.log(`   - Top 500 UK Cars: ${top500Count}`);
  console.log(`   - Unique cars: ${totalCount}`);
  console.log(`⏱️  Estimated time: ~${Math.ceil((totalCount * RATE_LIMIT_DELAY_MS) / 60000)} minutes\n`);

  const results: Array<{ car: string; success: boolean; error?: string; isRecommended?: boolean }> = [];
  let successCount = 0;
  let failureCount = 0;
  let recommendedSuccessCount = 0;

  for (let i = 0; i < allCars.length; i++) {
    const car = allCars[i];
    const isRecommended = recommendedCars.includes(car);
    const carSlug = slugify(car);
    const progress = `[${i + 1}/${totalCount}]`;
    const label = isRecommended ? '⭐' : '';

    try {
      console.log(`${progress} ${label} Fetching analysis for: ${car}...`);
      
      const startTime = Date.now();
      await fetchCarReportCombined(car);
      const duration = ((Date.now() - startTime) / 1000).toFixed(1);
      
      console.log(`✅ ${progress} ${car} - Completed in ${duration}s`);
      results.push({ car, success: true, isRecommended });
      successCount++;
      if (isRecommended) {
        recommendedSuccessCount++;
      }

      // Rate limiting: wait before next request (except for last item)
      if (i < allCars.length - 1) {
        console.log(`⏳ Waiting ${RATE_LIMIT_DELAY_MS / 1000}s before next request...\n`);
        await sleep(RATE_LIMIT_DELAY_MS);
      }
    } catch (error: any) {
      console.error(`❌ ${progress} ${car} - Failed: ${error.message}`);
      results.push({ car, success: false, error: error.message, isRecommended });
      failureCount++;

      // Still wait on errors to respect rate limits
      if (i < allCars.length - 1) {
        await sleep(RATE_LIMIT_DELAY_MS);
      }
    }
  }

  // Summary
  console.log('\n' + '='.repeat(60));
  console.log('📊 Generation Summary:');
  console.log(`✅ Successful: ${successCount}`);
  console.log(`   ⭐ Recommended cars: ${recommendedSuccessCount}/${recommendedCount}`);
  console.log(`❌ Failed: ${failureCount}`);
  console.log(`📈 Success rate: ${((successCount / totalCount) * 100).toFixed(1)}%`);
  console.log('='.repeat(60));

  if (failureCount > 0) {
    console.log('\n⚠️  Failed cars:');
    results
      .filter(r => !r.success)
      .forEach(r => {
        const label = r.isRecommended ? '⭐' : '';
        console.log(`   ${label} - ${r.car}: ${r.error}`);
      });
  }

  // Check if all recommended cars were generated
  const recommendedFailed = results.filter(r => r.isRecommended && !r.success);
  if (recommendedFailed.length > 0) {
    console.log('\n⚠️  WARNING: Some recommended cars failed to generate:');
    recommendedFailed.forEach(r => console.log(`   ⭐ ${r.car}: ${r.error}`));
  } else if (recommendedCount > 0) {
    console.log('\n✅ All recommended cars (most/least) successfully pre-generated!');
  }

  console.log('\n💾 All successful analyses have been cached in memory.');
  console.log(`📊 Cached ${successCount} car analyses ready for build.`);
  console.log('🔨 You can now run the build to generate static HTML files.');
  console.log('\n💡 Note: The cache is in-memory. During build, pages will be generated');
  console.log('   and the data will be embedded in static HTML files.');

  return results;
};

// Run if called directly
generateStaticPages()
  .then(() => {
    console.log('\n✅ Static page generation complete!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n❌ Generation failed:', error);
    process.exit(1);
  });
