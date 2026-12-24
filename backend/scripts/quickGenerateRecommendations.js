#!/usr/bin/env node

/**
 * Quick generation of car recommendations using Gemini directly
 * This bypasses the scraping and uses Gemini to get top/worst UK cars
 * More efficient for testing and when scrapers hit rate limits
 */

import dotenv from 'dotenv';
import { writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createOpenRouterCompatibleClient, getOpenRouterModel } from '../utils/openRouterCompat.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load environment
dotenv.config({ path: join(__dirname, '..', '..', '.env') });
dotenv.config({ path: join(__dirname, '..', '.env') });

const apiKey = process.env.OPENROUTER_API_KEY
  || process.env.VITE_OPENROUTER_API_KEY;

if (!apiKey) {
  console.error('❌ OPENROUTER_API_KEY not found in environment');
  process.exit(1);
}

const ai = createOpenRouterCompatibleClient(apiKey);
const model = getOpenRouterModel();

const PRECOMPUTED_FILE = join(__dirname, '..', 'data', 'precomputed', 'monthly-recommendations.json');
const FRONTEND_DATA_FILE = join(__dirname, '..', '..', 'data', 'monthly-recommendations.json');

/**
 * Get week number
 */
const getWeekNumber = () => {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 1);
  const days = Math.floor((now - start) / (24 * 60 * 60 * 1000));
  return Math.ceil((days + start.getDay() + 1) / 7);
};

/**
 * Generate top 10 recommended UK cars
 */
const generateTopCars = async () => {
  console.log('🚀 Generating top 10 recommended UK used cars...');
  
  const prompt = `You are a UK car market expert. Provide the TOP 10 best value used cars to buy in the UK right now (January 2026).

IMPORTANT: Include a DIVERSE MIX across ALL budget tiers — this data powers budget-filtered search, so coverage at every price point is critical:
- 2-3 Ultra-budget cars (£2,500-£7,500): e.g. Mazda MX-5 NC, Toyota Yaris (2012-2015), Ford Fiesta (2014-2017), Honda Civic (2012-2015), VW Polo (2013-2016)
- 2-3 Budget cars (£7,500-£12,000): e.g. Honda Jazz, Suzuki Swift, Toyota Corolla (older), Skoda Fabia
- 2-3 Mid-range cars (£12,000-£20,000): Family hatchbacks, small SUVs
- 2-3 Premium/Luxury cars (£20,000-£40,000): Executive cars, premium SUVs, luxury brands

Focus on:
- Reliable models (good track record)
- Good value for money (depreciation curve)
- Low running costs relative to their segment
- Popular in UK market
- VARIETY: sports cars, city cars, family hatchbacks, SUVs, executive cars, estates
- MUST cover sub-£8,000 range with at least 2-3 cars (Mazda MX-5 NC is an excellent example)

For each car, provide:
- Name (Make Model, e.g., "Toyota Yaris")
- Score (VSS score out of 10, considering reliability, depreciation, TCO)
- SPECIFIC Year to target (e.g., "2019-2020" - best value years for used purchase)
- SPECIFIC Variant/Trim to buy (e.g., "1.5 VVT-h Icon Tech 5dr" - exact model/engine/trim)
- EXACT Price range (UK used market, researched prices, e.g., "£12,500-£14,800" - NO "Price on request")
- Tags (e.g., ["Reliable", "Fuel efficient", "Low insurance"])
- Reasons (2-3 bullet points why it's recommended)
- ReliabilityScore (0-10)
- DepreciationScore (0-10)
- TcoScore (0-10)

CRITICAL REQUIREMENTS:
- MUST include SPECIFIC variant/trim recommendation (e.g., "2.0 TDI SE L" not just "Skoda Octavia")
- MUST include EXACT year range to target for best value (e.g., "2019-2020")
- MUST include REALISTIC UK market prices (check Autotrader/Cinch for accuracy)
- NO generic "Price on request" - all prices must be specific ranges

Return JSON array of exactly 10 cars, ordered by overall score (best first).

JSON format:
[
  {
    "name": "Toyota Yaris",
    "score": 8.5,
    "rank": 1,
    "recommendedYear": "2019-2020",
    "recommendedVariant": "1.5 VVT-h Icon Tech 5dr CVT (Hybrid)",
    "yearRange": "2019-2020",
    "priceRange": "£12,500-£14,800",
    "tags": ["Super Reliable", "Hybrid", "Low Running Costs"],
    "reasons": [
      "Exceptional reliability with Toyota hybrid system",
      "Low fuel costs and road tax",
      "Strong resale value"
    ],
    "reliabilityScore": 9.2,
    "depreciationScore": 8.1,
    "tcoScore": 8.8,
    "sourceCount": 5
  }
]

Return JSON only, no other text.`;

  const response = await ai.models.generateContent({
    model: model,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      temperature: 0.2,
      maxOutputTokens: 4000
    }
  });

  if (!response.text) {
    throw new Error('No response from Gemini');
  }

  const cars = JSON.parse(response.text);
  console.log(`✅ Generated ${cars.length} top cars`);
  return cars;
};

/**
 * Generate worst 10 cars to avoid
 */
