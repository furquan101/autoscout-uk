import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { createOpenRouterCompatibleClient, getOpenRouterModel } from '../utils/openRouterCompat.js';

/**
 * Gemini AI validator to verify and enhance scraped car recommendations
 * Ensures cars are real models available in the UK market
 */

// Load .env file if not already loaded
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: join(__dirname, '..', '..', '.env') });
dotenv.config({ path: join(__dirname, '..', '.env') }); // Also try backend/.env

// Initialize OpenRouter client
// Try multiple environment variable names
const apiKey = process.env.OPENROUTER_API_KEY ||
               process.env.VITE_OPENROUTER_API_KEY;

let ai = null;

if (apiKey) {
  try {
    ai = createOpenRouterCompatibleClient(apiKey);
    console.log('OpenRouter LLM client initialized successfully');
  } catch (error) {
    console.error('Failed to initialize OpenRouter client:', error.message);
  }
} else {
  console.warn('⚠️ OPENROUTER_API_KEY not found in environment variables. Validation will be skipped.');
  console.warn('Set OPENROUTER_API_KEY in backend/.env or root .env file to enable LLM validation');
}

const model = getOpenRouterModel(); // Fast, low-cost default for validation

/**
 * Calculate string similarity (simple Levenshtein-based)
 */
const calculateSimilarity = (str1, str2) => {
  const longer = str1.length > str2.length ? str1 : str2;
  const shorter = str1.length > str2.length ? str2 : str1;
  if (longer.length === 0) return 1.0;
  const distance = levenshteinDistance(longer, shorter);
  return (longer.length - distance) / longer.length;
};

/**
 * Calculate Levenshtein distance
 */
