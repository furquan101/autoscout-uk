import puppeteer from 'puppeteer';
import axios from 'axios';
import { randomDelay, getUserAgent } from '../utils/rateLimiter.js';

/**
 * Manufacturer website image scraper
 * Scrapes official car images from manufacturer websites
 */

/**
 * Map car makes to manufacturer website URLs
 */
const MANUFACTURER_WEBSITES = {
  'ford': 'https://www.ford.co.uk',
  'vauxhall': 'https://www.vauxhall.co.uk',
  'volkswagen': 'https://www.volkswagen.co.uk',
  'nissan': 'https://www.nissan.co.uk',
  'mercedes': 'https://www.mercedes-benz.co.uk',
  'bmw': 'https://www.bmw.co.uk',
  'audi': 'https://www.audi.co.uk',
  'toyota': 'https://www.toyota.co.uk',
  'hyundai': 'https://www.hyundai.co.uk',
  'kia': 'https://www.kia.co.uk',
  'skoda': 'https://www.skoda.co.uk',
  'seat': 'https://www.seat.co.uk',
  'peugeot': 'https://www.peugeot.co.uk',
  'citroen': 'https://www.citroen.co.uk',
  'renault': 'https://www.renault.co.uk',
  'fiat': 'https://www.fiat.co.uk',
  'suzuki': 'https://www.suzuki.co.uk',
  'mini': 'https://www.mini.co.uk',
  'lexus': 'https://www.lexus.co.uk',
  'jaguar': 'https://www.jaguar.co.uk',
  'land rover': 'https://www.landrover.co.uk',
  'range rover': 'https://www.landrover.co.uk',
  'tesla': 'https://www.tesla.com',
  'porsche': 'https://www.porsche.com',
  'volvo': 'https://www.volvocars.com/uk',
  'honda': 'https://www.honda.co.uk',
  'mazda': 'https://www.mazda.co.uk',
  'mg': 'https://www.mg.co.uk',
  'cupra': 'https://www.cupraofficial.co.uk',
  'polestar': 'https://www.polestar.com/uk',
  'dacia': 'https://www.dacia.co.uk'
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
 * Build search URL for manufacturer website
 */
const buildManufacturerSearchUrl = (make, model, baseUrl) => {
  // Different manufacturers have different URL patterns
  // Try common patterns
  
  // Pattern 1: /cars/{model}
  // Pattern 2: /vehicles/{model}
  // Pattern 3: /models/{model}
  // Pattern 4: /{model}
  
  const modelSlug = model
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
  
  const patterns = [
    `${baseUrl}/cars/${modelSlug}`,
    `${baseUrl}/vehicles/${modelSlug}`,
    `${baseUrl}/models/${modelSlug}`,
    `${baseUrl}/${modelSlug}`,
    `${baseUrl}/new-cars/${modelSlug}`,
    `${baseUrl}/car-range/${modelSlug}`
  ];
  
  return patterns;
};

/**
 * Scrape image from manufacturer website
 * @param {string} carName - Car name (e.g., "Ford Fiesta")
 * @returns {Promise<Object|null>} - Image data with buffer and metadata, or null if not found
 */
export const scrapeManufacturerImage = async (carName) => {
  let browser = null;
  
  try {
    const { make, model } = parseCarName(carName);
    const baseUrl = MANUFACTURER_WEBSITES[make];
    
    if (!baseUrl) {
      console.log(`[Manufacturer] No website found for make: ${make}`);
      return null;
    }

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

    // Try different URL patterns
    const searchUrls = buildManufacturerSearchUrl(make, model, baseUrl);
    let imageUrl = null;
    let workingUrl = null;

    for (const url of searchUrls) {
      try {
        console.log(`[Manufacturer] Trying URL: ${url}`);
        
        await page.goto(url, {
          waitUntil: 'networkidle2',
          timeout: 20000
        });

        await randomDelay(2000, 3000);

        // Try to find car image on page
        const foundImage = await page.evaluate(() => {
          // Common selectors for manufacturer car images
          const selectors = [
            'img[alt*="car"]',
            'img[alt*="model"]',
            '.hero-image img',
            '.car-image img',
            '.model-image img',
            '.gallery img',
            'main img',
            '[data-testid*="image"] img',
            '.media img',
            'picture img'
          ];

          for (const selector of selectors) {
            const images = document.querySelectorAll(selector);
            for (const img of images) {
              if (img.src && 
                  !img.src.includes('placeholder') && 
                  !img.src.includes('data:') &&
                  !img.src.includes('logo') &&
                  !img.src.includes('icon') &&
                  (img.naturalWidth > 400 || img.width > 400)) {
                return img.src;
              }
            }
          }

          // Fallback: find largest image on page
          const allImages = Array.from(document.querySelectorAll('img'));
          const validImages = allImages.filter(img => 
            img.src && 
            !img.src.includes('placeholder') &&
            !img.src.includes('data:') &&
            !img.src.includes('logo') &&
            !img.src.includes('icon') &&
            (img.naturalWidth > 400 || img.width > 400)
          );

          if (validImages.length > 0) {
            // Sort by size and return largest
            validImages.sort((a, b) => {
              const sizeA = (a.naturalWidth || a.width) * (a.naturalHeight || a.height);
              const sizeB = (b.naturalWidth || b.width) * (b.naturalHeight || b.height);
              return sizeB - sizeA;
            });
            return validImages[0].src;
          }

          return null;
        });

        if (foundImage) {
          imageUrl = foundImage;
          workingUrl = url;
          break;
        }
      } catch (error) {
        // URL didn't work, try next pattern
        continue;
      }
    }

    if (!imageUrl) {
      console.log(`[Manufacturer] No image found for ${carName}`);
      return null;
    }

    // Clean up image URL - try to get full resolution
    imageUrl = imageUrl.replace(/[?&]w=\d+/, '').replace(/[?&]h=\d+/, '');
    imageUrl = imageUrl.replace(/\/thumb\//, '/').replace(/\/small\//, '/');
    imageUrl = imageUrl.replace(/\/medium\//, '/').replace(/\/large\//, '/');

    console.log(`[Manufacturer] Found image URL: ${imageUrl} from ${workingUrl}`);

    // Download the image
    const response = await axios.get(imageUrl, {
      responseType: 'arraybuffer',
      headers: {
        'User-Agent': getUserAgent(),
        'Referer': workingUrl || baseUrl
      },
      timeout: 30000
    });

    const imageBuffer = Buffer.from(response.data);

    return {
      buffer: imageBuffer,
      sourceUrl: imageUrl,
      source: 'manufacturer'
    };

  } catch (error) {
    console.error(`[Manufacturer] Error scraping image for ${carName}:`, error.message);
    return null;
  } finally {
    if (browser) {
      await browser.close();
    }
  }
};
