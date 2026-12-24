#!/usr/bin/env node

/**
 * Pre-generation script for monthly car recommendations
 * Runs the full pipeline: scraping → ranking → Gemini validation → save to JSON
 * Also pre-generates individual car report pages for all top and worst cars
 * 
 * This script is designed to run monthly via cron job
 * Usage: node backend/scripts/pregenerateReports.js
 */

import { getTopCars, getWorstCars } from '../services/carRankingService.js';
import { writeFileSync, readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { setCache, hasCache } from '../utils/cache.js';
import { createOpenRouterCompatibleClient, getOpenRouterModel } from '../utils/openRouterCompat.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Path to precomputed data file (backend copy — source of truth)
const PRECOMPUTED_FILE = join(__dirname, '..', 'data', 'precomputed', 'monthly-recommendations.json');
// Frontend copy — read by Vite at build time (backend/ is excluded from Vercel build)
const FRONTEND_DATA_FILE = join(__dirname, '..', '..', 'data', 'monthly-recommendations.json');

// Initialize OpenRouter LLM client
const getApiKey = () => {
  return process.env.OPENROUTER_API_KEY
    || process.env.VITE_OPENROUTER_API_KEY;
};

const getAI = () => {
  const apiKey = getApiKey();
  if (!apiKey) {
    return null;
  }
  return createOpenRouterCompatibleClient(apiKey);
};

const ai = getAI();
const model = getOpenRouterModel();

// Parallelism settings
// CONCURRENCY: number of simultaneous Gemini calls per batch.
// Gemini 2.5-Flash paid tier supports 1000 RPM; 6 concurrent calls peaks at
// ~36 RPM even if each call takes only 1 second — well within safe limits.
const CONCURRENCY = 6;

// Brief pause between batches to smooth out traffic and allow server GC.
const INTER_BATCH_DELAY_MS = 1000;

// Retry settings for rate-limit (429) errors
const MAX_RETRIES = 3;
const RETRY_BASE_DELAY_MS = 5000; // 5s, 10s, 20s with exponential backoff

/**
 * Sleep utility
 */
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Split an array into chunks of a given size
 */
const chunk = (arr, size) => {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
};

/**
 * Generate individual car report using Gemini API
 * Similar to fetchCarReportCombined in frontend, but for backend use
 */
const generateCarReport = async (carName) => {
  if (!ai) {
    throw new Error('OPENROUTER_API_KEY not configured');
  }

  const normalizedKey = carName.toLowerCase().trim();
  const cacheKey = `car_report_${normalizedKey}`;

  // Check if already cached
  if (hasCache(cacheKey)) {
    console.log(`  ⏭️  Already cached: ${carName}`);
    return true;
  }

  try {
    console.log(`  🔄 Generating report for: ${carName}...`);
    
    const response = await ai.models.generateContent({
      model: model,
      contents: `Car: "${carName}". UK market. JSON: Price, year, trim, mileage, owners, reasoning, costs, 3 alternatives, issues. 5yr depreciation ("2024","2023"...), % lost, annual loss. 3 trims (prices/features). 3 listings. 

IMPORTANT: 
- idealMileage: Provide a NARROW range (e.g., "40,000 - 50,000 miles" or "15,000 - 25,000 miles"), NOT broad ranges like "30,000 - 60,000 miles". Keep the range span to 10,000-15,000 miles maximum.
- modelReasoning: For high-mileage capable cars (Toyota, Lexus, Honda, Mazda, Subaru, and other reliable brands), include detailed explanations about their exceptional longevity, ability to handle high mileage (100,000+ miles), proven track record for reliability, and why they're excellent choices for buyers seeking long-term value. Mention specific examples of these cars reaching 150,000+ miles with proper maintenance. For other brands, focus on their specific strengths and typical mileage expectations.

JSON only.`,
      config: {
        responseMimeType: 'application/json',
        temperature: 0.3,
        topP: 0.7,
        topK: 15,
        maxOutputTokens: 8000
      }
    });

    if (!response || !response.text) {
      throw new Error('No response from Gemini API');
    }

    const fullData = JSON.parse(response.text.trim());

    // Split into verdict and details (same structure as frontend)
    const verdict = {
      makeModel: fullData.makeModel,
      year: fullData.year,
      keyStats: fullData.keyStats,
      recommendation: fullData.recommendation
    };

    const details = {
      trims: fullData.trims || [],
      depreciationAnalysis: fullData.depreciationAnalysis,
      listings: fullData.listings || []
    };

    // Store in cache
    const reportData = { verdict, details };
    setCache(cacheKey, reportData);
    
    console.log(`  ✅ Cached as: ${cacheKey}`);
    return true;
  } catch (error) {
    console.error(`  ❌ Failed to generate report for ${carName}:`, error.message);
    return false;
  }
};

/**
 * Wrapper around generateCarReport that retries on 429 rate-limit responses
 * using exponential backoff.
 */
const generateCarReportWithRetry = async (carName, attempt = 0) => {
  try {
    return await generateCarReport(carName);
  } catch (error) {
    const isRateLimit = error.message?.includes('429') ||
                        error.message?.toLowerCase().includes('rate limit') ||
                        error.message?.toLowerCase().includes('quota');
    if (isRateLimit && attempt < MAX_RETRIES) {
      const backoff = RETRY_BASE_DELAY_MS * Math.pow(2, attempt);
      console.warn(`  ⏳ Rate-limited generating "${carName}" — retrying in ${backoff / 1000}s (attempt ${attempt + 1}/${MAX_RETRIES})`);
      await sleep(backoff);
      return generateCarReportWithRetry(carName, attempt + 1);
    }
    throw error;
  }
};

/**
 * Read TOP_500_UK_CARS from TypeScript file
 */
const getTop500UKCars = () => {
  try {
    const dataPath = join(__dirname, '..', '..', 'data', 'top100UKCars.ts');
    const fileContent = readFileSync(dataPath, 'utf-8');
    
    // Extract the array from the TypeScript file (try TOP_500_UK_CARS first)
    let arrayMatch = fileContent.match(/export const TOP_500_UK_CARS = \[([\s\S]*?)\];/);
    
    if (!arrayMatch) {
      // Fallback to TOP_100_UK_CARS for backward compatibility
      arrayMatch = fileContent.match(/export const TOP_100_UK_CARS = \[([\s\S]*?)\];/);
      if (!arrayMatch) {
        throw new Error('Could not parse car list from TypeScript file');
      }
    }
    
    const arrayContent = arrayMatch[1];
    // Extract quoted strings
    const carMatches = arrayContent.match(/"([^"]+)"/g);
    
    if (!carMatches) {
      throw new Error('Could not extract car names from file');
    }
    
    const cars = carMatches.map(match => match.replace(/"/g, ''));
    return cars;
  } catch (error) {
    console.error('Error reading TOP_500_UK_CARS:', error.message);
    return [];
  }
};

// Backward compatibility alias
const getTop100UKCars = () => getTop500UKCars();

/**
 * Pre-generate car reports for a list of cars using parallel batches.
 *
 * Strategy: chunk the car list into batches of CONCURRENCY, run each batch
 * with Promise.allSettled (all calls in the batch fire simultaneously), then
 * wait INTER_BATCH_DELAY_MS before the next batch.
 *
 * Time comparison for 300 cars:
 *   Old (sequential, 2.5s delay): 300 × ~12.5s  ≈  62 minutes
 *   New (6 parallel, 1s between):  50 × ~10s     ≈   9 minutes
 *
 * Cars that are already in the in-memory cache are skipped instantly (no API
 * call), so subsequent weekly runs complete in seconds for cached cars.
 *
 * @param {Array}  cars     - Array of car objects (.name) or plain strings
 * @param {string} listType - Label used in log messages
 */
const pregenerateCarReports = async (cars, listType) => {
  if (!cars || cars.length === 0) {
    console.log(`\n⚠️  No ${listType} cars to pre-generate`);
    return { success: 0, failed: 0 };
  }

  // Normalise to plain strings
  const carNames = cars.map(car => typeof car === 'string' ? car : car.name).filter(Boolean);

  if (carNames.length === 0) {
    console.log(`\n⚠️  No valid car names found in ${listType} list`);
    return { success: 0, failed: 0 };
  }

  const batches = chunk(carNames, CONCURRENCY);
  // Estimate: each batch ≈ 10s (typical Gemini latency) + 1s inter-batch delay
  const estimatedMinutes = Math.ceil((batches.length * (10 + INTER_BATCH_DELAY_MS / 1000)) / 60);

  console.log(`\n📄 Pre-generating ${listType} car reports (parallel, concurrency=${CONCURRENCY})...`);
  console.log(`   Total cars    : ${carNames.length}`);
  console.log(`   Batches       : ${batches.length}`);
  console.log(`   Estimated time: ~${estimatedMinutes} min (vs ~${Math.ceil(carNames.length * 12.5 / 60)} min sequential)\n`);

  let successCount = 0;
  let failedCount = 0;
  let skippedCount = 0; // already cached
  const batchStartTime = Date.now();

  for (let batchIdx = 0; batchIdx < batches.length; batchIdx++) {
    const batch = batches[batchIdx];
    const batchNum = batchIdx + 1;
    const carsProcessed = batchIdx * CONCURRENCY;

    // Fire all cars in this batch simultaneously
    const results = await Promise.allSettled(
      batch.map(carName => generateCarReportWithRetry(carName))
    );

    // Tally results
    results.forEach((result, idx) => {
      if (result.status === 'fulfilled') {
        if (result.value === true) {
          // generateCarReport returns true for both new + cached; distinguish by log output
          successCount++;
        } else {
          failedCount++;
        }
      } else {
        console.error(`  ❌ ${batch[idx]}: ${result.reason?.message || 'unknown error'}`);
        failedCount++;
      }
    });

    // Progress line every batch
    const totalDone = carsProcessed + batch.length;
    const pct = ((totalDone / carNames.length) * 100).toFixed(1);
    const elapsed = ((Date.now() - batchStartTime) / 1000).toFixed(0);
    const remaining = batches.length - batchNum;
    const avgSecPerBatch = (Date.now() - batchStartTime) / 1000 / batchNum;
    const etaSec = Math.round(remaining * avgSecPerBatch);
    console.log(`   📊 Batch ${batchNum}/${batches.length} — ${totalDone}/${carNames.length} (${pct}%) | ✅${successCount} ❌${failedCount} | elapsed ${elapsed}s | ETA ~${etaSec}s`);

    // Brief pause between batches (skip after last batch)
    if (batchIdx < batches.length - 1) {
      await sleep(INTER_BATCH_DELAY_MS);
    }
  }

  const totalDuration = ((Date.now() - batchStartTime) / 1000 / 60).toFixed(1);
  console.log(`\n✅ ${listType}: ${successCount} ok, ${failedCount} failed — took ${totalDuration} min`);
  return { success: successCount, failed: failedCount };
};

/**
 * Get current week number
 */
const getWeekNumber = () => {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 1);
  const days = Math.floor((now - start) / (24 * 60 * 60 * 1000));
  return Math.ceil((days + start.getDay() + 1) / 7);
};

/**
 * Validate the generated data with basic checks
 * (Gemini validation happens inside getTopCars/getWorstCars)
 */
const validateData = (topCars, worstCars) => {
  const issues = [];
  
  // Check if data exists
  if (!topCars || !topCars.cars || topCars.cars.length === 0) {
    issues.push('No top cars generated');
  }
  
  if (!worstCars || !worstCars.cars || worstCars.cars.length === 0) {
    issues.push('No worst cars generated');
  }
  
  // Check for duplicates between top and worst
  if (topCars?.cars && worstCars?.cars) {
    const topNames = new Set(topCars.cars.map(c => c.name.toLowerCase()));
    const worstNames = worstCars.cars.map(c => c.name.toLowerCase());
    const duplicates = worstNames.filter(name => topNames.has(name));
    
    if (duplicates.length > 0) {
      issues.push(`Duplicate cars found in both lists: ${duplicates.join(', ')}`);
    }
  }
  
  // Check for duplicates within top cars
  if (topCars?.cars) {
    const topNames = topCars.cars.map(c => c.name.toLowerCase());
    const topDuplicates = topNames.filter((name, index) => topNames.indexOf(name) !== index);
    if (topDuplicates.length > 0) {
      issues.push(`Duplicate cars in top list: ${topDuplicates.join(', ')}`);
    }
  }
  
  // Check for duplicates within worst cars
  if (worstCars?.cars) {
    const worstNames = worstCars.cars.map(c => c.name.toLowerCase());
    const worstDuplicates = worstNames.filter((name, index) => worstNames.indexOf(name) !== index);
    if (worstDuplicates.length > 0) {
      issues.push(`Duplicate cars in worst list: ${worstDuplicates.join(', ')}`);
    }
  }
  
  // Check for required fields in each car
  const validateCarFields = (car, listType) => {
    const requiredFields = ['name', 'score'];
    const missingFields = requiredFields.filter(field => !car[field] && car[field] !== 0);
    if (missingFields.length > 0) {
      issues.push(`${listType} car "${car.name || 'unnamed'}" missing fields: ${missingFields.join(', ')}`);
    }
  };
  
  topCars?.cars?.forEach(car => validateCarFields(car, 'Top'));
  worstCars?.cars?.forEach(car => validateCarFields(car, 'Worst'));
  
  return {
    isValid: issues.length === 0,
    issues
  };
};

/**
 * Load previous week's data as fallback
 */
const loadPreviousData = () => {
  try {
    if (existsSync(PRECOMPUTED_FILE)) {
      const content = readFileSync(PRECOMPUTED_FILE, 'utf8');
      const data = JSON.parse(content);
      console.log('📁 Loaded previous week\'s data as fallback');
      return data;
    }
  } catch (error) {
    console.warn('⚠️ Could not load previous data:', error.message);
  }
  return null;
};

/**
 * Save generated data to JSON file
 */
const saveData = (data) => {
  try {
    const json = JSON.stringify(data, null, 2);
    writeFileSync(PRECOMPUTED_FILE, json, 'utf8');
    console.log(`✅ Saved monthly recommendations to: ${PRECOMPUTED_FILE}`);
    // Mirror to frontend data directory so Vite can bundle it (backend/ is .vercelignored)
    writeFileSync(FRONTEND_DATA_FILE, json, 'utf8');
    console.log(`✅ Mirrored to frontend data: ${FRONTEND_DATA_FILE}`);
    return true;
  } catch (error) {
    console.error('❌ Failed to save data:', error);
    return false;
  }
};

/**
 * Main generation function
 */
const generateWeeklyRecommendations = async () => {
  console.log('🚀 Starting weekly car recommendations generation...');
  console.log(`📅 Week ${getWeekNumber()} of ${new Date().getFullYear()}`);
  console.log(`⏰ Started at: ${new Date().toISOString()}`);
  
  const startTime = Date.now();
  let topCars = null;
  let worstCars = null;
  let fallbackUsed = false;
  let validationPassed = false;
  let validationNotes = '';
  
  try {
    // Step 1: Generate top cars (includes scraping + VSS calculation + Gemini validation)
    console.log('\n📊 Step 1/2: Generating top 10 cars...');
    topCars = await getTopCars();
    console.log(`✅ Generated ${topCars?.cars?.length || 0} top cars`);
    
    // Step 2: Generate worst cars (includes scraping + VSS calculation + Gemini validation)
    console.log('\n📊 Step 2/2: Generating worst 10 cars...');
    worstCars = await getWorstCars();
    console.log(`✅ Generated ${worstCars?.cars?.length || 0} worst cars`);
    
    // Step 3: Validate combined data
    console.log('\n🔍 Step 3/3: Validating combined dataset...');
    const validation = validateData(topCars, worstCars);
    
    if (!validation.isValid) {
      console.warn('⚠️ Validation issues found:');
      validation.issues.forEach(issue => console.warn(`  - ${issue}`));
      
      // Try to use previous week's data as fallback
      const previousData = loadPreviousData();
      if (previousData && previousData.topCars && previousData.worstCars) {
        console.log('📦 Using previous week\'s data as fallback');
        topCars = { cars: previousData.topCars };
        worstCars = { cars: previousData.worstCars };
        fallbackUsed = true;
        validationNotes = `Validation failed: ${validation.issues.join('; ')}. Using previous week's data.`;
      } else {
        // No fallback available, use generated data anyway with warning
        console.warn('⚠️ No fallback data available, using generated data with validation warnings');
        validationNotes = `Validation warnings: ${validation.issues.join('; ')}`;
        validationPassed = false;
      }
    } else {
      console.log('✅ All validation checks passed');
      validationPassed = true;
      validationNotes = 'All cars validated successfully';
    }
    
    // Step 4: Prepare final data structure
    const weeklyData = {
      generatedAt: new Date().toISOString(),
      weekNumber: getWeekNumber(),
      year: new Date().getFullYear(),
      topCars: topCars?.cars || [],
      worstCars: worstCars?.cars || [],
      geminiValidated: (topCars?.geminiValidated && worstCars?.geminiValidated) || false,
      fallbackUsed,
      validationPassed,
      validationNotes,
      metadata: {
        generationDurationMs: Date.now() - startTime,
        topCarsMetadata: {
          totalSources: topCars?.totalSources || 0,
          validatedSources: topCars?.validatedSources || 0,
          uniqueCars: topCars?.uniqueCars || 0
        },
        worstCarsMetadata: {
          totalSources: worstCars?.totalSources || 0,
          validatedSources: worstCars?.validatedSources || 0,
          uniqueCars: worstCars?.uniqueCars || 0
        }
      }
    };
    
    // Step 5: Save to file
    console.log('\n💾 Saving data to file...');
    const saved = saveData(weeklyData);
    
    if (!saved) {
      throw new Error('Failed to save data to file');
    }
    
    // Step 6: Pre-generate individual car report pages
    console.log('\n' + '='.repeat(60));
    console.log('PRE-GENERATING INDIVIDUAL CAR REPORT PAGES');
    console.log('='.repeat(60));
    
    const reportStartTime = Date.now();
    
    // Check if API key is available
    if (!getApiKey()) {
      console.warn('\n⚠️  OPENROUTER_API_KEY not found - skipping individual report generation');
      console.warn('   Set OPENROUTER_API_KEY to pre-generate car pages');
    } else {
      // Generate reports for top cars (monthly recommendations)
      const topResults = await pregenerateCarReports(weeklyData.topCars, 'Top (Weekly)');

      // Generate reports for worst cars (monthly recommendations)
      const worstResults = await pregenerateCarReports(weeklyData.worstCars, 'Worst (Weekly)');

      // Always pre-generate reports for the hardcoded fallback worst-car cards shown on the
      // homepage. These cars are NOT in the VSS-ranked worst list so they would otherwise
      // never be warmed up — causing a slow Gemini call on every click.
      console.log('\n' + '='.repeat(60));
      console.log('PRE-GENERATING PINNED WORST CARS');
      console.log('='.repeat(60));
      const PINNED_WORST_CARS = [
        'Citroen C4 PureTech',
        'Ford Focus Mk4 EcoBoost',
        'Peugeot 2008 Mk1',
        'Renault Clio Mk4',
        'Vauxhall Corsa',
        'BMW i3',
        'Jaguar I-Pace',
      ];
      const pinnedResults = await pregenerateCarReports(PINNED_WORST_CARS, 'Pinned Worst Cars');

      // Pre-generate the top 300 UK cars from the master list.
      // The first 300 entries cover all mainstream UK sellers (positions 0-299).
      // Cars already cached from the weekly top/worst pass above are skipped instantly.
      console.log('\n' + '='.repeat(60));
      console.log('PRE-GENERATING TOP 300 UK CARS');
      console.log('='.repeat(60));

      const top300Cars = getTop500UKCars().slice(0, 300);
      const top300Results = await pregenerateCarReports(top300Cars, 'Top 300 UK Cars');

      const reportDuration = Date.now() - reportStartTime;
      const totalReports = topResults.success + worstResults.success + pinnedResults.success + top300Results.success;
      const totalFailed = topResults.failed + worstResults.failed + pinnedResults.failed + top300Results.failed;

      console.log('\n' + '='.repeat(60));
      console.log('📊 REPORT GENERATION SUMMARY:');
      console.log(`✅ Successful: ${totalReports}`);
      console.log(`   - Top (Weekly):       ${topResults.success}`);
      console.log(`   - Worst (Weekly):     ${worstResults.success}`);
      console.log(`   - Pinned Worst Cars:  ${pinnedResults.success}`);
      console.log(`   - Top 300 UK Cars:    ${top300Results.success}`);
      console.log(`❌ Failed: ${totalFailed}`);
      console.log(`⏱️  Duration: ${(reportDuration / 1000 / 60).toFixed(1)} minutes`);
      console.log('='.repeat(60));

      // Update metadata with report generation info
      weeklyData.metadata.reportGeneration = {
        totalGenerated: totalReports,
        totalFailed: totalFailed,
        durationMs: reportDuration,
        topCarsReports: topResults.success,
        worstCarsReports: worstResults.success,
        pinnedWorstCarsReports: pinnedResults.success,
        top300UKCarsReports: top300Results.success
      };
    }
    
    // Summary
    const duration = Date.now() - startTime;
    console.log('\n✅ Monthly recommendations generation completed!');
    console.log(`⏱️  Duration: ${(duration / 1000).toFixed(1)}s`);
    console.log(`📊 Top cars: ${weeklyData.topCars.length}`);
    console.log(`📊 Worst cars: ${weeklyData.worstCars.length}`);
    console.log(`🤖 Gemini validated: ${weeklyData.geminiValidated ? 'Yes' : 'No'}`);
    console.log(`📦 Fallback used: ${fallbackUsed ? 'Yes' : 'No'}`);
    console.log(`✓  Validation passed: ${validationPassed ? 'Yes' : 'No'}`);
    
    if (getApiKey() && weeklyData.metadata.reportGeneration) {
      console.log(`📄 Individual reports generated: ${weeklyData.metadata.reportGeneration.totalGenerated}`);
    }
    
    process.exit(0);
    
  } catch (error) {
    console.error('\n❌ Error during generation:', error);
    console.error(error.stack);
    
    // Try to use previous week's data as emergency fallback
    console.log('\n🚨 Attempting emergency fallback...');
    const previousData = loadPreviousData();
    
    if (previousData) {
      console.log('📦 Emergency fallback: Using previous week\'s data');
      const emergencyData = {
        ...previousData,
        generatedAt: new Date().toISOString(),
        fallbackUsed: true,
        validationPassed: false,
        validationNotes: `Generation failed: ${error.message}. Using previous week's data as emergency fallback.`,
        metadata: {
          ...previousData.metadata,
          generationDurationMs: Date.now() - startTime,
          emergencyFallback: true,
          errorMessage: error.message
        }
      };
      
      const saved = saveData(emergencyData);
      if (saved) {
        console.log('✅ Emergency fallback saved successfully');
        process.exit(1); // Exit with error code but data is saved
      }
    }
    
    console.error('❌ No fallback data available. Generation failed completely.');
    process.exit(1);
  }
};

// Run the generation
generateWeeklyRecommendations();