const levenshteinDistance = (str1, str2) => {
  const matrix = [];
  for (let i = 0; i <= str2.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= str1.length; j++) {
    matrix[0][j] = j;
  }
  for (let i = 1; i <= str2.length; i++) {
    for (let j = 1; j <= str1.length; j++) {
      if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  return matrix[str2.length][str1.length];
};

/**
 * Validate a list of car names using the configured LLM
 * Returns only valid UK car models with normalized names
 */
export const validateCarsWithGemini = async (carRecommendations) => {
  if (!ai) {
    console.warn('OpenRouter API key not found, skipping validation');
    return carRecommendations;
  }

  if (!carRecommendations || carRecommendations.length === 0) {
    return [];
  }

  try {
    console.log(`Validating ${carRecommendations.length} car recommendations with Gemini...`);

    // Pre-filter: Remove obviously invalid names
    const invalidPatterns = [
      'location', 'seems', 'group', 'fanboy', 'look', 'of', 'the', 'and', 'or',
      'is', 'are', 'was', 'were', 'has', 'have', 'had', 'a', 'an', 'to', 'for',
      'even', 'now', 'expensive', 'dealer', 'dealership', 'cars', 'car'
    ];
    
    // Specific invalid car names (parsing errors and generic terms)
    const invalidCarNames = [
      'ford location', 'nissan seems', 'hyundai group', 'bmw fanboy',
      'nissan look', 'mercedes of', 'ford location', 'hyundai group',
      'toyota even', 'hyundai evs', 'kia ev4', 'porsche now', 'porsche for',
      'porsche expensive', 'porsche cars', 'porsche in', 'nissan and',
      'toyota dealership', 'mazda dealer', 'nissan dealership'
    ];
    
    // Generic terms that are not car models (must be exact match as second word)
    const genericTerms = ['evs', 'ev4', 'ev', 'even', 'now', 'cars', 'car'];
    // Note: 'for', 'in', 'and' removed - these can be part of valid car names
    
    // Group cars by name for batch validation
    const carMap = new Map();
    const preFiltered = [];
    

    
    carRecommendations.forEach(rec => {
      const carName = rec.car?.toLowerCase().trim();
      if (!carName || carName.length < 3) {

        return; // Skip too short names
      }
      
      // Check exact invalid names first
      if (invalidCarNames.includes(carName)) {

        console.log(`Pre-filtered invalid car name: "${rec.car}"`);
        return;
      }
      
      // Check for generic terms as standalone car names (must be exact match)
      const words = carName.split(' ');
      // Only filter if it's exactly "Make GenericTerm" where GenericTerm is in our list
      // Examples: "Hyundai Evs", "Kia Ev4", "Toyota Even" - these are invalid
      // But "Ford Fiesta" is valid even though "for" is in invalidPatterns
      const isGenericTerm = words.length === 2 && 
                           genericTerms.includes(words[1].toLowerCase()) &&
                           words[1].length <= 4; // Only short generic terms
      if (isGenericTerm) {

        console.log(`Pre-filtered generic term: "${rec.car}"`);
        return;
      }
      
      // Pre-filter obvious invalid patterns (only as standalone words, not substrings)
      // Don't filter "Ford Fiesta" just because it contains "for"
      const isInvalid = invalidPatterns.some(pattern => {
        // Only filter if pattern is a standalone word, not part of a valid car name
        const patternRegex = new RegExp(`(^|\\s)${pattern}(\\s|$)`);
        return carName === pattern || patternRegex.test(carName);
      });
      
      if (isInvalid) {

        console.log(`Pre-filtered invalid pattern: "${rec.car}"`);
        return;
      }
      
      // Normalize plurals (Fiestas -> Fiesta) for deduplication
      let normalizedKey = carName;
      if (carName.endsWith('s') && carName.length > 4) {
        const singular = carName.slice(0, -1);
        // Check if singular form exists in map
        if (carMap.has(singular)) {
          normalizedKey = singular;
        }
      }
      
      if (!carMap.has(normalizedKey)) {
        carMap.set(normalizedKey, {
          car: rec.car,
          recommendations: []
        });
      }
      carMap.get(normalizedKey).recommendations.push(rec);
      preFiltered.push(rec);
    });
    


    console.log(`Pre-filtered: ${carRecommendations.length - preFiltered.length} invalid names removed`);
    const uniqueCars = Array.from(carMap.keys()).slice(0, 50); // Limit to 50 for API efficiency

    // Create prompt for Gemini with strict validation rules
    const prompt = `You are a UK car market expert. Validate these car names and return ONLY valid UK car models in JSON format.

CRITICAL: Filter out parsing errors and generic terms. These are NOT real cars:
- "Ford Location", "Nissan Seems", "Hyundai Group" = parsing errors
- "Toyota Even", "Hyundai Evs", "Kia Ev4" = generic terms, not specific models
- "Porsche Now", "Porsche For", "Porsche Expensive" = parsing errors
- "Ford Fiestas" = plural, should be "Ford Fiesta"
- "Nissan And", "Toyota Dealership" = not car models

Car names to validate:
${uniqueCars.map((car, i) => `${i + 1}. ${car}`).join('\n')}

For each car:
1. Check if it's a REAL car model available in the UK market (not a parsing error or generic term)
2. Normalize the name properly:
   - "kia selto" -> "Kia Seltos"
   - "hyundai tuscan" -> "Hyundai Tucson"
   - "hyundai evs" -> INVALID (too generic, should be "Hyundai Ioniq" or specific model)
   - "kia ev4" -> INVALID (should be "Kia EV6" or "Kia EV9")
   - "toyota even" -> INVALID (parsing error)
   - "ford fiestas" -> "Ford Fiesta" (normalize plural)
3. If it's clearly a parsing error, generic term, or not a real car, mark as invalid
4. Only include actual car makes and models sold in the UK
5. Merge plurals: "Fiestas" -> "Fiesta", "Civics" -> "Civic"

Return JSON array with this structure:
[
  {
    "originalName": "original name from list",
    "validatedName": "corrected/normalized name or null if invalid",
    "isValid": true/false,
    "isUKAvailable": true/false,
    "confidence": "high/medium/low",
    "notes": "brief explanation if corrected or invalid"
  }
]

STRICT RULES - Mark as INVALID:
- "Ford Location" = parsing error, not a car
- "Nissan Seems" = parsing error, not a car
- "Hyundai Group" = not a car model
- Any name that doesn't represent a real UK car model

Only include cars that are valid UK models. Return JSON only, no other text.`;

    const response = await ai.models.generateContent({
      model: model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        temperature: 0.1, // Low temperature for accuracy
        maxOutputTokens: 4000
      }
    });

    if (!response.text) {
      console.warn('No response from Gemini validation');
      return carRecommendations;
    }

    let validationResults;
    try {
      validationResults = JSON.parse(response.text.trim());
    } catch (parseError) {
      console.error('Failed to parse Gemini validation response:', parseError);
      return carRecommendations;
    }

    // Create validation map
    const validationMap = new Map();
    if (Array.isArray(validationResults)) {
      console.log(`Gemini returned ${validationResults.length} validation results`);
      validationResults.forEach(result => {
        if (result.originalName && result.isValid && result.isUKAvailable) {
          validationMap.set(result.originalName.toLowerCase(), {
            validatedName: result.validatedName || result.originalName,
            confidence: result.confidence || 'medium',
            notes: result.notes || ''
          });
          console.log(`✅ Validated: "${result.originalName}" -> "${result.validatedName}" (${result.confidence})`);
        } else {
          console.log(`❌ Invalid: "${result.originalName}" - ${result.notes || 'Not valid UK car'}`);
        }
      });
    } else {
      console.warn('Gemini validation results is not an array:', typeof validationResults);
    }
    
    console.log(`Validation map size: ${validationMap.size} valid cars`);

    // Filter and update recommendations (STRICT: only include validated cars)
    // Use preFiltered list instead of original
    const validatedRecommendations = [];
    const filteredOut = [];
    
    preFiltered.forEach(rec => {
      const carName = rec.car?.toLowerCase().trim();
      if (!carName || carName.length < 3) {
        filteredOut.push(rec.car);
        return;
      }
      
      const validation = validationMap.get(carName);

      if (validation && validation.validatedName) {
        // Update with validated name
        validatedRecommendations.push({
          ...rec,
          car: validation.validatedName,
          validationConfidence: validation.confidence,
          validationNotes: validation.notes
        });
      } else {
        // Check if it's a close match (fuzzy validation) - but be more strict
        let foundMatch = false;
        for (const [validatedKey, validatedData] of validationMap.entries()) {
          // Only allow fuzzy match if names are very similar (not just partial matches)
          const similarity = calculateSimilarity(carName, validatedKey);
          if (similarity > 0.7) { // 70% similarity threshold
            validatedRecommendations.push({
              ...rec,
              car: validatedData.validatedName,
              validationConfidence: 'low',
              validationNotes: 'Fuzzy match'
            });
            foundMatch = true;
            break;
          }
        }
        // If no match found, skip this recommendation
        if (!foundMatch) {
          filteredOut.push(rec.car);
        }
      }
    });
    
    if (filteredOut.length > 0) {
      console.log(`Filtered out ${filteredOut.length} invalid cars: ${filteredOut.slice(0, 10).join(', ')}${filteredOut.length > 10 ? '...' : ''}`);
    }

    // Post-validation filter: Remove any cars that still have generic terms
    // This catches cases where Gemini might have validated them incorrectly
    const finalFiltered = [];
    const genericTermsFinal = ['evs', 'ev4', 'ev', 'even', 'now', 'cars', 'car', 'dealer', 'dealership'];
    
    validatedRecommendations = validatedRecommendations.filter(rec => {
      const carName = rec.car?.toLowerCase().trim();
      if (!carName) return false;
      
      const words = carName.split(' ');
      if (words.length === 2 && genericTermsFinal.includes(words[1].toLowerCase())) {

        finalFiltered.push(rec.car);
        return false;
      }
      return true;
    });
    
    if (finalFiltered.length > 0) {
      console.log(`Post-validation filtered ${finalFiltered.length} generic terms: ${finalFiltered.join(', ')}`);
    }

    console.log(`Validation complete: ${validatedRecommendations.length} valid cars out of ${carRecommendations.length} recommendations`);
    return validatedRecommendations;

  } catch (error) {
    console.error('Error validating cars with Gemini:', error.message);
    // Return original recommendations if validation fails
    return carRecommendations;
  }
};

/**
 * Validate final car objects that are being displayed to users
 * Ensures all cars are real UK car models before showing them
 * @param {Array} cars - Array of car objects with 'name' property
 * @returns {Array} - Filtered array of valid cars only
 */
export const validateDisplayCarsWithGemini = async (cars) => {
  if (!ai) {
    console.warn('OpenRouter API key not found, skipping display validation');
    return cars;
  }

  if (!cars || cars.length === 0) {
    return [];
  }

  try {
    console.log(`Validating ${cars.length} display cars with Gemini...`);

    // Extract car names
    const carNames = cars.map(car => car.name || car.car || '').filter(name => name && name.length > 0);
    
    if (carNames.length === 0) {
      return [];
    }

    // Create prompt for Gemini to validate car names
    const prompt = `You are a UK car market expert. Validate these car names and return ONLY valid UK car models in JSON format.

CRITICAL: Filter out any invalid car names, parsing errors, or generic terms. These are NOT real cars:
- "Ford Location", "Nissan Seems", "Hyundai Group" = parsing errors
- "Toyota Even", "Hyundai Evs", "Kia Ev4" = generic terms, not specific models
- "Porsche Now", "Porsche For" = parsing errors
- Any name that doesn't represent a real UK car model

Car names to validate:
${carNames.map((name, i) => `${i + 1}. ${name}`).join('\n')}

For each car:
1. Check if it's a REAL car model available in the UK market (not a parsing error or generic term)
2. Normalize the name properly if needed (e.g., "kia selto" -> "Kia Seltos")
3. If it's clearly a parsing error, generic term, or not a real car, mark as invalid
4. Only include actual car makes and models sold in the UK

Return JSON array with this structure:
[
  {
    "originalName": "original name from list",
    "validatedName": "corrected/normalized name or null if invalid",
    "isValid": true/false,
    "isUKAvailable": true/false,
    "confidence": "high/medium/low",
    "notes": "brief explanation if corrected or invalid"
  }
]

STRICT RULES - Mark as INVALID:
- Any name that doesn't represent a real UK car model
- Parsing errors or generic terms
- Supercars or exotic vehicles (if filtering mass-market only)

Only include cars that are valid UK models. Return JSON only, no other text.`;

    const response = await ai.models.generateContent({
      model: model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        temperature: 0.1, // Low temperature for accuracy
        maxOutputTokens: 4000
      }
    });

    if (!response.text) {
      console.warn('No response from Gemini display validation');
      return cars; // Return original if validation fails
    }

    let validationResults;
    try {
      validationResults = JSON.parse(response.text.trim());
    } catch (parseError) {
      console.error('Failed to parse Gemini display validation response:', parseError);
      return cars; // Return original if parsing fails
    }

    // Create validation map
    const validationMap = new Map();
    if (Array.isArray(validationResults)) {
      console.log(`Gemini returned ${validationResults.length} display validation results`);
      validationResults.forEach(result => {
        if (result.originalName && result.isValid && result.isUKAvailable) {
          validationMap.set(result.originalName.toLowerCase(), {
            validatedName: result.validatedName || result.originalName,
            confidence: result.confidence || 'medium',
            notes: result.notes || ''
          });
          console.log(`✅ Validated display car: "${result.originalName}" -> "${result.validatedName}" (${result.confidence})`);
        } else {
          console.log(`❌ Invalid display car: "${result.originalName}" - ${result.notes || 'Not valid UK car'}`);
        }
      });
    } else {
      console.warn('Gemini display validation results is not an array:', typeof validationResults);
      return cars; // Return original if invalid format
    }
    
    console.log(`Display validation map size: ${validationMap.size} valid cars`);

    // Filter cars - only keep validated ones
    const validatedCars = [];
    const filteredOut = [];
    
    cars.forEach(car => {
      const carName = (car.name || car.car || '').toLowerCase().trim();
      if (!carName || carName.length < 3) {
        filteredOut.push(carName || 'unknown');
        return;
      }
      
      const validation = validationMap.get(carName);

      if (validation && validation.validatedName) {
        // Update car name with validated name if different
        const updatedCar = {
          ...car,
          name: validation.validatedName,
          originalName: car.name || car.car,
          validationConfidence: validation.confidence,
          validationNotes: validation.notes,
          geminiValidated: true
        };
        validatedCars.push(updatedCar);
      } else {
        // Check for fuzzy match (similar names)
        let foundMatch = false;
        for (const [validatedKey, validatedData] of validationMap.entries()) {
          const similarity = calculateSimilarity(carName, validatedKey);
          if (similarity > 0.8) { // 80% similarity threshold for display cars
            const updatedCar = {
              ...car,
              name: validatedData.validatedName,
              originalName: car.name || car.car,
              validationConfidence: 'low',
              validationNotes: 'Fuzzy match',
              geminiValidated: true
            };
            validatedCars.push(updatedCar);
            foundMatch = true;
            break;
          }
        }
        if (!foundMatch) {
          filteredOut.push(carName);
        }
      }
    });
    
    if (filteredOut.length > 0) {
      console.log(`Filtered out ${filteredOut.length} invalid display cars: ${filteredOut.slice(0, 10).join(', ')}${filteredOut.length > 10 ? '...' : ''}`);
    }

    console.log(`Display validation complete: ${validatedCars.length} valid cars out of ${cars.length} total`);
    return validatedCars;

  } catch (error) {
    console.error('Error validating display cars with Gemini:', error.message);
    // Return original cars if validation fails
    return cars;
  }
};

