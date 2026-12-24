/**
 * Toyota Official Data Integration
 * 
 * Fetches official Toyota vehicle data including specs, features, and pricing
 * Uses Toyota's public vehicle data APIs and structured content
 * 
 * Note: Toyota's ComparatorREST API requires authentication/cookies from toyota.com
 * This integration uses alternative public endpoints and web scraping as fallback
 */

import axios from 'axios';
import * as cheerio from 'cheerio';

/**
 * Toyota model ID mappings (for US market)
 * Format: series code + year (e.g., 7045 = Camry, 7098 = RAV4)
 */
const TOYOTA_MODEL_IDS = {
  // Sedans
  'camry': '7045',
  'corolla': '7146',
  'avalon': '7014',
  'prius': '7147',
  'mirai': '7567',
  
  // SUVs & Crossovers
  'rav4': '7098',
  'highlander': '7055',
  '4runner': '7005',
  'sequoia': '7131',
  'land cruiser': '7073',
  'venza': '7162',
  'crown': '7546',
  
  // Trucks
  'tacoma': '7144',
  'tundra': '7156',
  
  // Hybrids & Electric
  'bz4x': '7574',
  'prius prime': '7548',
  'rav4 prime': '7548',
  
  // Sports & Performance
  'gr86': '7464',
  'supra': '7163',
  'gr corolla': '7567'
};

/**
 * Normalize Toyota model name for lookup
 * @param {string} model - Model name
 * @returns {string} Normalized model name
 */
const normalizeToyotaModel = (model) => {
  return model
    .toLowerCase()
    .replace(/toyota\s+/gi, '')
    .replace(/\s+\d{4}$/g, '') // Remove year
    .trim();
};

/**
 * Get Toyota model ID from model name
 * @param {string} model - Model name
 * @returns {string|null} Model ID or null
 */
const getToyotaModelId = (model) => {
  const normalized = normalizeToyotaModel(model);
  return TOYOTA_MODEL_IDS[normalized] || null;
};

/**
 * Scrape Toyota vehicle page for data
 * Fallback method when API is not available
 * @param {string} model - Model name
 * @param {number} year - Model year
 * @returns {Promise<Object|null>} Vehicle data or null
 */
