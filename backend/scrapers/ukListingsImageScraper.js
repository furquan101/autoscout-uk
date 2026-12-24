import puppeteer from 'puppeteer';
import axios from 'axios';
import { randomDelay, getUserAgent } from '../utils/rateLimiter.js';

/**
 * UK car listing sites image scraper
 * Scrapes from Cinch, Cazoo, and Motorway
 */

const LISTING_SITES = {
  cinch: {
    baseUrl: 'https://www.cinch.co.uk',
    searchPath: '/used-cars'
  },
  cazoo: {
    baseUrl: 'https://www.cazoo.co.uk',
    searchPath: '/used-cars'
  },
  motorway: {
    baseUrl: 'https://motorway.co.uk',
    searchPath: '/used-cars'
  }
};

/**
 * Extract make and model from car name
 */
const parseCarName = (carName) => {
  const parts = carName.trim().split(/\s+/);
  const make = parts[0].toLowerCase();
  const model = parts.slice(1).join(' ').toLowerCase();
  return { make, model };
};

/**
 * Scrape image from Cinch
 */
const scrapeCinchImage = async (page, carName) => {
  try {
    const { make, model } = parseCarName(carName);
    const searchUrl = `${LISTING_SITES.cinch.baseUrl}${LISTING_SITES.cinch.searchPath}?make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}`;
    
    console.log(`[Cinch] Searching: ${searchUrl}`);
    
    await page.goto(searchUrl, {
      waitUntil: 'networkidle2',
      timeout: 30000
    });

    await randomDelay(2000, 3000);

    const imageUrl = await page.evaluate(() => {
      // Cinch uses various selectors
      const selectors = [
        'img[data-testid*="image"]',
        '.car-image img',
        '.listing-image img',
        'article img',
        '[data-testid="car-card"] img'
      ];

      for (const selector of selectors) {
        const img = document.querySelector(selector);
        if (img && img.src && !img.src.includes('placeholder') && !img.src.includes('data:')) {
          return img.src;
        }
      }
      return null;
    });

    if (imageUrl) {
      const response = await axios.get(imageUrl, {
        responseType: 'arraybuffer',
        headers: { 'User-Agent': getUserAgent(), 'Referer': LISTING_SITES.cinch.baseUrl },
        timeout: 30000
      });
      return {
        buffer: Buffer.from(response.data),
        sourceUrl: imageUrl,
        source: 'cinch'
      };
    }
  } catch (error) {
    console.warn(`[Cinch] Error: ${error.message}`);
  }
  return null;
};

/**
 * Scrape image from Cazoo
 */
const scrapeCazooImage = async (page, carName) => {
  try {
    const { make, model } = parseCarName(carName);
    const searchUrl = `${LISTING_SITES.cazoo.baseUrl}${LISTING_SITES.cazoo.searchPath}?make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}`;
    
    console.log(`[Cazoo] Searching: ${searchUrl}`);
    
    await page.goto(searchUrl, {
      waitUntil: 'networkidle2',
      timeout: 30000
    });

    await randomDelay(2000, 3000);

    const imageUrl = await page.evaluate(() => {
      // Cazoo selectors
      const selectors = [
        'img[data-testid*="image"]',
        '.car-image img',
        '.vehicle-image img',
        'article img',
        '[data-testid="vehicle-card"] img'
      ];

      for (const selector of selectors) {
        const img = document.querySelector(selector);
        if (img && img.src && !img.src.includes('placeholder') && !img.src.includes('data:')) {
          return img.src;
        }
      }
      return null;
    });

    if (imageUrl) {
      const response = await axios.get(imageUrl, {
        responseType: 'arraybuffer',
        headers: { 'User-Agent': getUserAgent(), 'Referer': LISTING_SITES.cazoo.baseUrl },
        timeout: 30000
      });
      return {
        buffer: Buffer.from(response.data),
        sourceUrl: imageUrl,
        source: 'cazoo'
      };
    }
  } catch (error) {
    console.warn(`[Cazoo] Error: ${error.message}`);
  }
  return null;
};

/**
 * Scrape image from Motorway
 */
const scrapeMotorwayImage = async (page, carName) => {
  try {
    const { make, model } = parseCarName(carName);
    const searchUrl = `${LISTING_SITES.motorway.baseUrl}${LISTING_SITES.motorway.searchPath}?make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}`;
    
    console.log(`[Motorway] Searching: ${searchUrl}`);
    
    await page.goto(searchUrl, {
      waitUntil: 'networkidle2',
      timeout: 30000
    });

    await randomDelay(2000, 3000);

    const imageUrl = await page.evaluate(() => {
      // Motorway selectors
      const selectors = [
        'img[data-testid*="image"]',
        '.car-image img',
        '.listing-image img',
        'article img',
        '.vehicle-card img'
      ];

      for (const selector of selectors) {
        const img = document.querySelector(selector);
        if (img && img.src && !img.src.includes('placeholder') && !img.src.includes('data:')) {
          return img.src;
        }
      }
      return null;
    });

    if (imageUrl) {
      const response = await axios.get(imageUrl, {
        responseType: 'arraybuffer',
        headers: { 'User-Agent': getUserAgent(), 'Referer': LISTING_SITES.motorway.baseUrl },
        timeout: 30000
      });
      return {
        buffer: Buffer.from(response.data),
        sourceUrl: imageUrl,
        source: 'motorway'
      };
    }
  } catch (error) {
    console.warn(`[Motorway] Error: ${error.message}`);
  }
  return null;
};

/**
 * Scrape image from UK listing sites
 * Tries all three sites and returns first successful result
 * @param {string} carName - Car name (e.g., "Ford Fiesta")
 * @returns {Promise<Object|null>} - Image data with buffer and metadata, or null if not found
 */
export const scrapeUKListingsImage = async (carName) => {
  let browser = null;
  
  try {
    // Launch browser using system Chrome
    const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    browser = await puppeteer.launch({
      headless: 'new',
      executablePath: chromePath,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-software-rasterizer'
      ]
    });
    
    const page = await browser.newPage();
    await page.setUserAgent(getUserAgent());
    await page.setViewport({ width: 1920, height: 1080 });

    // Try Cinch first
    const cinchResult = await scrapeCinchImage(page, carName);
    if (cinchResult) {
      return cinchResult;
    }

    // Try Cazoo
    const cazooResult = await scrapeCazooImage(page, carName);
    if (cazooResult) {
      return cazooResult;
    }

    // Try Motorway
    const motorwayResult = await scrapeMotorwayImage(page, carName);
    if (motorwayResult) {
      return motorwayResult;
    }

    console.log(`[UK Listings] No image found for ${carName} from any listing site`);
    return null;

  } catch (error) {
    console.error(`[UK Listings] Error scraping image for ${carName}:`, error.message);
    return null;
  } finally {
    if (browser) {
      await browser.close();
    }
  }
};