/**
 * Enhance car recommendations with Gemini AI insights
 * Adds UK market context, pricing info, and reliability data
 */
export const enhanceCarsWithGemini = async (topCars) => {
  if (!ai || !topCars || topCars.length === 0) {
    return topCars;
  }

  try {
    console.log(`Enhancing ${topCars.length} top cars with Gemini insights...`);

    const carNames = topCars.map(car => car.name).join(', ');

    const prompt = `You are a UK car market expert with access to real-time UK used car pricing data (AutoTrader, Motorway, Cazoo, etc.). For these top recommended used cars, provide accurate UK market insights:

Cars: ${carNames}

For each car, provide ACCURATE data based on current UK used car market (January 2026):
1. **Recommended variant/trim**: The best trim level to buy used (e.g., "1.0 TSI SE", "2.0 TDI Sport", "Icon Tech")
2. **Recommended year**: Specific year or year range (e.g., "2020-2021", "2019")
3. **Accurate used price**: Current market price for the recommended variant/year in GBP (single price, not range - use average of actual listings)
4. **Price context**: Brief note about the price (e.g., "3-4 year old, 30k-50k miles")
5. Why it's popular in the UK
6. Common UK-specific considerations

IMPORTANT: Prices must be ACCURATE based on real UK market data. Research actual listings for the recommended variant and year.

Return JSON array:
[
  {
    "carName": "exact car name",
    "recommendedVariant": "specific trim/variant name (e.g., '1.5 TSI SE 5dr')",
    "recommendedYear": "specific year or range (e.g., '2020-2021' or '2019')",
    "currentPrice": 15000,
    "priceContext": "brief context (e.g., '3-4 year old, 30k-50k miles')",
    "priceRange": "£X,XXX - £X,XXX (optional fallback)",
    "ukPopularityReason": "brief reason",
    "ukConsiderations": "brief note",
    "bestYear": "year or range (legacy field, same as recommendedYear)"
  }
]

Return JSON only.`;

    const response = await ai.models.generateContent({
      model: model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        temperature: 0.3,
        maxOutputTokens: 2000
      }
    });

    if (!response.text) {
      return topCars;
    }

    let enhancements;
    try {
      enhancements = JSON.parse(response.text.trim());
    } catch (parseError) {
      console.error('Failed to parse Gemini enhancements:', parseError);
      return topCars;
    }

    // Create enhancement map
    const enhancementMap = new Map();
    if (Array.isArray(enhancements)) {
      enhancements.forEach(enhancement => {
        if (enhancement.carName) {
          enhancementMap.set(enhancement.carName.toLowerCase(), enhancement);
        }
      });
    }

    // Enhance top cars with Gemini insights
    const enhancedCars = topCars.map(car => {
      const enhancement = enhancementMap.get(car.name.toLowerCase());
      if (enhancement) {
        // Update financial breakdown with accurate price if provided
        const updatedFinancialBreakdown = car.financialBreakdown || {};
        if (enhancement.currentPrice && enhancement.currentPrice > 0) {
          updatedFinancialBreakdown.currentPrice = enhancement.currentPrice;
        }
        
        return {
          ...car,
          recommendedVariant: enhancement.recommendedVariant,
          recommendedYear: enhancement.recommendedYear || enhancement.bestYear,
          priceRange: enhancement.priceRange,
          priceContext: enhancement.priceContext,
          ukPopularityReason: enhancement.ukPopularityReason,
          ukConsiderations: enhancement.ukConsiderations,
          bestYear: enhancement.recommendedYear || enhancement.bestYear,
          financialBreakdown: {
            ...updatedFinancialBreakdown,
            currentPrice: enhancement.currentPrice || updatedFinancialBreakdown.currentPrice
          },
          geminiEnhanced: true
        };
      }
      return car;
    });

    console.log(`Enhanced ${enhancedCars.filter(c => c.geminiEnhanced).length} cars with Gemini insights`);
    return enhancedCars;

  } catch (error) {
    console.error('Error enhancing cars with Gemini:', error.message);
    return topCars;
  }
};