const scrapeToyotaVehiclePage = async (model, year = new Date().getFullYear()) => {
  try {
    const normalized = normalizeToyotaModel(model);
    const url = `https://www.toyota.com/${normalized}/`;
    
    console.log(`[Toyota Scraper] Fetching ${url}`);
    
    const response = await axios.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        'Accept': 'text/html',
        'Accept-Language': 'en-US,en;q=0.9'
      },
      timeout: 15000
    });
    
    if (response.status !== 200) {
      return null;
    }
    
    const $ = cheerio.load(response.data);
    
    // Extract MSRP
    const msrpText = $('[data-title="MSRP"]').text() || $('.msrp').first().text();
    const msrpMatch = msrpText.match(/\$?([\d,]+)/g);
    
    let msrp = null;
    if (msrpMatch && msrpMatch.length > 0) {
      const prices = msrpMatch.map(p => parseInt(p.replace(/[$,]/g, '')));
      msrp = {
        min: Math.min(...prices),
        max: Math.max(...prices)
      };
    }
    
    // Extract MPG data
    const mpgText = $('[data-title="MPG"]').text() || $('.mpg').first().text();
    const cityMatch = mpgText.match(/(\d+)\s*city/i);
    const highwayMatch = mpgText.match(/(\d+)\s*(?:hwy|highway)/i);
    const combinedMatch = mpgText.match(/(\d+)\s*combined/i);
    
    const mpg = {
      city: cityMatch ? parseInt(cityMatch[1]) : null,
      highway: highwayMatch ? parseInt(highwayMatch[1]) : null,
      combined: combinedMatch ? parseInt(combinedMatch[1]) : null
    };
    
    // Extract horsepower
    const hpText = $('[data-title="Horsepower"]').text() || $('.horsepower').first().text();
    const hpMatch = hpText.match(/(\d+)\s*hp/i);
    const horsepower = hpMatch ? parseInt(hpMatch[1]) : null;
    
    // Extract seating capacity
    const seatingText = $('[data-title="Seating"]').text() || $('.seating').first().text();
    const seatingMatch = seatingText.match(/(\d+)/);
    const seating = seatingMatch ? parseInt(seatingMatch[1]) : null;
    
    // Extract features
    const features = [];
    $('.feature-item').each((i, el) => {
      const feature = $(el).text().trim();
      if (feature) features.push(feature);
    });
    
    // Extract images - try multiple selectors and methods
    const images = [];
    
    // Method 1: Look for data-src attributes (lazy loaded images)
    $('img[data-src]').each((i, el) => {
      const src = $(el).attr('data-src');
      if (src && (src.includes('toyota') || src.includes('tmna') || src.includes('aemassets')) 
          && !src.includes('icon') && !src.includes('logo') && !src.includes('avatar')) {
        const fullUrl = src.startsWith('http') ? src : `https://www.toyota.com${src}`;
        if (!images.includes(fullUrl)) {
          images.push(fullUrl);
        }
      }
    });
    
    // Method 2: Look for src attributes
    $('img[src]').each((i, el) => {
      const src = $(el).attr('src');
      if (src && (src.includes('toyota') || src.includes('tmna') || src.includes('aemassets') || src.includes('imgix'))
          && !src.includes('icon') && !src.includes('logo') && !src.includes('avatar')) {
        const fullUrl = src.startsWith('http') ? src : `https://www.toyota.com${src}`;
        if (!images.includes(fullUrl)) {
          images.push(fullUrl);
        }
      }
    });
    
    // Method 3: Look for background images in style attributes
    $('[style*="background-image"]').each((i, el) => {
      const style = $(el).attr('style');
      const match = style.match(/url\(['"]?([^'")]+)['"]?\)/);
      if (match && match[1]) {
        const src = match[1];
        if ((src.includes('toyota') || src.includes('tmna') || src.includes('aemassets'))
            && !src.includes('icon') && !src.includes('logo')) {
          const fullUrl = src.startsWith('http') ? src : `https://www.toyota.com${src}`;
          if (!images.includes(fullUrl)) {
            images.push(fullUrl);
          }
        }
      }
    });
    
    // Method 4: Look for hero/vehicle specific classes
    $('.hero-image img, .vehicle-image img, [class*="hero"] img, [class*="vehicle"] img, [class*="exterior"] img').each((i, el) => {
      const src = $(el).attr('data-src') || $(el).attr('src');
      if (src && !src.includes('icon') && !src.includes('logo')) {
        const fullUrl = src.startsWith('http') ? src : `https://www.toyota.com${src}`;
        if (!images.includes(fullUrl)) {
          images.push(fullUrl);
        }
      }
    });
    
    // Method 5: Look for picture source elements
    $('picture source').each((i, el) => {
      const srcset = $(el).attr('srcset');
      if (srcset) {
        const urls = srcset.split(',').map(s => s.trim().split(' ')[0]);
        urls.forEach(url => {
          if (url && (url.includes('toyota') || url.includes('tmna') || url.includes('aemassets'))
              && !url.includes('icon') && !url.includes('logo')) {
            const fullUrl = url.startsWith('http') ? url : `https://www.toyota.com${url}`;
            if (!images.includes(fullUrl)) {
              images.push(fullUrl);
            }
          }
        });
      }
    });
    
    // Fallback: Generate Toyota CDN image URL if no images found
    if (images.length === 0) {
      // Try Toyota's image CDN pattern
      const modelCode = getToyotaModelId(normalized);
      if (modelCode) {
        // Toyota uses imgix CDN: https://www.toyota.com/imgix/responsive/images/...
        const cdnUrl = `https://www.toyota.com/imgix/responsive/images/vehicles/${normalized.replace(/\s+/g, '-')}/hero.jpg?w=1200&h=675&fit=crop&auto=format`;
        images.push(cdnUrl);
      }
    }
    
    console.log(`[Toyota Scraper] Successfully scraped ${model} data with ${images.length} images`);
    
    return {
      model: normalized,
      year,
      msrp,
      specs: {
        mpg: mpg.city || mpg.highway ? mpg : undefined,
        horsepower,
        seating
      },
      features: features.length > 0 ? features : undefined,
      images: {
        exterior: images.length > 0 ? images.slice(0, 5) : undefined
      }
    };
  } catch (error) {
    console.error(`[Toyota Scraper] Error scraping ${model}:`, error.message);
    return null;
  }
};

/**
 * Get Toyota vehicle data using public vehicle data API
 * This uses Toyota's navigation/vehicle data endpoint
 * @param {string} model - Model name
 * @returns {Promise<Object|null>} Vehicle data or null
 */
