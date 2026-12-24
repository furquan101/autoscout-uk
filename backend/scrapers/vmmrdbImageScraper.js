import axios from 'axios';
import sharp from 'sharp';

/**
 * VMMRdb Image Scraper
 * 
 * Integrates with the Vehicle Make and Model Recognition dataset (VMMRdb)
 * Dataset: https://github.com/faezetta/VMMRdb
 * 
 * VMMRdb contains 291,752 images across 9,170 vehicle classes (1950-2016)
 * Each image is labeled with make, model, and production year
 * 
 * Strategy:
 * 1. Use VMMRdb GitHub repo as primary source
 * 2. Parse dataset metadata to find matching vehicle images
 * 3. Download and validate images before saving to database
 */

// VMMRdb GitHub repository URLs
const VMMRDB_BASE_URL = 'https://raw.githubusercontent.com/faezetta/VMMRdb/master';
const VMMRDB_META_URL = `${VMMRDB_BASE_URL}/meta`;

/**
 * Normalize car name to match VMMRdb format
 * VMMRdb uses format: "Make Model Year" (e.g., "Ford Fiesta 2015")
 * @param {string} carName - Input car name (e.g., "Ford Fiesta")
 * @param {number} year - Optional year to include
 * @returns {string} - Normalized name for VMMRdb lookup
 */
const normalizeForVMMRdb = (carName, year = null) => {
  // Remove common suffixes and trim
  const cleaned = carName
    .toLowerCase()
    .replace(/\b(hatchback|sedan|coupe|wagon|estate|suv|mpv)\b/gi, '')
    .trim();
  
  const parts = cleaned.split(/\s+/);
  
  // Extract make (first word) and model (remaining words)
  if (parts.length >= 2) {
    const make = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
    const model = parts.slice(1).map(p => 
      p.charAt(0).toUpperCase() + p.slice(1)
    ).join(' ');
    
    if (year) {
      return `${make} ${model} ${year}`;
    }
    return `${make} ${model}`;
  }
  
  return carName;
};

/**
 * Extract year from car name if present
 * @param {string} carName - Car name (may contain year)
 * @returns {number|null} - Extracted year or null
 */
const extractYear = (carName) => {
  const yearMatch = carName.match(/\b(19[5-9]\d|20[0-2]\d)\b/);
  return yearMatch ? parseInt(yearMatch[1]) : null;
};

/**
 * Search VMMRdb metadata for matching vehicle
 * Uses fuzzy matching to find closest match
 * @param {string} carName - Car name to search for
 * @returns {Promise<Object|null>} - Match result with image paths
 */
const searchVMMRdbMetadata = async (carName) => {
  try {
    // Extract year if present in query
    const year = extractYear(carName);
    const baseCarName = carName.replace(/\b(19[5-9]\d|20[0-2]\d)\b/g, '').trim();
    
    // Normalize for VMMRdb format
    const searchQuery = normalizeForVMMRdb(baseCarName, year);
    
    console.log(`[VMMRdb] Searching for: "${searchQuery}"`);
    
    // VMMRdb uses a hierarchical structure: Make/Model/Year
    // Try to fetch metadata file (this would need actual VMMRdb download)
    // For now, we'll use a fallback strategy with direct image URLs
    
    // Strategy: Try multiple year ranges if year not specified
    const yearsToTry = year ? [year] : [2016, 2015, 2014, 2013, 2012, 2011, 2010];
    
    const [make, ...modelParts] = searchQuery.split(/\s+/);
    const model = modelParts.filter(p => !/^\d{4}$/.test(p)).join(' ');
    
    for (const tryYear of yearsToTry) {
      const possiblePaths = [
        // Try different naming conventions
        `${make}/${model}/${tryYear}`,
        `${make}/${model.replace(/\s+/g, '_')}/${tryYear}`,
        `${make}/${model.replace(/\s+/g, '-')}/${tryYear}`,
      ];
      
      for (const path of possiblePaths) {
        try {
          // Check if images exist at this path
          const testUrl = `${VMMRDB_BASE_URL}/images/${path}/1.jpg`;
          const response = await axios.head(testUrl, { timeout: 5000 });
          
          if (response.status === 200) {
            console.log(`[VMMRdb] Found match at: ${path}`);
            return {
              basePath: `${VMMRDB_BASE_URL}/images/${path}`,
              make,
              model,
              year: tryYear,
              matchQuality: year === tryYear ? 'exact' : 'fuzzy'
            };
          }
        } catch (err) {
          // Continue trying other paths
          continue;
        }
      }
    }
    
    console.log(`[VMMRdb] No match found for "${searchQuery}"`);
    return null;
  } catch (error) {
    console.error(`[VMMRdb] Metadata search error:`, error.message);
    return null;
  }
};

