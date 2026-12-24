import { scrapeVMMRdbImage, isVMMRdbCompatible } from '../scrapers/vmmrdbImageScraper.js';
import { scrapeManufacturerImage } from '../scrapers/manufacturerImageScraper.js';
import { scrapeAutoTraderImage } from '../scrapers/autotraderImageScraper.js';
import { scrapeUKListingsImage } from '../scrapers/ukListingsImageScraper.js';
import { scrapeSimpleImage } from '../scrapers/simpleImageScraper.js';
import { validateAndScoreImage } from '../utils/imageValidator.js';
import { saveImage, imageExists } from './imageDatabaseService.js';
import { randomDelay } from '../utils/rateLimiter.js';

/**
 * Main image scraper service
 * Coordinates scraping from multiple sources and selects the best image
 * 
 * Now includes VMMRdb (Vehicle Make and Model Recognition dataset)
 * - 291,752 images across 9,170 vehicle classes (1950-2016)
 * - High-quality, professionally labeled images
 * - Dataset: https://github.com/faezetta/VMMRdb
 */

/**
 * Source priority order (higher priority = better quality expected)
 */
const SOURCE_PRIORITY = {
  vmmrdb: 4,        // Highest priority - professionally labeled dataset
  manufacturer: 3,  // Very high priority - official images
  autotrader: 2,    // High priority - professional listings
  cinch: 1,         // Medium priority
  cazoo: 1,         // Medium priority
  motorway: 1       // Medium priority
};

/**
 * Scrape image for a car from all available sources
 * Tries sources in priority order and returns the best image found
 * @param {string} carName - Car name (e.g., "Ford Fiesta")
 * @param {boolean} skipExisting - If true, skip if image already exists in database
 * @returns {Promise<Object|null>} - Image result with metadata, or null if not found
 */
