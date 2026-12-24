import puppeteer from 'puppeteer';
import axios from 'axios';
import { randomDelay, getUserAgent } from '../utils/rateLimiter.js';

/**
 * AutoTrader UK image scraper
 * Searches for car listings and extracts high-quality images
 */

const AUTOTRADER_BASE_URL = 'https://www.autotrader.co.uk';

/**
 * Normalize car name for AutoTrader search
 */
const normalizeCarNameForSearch = (carName) => {
  // Remove common suffixes and clean up
  return carName
    .replace(/\s+/g, ' ')
    .trim();
};

/**
 * Scrape image from AutoTrader UK
 * @param {string} carName - Car name (e.g., "Ford Fiesta")
 * @returns {Promise<Object|null>} - Image data with buffer and metadata, or null if not found
 */
export const scrapeAutoTraderImage = async (carName) => {
  let browser = null;
  
  try {
    // Normalize car name for search
    const searchQuery = normalizeCarNameForSearch(carName);
    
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

    // Build search URL
    // AutoTrader search format: /car-search?make=ford&model=fiesta
    const [make, ...modelParts] = searchQuery.split(/\s+/);
    const model = modelParts.join(' ');
    
    const searchUrl = `${AUTOTRADER_BASE_URL}/car-search?make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}&sort=relevance`;
    
    console.log(`[AutoTrader] Searching for: ${carName} at ${searchUrl}`);
    
    // Navigate to search page
    await page.goto(searchUrl, {
      waitUntil: 'networkidle2',
      timeout: 30000
    });

    // Wait for results to load
    await randomDelay(2000, 3000);

    // Try to find the first listing's main image
    // AutoTrader uses various selectors - try multiple approaches
    let imageUrl = null;

    // Method 1: Try to find the first listing card image
    try {
      const firstListingImage = await page.evaluate(() => {
        // Look for common AutoTrader image selectors
        const selectors = [
          'img[data-testid="advert-image"]',
          'img[alt*="car"]',
          '.listing-image img',
          '[data-testid="advert"] img',
          'article img',
          '.at-listing-image img'
        ];

        for (const selector of selectors) {
          const img = document.querySelector(selector);
          if (img && img.src && !img.src.includes('placeholder') && !img.src.includes('data:')) {
            return img.src;
          }
        }

        // Fallback: find any image in the first listing
        const listings = document.querySelectorAll('[data-testid="advert"], article, .listing');
        if (listings.length > 0) {
          const firstListing = listings[0];
          const img = firstListing.querySelector('img');
          if (img && img.src && !img.src.includes('placeholder') && !img.src.includes('data:')) {
            return img.src;
          }
        }

        return null;
      });

      if (firstListingImage) {
        imageUrl = firstListingImage;
      }
    } catch (error) {
      console.warn('[AutoTrader] Error finding image in listing:', error.message);
    }

    // Method 2: If no image found, try clicking on first listing and getting image from detail page
    if (!imageUrl) {
      try {
        const firstListingLink = await page.evaluate(() => {
          const selectors = [
            'a[data-testid="advert-link"]',
            'a[href*="/car-details"]',
            'article a',
            '.listing a'
          ];

          for (const selector of selectors) {
            const link = document.querySelector(selector);
            if (link && link.href) {
              return link.href;
            }
          }
          return null;
        });

        if (firstListingLink) {
          console.log(`[AutoTrader] Opening listing: ${firstListingLink}`);
          await page.goto(firstListingLink, {
            waitUntil: 'networkidle2',
            timeout: 30000
          });
          await randomDelay(2000, 3000);

          // Try to find main image on detail page
          imageUrl = await page.evaluate(() => {
            const selectors = [
              'img[data-testid="main-image"]',
              '.gallery-main img',
              '[data-testid="gallery"] img',
              '.car-image img',
              'main img'
            ];

            for (const selector of selectors) {
              const img = document.querySelector(selector);
              if (img && img.src && !img.src.includes('placeholder') && !img.src.includes('data:')) {
                return img.src;
              }
            }
            return null;
          });
        }
      } catch (error) {
        console.warn('[AutoTrader] Error opening listing:', error.message);
      }
    }

    if (!imageUrl) {
      console.log(`[AutoTrader] No image found for ${carName}`);
      return null;
    }

    // Clean up image URL - remove size parameters to get full resolution
    imageUrl = imageUrl.replace(/[?&]w=\d+/, '').replace(/[?&]h=\d+/, '');

    console.log(`[AutoTrader] Found image URL: ${imageUrl}`);

    // Download the image
    const response = await axios.get(imageUrl, {
      responseType: 'arraybuffer',
      headers: {
        'User-Agent': getUserAgent(),
        'Referer': AUTOTRADER_BASE_URL
      },
      timeout: 30000
    });

    const imageBuffer = Buffer.from(response.data);

    return {
      buffer: imageBuffer,
      sourceUrl: imageUrl,
      source: 'autotrader'
    };

  } catch (error) {
    console.error(`[AutoTrader] Error scraping image for ${carName}:`, error.message);
    return null;
  } finally {
    if (browser) {
      await browser.close();
    }
  }
};