/**
 * Download image from VMMRdb GitHub repository
 * @param {string} imageUrl - Full URL to image
 * @returns {Promise<Buffer|null>} - Image buffer or null
 */
const downloadVMMRdbImage = async (imageUrl) => {
  try {
    console.log(`[VMMRdb] Downloading image from: ${imageUrl}`);
    
    const response = await axios.get(imageUrl, {
      responseType: 'arraybuffer',
      timeout: 15000, // 15 second timeout
      headers: {
        'User-Agent': 'AutoScout-Image-Scraper/1.0',
        'Accept': 'image/*'
      }
    });
    
    if (response.status === 200 && response.data) {
      const buffer = Buffer.from(response.data);
      console.log(`[VMMRdb] Downloaded image: ${buffer.length} bytes`);
      return buffer;
    }
    
    return null;
  } catch (error) {
    console.error(`[VMMRdb] Download error:`, error.message);
    return null;
  }
};

/**
 * Select best image from VMMRdb for a vehicle
 * VMMRdb typically has multiple images per vehicle
 * We'll try to get the best quality front/side view
 * @param {Object} matchResult - Result from searchVMMRdbMetadata
 * @returns {Promise<Buffer|null>} - Best image buffer or null
 */
const selectBestVMMRdbImage = async (matchResult) => {
  if (!matchResult || !matchResult.basePath) {
    return null;
  }
  
  // VMMRdb typically has images numbered 1.jpg, 2.jpg, etc.
  // Try first 5 images and select the best one (highest quality, best aspect ratio)
  const candidates = [];
  
  for (let i = 1; i <= 5; i++) {
    try {
      const imageUrl = `${matchResult.basePath}/${i}.jpg`;
      const buffer = await downloadVMMRdbImage(imageUrl);
      
      if (buffer) {
        // Analyze image quality using sharp
        const metadata = await sharp(buffer).metadata();
        
        // Score based on resolution and aspect ratio
        // Prefer landscape images (side/front views)
        const aspectRatio = metadata.width / metadata.height;
        const resolutionScore = (metadata.width * metadata.height) / 1000000; // Megapixels
        const aspectScore = aspectRatio >= 1.2 && aspectRatio <= 1.8 ? 2 : 1;
        
        const totalScore = resolutionScore * aspectScore;
        
        candidates.push({
          buffer,
          metadata,
          score: totalScore,
          index: i
        });
        
        console.log(`[VMMRdb] Image ${i}: ${metadata.width}x${metadata.height}, score: ${totalScore.toFixed(2)}`);
      }
    } catch (error) {
      // Image doesn't exist or failed to download
      if (i === 1) {
        // If first image fails, no point trying others
        console.warn(`[VMMRdb] First image failed, skipping others`);
        break;
      }
    }
  }
  
  if (candidates.length === 0) {
    return null;
  }
  
  // Sort by score and return best
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  
  console.log(`[VMMRdb] Selected image ${best.index} as best (${best.metadata.width}x${best.metadata.height})`);
  return best.buffer;
};

/**
 * Main scraper function - scrape image from VMMRdb
 * @param {string} carName - Car name (e.g., "Ford Fiesta 2015")
 * @returns {Promise<Object|null>} - Image result or null
 */
export const scrapeVMMRdbImage = async (carName) => {
  try {
    console.log(`[VMMRdb Scraper] Starting scrape for: ${carName}`);
    
    // Search metadata for matching vehicle
    const matchResult = await searchVMMRdbMetadata(carName);
    
    if (!matchResult) {
      console.log(`[VMMRdb Scraper] No VMMRdb match found for ${carName}`);
      return null;
    }
    
    // Select and download best image
    const imageBuffer = await selectBestVMMRdbImage(matchResult);
    
    if (!imageBuffer) {
      console.log(`[VMMRdb Scraper] Failed to download image for ${carName}`);
      return null;
    }
    
    // Return result in standard format
    return {
      buffer: imageBuffer,
      source: 'vmmrdb',
      sourceUrl: `${matchResult.basePath}`,
      metadata: {
        make: matchResult.make,
        model: matchResult.model,
        year: matchResult.year,
        matchQuality: matchResult.matchQuality
      }
    };
  } catch (error) {
    console.error(`[VMMRdb Scraper] Error scraping ${carName}:`, error.message);
    return null;
  }
};

/**
 * Check if VMMRdb likely has images for a vehicle
 * Uses year range (1950-2016) as quick filter
 * @param {string} carName - Car name
 * @returns {boolean} - True if VMMRdb might have this vehicle
 */
export const isVMMRdbCompatible = (carName) => {
  const year = extractYear(carName);
  
  // VMMRdb covers 1950-2016
  if (year) {
    return year >= 1950 && year <= 2016;
  }
  
  // If no year specified, assume it might be compatible
  // (we'll try recent years in search)
  return true;
};