/**
 * Get worst UK used cars directly from the configured LLM
 * Asks the model to identify the least recommended mass-market UK used cars
 * Returns properly formatted, validated car names with explanations
 */
export const getWorstCarsFromGemini = async () => {
  console.log('[DEBUG] getWorstCarsFromGemini called, hasAI:', !!ai);
  
  if (!ai) {
    console.warn('[DEBUG] OpenRouter API key not found, cannot get worst cars from LLM');
    return [];
  }

  try {
    console.log('[DEBUG] Getting worst UK used cars directly from LLM...');

    const prompt = `You are a UK car market expert specializing in used car buying advice. Identify the 10 WORST mass-market used cars to buy in the UK market right now.

CRITICAL REQUIREMENTS:
1. **Mass-market cars only** - NO luxury cars, supercars, or exotic vehicles (exclude: Ferrari, Lamborghini, McLaren, Aston Martin, Maserati, Bentley, Rolls-Royce, Lotus, Noble, Koenigsegg, Bugatti, Pagani)
2. **Real car models only** - Use exact, properly formatted car names (e.g., "Ford Fiesta", "Vauxhall Corsa", "Nissan Qashqai")
3. **UK market focus** - Consider UK-specific factors: MOT test issues, VED tax bands, UK insurance groups, UK depreciation patterns, real-world MPG in UK conditions
4. **Common UK used cars** - Focus on cars that are commonly available in the UK used market (2015-2023 models typically)
5. **Avoid niche/specialized** - Focus on mainstream models that regular UK buyers would encounter

For each car, provide:
- **carName**: Exact, properly formatted car name (e.g., "Ford Fiesta", "Vauxhall Corsa", "Nissan Qashqai")
- **whyNotRecommended**: 2-3 sentence explanation of why UK buyers should avoid this car
- **vssIssues**: Breakdown of problems:
  - reliability: Specific reliability issues (MOT failures, common faults, poor build quality)
  - depreciation: Why depreciation is poor (resale value, market perception)
  - tco: Why total cost of ownership is high (fuel, VED tax, insurance, maintenance costs)
- **specificProblems**: Array of 3-5 concrete issues (e.g., "High MOT failure rate", "Expensive insurance group", "Poor fuel economy", "Common engine faults")
- **alternatives**: 2-3 better alternatives UK buyers should consider instead
- **score**: Estimated VSS score (0-10, where lower is worse) - should be below 5/10
- **reliabilityScore**: Estimated reliability score (0-10)
- **depreciationScore**: Estimated depreciation score (0-10)
- **tcoScore**: Estimated TCO score (0-10)

Focus on cars with:
- Poor MOT pass rates
- High insurance groups
- Expensive repairs
- Poor fuel economy (ICE) OR severe battery degradation (EVs)
- High depreciation
- Common mechanical faults
- Poor value for money

**IMPORTANT — include at least 2 electric vehicles** if they have serious issues:
- Air-cooled battery EVs (Nissan Leaf pre-2018, Renault Zoe pre-2019, Dacia Spring) degrade at 4.2%/yr vs 1.8%/yr for liquid-cooled — always flag these
- EVs with no DC rapid charging (early Renault Zoe AC-only) are a real practical problem
- EVs with very high used prices relative to poor range or reliability should be flagged
- Battery replacement costs (£5,000–£15,000) make some EVs very risky to buy used

Return JSON array:
[
  {
    "carName": "Ford Fiesta",
    "whyNotRecommended": "The Ford Fiesta has poor reliability with common engine and transmission issues. High insurance costs and frequent MOT failures make it expensive to own. Depreciation is steep, losing value quickly in the UK market.",
    "vssIssues": {
      "reliability": "Common engine faults, transmission problems, and high MOT failure rates reported in UK forums",
      "depreciation": "Steep depreciation curve, poor resale value compared to competitors",
      "tco": "High insurance group, expensive repairs, and poor real-world fuel economy"
    },
    "specificProblems": [
      "Common engine timing chain issues",
      "High insurance group (typically group 15+)",
      "Frequent MOT failures on emissions",
      "Expensive transmission repairs",
      "Poor real-world MPG vs official figures"
    ],
    "alternatives": ["Toyota Yaris", "Honda Jazz", "Suzuki Swift"],
    "score": 3.5,
    "reliabilityScore": 4.0,
    "depreciationScore": 3.0,
    "tcoScore": 4.5
  }
]

Return exactly 10 cars, ranked from worst to least worst. Return JSON only, no other text.`;

    const response = await ai.models.generateContent({
      model: model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        temperature: 0.3,
        maxOutputTokens: 10000
      }
    });


    if (!response.text) {
      console.warn('[DEBUG] No response from Gemini for worst cars');
      return [];
    }

    let worstCars;
    try {
      worstCars = JSON.parse(response.text.trim());
    } catch (parseError) {
      console.error('[DEBUG] Failed to parse Gemini worst cars response:', parseError);
      console.error('[DEBUG] Response text:', response.text.substring(0, 500));
      return [];
    }

    if (!Array.isArray(worstCars)) {
      console.error('[DEBUG] Gemini response is not an array:', typeof worstCars);
      return [];
    }

    // Format cars to match TopCar interface
    const formattedCars = worstCars.map((car, index) => ({
      name: car.carName,
      rank: index + 1,
      score: car.score || 3.0,
      reliabilityScore: car.reliabilityScore || 4.0,
      depreciationScore: car.depreciationScore || 3.0,
      tcoScore: car.tcoScore || 4.0,
      valueScore: car.depreciationScore || 3.0, // Legacy
      maintenanceScore: car.tcoScore || 4.0, // Legacy
      whyNotRecommended: car.whyNotRecommended,
      vssIssues: car.vssIssues,
      specificProblems: car.specificProblems || [],
      alternatives: car.alternatives || [],
      reasons: car.specificProblems || [],
      tags: ['Not Recommended'],
      sourceCount: 0,
      geminiEnhanced: true
    }));

    console.log(`[DEBUG] Got ${formattedCars.length} worst cars directly from Gemini:`, formattedCars.map(c => c.name).join(', '));
    return formattedCars;

  } catch (error) {
    console.error('[DEBUG] Error getting worst cars from Gemini:', error.message);
    return [];
  }
};