export const scrapeCarImage = async (carName, skipExisting = false) => {
  // Check if image already exists
  if (skipExisting && imageExists(carName)) {
    console.log(`[Image Scraper] Image already exists for ${carName}, skipping`);
    return { skipped: true, carName };
  }

  console.log(`[Image Scraper] Starting scrape for: ${carName}`);

  const candidates = [];

  // PRIORITY 1: Try VMMRdb (professionally labeled dataset, 1950-2016)
  if (isVMMRdbCompatible(carName)) {
    try {
      console.log(`[Image Scraper] Trying VMMRdb source for ${carName}...`);
      const vmmrdbResult = await scrapeVMMRdbImage(carName);
      if (vmmrdbResult) {
        const validation = await validateAndScoreImage(vmmrdbResult.buffer);
        if (validation.valid && validation.qualityScore >= 6.0) {
          candidates.push({
            ...vmmrdbResult,
            validation,
            priority: SOURCE_PRIORITY.vmmrdb
          });
          console.log(`[Image Scraper] VMMRdb source found (quality: ${validation.qualityScore.toFixed(1)})`);
        } else {
          console.log(`[Image Scraper] VMMRdb image failed validation: ${validation.error || 'low quality'}`);
        }
      }
      await randomDelay(1000, 2000); // Rate limiting (GitHub has generous limits)
    } catch (error) {
      console.warn(`[Image Scraper] VMMRdb source failed: ${error.message}`);
    }
  }

  // Try manufacturer source first (highest quality)
  try {
    console.log(`[Image Scraper] Trying manufacturer source for ${carName}...`);
    const manufacturerResult = await scrapeManufacturerImage(carName);
    if (manufacturerResult) {
      const validation = await validateAndScoreImage(manufacturerResult.buffer);
      if (validation.valid && validation.qualityScore >= 6.0) {
        candidates.push({
          ...manufacturerResult,
          validation,
          priority: SOURCE_PRIORITY.manufacturer
        });
        console.log(`[Image Scraper] Manufacturer source found (quality: ${validation.qualityScore.toFixed(1)})`);
      } else {
        console.log(`[Image Scraper] Manufacturer image failed validation: ${validation.error || 'low quality'}`);
      }
    }
    await randomDelay(2000, 3000); // Rate limiting
  } catch (error) {
    console.warn(`[Image Scraper] Manufacturer source failed: ${error.message}`);
  }

  // Try AutoTrader (high quality listings)
  try {
    console.log(`[Image Scraper] Trying AutoTrader source for ${carName}...`);
    const autotraderResult = await scrapeAutoTraderImage(carName);
    if (autotraderResult) {
      const validation = await validateAndScoreImage(autotraderResult.buffer);
      if (validation.valid && validation.qualityScore >= 6.0) {
        candidates.push({
          ...autotraderResult,
          validation,
          priority: SOURCE_PRIORITY.autotrader
        });
        console.log(`[Image Scraper] AutoTrader source found (quality: ${validation.qualityScore.toFixed(1)})`);
      } else {
        console.log(`[Image Scraper] AutoTrader image failed validation: ${validation.error || 'low quality'}`);
      }
    }
    await randomDelay(2000, 3000); // Rate limiting
  } catch (error) {
    console.warn(`[Image Scraper] AutoTrader source failed: ${error.message}`);
  }

  // Try UK listing sites (fallback)
  try {
    console.log(`[Image Scraper] Trying UK listings source for ${carName}...`);
    const listingsResult = await scrapeUKListingsImage(carName);
    if (listingsResult) {
      const validation = await validateAndScoreImage(listingsResult.buffer);
      if (validation.valid && validation.qualityScore >= 6.0) {
        candidates.push({
          ...listingsResult,
          validation,
          priority: SOURCE_PRIORITY[listingsResult.source] || 1
        });
        console.log(`[Image Scraper] UK listings source found (quality: ${validation.qualityScore.toFixed(1)})`);
      } else {
        console.log(`[Image Scraper] UK listings image failed validation: ${validation.error || 'low quality'}`);
      }
    }
  } catch (error) {
    console.warn(`[Image Scraper] UK listings source failed: ${error.message}`);
  }

  // Fallback: Try simple scraper (no browser required) if all else fails
  if (candidates.length === 0) {
    try {
      console.log(`[Image Scraper] Trying simple scraper (no browser) for ${carName}...`);
      const simpleResult = await scrapeSimpleImage(carName);
      if (simpleResult) {
        const validation = await validateAndScoreImage(simpleResult.buffer);
        if (validation.valid && validation.qualityScore >= 6.0) {
          candidates.push({
            ...simpleResult,
            validation,
            priority: 1
          });
          console.log(`[Image Scraper] Simple scraper found image (quality: ${validation.qualityScore.toFixed(1)})`);
        }
      }
    } catch (error) {
      console.warn(`[Image Scraper] Simple scraper failed: ${error.message}`);
    }
  }

  // Select best candidate
  if (candidates.length === 0) {
    console.log(`[Image Scraper] No valid images found for ${carName}`);
    return null;
  }

  // Sort by priority first, then by quality score
  candidates.sort((a, b) => {
    if (a.priority !== b.priority) {
      return b.priority - a.priority; // Higher priority first
    }
    return b.validation.qualityScore - a.validation.qualityScore; // Higher quality first
  });

  const bestCandidate = candidates[0];
  console.log(`[Image Scraper] Selected best image for ${carName} from ${bestCandidate.source} (quality: ${bestCandidate.validation.qualityScore.toFixed(1)})`);

  // Save to database
  try {
    saveImage(carName, bestCandidate.buffer, {
      format: bestCandidate.validation.format,
      source: bestCandidate.source,
      sourceUrl: bestCandidate.sourceUrl,
      width: bestCandidate.validation.width,
      height: bestCandidate.validation.height,
      fileSize: bestCandidate.validation.fileSize,
      qualityScore: bestCandidate.validation.qualityScore
    });

    return {
      carName,
      source: bestCandidate.source,
      qualityScore: bestCandidate.validation.qualityScore,
      width: bestCandidate.validation.width,
      height: bestCandidate.validation.height,
      saved: true
    };
  } catch (error) {
    console.error(`[Image Scraper] Failed to save image for ${carName}:`, error.message);
    return null;
  }
};

/**
 * Scrape images for multiple cars
 * @param {string[]} carNames - Array of car names
 * @param {Function} progressCallback - Optional callback for progress updates
 * @returns {Promise<Object>} - Summary of scraping results
 */
export const scrapeMultipleCarImages = async (carNames, progressCallback = null) => {
  const results = {
    total: carNames.length,
    successful: 0,
    failed: 0,
    skipped: 0,
    errors: []
  };

  for (let i = 0; i < carNames.length; i++) {
    const carName = carNames[i];
    const progress = {
      current: i + 1,
      total: carNames.length,
      carName,
      percentage: Math.round(((i + 1) / carNames.length) * 100)
    };

    if (progressCallback) {
      progressCallback(progress);
    }

    try {
      const result = await scrapeCarImage(carName, true); // Skip existing
      
      if (result && result.skipped) {
        results.skipped++;
        console.log(`[${i + 1}/${carNames.length}] Skipped ${carName} (already exists)`);
      } else if (result && result.saved) {
        results.successful++;
        console.log(`[${i + 1}/${carNames.length}] Successfully scraped ${carName} from ${result.source}`);
      } else {
        results.failed++;
        results.errors.push({ carName, error: 'No valid image found' });
        console.log(`[${i + 1}/${carNames.length}] Failed to scrape ${carName}`);
      }
    } catch (error) {
      results.failed++;
      results.errors.push({ carName, error: error.message });
      console.error(`[${i + 1}/${carNames.length}] Error scraping ${carName}:`, error.message);
    }

    // Rate limiting between cars
    if (i < carNames.length - 1) {
      await randomDelay(3000, 5000);
    }
  }

  return results;
};
