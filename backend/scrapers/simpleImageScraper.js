import axios from 'axios';
import * as cheerio from 'cheerio';
import { getUserAgent, randomDelay } from '../utils/rateLimiter.js';

/**
 * Simple image scraper using axios and cheerio (no browser required)
 * This is a fallback when Puppeteer doesn't work
 */

/**
 * Search for car images using Google Image Search API or direct URL patterns
 * Since we can't use Puppeteer, we'll use a simpler approach with known image sources
 */
export const scrapeSimpleImage = async (carName) => {
  try {
    const { make, model } = parseCarName(carName);
    
    // Try multiple strategies without browser
    
    // Strategy 1: Try manufacturer press/media URLs directly
    const manufacturerImage = await tryManufacturerDirectUrl(make, model);
    if (manufacturerImage) {
      return manufacturerImage;
    }
    
    await randomDelay(1000, 2000);
    
    // Strategy 2: Try AutoTrader API or direct image URLs
    const autotraderImage = await tryAutoTraderDirect(make, model);
    if (autotraderImage) {
      return autotraderImage;
    }
    
    await randomDelay(1000, 2000);
    
    // Strategy 3: Use Unsplash/Pexels as fallback (via direct API if available)
    // This would require API keys, so we'll skip for now
    
    return null;
  } catch (error) {
    console.error(`[Simple Scraper] Error for ${carName}:`, error.message);
    return null;
  }
};

/**
 * Parse car name into make and model
 */
const parseCarName = (carName) => {
  const parts = carName.trim().split(/\s+/);
  const make = parts[0].toLowerCase();
  const model = parts.slice(1).join(' ').toLowerCase();
  return { make, model };
};

/**
 * Try to get image from manufacturer using known URL patterns
 */
const tryManufacturerDirectUrl = async (make, model) => {
  // Some manufacturers have predictable media URLs
  // This is a simplified approach - in production, you'd maintain a mapping
  const modelSlug = model.replace(/\s+/g, '-').toLowerCase();
  
  // Example patterns (these may not work for all manufacturers)
  const patterns = [
    `https://www.${make}.co.uk/media/${modelSlug}`,
    `https://www.${make}.com/media/${modelSlug}`,
  ];
  
  // For now, return null as this requires specific knowledge of each manufacturer's structure
  return null;
};

/**
 * Try AutoTrader using their search API or HTML scraping
 */
const tryAutoTraderDirect = async (make, model) => {
  try {
    // AutoTrader search page - try to get HTML and parse
    const searchUrl = `https://www.autotrader.co.uk/car-search?make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}`;
    
    const response = await axios.get(searchUrl, {
      headers: {
        'User-Agent': getUserAgent(),
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      },
      timeout: 10000
    });
    
    const $ = cheerio.load(response.data);
    
    // Try to find image in the HTML
    const imageSelectors = [
      'img[data-testid="advert-image"]',
      '.listing-image img',
      'article img',
      '[data-testid="advert"] img'
    ];
    
    for (const selector of imageSelectors) {
      const img = $(selector).first();
      if (img.length) {
        let src = img.attr('src') || img.attr('data-src') || img.attr('data-lazy-src');
        if (src && !src.includes('placeholder') && !src.includes('data:')) {
          // Make URL absolute if relative
          if (src.startsWith('//')) {
            src = 'https:' + src;
          } else if (src.startsWith('/')) {
            src = 'https://www.autotrader.co.uk' + src;
          }
          
          // Download the image
          try {
            const imageResponse = await axios.get(src, {
              responseType: 'arraybuffer',
              headers: { 'User-Agent': getUserAgent() },
              timeout: 10000
            });
            
            return {
              buffer: Buffer.from(imageResponse.data),
              sourceUrl: src,
              source: 'autotrader'
            };
          } catch (err) {
            continue; // Try next image
          }
        }
      }
    }
  } catch (error) {
    // AutoTrader might block direct access or require JavaScript
    console.warn(`[Simple Scraper] AutoTrader direct access failed: ${error.message}`);
  }
  
  return null;
};
