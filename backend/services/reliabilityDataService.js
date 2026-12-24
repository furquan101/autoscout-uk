import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { createOpenRouterCompatibleClient, getOpenRouterModel } from '../utils/openRouterCompat.js';

// Load environment variables
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: join(__dirname, '..', '.env') });
dotenv.config({ path: join(__dirname, '..', '..', '.env') });

/**
 * Reliability Data Service
 * Uses Gemini AI to get actual reliability ratings for cars
 * Based on sources like JD Power, WhatCar, Which?, AutoExpress reliability surveys
 * Enhanced with MOT data and age-adjusted scoring from reliabilityEngine
 */

import { calculateReliabilityScore } from './reliabilityEngine.js';

const apiKey = process.env.OPENROUTER_API_KEY
  || process.env.VITE_OPENROUTER_API_KEY;
let ai = null;

if (apiKey) {
  try {
    ai = createOpenRouterCompatibleClient(apiKey);
    console.log('Reliability Data Service: OpenRouter LLM initialized');
  } catch (error) {
    console.error('Failed to initialize OpenRouter client for reliability data:', error.message);
  }
} else {
  console.warn('⚠️ OPENROUTER_API_KEY not found for reliability data service');
}
const model = getOpenRouterModel();

/**
 * Get reliability ratings for cars using Gemini
 * Returns reliability scores based on actual industry data
 */
export const getReliabilityRatings = async (carNames) => {
  if (!ai) {
    console.warn('Gemini AI not initialized for reliability data');
    return {};
  }
  
  if (!carNames || carNames.length === 0) {
    return {};
  }

  try {
    console.log(`Fetching reliability ratings for ${carNames.length} cars...`);

    const prompt = `You are a UK car reliability expert with access to:
- JD Power Vehicle Dependability Studies
- WhatCar? Reliability Survey results
- Which? Car Reliability surveys
- AutoExpress Driver Power reliability rankings
- Warranty Direct reliability index
- UK consumer reliability reports

For these car models, provide reliability ratings:

${carNames.map((name, i) => `${i + 1}. ${name}`).join('\n')}

For each car, provide:
1. Reliability score (0-10 scale, where 10 = extremely reliable, 0 = very unreliable)
   - Base this on actual survey data and owner reports
   - Toyota/Lexus typically score 8-10
   - German luxury brands typically score 6-8
   - British brands typically score 4-7
   - Consider UK-specific reliability (weather, driving conditions)
2. Reliability rating (excellent/good/average/poor)
3. Common issues (if any)
4. Reliability reputation (based on industry surveys)

Return JSON array:
[
  {
    "carName": "exact car name",
    "reliabilityScore": 0-10,
    "reliabilityRating": "excellent/good/average/poor",
    "commonIssues": ["issue1", "issue2"] or [],
    "reputation": "very reliable/reliable/mixed/unreliable",
    "dataSource": "JD Power/WhatCar/Which?/AutoExpress"
  }
]

Base scores on actual UK reliability data. Return JSON only.`;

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
      console.warn('No response text from Gemini for reliability data');
      return {};
    }

    let reliabilityData;
    try {
      reliabilityData = JSON.parse(response.text.trim());
    } catch (parseError) {
      console.error('Failed to parse Gemini reliability response:', parseError);
      return {};
    }

    // Convert array to object keyed by car name (lowercase)
    const reliabilityMap = {};
    if (Array.isArray(reliabilityData)) {
      reliabilityData.forEach(item => {
        if (item.carName) {
          reliabilityMap[item.carName.toLowerCase()] = {
            reliabilityScore: item.reliabilityScore || 0,
            reliabilityRating: item.reliabilityRating || 'unknown',
            commonIssues: item.commonIssues || [],
            reputation: item.reputation || 'unknown',
            dataSource: item.dataSource || 'Gemini AI'
          };
        }
      });
    }

    console.log(`Retrieved reliability data for ${Object.keys(reliabilityMap).length} cars`);
    return reliabilityMap;
  } catch (error) {
    console.error('Error fetching reliability data from Gemini:', error.message);
    return {};
  }
};

/**
 * Get value ratings for cars (price-to-value ratio)
 */
export const getValueRatings = async (carNames) => {
  if (!ai) {
    return {};
  }
  
  if (!carNames || carNames.length === 0) {
    return {};
  }

  try {
    console.log(`Fetching value ratings for ${carNames.length} cars...`);

    const prompt = `You are a UK used car value expert.

For these car models, provide value-for-money ratings:

${carNames.map((name, i) => `${i + 1}. ${name}`).join('\n')}

For each car, provide:
1. Value score (0-10 scale, where 10 = exceptional value, 0 = poor value)
   - Consider: used car prices, depreciation, running costs, features for price
   - Budget cars can score high if they offer good value
   - Premium cars score lower if overpriced
2. Value rating (excellent/good/average/poor)
3. Why it's good/bad value (brief reason)

Return JSON array:
[
  {
    "carName": "exact car name",
    "valueScore": 0-10,
    "valueRating": "excellent/good/average/poor",
    "valueReason": "brief explanation"
  }
]

Base on UK used car market. Return JSON only.`;

    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        temperature: 0.2,
        maxOutputTokens: 2000
      }
    });

    if (!response.text) {
      return {};
    }

    let valueData;
    try {
      valueData = JSON.parse(response.text.trim());
    } catch (parseError) {
      console.error('Failed to parse Gemini value response:', parseError);
      return {};
    }

    const valueMap = {};
    if (Array.isArray(valueData)) {
      valueData.forEach(item => {
        if (item.carName) {
          valueMap[item.carName.toLowerCase()] = {
            valueScore: item.valueScore || 0,
            valueRating: item.valueRating || 'unknown',
            valueReason: item.valueReason || ''
          };
        }
      });
    }

    console.log(`Retrieved value data for ${Object.keys(valueMap).length} cars`);
    return valueMap;
  } catch (error) {
    console.error('Error fetching value data from Gemini:', error.message);
    return {};
  }
};

/**
 * Enhanced reliability scoring using reliabilityEngine
 * Combines MOT data, sentiment, and known faults
 * 
 * @param {object[]} cars - Array of car objects
 * @returns {object} Enhanced reliability scores with breakdowns
 */
export const getEnhancedReliabilityScores = async (cars) => {
  if (!cars || cars.length === 0) {
    return {};
  }

  const scores = {};
  
  for (const car of cars) {
    const carName = car.car || car.name || '';
    if (!carName) continue;

    try {
      // Use reliabilityEngine for enhanced scoring
      const result = await calculateReliabilityScore(car, null, car.sentimentData);
      scores[carName.toLowerCase()] = {
        reliabilityScore: result.sRNormalized, // 0-10 scale
        reliabilityScore100: result.sR, // 0-100 scale
        breakdown: result.breakdown
      };
    } catch (error) {
      console.error(`Error calculating enhanced reliability for ${carName}:`, error.message);
      // Fallback to basic score
      scores[carName.toLowerCase()] = {
        reliabilityScore: car.reliabilityScore || 0,
        reliabilityScore100: (car.reliabilityScore || 0) * 10
      };
    }
  }

  return scores;
};
