import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { calculateFinancialScore } from './financialEngine.js';
import { createOpenRouterCompatibleClient, getOpenRouterModel } from '../utils/openRouterCompat.js';

// Load environment variables
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: join(__dirname, '..', '.env') });
dotenv.config({ path: join(__dirname, '..', '..', '.env') }); // Also try root .env

/**
 * UK Car Sales Data Service
 * Uses Gemini AI to get UK car sales history and popularity data
 * Based on SMMT (Society of Motor Manufacturers and Traders) data patterns
 * Enhanced with depreciation and residual value calculations from financialEngine
 */

const apiKey = process.env.OPENROUTER_API_KEY
  || process.env.VITE_OPENROUTER_API_KEY;
let ai = null;

if (apiKey) {
  try {
    ai = createOpenRouterCompatibleClient(apiKey);
    console.log('UK Sales Data Service: OpenRouter LLM initialized');
  } catch (error) {
    console.error('Failed to initialize OpenRouter client for sales data:', error.message);
  }
} else {
  console.warn('⚠️ OPENROUTER_API_KEY not found for UK sales data service');
}
const model = getOpenRouterModel();

/**
 * Get UK sales history and popularity data for cars using Gemini
 * Returns sales volume, popularity rank, and UK market position
 */
export const getUKSalesData = async (carNames) => {
  if (!ai) {
    console.warn('Gemini AI not initialized for UK sales data');
    return {};
  }
  
  if (!carNames || carNames.length === 0) {
    return {};
  }

  try {
    console.log(`Fetching UK sales data for ${carNames.length} cars...`);

    const prompt = `You are a UK car market expert with access to SMMT (Society of Motor Manufacturers and Traders) sales data.

For these car models, provide UK sales history and popularity data:

${carNames.map((name, i) => `${i + 1}. ${name}`).join('\n')}

For each car, provide:
1. UK sales volume rank (1-100, where 1 is most popular, 90-100 for supercars/exotics)
2. Estimated annual UK sales volume (if known, or "unknown")
3. UK market popularity (high/medium/low based on actual sales)
4. Whether it's a top-selling model in the UK (supercars should be false)
5. Years it was popular in UK (e.g., "2018-2023")

IMPORTANT: 
- Supercars/exotic cars (NSX, Ferrari, Lamborghini, etc.) should have salesRank 90-100 (very low sales)
- Only mass-market cars should have salesRank 1-30
- Be strict - if unsure, assign lower rank (higher number)

Return JSON array:
[
  {
    "carName": "exact car name",
    "salesRank": 1-100,
    "annualSales": "number or 'unknown'",
    "popularity": "high/medium/low",
    "isTopSeller": true/false,
    "popularYears": "2018-2023",
    "ukMarketPosition": "market leader/popular/niche"
  }
]

Base this on actual UK car sales data patterns. Return JSON only.`;

    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        temperature: 0.2,
        maxOutputTokens: 3000
      }
    });

    if (!response.text) {
      console.warn('No response text from Gemini for UK sales data');
      return {};
    }

    let salesData;
    try {
      salesData = JSON.parse(response.text.trim());
    } catch (parseError) {
      console.error('Failed to parse UK sales data JSON:', parseError.message);
      console.error('Response text:', response.text.substring(0, 500));
      return {};
    }
    const salesMap = {};

    if (Array.isArray(salesData)) {
      salesData.forEach(data => {
        if (data.carName) {
          salesMap[data.carName.toLowerCase()] = {
            salesRank: data.salesRank || 50, // Default to middle if unknown
            annualSales: data.annualSales || 'unknown',
            popularity: data.popularity || 'medium',
            isTopSeller: data.isTopSeller || false,
            popularYears: data.popularYears || '',
            ukMarketPosition: data.ukMarketPosition || 'popular'
          };
        }
      });
    }

    console.log(`Retrieved UK sales data for ${Object.keys(salesMap).length} cars`);
    return salesMap;

  } catch (error) {
    console.error('Error fetching UK sales data:', error.message);
    return {};
  }
};

/**
 * Get UK buying preferences - what UK buyers actually prefer
 */
export const getUKBuyingPreferences = async (carNames) => {
  if (!ai || !carNames || carNames.length === 0) {
    return {};
  }

  try {
    const prompt = `You are a UK car market analyst. Based on actual UK buyer behavior and preferences:

${carNames.map((name, i) => `${i + 1}. ${name}`).join('\n')}

For each car, indicate:
1. Is it popular with UK buyers? (yes/no/niche)
2. Why UK buyers choose it (reliability/value/style/etc)
3. Typical UK buyer profile (family/first car/business/etc)

Return JSON array:
[
  {
    "carName": "exact name",
    "ukBuyerPopular": true/false,
    "buyerReasons": ["reliability", "value", etc],
    "buyerProfile": "family/first car/business/enthusiast"
  }
]

Return JSON only.`;

    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        temperature: 0.3,
        maxOutputTokens: 2000
      }
    });

    if (!response.text) {
      return {};
    }

    const preferences = JSON.parse(response.text.trim());
    const preferencesMap = {};

    if (Array.isArray(preferences)) {
      preferences.forEach(pref => {
        if (pref.carName) {
          preferencesMap[pref.carName.toLowerCase()] = {
            ukBuyerPopular: pref.ukBuyerPopular || false,
            buyerReasons: pref.buyerReasons || [],
            buyerProfile: pref.buyerProfile || 'general'
          };
        }
      });
    }

    return preferencesMap;

  } catch (error) {
    console.error('Error fetching UK buying preferences:', error.message);
    return {};
  }
};

/**
 * Enhanced financial scoring using financialEngine
 * Combines depreciation curves, residual value, and EV volatility
 * 
 * @param {object[]} cars - Array of car objects
 * @param {string} profile - User profile: 'value' or 'resale'
 * @returns {object} Enhanced financial scores with breakdowns
 */
export const getEnhancedFinancialScores = async (cars, profile = 'value') => {
  if (!cars || cars.length === 0) {
    return {};
  }

  const scores = {};
  
  for (const car of cars) {
    const carName = car.car || car.name || '';
    if (!carName) continue;

    try {
      // Use financialEngine for enhanced scoring
      const result = await calculateFinancialScore(car, null, profile);
      scores[carName.toLowerCase()] = {
        depreciationScore: result.sDNormalized, // 0-10 scale
        depreciationScore100: result.sD, // 0-100 scale
        breakdown: result.breakdown
      };
    } catch (error) {
      console.error(`Error calculating enhanced financial score for ${carName}:`, error.message);
      // Fallback to basic score
      scores[carName.toLowerCase()] = {
        depreciationScore: 5, // Default mid-range
        depreciationScore100: 50
      };
    }
  }

  return scores;
};