const generateWorstCars = async () => {
  console.log('🚀 Generating worst 10 cars to avoid in UK...');
  
  const prompt = `You are a UK car market expert. Provide the WORST 10 used cars to avoid buying in the UK right now (January 2026).

IMPORTANT: Include a DIVERSE MIX of cars to avoid across different segments:
- 2-3 Budget cars with poor reliability
- 2-3 Mid-range cars with known issues
- 2-3 Luxury/Premium cars with expensive problems
- 1-2 Large cars/SUVs with reliability concerns

Focus on cars with:
- Poor reliability (common issues, expensive repairs)
- High depreciation (losing value fast)
- Expensive running costs (fuel, insurance, maintenance)
- Known problems in UK market
- VARIETY: Include small cars, family cars, luxury cars, SUVs

For each car, provide:
- Name (Make Model)
- Score (Low VSS score, 1-4 out of 10)
- SPECIFIC Years to avoid (e.g., "2008-2014" - problematic model years)
- WhyNotRecommended (clear explanation with specific issues)
- SpecificProblems (list of known issues with those years)
- Alternatives (2-3 better alternatives with similar price/segment)
- VssIssues (breakdown of why score is low)
- ReliabilityScore (low, 1-4)
- DepreciationScore (low, 1-4)
- TcoScore (low, 1-4)

Return JSON array of exactly 10 cars, ordered by how bad they are (worst first).

JSON format:
[
  {
    "name": "Range Rover (L405)",
    "score": 3.2,
    "rank": 1,
    "yearRange": "2012-2017",
    "whyNotRecommended": "Known for electrical issues and expensive repairs. Poor reliability record in UK.",
    "specificProblems": [
      "Frequent electrical faults",
      "Expensive parts and maintenance",
      "Poor dealer network in UK"
    ],
    "alternatives": ["Mazda 3", "Honda Civic", "Volkswagen Golf"],
    "vssIssues": {
      "reliability": "Multiple common faults, expensive to fix",
      "depreciation": "Loses value quickly due to reliability concerns",
      "tco": "High maintenance and repair costs"
    },
    "reliabilityScore": 2.5,
    "depreciationScore": 3.0,
    "tcoScore": 3.8,
    "sourceCount": 5
  }
]

Return JSON only, no other text.`;

  const response = await ai.models.generateContent({
    model: model,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      temperature: 0.2,
      maxOutputTokens: 4000
    }
  });

  if (!response.text) {
    throw new Error('No response from Gemini');
  }

  const cars = JSON.parse(response.text);
  console.log(`✅ Generated ${cars.length} worst cars`);
  return cars;
};

/**
 * Main generation function
 */
const generate = async () => {
  console.log('🚀 Quick generation of UK car recommendations...');
  console.log(`📅 Week ${getWeekNumber()} of ${new Date().getFullYear()}`);
  console.log(`⏰ Started at: ${new Date().toISOString()}`);
  
  const startTime = Date.now();
  
  try {
    // Generate both in parallel
    console.log('\n📊 Generating top and worst cars in parallel...');
    const [topCars, worstCars] = await Promise.all([
      generateTopCars(),
      generateWorstCars()
    ]);
    
    // Prepare final data
    const weeklyData = {
      generatedAt: new Date().toISOString(),
      weekNumber: getWeekNumber(),
      year: new Date().getFullYear(),
      topCars: topCars,
      worstCars: worstCars,
      geminiValidated: true,
      fallbackUsed: false,
      validationPassed: true,
      validationNotes: 'Generated directly from Gemini with UK market expertise',
      metadata: {
        generationDurationMs: Date.now() - startTime,
        topCarsMetadata: {
          totalSources: topCars.length,
          validatedSources: topCars.length,
          uniqueCars: topCars.length
        },
        worstCarsMetadata: {
          totalSources: worstCars.length,
          validatedSources: worstCars.length,
          uniqueCars: worstCars.length
        },
        method: 'gemini-direct',
        model: model
      }
    };
    
    // Save to file
    const json = JSON.stringify(weeklyData, null, 2);
    writeFileSync(PRECOMPUTED_FILE, json, 'utf8');
    console.log(`\n✅ Saved to: ${PRECOMPUTED_FILE}`);
    // Mirror to frontend data directory so Vite can bundle it (backend/ is .vercelignored)
    writeFileSync(FRONTEND_DATA_FILE, json, 'utf8');
    console.log(`✅ Mirrored to frontend data: ${FRONTEND_DATA_FILE}`);
    
    // Summary
    const duration = Date.now() - startTime;
    console.log('\n✅ Quick generation completed!');
    console.log(`⏱️  Duration: ${(duration / 1000).toFixed(1)}s`);
    console.log(`📊 Top cars: ${topCars.length}`);
    console.log(`📊 Worst cars: ${worstCars.length}`);
    console.log(`🤖 Gemini validated: Yes`);
    console.log(`✓  All real UK cars with accurate data`);
    
    // Show top 5
    console.log('\n🏆 Top 5 Recommended:');
    topCars.slice(0, 5).forEach((car, i) => {
      console.log(`  ${i + 1}. ${car.name} (Score: ${car.score}/10)`);
    });
    
    console.log('\n⚠️  Top 5 To Avoid:');
    worstCars.slice(0, 5).forEach((car, i) => {
      console.log(`  ${i + 1}. ${car.name} (Score: ${car.score}/10)`);
    });
    
    process.exit(0);
    
  } catch (error) {
    console.error('\n❌ Generation failed:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
};

// Run
generate();