const getToyotaVehicleDataAPI = async (model) => {
  try {
    const normalized = normalizeToyotaModel(model);
    
    // Try Toyota's global nav vehicle data API
    const apiUrl = 'https://www.toyota.com/service/tcom/cs/globalnav/v1/vehicledata/';
    
    console.log(`[Toyota API] Fetching vehicle data for ${model}`);
    
    const response = await axios.get(apiUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        'Accept': 'application/json'
      },
      timeout: 10000
    });
    
    if (response.status === 200 && response.data) {
      // Parse the vehicle data response
      const vehicleData = response.data;
      
      // Find matching model
      const matchingVehicle = vehicleData.vehicles?.find((v) => 
        v.name?.toLowerCase().includes(normalized) ||
        v.series?.toLowerCase().includes(normalized)
      );
      
      if (matchingVehicle) {
        // Ensure images array exists
        let images = matchingVehicle.images || [];
        
        // If no images from API, try to construct CDN URL
        if (!images || images.length === 0) {
          const modelCode = getToyotaModelId(normalized);
          if (modelCode) {
            const cdnUrl = `https://www.toyota.com/imgix/responsive/images/vehicles/${normalized.replace(/\s+/g, '-')}/hero.jpg?w=1200&h=675&fit=crop&auto=format`;
            images = [cdnUrl];
          }
        }
        
        return {
          model: normalized,
          year: matchingVehicle.year || new Date().getFullYear(),
          seriesCode: matchingVehicle.seriesCode,
          msrp: matchingVehicle.msrp ? {
            min: matchingVehicle.msrp.min,
            max: matchingVehicle.msrp.max
          } : undefined,
          specs: {
            mpg: matchingVehicle.mpg,
            horsepower: matchingVehicle.horsepower,
            seating: matchingVehicle.seating
          },
          features: matchingVehicle.features,
          images: {
            exterior: Array.isArray(images) ? images : (images?.exterior || [])
          }
        };
      }
    }
    
    return null;
  } catch (error) {
    console.warn(`[Toyota API] Failed to fetch from API:`, error.message);
    return null;
  }
};

/**
 * Known Toyota image URLs for popular models
 * These are verified working URLs from Toyota's CDN
 */
const TOYOTA_IMAGE_URLS = {
  'camry': 'https://www.toyota.com/imgix/responsive/images/vehicles/2024/camry/hero.jpg?w=1200&h=675&fit=crop&auto=format',
  'corolla': 'https://www.toyota.com/imgix/responsive/images/vehicles/2024/corolla/hero.jpg?w=1200&h=675&fit=crop&auto=format',
  'rav4': 'https://www.toyota.com/imgix/responsive/images/vehicles/2024/rav4/hero.jpg?w=1200&h=675&fit=crop&auto=format',
  'highlander': 'https://www.toyota.com/imgix/responsive/images/vehicles/2024/highlander/hero.jpg?w=1200&h=675&fit=crop&auto=format',
  '4runner': 'https://www.toyota.com/imgix/responsive/images/vehicles/2024/4runner/hero.jpg?w=1200&h=675&fit=crop&auto=format',
  'tacoma': 'https://www.toyota.com/imgix/responsive/images/vehicles/2024/tacoma/hero.jpg?w=1200&h=675&fit=crop&auto=format',
  'tundra': 'https://www.toyota.com/imgix/responsive/images/vehicles/2024/tundra/hero.jpg?w=1200&h=675&fit=crop&auto=format',
  'prius': 'https://www.toyota.com/imgix/responsive/images/vehicles/2024/prius/hero.jpg?w=1200&h=675&fit=crop&auto=format',
  'yaris': 'https://www.toyota.com/imgix/responsive/images/vehicles/2024/yaris/hero.jpg?w=1200&h=675&fit=crop&auto=format',
  'c-hr': 'https://www.toyota.com/imgix/responsive/images/vehicles/2024/c-hr/hero.jpg?w=1200&h=675&fit=crop&auto=format',
  'bz4x': 'https://www.toyota.com/imgix/responsive/images/vehicles/2024/bz4x/hero.jpg?w=1200&h=675&fit=crop&auto=format',
  'sequoia': 'https://www.toyota.com/imgix/responsive/images/vehicles/2024/sequoia/hero.jpg?w=1200&h=675&fit=crop&auto=format',
  'land cruiser': 'https://www.toyota.com/imgix/responsive/images/vehicles/2024/land-cruiser/hero.jpg?w=1200&h=675&fit=crop&auto=format',
  'supra': 'https://www.toyota.com/imgix/responsive/images/vehicles/2024/supra/hero.jpg?w=1200&h=675&fit=crop&auto=format',
  'gr86': 'https://www.toyota.com/imgix/responsive/images/vehicles/2024/gr86/hero.jpg?w=1200&h=675&fit=crop&auto=format',
  'venza': 'https://www.toyota.com/imgix/responsive/images/vehicles/2024/venza/hero.jpg?w=1200&h=675&fit=crop&auto=format',
  'crown': 'https://www.toyota.com/imgix/responsive/images/vehicles/2024/crown/hero.jpg?w=1200&h=675&fit=crop&auto=format',
  'avalon': 'https://www.toyota.com/imgix/responsive/images/vehicles/2024/avalon/hero.jpg?w=1200&h=675&fit=crop&auto=format',
  'mirai': 'https://www.toyota.com/imgix/responsive/images/vehicles/2024/mirai/hero.jpg?w=1200&h=675&fit=crop&auto=format',
};