/**
 * Enhance worst cars with Gemini AI explanations
 * Adds detailed explanations for why each car is not recommended
 * Includes VSS breakdown and specific problems
 */
export const enhanceWorstCarsWithGemini = async (worstCars) => {
  if (!ai || !worstCars || worstCars.length === 0) {
    return worstCars;
  }

  try {
    console.log(`Enhancing ${worstCars.length} worst cars with Gemini explanations...`);

    // Build car data string with VSS scores and breakdowns
    const carDataStrings = worstCars.map(car => {
      const vssInfo = car.vssBreakdown ? 
        `VSS: ${car.score.toFixed(1)}/10 (Reliability: ${car.reliabilityScore?.toFixed(1) || 'N/A'}/10, Depreciation: ${car.depreciationScore?.toFixed(1) || 'N/A'}/10, TCO: ${car.tcoScore?.toFixed(1) || 'N/A'}/10)` :
        `VSS: ${car.score.toFixed(1)}/10`;
      
      const reliabilityInfo = car.reliabilityBreakdown ? 
        `MOT Score: ${car.reliabilityBreakdown.motScore?.toFixed(1) || 'N/A'}, Sentiment: ${car.reliabilityBreakdown.sentimentScore?.toFixed(1) || 'N/A'}` :
        '';
      
      const financialInfo = car.financialBreakdown ?
        `Depreciation: ${car.financialBreakdown.depreciationPct?.toFixed(1) || 'N/A'}%, Retained Value: ${car.financialBreakdown.retainedValuePct?.toFixed(1) || 'N/A'}%` :
        '';
      
      const tcoInfo = car.tcoBreakdown ?
        `Annual TCO: £${car.tcoBreakdown.totalAnnualCost?.toLocaleString() || 'N/A'}, Real MPG: ${car.tcoBreakdown.realMPG?.toFixed(1) || 'N/A'}` :
        '';

      return `${car.name}: ${vssInfo}${reliabilityInfo ? ` | ${reliabilityInfo}` : ''}${financialInfo ? ` | ${financialInfo}` : ''}${tcoInfo ? ` | ${tcoInfo}` : ''}`;
    }).join('\n');

    const prompt = `You are a UK car market expert. These are the worst-performing used cars based on Vehicle Suitability Score (VSS). Provide detailed explanations for why each car is NOT recommended for UK buyers.

Cars and their VSS data:
${carDataStrings}

For each car, analyze and provide:
1. **Main explanation** (whyNotRecommended): A comprehensive 2-3 sentence explanation combining VSS breakdown and specific issues, explaining why UK buyers should avoid this car
2. **VSS Issues breakdown**:
   - reliability: Why the reliability score is low (MOT failures, known faults, poor build quality)
   - depreciation: Why depreciation is high (poor resale value, market perception)
   - tco: Why total cost of ownership is high (fuel costs, VED tax, insurance, maintenance)
3. **Specific problems**: List 3-5 concrete issues (common faults, expensive repairs, poor fuel economy, high insurance, etc.)
4. **Alternatives**: Suggest 2-3 better alternatives that UK buyers should consider instead

Focus on UK market context:
- MOT test failures and common UK-specific issues
- VED tax bands and running costs in the UK
- UK insurance groups and costs
- UK market depreciation patterns
- Real-world MPG vs official figures
- Common faults reported in UK forums and reviews

Return JSON array:
[
  {
    "carName": "exact car name (must match input)",
    "whyNotRecommended": "2-3 sentence comprehensive explanation",
    "vssIssues": {
      "reliability": "explanation of reliability problems",
      "depreciation": "explanation of depreciation issues",
      "tco": "explanation of high TCO"
    },
    "specificProblems": ["issue 1", "issue 2", "issue 3", "issue 4"],
    "alternatives": ["alternative car 1", "alternative car 2", "alternative car 3"]
  }
]

Return JSON only, no other text.`;

    const response = await ai.models.generateContent({
      model: model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        temperature: 0.3,
        maxOutputTokens: 4000
      }
    });

    if (!response.text) {
      console.warn('No response from Gemini for worst cars enhancement');
      return worstCars;
    }

    let enhancements;
    try {
      enhancements = JSON.parse(response.text.trim());
    } catch (parseError) {
      console.error('Failed to parse Gemini worst cars enhancements:', parseError);
      console.error('Response text:', response.text.substring(0, 500));
      return worstCars;
    }

    // Create enhancement map
    const enhancementMap = new Map();
    if (Array.isArray(enhancements)) {
      enhancements.forEach(enhancement => {
        if (enhancement.carName) {
          enhancementMap.set(enhancement.carName.toLowerCase(), enhancement);
        }
      });
    }

    // Enhance worst cars with Gemini explanations
    const enhancedCars = worstCars.map(car => {
      const enhancement = enhancementMap.get(car.name.toLowerCase());
      if (enhancement) {
        return {
          ...car,
          whyNotRecommended: enhancement.whyNotRecommended,
          vssIssues: enhancement.vssIssues,
          specificProblems: enhancement.specificProblems || [],
          alternatives: enhancement.alternatives || [],
          geminiEnhanced: true
        };
      }
      // If no enhancement found, provide fallback
      return {
        ...car,
        whyNotRecommended: `This car has a low VSS score of ${car.score.toFixed(1)}/10, indicating poor reliability, high depreciation, or expensive running costs.`,
        vssIssues: {
          reliability: car.reliabilityScore < 5 ? 'Low reliability score indicates frequent issues' : 'Reliability concerns',
          depreciation: car.depreciationScore < 5 ? 'High depreciation means poor resale value' : 'Depreciation issues',
          tco: car.tcoScore < 5 ? 'High total cost of ownership' : 'TCO concerns'
        },
        specificProblems: car.reasons || ['Poor value proposition'],
        alternatives: [],
        geminiEnhanced: false
      };
    });

    console.log(`Enhanced ${enhancedCars.filter(c => c.geminiEnhanced).length} worst cars with Gemini explanations`);
    return enhancedCars;

  } catch (error) {
    console.error('Error enhancing worst cars with Gemini:', error.message);
    return worstCars;
  }
};

/**
 * Validate weekly recommendations before saving to JSON
 * Ensures data quality, no duplicates, and realistic scores
 * Returns validation report with pass/fail status
 */
export const validateWeeklyRecommendations = async (topCars, worstCars) => {
  if (!ai) {
    console.warn('OpenRouter API key not found, skipping weekly validation');
    return {
      isValid: true,
      issues: ['LLM validation skipped - API key not configured'],
      recommendations: []
    };
  }

  const issues = [];
  const recommendations = [];

  try {
    console.log('🔍 Validating weekly recommendations with Gemini...');

    // Basic checks first
    if (!topCars || topCars.length === 0) {
      issues.push('No top cars provided');
    }
    
    if (!worstCars || worstCars.length === 0) {
      issues.push('No worst cars provided');
    }

    // Check for duplicates between lists
    const topNames = new Set(topCars.map(c => c.name.toLowerCase()));
    const worstNames = worstCars.map(c => c.name.toLowerCase());
    const duplicates = worstNames.filter(name => topNames.has(name));
    
    if (duplicates.length > 0) {
      issues.push(`Cars appear in both lists: ${duplicates.join(', ')}`);
    }

    // Prepare data for Gemini validation
    const topCarsList = topCars.map(c => `${c.name} (Score: ${c.score}/10)`).join('\n');
    const worstCarsList = worstCars.map(c => `${c.name} (Score: ${c.score}/10)`).join('\n');

    const prompt = `You are a UK car market expert. Validate these weekly car recommendations for quality and accuracy.

TOP 10 RECOMMENDED CARS:
${topCarsList}

WORST 10 CARS (NOT RECOMMENDED):
${worstCarsList}

Validate:
1. Are all car names real UK market vehicles (not parsing errors)?
2. Are the scores reasonable (top cars should have high scores 6-10, worst cars should have low scores 1-5)?
3. Are there any obvious mistakes or inconsistencies?
4. Do top and worst lists make sense (no obvious overlaps in quality)?
5. Are the car models appropriate for UK buyers?

Return JSON with this structure:
{
  "isValid": true/false,
  "overallConfidence": "high/medium/low",
  "issues": ["list of any issues found"],
  "recommendations": ["suggestions for improvement"],
  "topCarsValidation": {
    "allValid": true/false,
    "invalidCars": ["list of invalid car names"],
    "scoreIssues": ["cars with unrealistic scores"]
  },
  "worstCarsValidation": {
    "allValid": true/false,
    "invalidCars": ["list of invalid car names"],
    "scoreIssues": ["cars with unrealistic scores"]
  }
}

Return JSON only, no other text.`;

    const response = await ai.models.generateContent({
      model: model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        temperature: 0.1,
        maxOutputTokens: 2000
      }
    });

    if (!response.text) {
      console.warn('No response from Gemini validation');
      return {
        isValid: true,
        issues: ['Gemini validation returned no response'],
        recommendations: []
      };
    }

    let validationResult;
    try {
      validationResult = JSON.parse(response.text.trim());
    } catch (parseError) {
      console.error('Failed to parse Gemini validation response:', parseError);
      return {
        isValid: true,
        issues: ['Failed to parse Gemini validation response'],
        recommendations: []
      };
    }

    // Compile results
    const geminiIssues = validationResult.issues || [];
    const geminiRecommendations = validationResult.recommendations || [];

    // Add Gemini findings to our issues list
    issues.push(...geminiIssues);
    recommendations.push(...geminiRecommendations);

    // Check for invalid cars
    if (validationResult.topCarsValidation?.invalidCars?.length > 0) {
      issues.push(`Invalid top cars: ${validationResult.topCarsValidation.invalidCars.join(', ')}`);
    }
    
    if (validationResult.worstCarsValidation?.invalidCars?.length > 0) {
      issues.push(`Invalid worst cars: ${validationResult.worstCarsValidation.invalidCars.join(', ')}`);
    }

    // Check for score issues
    if (validationResult.topCarsValidation?.scoreIssues?.length > 0) {
      issues.push(`Top cars score issues: ${validationResult.topCarsValidation.scoreIssues.join(', ')}`);
    }
    
    if (validationResult.worstCarsValidation?.scoreIssues?.length > 0) {
      issues.push(`Worst cars score issues: ${validationResult.worstCarsValidation.scoreIssues.join(', ')}`);
    }

    // Final validation result
    const isValid = validationResult.isValid && 
                    issues.length === 0 && 
                    validationResult.topCarsValidation?.allValid !== false &&
                    validationResult.worstCarsValidation?.allValid !== false;

    console.log(`✅ Weekly validation complete - Valid: ${isValid}, Issues: ${issues.length}`);
    
    if (issues.length > 0) {
      console.log('Validation issues:');
      issues.forEach(issue => console.log(`  - ${issue}`));
    }
    
    if (recommendations.length > 0) {
      console.log('Recommendations:');
      recommendations.forEach(rec => console.log(`  - ${rec}`));
    }

    return {
      isValid,
      overallConfidence: validationResult.overallConfidence || 'medium',
      issues,
      recommendations,
      topCarsValidation: validationResult.topCarsValidation || {},
      worstCarsValidation: validationResult.worstCarsValidation || {}
    };

  } catch (error) {
    console.error('Error in weekly validation:', error.message);
    return {
      isValid: false,
      issues: [`Validation error: ${error.message}`],
      recommendations: ['Review data manually']
    };
  }
};