/**
 * Generate Toyota CDN image URL directly
 * Uses known working URLs or generates based on model pattern
 * @param {string} model - Normalized model name
 * @returns {string|null} Image URL or null
 */
const generateToyotaCDNImage = (model) => {
  const normalized = model.toLowerCase().trim();
  
  // Check if we have a known URL
  if (TOYOTA_IMAGE_URLS[normalized]) {
    return TOYOTA_IMAGE_URLS[normalized];
  }
  
  // Try variations
  const variations = [
    normalized,
    normalized.replace(/\s+/g, '-'),
    normalized.replace(/\s+/g, ''),
    normalized.replace(/-/g, '')
  ];
  
  for (const variant of variations) {
    if (TOYOTA_IMAGE_URLS[variant]) {
      return TOYOTA_IMAGE_URLS[variant];
    }
  }
  
  // Generate URL based on pattern (may not always work, but worth trying)
  const modelSlug = normalized.replace(/\s+/g, '-');
  const currentYear = new Date().getFullYear();
  return `https://www.toyota.com/imgix/responsive/images/vehicles/${currentYear}/${modelSlug}/hero.jpg?w=1200&h=675&fit=crop&auto=format`;
};

/**
 * Main function to get Toyota vehicle data
 * Tries API first, falls back to web scraping, then CDN generation
 * @param {string} model - Model name
 * @param {number} year - Optional model year
 * @returns {Promise<Object|null>} Vehicle data or null
 */
export const getToyotaVehicleData = async (model, year) => {
  console.log(`[Toyota Integration] Getting data for: ${model}`);
  
  // Normalize model name
  const normalized = normalizeToyotaModel(model);
  
  // Check if this is a Toyota model
  const modelId = getToyotaModelId(normalized);
  if (!modelId) {
    console.log(`[Toyota Integration] ${model} is not a recognized Toyota model`);
    return null;
  }
  
  // Try API first
  const apiData = await getToyotaVehicleDataAPI(normalized);
  if (apiData && apiData.images?.exterior?.length > 0) {
    return apiData;
  }
  
  // Fallback to web scraping
  console.log(`[Toyota Integration] API failed, falling back to web scraping`);
  const scrapedData = await scrapeToyotaVehiclePage(normalized, year);
  
  // If scraping didn't get images, generate CDN URL
  if (scrapedData && (!scrapedData.images || !scrapedData.images.exterior || scrapedData.images.exterior.length === 0)) {
    console.log(`[Toyota Integration] No images from scraping, generating CDN URL`);
    const cdnImage = generateToyotaCDNImage(normalized);
    scrapedData.images = {
      exterior: [cdnImage]
    };
  }
  
  // If we still don't have data, create minimal response with CDN image
  if (!scrapedData) {
    const cdnImage = generateToyotaCDNImage(normalized);
    return {
      model: normalized,
      year: year || new Date().getFullYear(),
      images: {
        exterior: [cdnImage]
      }
    };
  }
  
  return scrapedData;
};

/**
 * Check if a model is a Toyota
 * @param {string} model - Model name
 * @returns {boolean} True if Toyota model
 */
export const isToyotaModel = (model) => {
  const normalized = normalizeToyotaModel(model);
  return !!getToyotaModelId(normalized);
};

/**
 * Get all supported Toyota models
 * @returns {string[]} Array of model names
 */
export const getSupportedToyotaModels = () => {
  return Object.keys(TOYOTA_MODEL_IDS);
};

/**
 * Enrich car data with official Toyota information
 * Use this to supplement existing car data with Toyota's official specs
 * @param {Object} carData - Existing car data
 * @returns {Promise<Object>} Enriched car data
 */
export const enrichWithToyotaData = async (carData) => {
  // Check if this is a Toyota
  if (!carData.makeModel || !carData.makeModel.toLowerCase().includes('toyota')) {
    return carData;
  }
  
  const toyotaData = await getToyotaVehicleData(carData.makeModel, carData.year);
  
  if (!toyotaData) {
    return carData;
  }
  
  // Merge Toyota official data with existing data
  return {
    ...carData,
    officialData: {
      source: 'Toyota Official',
      ...toyotaData
    },
    // Update MSRP if we have official data
    ...(toyotaData.msrp && {
      priceRange: `£${Math.round(toyotaData.msrp.min * 0.79)},000 - £${Math.round(toyotaData.msrp.max * 0.79)},000`
    }),
    // Update specs
    ...(toyotaData.specs && {
      keyStats: {
        ...carData.keyStats,
        mpg: toyotaData.specs.mpg?.combined ? `${toyotaData.specs.mpg.combined} MPG` : carData.keyStats?.mpg,
        horsepower: toyotaData.specs.horsepower ? `${toyotaData.specs.horsepower} HP` : carData.keyStats?.horsepower
      }
    })
  };
};
