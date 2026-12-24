import express from 'express';
import cors from 'cors';
import compression from 'compression';
import dotenv from 'dotenv';
import { createServer } from 'net';
import { getTopCars, getWorstCars, getPrecomputedTopCars, getPrecomputedWorstCars } from './services/carRankingService.js';
import { getImage, initDatabase } from './services/imageDatabaseService.js';
import { getToyotaVehicleData, isToyotaModel, enrichWithToyotaData } from './services/toyotaDataService.js';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readFileSync, existsSync } from 'fs';
import { securityHeaders, apiLimiter, carReportLimiter, imageLimiter, errorHandler, requestSizeLimiter } from './middleware/security.js';
import { sanitizeCarName, isValidCarName, validateEnvVars, isValidPort } from './utils/security.js';
import { startScheduler, getSchedulerStatus } from './utils/scheduler.js';
import { initFuelPrices } from './services/fuelPriceService.js';
import { getTop500UKCars } from './utils/carDatabase.js';
import { lookupWLTP } from './services/wltpLookup.js';
import { getFuelPrices } from './services/fuelPriceService.js';
import { judgeVerdict } from './services/priceJudge.js';
import { sendFeedbackEmail } from './services/emailService.js';
import { getMOTHistoryByVRM } from './services/motHistoryAPI.js';
import { calculateReliabilityScore } from './services/reliabilityEngine.js';
import { resolveGeneration, generationRepresentativeYear } from './utils/generationResolver.js';
import { normalizeDvsaModel, carNameToSlug } from './utils/normalizeDvsaModel.js';

// Get current directory for ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);


// Load .env from backend directory, then try root directory
dotenv.config({ path: join(__dirname, '.env') });
dotenv.config({ path: join(__dirname, '..', '.env') }); // Also try root .env

// Validate environment variables
try {
  validateEnvVars();
} catch (error) {
  console.error('Environment validation failed:', error.message);
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || process.env.BACKEND_PORT || 3001;

// Load DVSA MOT pass rates once at startup
let dvsaMotPassRates = {};
try {
  const motPath = join(__dirname, 'data', 'motPassRates.json');
  const motData = JSON.parse(readFileSync(motPath, 'utf8'));
  dvsaMotPassRates = motData.data || {};
} catch (e) {
  console.warn('⚠️  Could not load motPassRates.json for DVSA endpoint');
}

// Load insurance groups for quick-stats endpoint
let insuranceGroupsQuick = { models: {}, brandFallbacks: {} };
try {
  const insPath = join(__dirname, 'data', 'insuranceGroups.json');
  insuranceGroupsQuick = JSON.parse(readFileSync(insPath, 'utf8'));
} catch (e) {
  console.warn('⚠️  Could not load insuranceGroups.json for quick-stats endpoint');
}

// Load generation data once at startup for generation-based cache resolution
let _carGenerations = {};
try {
  const genPath = join(__dirname, '..', 'data', 'carGenerations.json');
  if (existsSync(genPath)) {
    _carGenerations = JSON.parse(readFileSync(genPath, 'utf8'));
    console.log(`✅ Loaded carGenerations.json: ${Object.keys(_carGenerations).length} cars`);
  }
} catch (e) {
  console.warn('⚠️ Could not load carGenerations.json:', e.message);
}

// Validate port
if (!isValidPort(PORT)) {
  console.error(`Invalid port: ${PORT}. Port must be between 1 and 65535.`);
  process.exit(1);
}

// Initialize database
try {
  initDatabase();
} catch (error) {
  console.error('Database initialization error:', error.message);
  throw error;
}

// Gzip compression — compresses all JSON/text responses before sending.
// Car report JSON (10-50 KB) typically compresses to 2-5 KB (10× smaller).
app.use(compression());

// Security middleware (must be before other middleware)
app.use(securityHeaders);
app.use(requestSizeLimiter);

// CORS configuration - restrict to known origins in production
const corsOptions = {
  origin: process.env.NODE_ENV === 'production' 
    ? (process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : ['http://localhost:5173'])
    : true, // Allow all origins in development
  credentials: true,
  optionsSuccessStatus: 200
};
app.use(cors(corsOptions));

// Body parser with size limits
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Serve scraped car images as static files
const scrapedImagesPath = join(__dirname, '..', 'scraped_images');
app.use('/scraped-images', express.static(scrapedImagesPath, {
  maxAge: '1d', // Cache for 1 day
  etag: true,
  lastModified: true
}));

// Serve the public/cache manifest so the deck.html autocomplete works
// when the page is opened via file:// or hosted separately from the frontend.
app.use('/cache', express.static(join(__dirname, '..', 'public', 'cache'), {
  maxAge: '1h',
  etag: true,
}));

// Health check endpoint
app.get('/health', async (req, res) => {
  let schedulerStatus;
  try {
    schedulerStatus = getSchedulerStatus();
  } catch {
    schedulerStatus = { error: 'unavailable' };
  }
  const { getCacheStats } = await import('./utils/cache.js');
  const cacheStats = getCacheStats();
  res.json({
    status: 'ok',
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    cache: { files: cacheStats.keys, expired: cacheStats.expired },
    scheduler: schedulerStatus,
    memory: {
      heapUsedMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      rss: Math.round(process.memoryUsage().rss / 1024 / 1024)
    }
  });
});

// Backward compatibility alias
const getTop100UKCars = () => getTop500UKCars();

// Cache status endpoint (shows pre-generated reports)
app.get('/api/cache-status', apiLimiter, async (req, res, next) => {
  try {
    const { hasCache, getCache, getCacheStats } = await import('./utils/cache.js');
    
    // Check status of top and worst cars (weekly recommendations)
    const topCarsResponse = await getTopCars();
    const worstCarsResponse = await getWorstCars();
    
    const topCars = topCarsResponse.cars || [];
    const worstCars = worstCarsResponse.cars || [];
    
    // Get TOP_100_UK_CARS
    const top100Cars = await getTop100UKCars();
    
    // Combine all cars to check
    const weeklyCars = [...topCars, ...worstCars].map(car => car.name);
    const allCarsToCheck = [...new Set([...weeklyCars, ...top100Cars])];
    
    // Check which cars have cached reports (with name variations)
    const cachedCars = [];
    const missingCars = [];
    
    for (const carName of allCarsToCheck) {
      const nameVariations = generateNameVariations(carName);
      let found = false;
      
      for (const variation of nameVariations) {
        const cacheKey = `car_report_${variation}`;
        if (hasCache(cacheKey)) {
          const cachedReport = getCache(cacheKey);
          cachedCars.push({
            name: carName,
            matchedVariation: variation,
            generatedAt: cachedReport.generatedAt || 'unknown'
          });
          found = true;
          break;
        }
      }
      
      if (!found) {
        missingCars.push(carName);
      }
    }
    
    // Calculate cache hit rates
    const weeklyCacheHitRate = weeklyCars.length > 0 
      ? (cachedCars.filter(c => weeklyCars.includes(c.name)).length / weeklyCars.length * 100).toFixed(1)
      : 0;
    
    const top100CacheHitRate = top100Cars.length > 0
      ? (cachedCars.filter(c => top100Cars.includes(c.name)).length / top100Cars.length * 100).toFixed(1)
      : 0;
    
    const overallCacheHitRate = allCarsToCheck.length > 0 
      ? (cachedCars.length / allCarsToCheck.length * 100).toFixed(1)
      : 0;
    
    // Get cache statistics
    const cacheStats = getCacheStats();
    
    res.json({
      status: 'ok',
      summary: {
        totalCarsChecked: allCarsToCheck.length,
        cachedReports: cachedCars.length,
        missingReports: missingCars.length,
        overallCacheHitRate: `${overallCacheHitRate}%`,
        weeklyCacheHitRate: `${weeklyCacheHitRate}%`,
        top100CacheHitRate: `${top100CacheHitRate}%`
      },
      breakdown: {
        topCarsCount: topCars.length,
        worstCarsCount: worstCars.length,
        top100CarsCount: top100Cars.length
      },
      cacheStats: {
        keys: cacheStats.keys || 0,
        hits: cacheStats.hits || 0,
        misses: cacheStats.misses || 0,
        hitRate: cacheStats.hits && (cacheStats.hits + cacheStats.misses) > 0
          ? ((cacheStats.hits / (cacheStats.hits + cacheStats.misses)) * 100).toFixed(1) + '%'
          : '0%'
      },
      cachedCars: cachedCars.slice(0, 50), // Limit to first 50 for response size
      missingCars: missingCars.slice(0, 50), // Limit to first 50 for response size
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    next(error);
  }
});

// Main endpoint: Get top 10 cars (from pre-computed data)
app.get('/api/top-cars', apiLimiter, async (req, res, next) => {
  try {
    const topCars = await getPrecomputedTopCars();
    res.json(topCars);
  } catch (error) {
    next(error); // Pass to error handler
  }
});

// Endpoint: Get worst 10 cars (from pre-computed data)
app.get('/api/worst-cars', apiLimiter, async (req, res, next) => {
  try {
    const worstCars = await getPrecomputedWorstCars();
    res.json(worstCars);
  } catch (error) {
    next(error); // Pass to error handler
  }
});

// Endpoint: Get cars by budget range
app.get('/api/cars-by-budget', apiLimiter, async (req, res, next) => {
  try {
    const budgetParam = req.query.budget;
    
    if (!budgetParam) {
      return res.status(400).json({
        error: 'Budget parameter is required',
        example: '/api/cars-by-budget?budget=10000-12500'
      });
    }

    // Parse budget parameter to get min/max values
    let minPrice = 0;
    let maxPrice = Infinity;
    let budgetLabel = String(budgetParam);

    // Parse different budget formats
    if (budgetParam === 'any' || budgetParam === 'Any') {
      // No filtering - return all cars
      minPrice = 0;
      maxPrice = Infinity;
      budgetLabel = 'Any';
    } else if (budgetParam.startsWith('under-')) {
      // Format: "under-2500"
      maxPrice = parseInt(budgetParam.replace('under-', ''));
      budgetLabel = `Under £${maxPrice.toLocaleString('en-GB')}`;
    } else if (budgetParam.startsWith('over-')) {
      // Format: "over-75000"
      minPrice = parseInt(budgetParam.replace('over-', ''));
      budgetLabel = `Over £${minPrice.toLocaleString('en-GB')}`;
    } else if (budgetParam.includes('-')) {
      // Format: "10000-12500"
      const parts = budgetParam.split('-');
      if (parts.length === 2) {
        minPrice = parseInt(parts[0]);
        maxPrice = parseInt(parts[1]);
        budgetLabel = `£${minPrice.toLocaleString('en-GB')} - £${maxPrice.toLocaleString('en-GB')}`;
      }
    }

    // Validate parsed values
    if (isNaN(minPrice) || isNaN(maxPrice)) {
      return res.status(400).json({
        error: 'Invalid budget format',
        received: budgetParam,
        expected: 'Format: "10000-12500", "under-2500", "over-75000", or "any"'
      });
    }

    // Get all top cars from precomputed data
    const topCarsResponse = await getPrecomputedTopCars();
    const allCars = topCarsResponse.cars || [];

    const getCarPriceBounds = (car) => {
      const currentPrice = car.financialBreakdown?.currentPrice;
      let bounds = currentPrice && currentPrice > 0
        ? { min: currentPrice, max: currentPrice }
        : null;

      if (!car.priceRange) return bounds;

      const priceMatches = car.priceRange.match(/£?([\d,]+)/g);
      if (!priceMatches || priceMatches.length < 1) return bounds;

      const carMinPrice = parseInt(priceMatches[0].replace(/[£,]/g, ''));
      const carMaxPrice = priceMatches.length >= 2
        ? parseInt(priceMatches[1].replace(/[£,]/g, ''))
        : carMinPrice;

      if (isNaN(carMinPrice) || isNaN(carMaxPrice)) return bounds;

      bounds = bounds
        ? { min: Math.min(bounds.min, carMinPrice), max: Math.max(bounds.max, carMaxPrice) }
        : { min: carMinPrice, max: carMaxPrice };

      return bounds;
    };

    // Filter cars by budget
    const filteredCars = allCars.filter(car => {
      const priceBounds = getCarPriceBounds(car);
      if (!priceBounds) return false;

      // Two ranges overlap if: carMin <= userMax AND carMax >= userMin
      return priceBounds.min <= maxPrice && priceBounds.max >= minPrice;
    });

    // Sort by VSS score (highest first) and limit to top 20
    let sortedCars = filteredCars
      .sort((a, b) => b.score - a.score)
      .slice(0, 20);

    // If no cars found in exact budget, find nearby cars (within 20% above budget)
    let nearbyMatches = false;
    if (sortedCars.length === 0 && maxPrice !== Infinity) {
      const expandedMax = maxPrice * 1.2; // 20% above budget
      const nearbyCars = allCars.filter(car => {
        const priceBounds = getCarPriceBounds(car);
        if (!priceBounds) return false;

        return priceBounds.min <= expandedMax && priceBounds.max > maxPrice;
      });

      if (nearbyCars.length > 0) {
        sortedCars = nearbyCars.sort((a, b) => b.score - a.score).slice(0, 10);
        nearbyMatches = true;
      }
    }

    // Return response
    res.json({
      cars: sortedCars,
      budgetRange: {
        min: minPrice === 0 && maxPrice === Infinity ? null : minPrice,
        max: maxPrice === Infinity && minPrice === 0 ? null : maxPrice,
        label: budgetLabel
      },
      count: sortedCars.length,
      nearbyMatches: nearbyMatches,
      message: nearbyMatches
        ? `No cars found in ${budgetLabel}. Showing ${sortedCars.length} cars slightly above your budget.`
        : null,
      lastUpdated: topCarsResponse.lastUpdated,
      geminiValidated: topCarsResponse.geminiValidated || false
    });

  } catch (error) {
    next(error); // Pass to error handler
  }
});

// Admin endpoint: Manually regenerate weekly recommendations
// Note: In production, this should be protected with authentication
app.post('/api/regenerate-cars', apiLimiter, async (req, res, next) => {
  try {
    console.log('🔄 Manual regeneration triggered...');
    
    // Check for admin token (simple protection)
    const adminToken = req.headers['x-admin-token'] || req.query.token;
    const expectedToken = process.env.ADMIN_TOKEN;
    
    if (!expectedToken || adminToken !== expectedToken) {
      return res.status(401).json({ 
        error: 'Unauthorized',
        message: 'Valid admin token required'
      });
    }
    
    // Trigger regeneration in background (don't wait for completion)
    // This allows the endpoint to respond quickly
    const regenerationPromise = (async () => {
      const { exec } = await import('child_process');
      const { promisify } = await import('util');
      const execAsync = promisify(exec);
      
      try {
        await execAsync('node backend/scripts/pregenerateReports.js', {
          cwd: process.cwd()
        });
        console.log('✅ Regeneration completed successfully');
      } catch (error) {
        console.error('❌ Regeneration failed:', error);
      }
    })();
    
    res.json({
      status: 'started',
      message: 'Regeneration started in background',
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    next(error);
  }
});

// Helper function to normalize car name by removing trim levels and generations
const normalizeCarNameForImage = (carName) => {
  let normalized = carName;

  // Handle "Vauxhall/Opel" -> "Vauxhall"
  normalized = normalized.replace(/Vauxhall\/Opel/gi, 'Vauxhall');
  normalized = normalized.replace(/Opel\/Vauxhall/gi, 'Vauxhall');

  // Remove ALL text in parentheses (years, model codes, etc.)
  // This handles: (2020-2021), (L405), (J10), (E60/E61), (Mk3), (pre-2016), etc.
  normalized = normalized.replace(/\s*\([^)]*\)\s*/g, ' ');

  // Remove standalone years
  normalized = normalized.replace(/\b20\d{2}\b/g, '');

  // Remove "Mk" model codes
  normalized = normalized.replace(/\s+Mk\d+\b/gi, '');

  // Remove common trim levels, generations, and suffixes
  const trimPatterns = [
    /\s+(GT|GTI|GTE|GTD|ST|RS|R|M Sport|S-Line|AMG|Type R)\b/gi,  // Performance trims
    /\s+(\d+\.\d+[A-Z]?)\b/gi,  // Engine sizes: 1.0, 2.0T
    /\s+(EcoBoost|TDI|TSI|HDi|BlueHDi|VTEC|Turbo|Hybrid|Electric|e-Tech)\b/gi,  // Engine types
    /\s+(SE|SEL|Sport|Design|Premium|Acenta|Tekna|N-Line)\b/gi,  // Common trim names
    /\s+Cactus$/gi,  // Citroen C4 Cactus -> Citroen C4
    /\s+X-Type$/gi,  // Jaguar X-Type
    /\s+200h$/gi  // Lexus CT 200h -> Lexus CT
  ];

  for (const pattern of trimPatterns) {
    normalized = normalized.replace(pattern, '');
  }

  // Clean up extra spaces
  normalized = normalized.replace(/\s+/g, ' ').trim();

  return normalized;
};

// Get car image from database or scraped_images fallback
app.get('/api/car-image/:carName', imageLimiter, async (req, res, next) => {
  try {
    // Sanitize and validate car name
    let sanitizedCarName = sanitizeCarName(req.params.carName);

    if (!sanitizedCarName || !isValidCarName(sanitizedCarName)) {
      return res.status(400).json({
        error: 'Invalid car name format'
      });
    }

    // Try database first with original name
    let imageData = getImage(sanitizedCarName);

    if (imageData && imageData.buffer && Buffer.isBuffer(imageData.buffer)) {
      // Set appropriate content type
      const contentType = imageData.format === 'png'
        ? 'image/png'
        : imageData.format === 'webp'
        ? 'image/webp'
        : 'image/jpeg';

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', imageData.fileSize);
      res.setHeader('Cache-Control', 'public, max-age=31536000');
      res.setHeader('X-Image-Source', 'database');

      return res.send(imageData.buffer);
    }

    // Fallback: Try scraped_images directory
    const { readFileSync, existsSync } = await import('fs');

    // Try with original name first
    let normalizedFilename = sanitizedCarName
      .toLowerCase()
      .replace(/\s+/g, '_')
      .replace(/[^a-z0-9_-]/g, '');

    let imagePath = join(__dirname, '..', 'scraped_images', `${normalizedFilename}.jpg`);

    // If not found, try with normalized name (trim levels removed)
    if (!existsSync(imagePath)) {
      const baseName = normalizeCarNameForImage(sanitizedCarName);
      normalizedFilename = baseName
        .toLowerCase()
        .replace(/\s+/g, '_')
        .replace(/[^a-z0-9_-]/g, '');

      imagePath = join(__dirname, '..', 'scraped_images', `${normalizedFilename}.jpg`);
    }

    if (existsSync(imagePath)) {
      const imageBuffer = readFileSync(imagePath);

      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Content-Length', imageBuffer.length);
      res.setHeader('Cache-Control', 'public, max-age=86400'); // 1 day
      res.setHeader('X-Image-Source', 'scraped_images');

      return res.send(imageBuffer);
    }

    // Image not found anywhere
    return res.status(404).json({
      error: 'Image not found'
    });
  } catch (error) {
    next(error);
  }
});

/**
 * Generate multiple name variations for cache lookup
 * Handles variations like "BMW 3 Series" vs "BMW 3-Series" vs "bmw 3series"
 */
const generateNameVariations = (carName) => {
  if (!carName || typeof carName !== 'string') {
    return [];
  }

  const variations = new Set();

  const addBasicVariations = (value) => {
    const normalized = String(value || '').toLowerCase().trim();
    if (!normalized) return;

    variations.add(normalized);
    const singleSpace = normalized.replace(/\s+/g, ' ');
    variations.add(singleSpace);

    const noHyphens = normalized.replace(/-/g, ' ');
    variations.add(noHyphens);
    variations.add(noHyphens.replace(/\s+/g, ' '));

    const withHyphens = normalized.replace(/\s+/g, '-');
    variations.add(withHyphens);

    variations.add(normalized.replace(/\s+/g, ''));
    variations.add(normalized.replace(/-/g, '').replace(/\s+/g, ''));

    const abbrevMap = {
      'vw': 'volkswagen',
      'mercedes benz': 'mercedes',
      'mercedes-benz': 'mercedes',
      'landrover': 'land rover',
      'rangerover': 'range rover',
    };

    let withAbbrev = normalized;
    for (const [abbrev, full] of Object.entries(abbrevMap)) {
      if (withAbbrev.includes(abbrev)) {
        withAbbrev = withAbbrev.replace(abbrev, full);
        variations.add(withAbbrev);
      }
    }
  };

  addBasicVariations(carName);
  for (const slug of getReportSlugCandidates(carName)) {
    addBasicVariations(slug);
    addBasicVariations(slug.replace(/-/g, ' '));
  }
  
  return Array.from(variations).filter(v => v.length > 0);
};

const slugifyCarName = (carName) =>
  String(carName || '')
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

const stripYearFromSlug = (slug) =>
  slug
    .replace(/-\d{4}-\d{4}$/, '')
    .replace(/-\d{4}$/, '');

const stripPowertrainFromSlug = (slug) =>
  slug
    .replace(/-plug-in-hybrid$/, '')
    .replace(/-self-charging-hybrid$/, '')
    .replace(/-mild-hybrid$/, '')
    .replace(/-hybrid$/, '')
    .replace(/-phev$/, '')
    .replace(/-mhev$/, '')
    .replace(/-300h$/, '')
    .replace(/-400h$/, '')
    .replace(/-450h$/, '')
    .replace(/-e$/, '');

const REMOVABLE_REPORT_SLUG_SUFFIXES = new Set([
  'amg',
  'auto',
  'automatic',
  'black',
  'blk',
  'cvt',
  'coupe',
  'dci',
  'ed',
  'edition',
  'ecoblue',
  'ecoboost',
  'estate',
  'hev',
  'gt',
  'hybrid',
  'icon',
  'iconic',
  'iv',
  'line',
  'm',
  'mhev',
  'phev',
  'pdk',
  'plus',
  'pro',
  'quattro',
  's',
  'saloon',
  'se',
  'sel',
  'sport',
  'sportback',
  'technik',
  'tdi',
  'titanium',
  'turbo',
  'tfsi',
  'touring',
  'vignale',
  'vorsprung',
  'x',
  'xdrive',
]);

const MODEL_FAMILY_SLUG_PREFIXES = [
  'audi-a3',
  'audi-q5',
  'audi-rs3',
  'audi-s3',
  'bmw-1-series',
  'bmw-3-series',
  'bmw-4-series',
  'ford-fiesta',
  'honda-jazz',
  'mercedes-gle',
  'mercedes-gls',
  'porsche-911',
  'porsche-cayenne',
  'skoda-enyaq',
  'smart-fortwo',
  'toyota-corolla',
  'toyota-yaris-cross',
  'volkswagen-up',
];

const stripVariantSuffixesFromSlug = (slug) => {
  const candidates = [];
  const parts = String(slug || '').split('-').filter(Boolean);
  while (parts.length > 2 && REMOVABLE_REPORT_SLUG_SUFFIXES.has(parts[parts.length - 1])) {
    parts.pop();
    candidates.push(parts.join('-'));
  }
  return candidates;
};

const getSemanticReportSlugAliases = (slug) => {
  const aliases = new Set();
  const add = (value) => {
    const clean = String(value || '').replace(/-+/g, '-').replace(/^-+|-+$/g, '');
    if (clean && clean !== slug) aliases.add(clean);
  };

  if (slug.startsWith('mercedes-benz-')) add(slug.replace(/^mercedes-benz-/, 'mercedes-'));
  if (slug.startsWith('vw-')) add(slug.replace(/^vw-/, 'volkswagen-'));
  if (slug.startsWith('landrover-')) add(slug.replace(/^landrover-/, 'land-rover-'));
  if (slug.startsWith('rangerover-')) add(slug.replace(/^rangerover-/, 'range-rover-'));

  if (slug.startsWith('skoda-enyaq-iv')) add(slug.replace(/^skoda-enyaq-iv/, 'skoda-enyaq'));
  if (slug.startsWith('honda-jazz-hybrid')) add(slug.replace(/^honda-jazz-hybrid/, 'honda-jazz'));
  if (slug.startsWith('smart-mcc-fortwo')) add(slug.replace(/^smart-mcc-fortwo/, 'smart-fortwo'));

  for (const familySlug of MODEL_FAMILY_SLUG_PREFIXES) {
    if (slug.startsWith(`${familySlug}-`)) add(familySlug);
  }

  const bmwSeries = slug.match(/^bmw-([1-8])\d{2}[a-z0-9]*(?:-|$)/);
  if (bmwSeries) add(`bmw-${bmwSeries[1]}-series`);

  const bmwMPerformance = slug.match(/^bmw-m([1-8])\d{2}[a-z0-9]*(?:-|$)/);
  if (bmwMPerformance) add(`bmw-${bmwMPerformance[1]}-series`);

  const bmwXModel = slug.match(/^bmw-(x[1-7])(?:-|$)/);
  if (bmwXModel) add(`bmw-${bmwXModel[1]}`);

  const audiBaseModel = slug.match(/^audi-([aq][1-8])(?:-|$)/);
  if (audiBaseModel) add(`audi-${audiBaseModel[1]}`);

  const audiSportModel = slug.match(/^audi-((?:rs|s)[1-8])(?:-|$)/);
  if (audiSportModel) add(`audi-${audiSportModel[1]}`);

  const audiSq = slug.match(/^audi-sq([23578])(?:-|$)/);
  if (audiSq) add(`audi-q${audiSq[1]}`);

  return Array.from(aliases);
};

const getReportSlugCandidates = (carName) => {
  const candidates = new Set();
  const add = (slug) => {
    const clean = String(slug || '').replace(/-+/g, '-').replace(/^-+|-+$/g, '');
    if (clean) candidates.add(clean);
  };
  const expand = (slug) => {
    const derived = new Set([slug]);
    const yearStripped = stripYearFromSlug(slug);
    const powertrainStripped = stripPowertrainFromSlug(slug);
    derived.add(yearStripped);
    derived.add(powertrainStripped);
    derived.add(stripPowertrainFromSlug(yearStripped));
    derived.add(stripYearFromSlug(powertrainStripped));
    for (const variantStripped of stripVariantSuffixesFromSlug(slug)) {
      derived.add(variantStripped);
      derived.add(stripYearFromSlug(variantStripped));
      derived.add(stripPowertrainFromSlug(variantStripped));
    }
    const primaryCandidates = Array.from(derived);
    primaryCandidates.forEach(add);
    primaryCandidates.flatMap(getSemanticReportSlugAliases).forEach(add);
  };

  expand(slugifyCarName(carName));
  return Array.from(candidates);
};

const isValidCarReportLookupName = (carName) =>
  isValidCarName(carName) || /^[A-Za-z][A-Za-z0-9\s\-'.]{2,100}$/.test(carName);

const normalizeReportPayload = (entry) => {
  if (entry?.verdict && entry?.details) return entry;
  if (entry?.data?.verdict && entry?.data?.details) {
    return { verdict: entry.data.verdict, details: entry.data.details };
  }
  return null;
};

const STATIC_REPORTS_DIR = join(__dirname, '..', 'public', 'cache', 'reports');
const STATIC_MANIFEST_PATH = join(__dirname, '..', 'public', 'cache', 'manifest.json');
let staticReportSlugAliases = null;

const getStaticReportSlugAliases = () => {
  if (staticReportSlugAliases) return staticReportSlugAliases;
  staticReportSlugAliases = new Map();
  try {
    const manifest = JSON.parse(readFileSync(STATIC_MANIFEST_PATH, 'utf8'));
    for (const entry of manifest.cars || []) {
      const slug = entry?.slug || slugifyCarName(entry?.name);
      if (!slug) continue;
      staticReportSlugAliases.set(slug, slug);
      staticReportSlugAliases.set(slug.replace(/-/g, ''), slug);
      if (entry?.name) {
        const nameSlug = slugifyCarName(entry.name);
        staticReportSlugAliases.set(nameSlug, slug);
        staticReportSlugAliases.set(nameSlug.replace(/-/g, ''), slug);
      }
    }
  } catch (error) {
    console.warn('[Cache] Static manifest unavailable:', error.message);
  }
  return staticReportSlugAliases;
};

const getStaticReportSlugCandidates = (carName, extraSlugs = []) => {
  const aliases = getStaticReportSlugAliases();
  const candidates = new Set();
  for (const value of [carName, ...generateNameVariations(carName), ...extraSlugs]) {
    const slug = slugifyCarName(value);
    if (!slug) continue;
    candidates.add(slug);
    const alias = aliases.get(slug) || aliases.get(slug.replace(/-/g, ''));
    if (alias) candidates.add(alias);
  }
  return Array.from(candidates);
};

const getStaticReport = (slug) => {
  const filePath = join(STATIC_REPORTS_DIR, `${slug}.json`);
  if (!existsSync(filePath)) return null;
  try {
    return normalizeReportPayload(JSON.parse(readFileSync(filePath, 'utf8')));
  } catch {
    return null;
  }
};

/**
 * Resolves a car name with year(s) to a generation-specific cache key.
 * "honda civic 2019 2020" → "honda-civic-fk8"
 * Returns null if no generation found (caller falls through to year-stripping).
 */
function resolveGenerationKey(carName) {
  const yearMatches = carName.match(/\b((?:19|20)\d{2})\b/g);
  if (!yearMatches) return null;

  const year = parseInt(yearMatches[0], 10);
  const baseName = carName.replace(/\b(?:19|20)\d{2}\b/g, '').replace(/\s+/g, ' ').trim();

  // Try exact match then title-cased
  const candidates = [
    baseName,
    baseName.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
  ];

  for (const candidate of candidates) {
    const gens = _carGenerations[candidate];
    if (!gens) continue;
    const gen = gens.find(g => year >= g.startYear && (g.endYear === null || year <= g.endYear));
    if (gen) {
      const baseSlug = baseName.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
      return `${baseSlug}-${gen.code}`;
    }
  }
  return null;
}

const resolveCachedReport = async (carName, getCacheWithFallback) => {
  const nameVariations = generateNameVariations(carName);
  const cacheCandidates = [];
  const staticSlugCandidates = [];
  const exactSlug = slugifyCarName(carName);
  const yearlessExactSlug = stripYearFromSlug(exactSlug);
  const hasPowertrainFallback = stripPowertrainFromSlug(yearlessExactSlug) !== yearlessExactSlug;

  const addCacheCandidate = (cacheKey, matchedVariation) => {
    if (!cacheCandidates.some((candidate) => candidate.cacheKey === cacheKey)) {
      cacheCandidates.push({ cacheKey, matchedVariation });
    }
  };

  const generationKey = resolveGenerationKey(carName);
  if (generationKey) {
    addCacheCandidate(`car_report_${generationKey}`, `${generationKey} (generation-resolved)`);
    staticSlugCandidates.push(generationKey);
  }
  staticSlugCandidates.push(...getReportSlugCandidates(carName));

  for (const variation of nameVariations) {
    addCacheCandidate(`car_report_${variation}`, variation);
  }

  const yearStripped = carName.replace(/\b(19|20)\d{2}\b/g, '').replace(/\s+/g, ' ').trim();
  if (yearStripped && yearStripped !== carName) {
    for (const variation of generateNameVariations(yearStripped)) {
      addCacheCandidate(`car_report_${variation}`, `${variation} (year-stripped)`);
      staticSlugCandidates.push(variation);
    }
  }

  if (hasPowertrainFallback) {
    for (const slug of getStaticReportSlugCandidates(carName, staticSlugCandidates)) {
      const report = getStaticReport(slug);
      if (report) {
        return { report, matchedVariation: `${slug} (static-file)`, source: 'static-file' };
      }
    }
  }

  for (const candidate of cacheCandidates) {
    const entry = await getCacheWithFallback(candidate.cacheKey);
    const report = normalizeReportPayload(entry);
    if (report) {
      return { report, matchedVariation: candidate.matchedVariation, source: 'backend-cache' };
    }
  }

  for (const slug of getStaticReportSlugCandidates(carName, staticSlugCandidates)) {
    const report = getStaticReport(slug);
    if (report) {
      return { report, matchedVariation: `${slug} (static-file)`, source: 'static-file' };
    }
  }

  return null;
};

/**
 * GET /api/live-price/:carName
 * Returns scraped consensus price from Redis cache.
 * Used by geminiService.ts to inject live multi-source price anchors into Gemini prompts.
 * Falls back gracefully: returns { found: false } on any error so caller uses static anchors.
 */
app.get('/api/live-price/:carName', apiLimiter, async (req, res) => {
  try {
    const { getLivePrice } = await import('./services/priceScraperCache.js');
    const data = await getLivePrice(decodeURIComponent(req.params.carName));
    if (!data || !data.consensus) {
      return res.status(404).json({ found: false });
    }
    res.json({
      found: true,
      consensus: data.consensus,
      sources: data.sources,
      mileageBracket: data.mileageBracket,
      scrapedAt: data.scrapedAt,
    });
  } catch (err) {
    console.warn('[/api/live-price] error:', err.message);
    res.status(500).json({ found: false });
  }
});

/**
 * GET /api/parkers/:carName
 * Returns Parkers-scraped insurance group, road tax, expert rating, MPG,
 * and known faults/weaknesses merged from two Redis keys.
 * Falls back gracefully: returns { found: false } if no data available.
 */
app.get('/api/parkers/:carName', apiLimiter, async (req, res) => {
  try {
    const { getParkers, getParkersFaults } = await import('./services/parkersCache.js');
    const carName = decodeURIComponent(req.params.carName);
    const [stats, faults] = await Promise.all([getParkers(carName), getParkersFaults(carName)]);
    if (!stats && !faults) {
      return res.status(404).json({ found: false });
    }
    res.json({
      found: true,
      ...(stats || {}),
      cons: faults?.cons || [],
      knownFaults: faults?.knownFaults || [],
    });
  } catch (err) {
    console.warn('[/api/parkers] error:', err.message);
    res.status(500).json({ found: false });
  }
});

/**
 * GET /api/quick-stats/:carName
 * Returns instant stats from in-memory data (WLTP, insurance group, MOT pass rate).
 * Used by CarPage to populate skeleton with real numbers while the full Gemini
 * analysis is still loading. Response time: <10ms.
 */
app.get('/api/quick-stats/:carName', async (req, res) => {
  const carName = sanitizeCarName(req.params.carName);
  if (!carName || !isValidCarName(carName)) {
    return res.status(400).json({ error: 'Invalid car name' });
  }

  // 1. WLTP lookup (MPG + CO2)
  const wltp = lookupWLTP(carName);

  // 2. Insurance group — simple model-name match against loaded JSON
  let insuranceGroup = null;
  const nameLower = carName.toLowerCase();
  for (const [modelKey, groupData] of Object.entries(insuranceGroupsQuick.models || {})) {
    if (nameLower.includes(modelKey.toLowerCase()) || modelKey.toLowerCase().includes(nameLower.split(' ').slice(0, 2).join(' '))) {
      insuranceGroup = typeof groupData === 'object' ? groupData.default : groupData;
      break;
    }
  }
  // Brand fallback
  if (!insuranceGroup) {
    const brand = nameLower.split(' ')[0];
    insuranceGroup = insuranceGroupsQuick.brandFallbacks?.[brand] || null;
  }

  // 3. MOT pass rate (already loaded at startup)
  let motPassRate = null;
  const words = nameLower.split(' ');
  for (let len = words.length; len >= 2; len--) {
    const key = words.slice(0, len).join(' ');
    if (dvsaMotPassRates[key]) {
      const modelData = dvsaMotPassRates[key];
      const years = Object.values(modelData);
      if (years.length > 0) {
        const total = years.reduce((a, y) => a + (y.tests || 0), 0);
        const passes = years.reduce((a, y) => a + (y.passes || 0), 0);
        motPassRate = total > 0 ? Math.round((passes / total) * 100) : null;
      }
      break;
    }
  }

  // 4. Live UK fuel prices (cached in-memory, refreshed weekly)
  const fuelPrices = await getFuelPrices();

  res.setHeader('Cache-Control', 'public, max-age=3600'); // 1h — fuel prices update weekly
  res.json({
    mpg: wltp?.wltpMPG || null,
    co2: wltp?.co2Gkm || null,
    fuelType: wltp?.fuelType || null,
    insuranceGroup: insuranceGroup || null,
    motPassRate: motPassRate || null,
    petrolPerLitre: fuelPrices.petrolPerLitre ?? null,
    dieselPerLitre: fuelPrices.dieselPerLitre ?? null,
    fuelPriceDate: fuelPrices.date ?? null,
    source: {
      mpg: wltp ? 'EEA_WLTP' : null,
      insurance: insuranceGroup ? 'ABI_GROUPS' : null,
      mot: motPassRate ? 'DVSA' : null,
      fuel: fuelPrices.source ?? null,
    }
  });
});

// Reliability breakdown for the VSS Explorer.
// Reuses calculateReliabilityScore (reliabilityEngine.js:678) which already returns
// the full decomposition: mScore, iSent, knownFault/recall/NHTSA/Parkers penalties.
// Pass motData = {} to force the DVSA bulk-data path (pure in-memory, no Gemini).
app.get('/api/vss-breakdown/:carName', apiLimiter, async (req, res) => {
  const carName = sanitizeCarName(req.params.carName);
  if (!carName || !isValidCarName(carName)) {
    return res.status(400).json({ error: 'Invalid car name' });
  }
  try {
    // Optional ?year=YYYY query parameter resolves to a specific generation.
    // When absent, resolveGeneration() returns the latest (still-current) gen.
    const qYear = parseInt(req.query.year, 10);
    const explicitYear = Number.isFinite(qYear) ? qYear : null;
    const generation = resolveGeneration(carName, explicitYear);
    const repYear = generation
      ? generationRepresentativeYear(generation)
      : (explicitYear || new Date().getFullYear() - 5);

    const result = await calculateReliabilityScore(
      {
        name: carName,
        age: new Date().getFullYear() - repYear,
        year: repYear,
        faultYear: repYear,
        generation,
      },
      {},
      null,
    );
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json({
      found: result.mScore > 0,
      carName,
      generation: result.breakdown?.generation ?? null,
      reliability: {
        sR: result.sR,
        sRNormalized: result.sRNormalized,
        mScore: result.mScore,
        iSent: result.iSent,
        knownFaultPenalty: result.penalty,
        knownFaultPenaltyRaw: result.breakdown?.knownFaultPenaltyRaw ?? result.penalty,
        nhtsaPenalty: result.nhtsaPenalty,
        nhtsaPenaltyRaw: result.breakdown?.nhtsaPenaltyRaw ?? result.nhtsaPenalty,
        ukRecallPenalty: result.ukRecallPenalty,
        ukRecallPenaltyRaw: result.breakdown?.ukRecallPenaltyRaw ?? result.ukRecallPenalty,
        parkersPenalty: result.breakdown?.parkersPenalty ?? 0,
        parkersRating: result.breakdown?.parkersRating ?? null,
        // Visibility-bias correction fields (see reliabilityEngine.js).
        visibilityDampener: result.breakdown?.visibilityDampener ?? 1.0,
        unknownUnknownsFloor: result.breakdown?.unknownUnknownsFloor ?? 0,
        totalTests: result.breakdown?.totalTests ?? 0,
      },
    });
  } catch (err) {
    console.error('[vss-breakdown] error:', err.message);
    res.status(500).json({ error: 'Scoring failed', message: err.message });
  }
});

// Get pre-cached car report (for top/worst cars)
app.get('/api/car-report/:carName', carReportLimiter, async (req, res, next) => {
  try {
    // Sanitize and validate car name
    const sanitizedCarName = sanitizeCarName(req.params.carName);
    
    if (!sanitizedCarName || !isValidCarReportLookupName(sanitizedCarName)) {
      return res.status(400).json({ 
        error: 'Invalid car name format'
      });
    }

    // Optional budget params — served from pre-generated budget cache when present
    const rawBudgetMin = req.query.budgetMin;
    const rawBudgetMax = req.query.budgetMax;
    const budgetMin = rawBudgetMin !== undefined ? parseInt(rawBudgetMin, 10) : null;
    const budgetMax = rawBudgetMax !== undefined ? parseInt(rawBudgetMax, 10) : null;
    const hasBudget = budgetMin !== null && budgetMax !== null &&
      !isNaN(budgetMin) && !isNaN(budgetMax) && budgetMin >= 0 && budgetMax > budgetMin;

    const { getCacheWithFallback } = await import('./utils/cache.js');

    // Hoist nameVariations so it's available throughout the handler (response headers, error paths)
    const nameVariations = generateNameVariations(sanitizedCarName);

    // ── Budget report lookup ────────────────────────────────────────────────
    if (hasBudget) {
      for (const variation of nameVariations) {
        const key = `car_report_${variation}|budget:${budgetMin}-${budgetMax}`;
        const entry = await getCacheWithFallback(key);
        if (entry !== undefined) {
          if (entry?.viable === false) {
            // Non-viable combo — inform frontend clearly
            return res.status(404).json({
              success: false,
              viable: false,
              car: sanitizedCarName,
              budgetMin,
              budgetMax,
              estimatedMinPrice: entry.estimatedMinPrice,
              message: `No version of ${sanitizedCarName} is available for £${budgetMin.toLocaleString()}–£${budgetMax.toLocaleString()}. The cheapest examples start at around £${entry.estimatedMinPrice?.toLocaleString()}.`,
            });
          }

          // Full pre-generated budget report
          res.setHeader('Cache-Control', 'public, max-age=604800');
          res.setHeader('X-Cache-Hit', 'true');
          res.setHeader('X-Budget-Report', 'true');
          res.setHeader('X-Matched-Variation', variation);
          return res.json({
            success: true,
            data: { verdict: entry.verdict, details: entry.details },
            cached: true,
            source: 'pre-generated-budget',
            matchedVariation: variation,
            budgetMin,
            budgetMax,
          });
        }
      }

      // Budget combo not yet pre-generated. Continue into generic model cache
      // lookup below so popular cars still render with the normal report.
    }
    // ── End budget lookup ───────────────────────────────────────────────────

    const cached = await resolveCachedReport(sanitizedCarName, getCacheWithFallback);

    if (cached?.report) {
      let cachedReport = cached.report;
      // Run price sanity check + EV filter against latest monthly scrape
      const fuelType = cachedReport.verdict?.keyStats?.fuelType || '';
      const reportName = cachedReport.verdict?.makeModel || sanitizedCarName;
      const { verdict: judgedVerdict, issues, adjusted } = judgeVerdict(reportName, cachedReport.verdict, fuelType);
      if (adjusted) cachedReport = { ...cachedReport, verdict: judgedVerdict };

      // Set cache headers
      res.setHeader('Cache-Control', 'public, max-age=604800'); // Cache for 7 days
      res.setHeader('X-Cache-Hit', 'true');
      res.setHeader('X-Matched-Variation', cached.matchedVariation);
      res.setHeader('X-Tried-Variations', nameVariations.length.toString());
      res.setHeader('X-Cache-Source', cached.source);
      if (hasBudget) res.setHeader('X-Budget-Fallback', 'generic-model');
      if (adjusted) res.setHeader('X-Judge-Adjusted', issues.map(i => i.type).join(','));

      return res.json({
        success: true,
        data: cachedReport,
        cached: true,
        source: hasBudget ? 'pre-generated-budget-fallback' : 'pre-generated',
        matchedVariation: cached.matchedVariation,
        ...(hasBudget ? { budgetMin, budgetMax, budgetFallback: true } : {})
      });
    } else {
      // Not in cache - return 404 so frontend falls back to Gemini
      res.setHeader('X-Cache-Hit', 'false');
      res.setHeader('X-Tried-Variations', nameVariations.length.toString());
      return res.status(404).json({
        success: false,
        ...(hasBudget ? { viable: null, budgetMin, budgetMax } : {}),
        error: 'Report not pre-generated for this car',
        cached: false,
        triedVariations: nameVariations.slice(0, 5) // Return first 5 for debugging
      });
    }
  } catch (error) {
    next(error); // Pass to error handler
  }
});

/**
 * On-demand car report generation. Triggered by the frontend when the cache
 * cascade misses for a car we don't have pre-generated. Calls the LLM
 * server-side (API key safe), persists to the report cache, returns the
 * generated report.
 *
 * Safety controls:
 *   - carReportLimiter: per-IP rate limit (20/15min in prod)
 *   - daily budget cap (env GEN_DAILY_CAP, default 50): prevents runaway
 *     spend if a viral link drives traffic to long-tail cars
 *   - Upstash Redis dedup lock: concurrent visitors landing on the same car
 *     don't all fire the LLM — first wins, others poll the GET endpoint
 */
app.post('/api/car-report/:carName/generate', carReportLimiter, async (req, res, next) => {
  try {
    const sanitizedCarName = sanitizeCarName(req.params.carName);
    if (!sanitizedCarName || !isValidCarReportLookupName(sanitizedCarName)) {
      return res.status(400).json({ error: 'Invalid car name format' });
    }

    const { getCacheWithFallback } = await import('./utils/cache.js');
    const cached = await resolveCachedReport(sanitizedCarName, getCacheWithFallback);
    if (cached?.report) {
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=604800');
      res.setHeader('X-Cache-Hit', 'true');
      res.setHeader('X-Matched-Variation', cached.matchedVariation);
      res.setHeader('X-Cache-Source', cached.source);
      res.write(JSON.stringify({
        type: 'final',
        data: cached.report,
        source: cached.source,
        matchedVariation: cached.matchedVariation,
      }) + '\n');
      return res.end();
    }

    const { generateCarReportStream, checkAndIncrementDailyBudget, acquireGenerateLock, releaseGenerateLock } =
      await import('./services/reportGenerator.js');

    const slug = sanitizedCarName.toLowerCase().replace(/\s+/g, '-');
    const gotLock = await acquireGenerateLock(slug, 60);
    if (!gotLock) {
      // Another visitor is mid-generation. Tell client to poll the GET
      // /api/car-report/:carName endpoint until the report appears.
      return res.status(202).json({
        success: false,
        pending: true,
        message: 'Another generation is already in progress for this car. Poll GET /api/car-report/:carName.',
        retryAfterMs: 2000,
      });
    }

    try {
      const budget = await checkAndIncrementDailyBudget();
      if (!budget.ok) {
        return res.status(429).json({
          success: false,
          error: 'Daily generation budget reached',
          message: `We've hit today's generation cap (${budget.cap} reports). Please try again tomorrow or browse cars we already have.`,
          cap: budget.cap,
        });
      }

      // Headers committed — streaming begins
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('X-Accel-Buffering', 'no');
      if (typeof res.flushHeaders === 'function') res.flushHeaders();

      try {
        for await (const chunk of generateCarReportStream(sanitizedCarName)) {
          res.write(JSON.stringify(chunk) + '\n');
        }
      } catch (streamErr) {
        res.write(JSON.stringify({ type: 'error', data: { message: streamErr.message } }) + '\n');
      }
      res.end();
    } finally {
      await releaseGenerateLock(slug);
    }
  } catch (error) {
    console.error('[/generate] failed:', error.message);
    if (res.headersSent) {
      res.end();
    } else {
      next(error);
    }
  }
});

// Get Toyota official vehicle data
app.get('/api/toyota/:model', apiLimiter, async (req, res, next) => {
  try {
    const sanitizedModel = sanitizeCarName(req.params.model);
    
    if (!sanitizedModel || !isValidCarName(sanitizedModel)) {
      return res.status(400).json({ 
        error: 'Invalid model name format'
      });
    }

    // Check if this is a Toyota model
    if (!isToyotaModel(sanitizedModel)) {
      return res.status(404).json({
        error: 'Not a Toyota model',
        model: sanitizedModel
      });
    }

    // Get Toyota official data
    const year = req.query.year ? parseInt(req.query.year) : undefined;
    const toyotaData = await getToyotaVehicleData(sanitizedModel, year);

    if (!toyotaData) {
      return res.status(404).json({
        error: 'Toyota data not available',
        model: sanitizedModel
      });
    }

    res.json({
      success: true,
      data: toyotaData,
      source: 'Toyota Official'
    });
  } catch (error) {
    next(error);
  }
});

// Enrich car report with Toyota official data
app.post('/api/enrich-toyota', apiLimiter, async (req, res, next) => {
  try {
    const carData = req.body;
    
    if (!carData || !carData.makeModel) {
      return res.status(400).json({
        error: 'Missing car data or makeModel field'
      });
    }

    // Enrich with Toyota data
    const enrichedData = await enrichWithToyotaData(carData);

    res.json({
      success: true,
      data: enrichedData,
      enriched: enrichedData.officialData ? true : false
    });
  } catch (error) {
    next(error);
  }
});

// Proxy Toyota images to bypass CORS and authentication
app.get('/api/toyota-image-proxy', imageLimiter, async (req, res, next) => {
  try {
    const imageUrl = req.query.url;
    
    if (!imageUrl) {
      return res.status(400).json({
        error: 'Missing image URL parameter'
      });
    }

    // Validate it's a Toyota URL
    if (!imageUrl.includes('toyota.com') && !imageUrl.includes('tmna.aemassets')) {
      return res.status(400).json({
        error: 'Invalid image URL - must be from Toyota domain'
      });
    }

    console.log(`[Toyota Proxy] Fetching image: ${imageUrl}`);

    // Fetch image with proper headers to bypass protection
    const axios = (await import('axios')).default;
    const imageResponse = await axios.get(imageUrl, {
      responseType: 'arraybuffer',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        'Referer': 'https://www.toyota.com/',
        'Accept': 'image/*'
      },
      timeout: 10000
    });

    if (imageResponse.status === 200 && imageResponse.data) {
      // Determine content type
      const contentType = imageResponse.headers['content-type'] || 'image/jpeg';
      
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=31536000'); // Cache for 1 year
      res.setHeader('Access-Control-Allow-Origin', '*'); // Allow CORS
      
      res.send(Buffer.from(imageResponse.data));
    } else {
      res.status(404).json({ error: 'Image not found' });
    }
  } catch (error) {
    console.error(`[Toyota Proxy] Error:`, error.message);
    res.status(500).json({ error: 'Failed to fetch image' });
  }
});

// VRM (registration plate) lookup — returns DVSA MOT history for a specific vehicle
app.get('/api/mot-history/:vrm', apiLimiter, async (req, res, next) => {
  try {
    const vrm = (req.params.vrm || '').replace(/\s/g, '').toUpperCase();
    if (!/^[A-Z0-9]{2,7}$/.test(vrm)) {
      return res.status(400).json({ error: 'Invalid registration plate format' });
    }

    const motData = await getMOTHistoryByVRM(vrm);
    if (!motData) {
      return res.status(404).json({ error: 'Vehicle not found' });
    }

    // Build a slug the frontend can use to navigate to /cars/:carSlug.
    // DVSA's `model` field often includes trim/variant strings ("330e SPORT
    // PRO AUTO") that don't match any cached report. The normalizer maps
    // these back to the canonical "Make Series" form keyed in the cache, and
    // also surfaces a variant id (e.g. "BMW 330e") for variant-level on-
    // demand generation when it differs from canonical.
    const normalized = normalizeDvsaModel(motData.make, motData.model, {
      engineSize: motData.engineSize,
      firstUsedDate: motData.firstUsedDate,
      fuelType: motData.fuelType,
    });
    const canonicalSlug = normalized?.canonical ? carNameToSlug(normalized.canonical) || null : null;
    const generationSlug = normalized?.generationSlug ?? null;
    const hasGenerationReport = generationSlug
      ? existsSync(join(__dirname, '..', 'public', 'cache', 'reports', `${generationSlug}.json`))
      : false;
    const carSlug = hasGenerationReport ? generationSlug : canonicalSlug;
    const variantName = normalized && normalized.variant !== normalized.canonical
      ? normalized.variant
      : null;
    const identityWarnings = normalized?.warnings?.length ? normalized.warnings : undefined;

    res.set('Cache-Control', 'public, max-age=86400, s-maxage=86400');
    res.json({ ...motData, carSlug, variantName, identityWarnings });
  } catch (err) {
    next(err);
  }
});

// DVSA MOT pass rate lookup by car name
app.get('/api/dvsa-mot/:carName', apiLimiter, (req, res, next) => {
  try {
    const carName = sanitizeCarName(req.params.carName);
    if (!carName || !isValidCarName(carName)) {
      return res.status(400).json({ error: 'Invalid car name' });
    }

    // Two cleaned forms:
    // 1. Hyphens preserved — dataset keys like "mercedes a-class" need this
    // 2. Hyphens stripped — current behaviour, kept as fallback
    const base = carName
      .toLowerCase()
      .replace(/\([^)]*\)/g, '')
      .replace(/\b(mk|gen|mk\d|generation)\s*\d+\b/gi, '')
      .replace(/\d{4}/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    const cleanedHyphens = base; // hyphens intact
    const cleaned = base.replace(/[-_]/g, ' ').replace(/\s+/g, ' ').trim();

    const wordsH = cleanedHyphens.split(' ').filter(Boolean);
    const words  = cleaned.split(' ').filter(Boolean);

    // Helper: exact descending-length match
    const exactMatch = (wordList) => {
      for (let len = wordList.length; len >= 2; len--) {
        const key = wordList.slice(0, len).join(' ');
        if (dvsaMotPassRates[key]) return key;
      }
      return null;
    };

    // Strategy 1: exact match with hyphens preserved (catches "mercedes a-class" etc.)
    // Strategy 2: exact match with hyphens stripped (original algorithm)
    let matchKey = exactMatch(wordsH) || exactMatch(words);

    // Strategy 3: prefix aggregation — when no exact key exists, find all dataset keys
    // that start with the search term and aggregate them.
    // e.g. "tesla model y" → aggregates "tesla model y long range awd" etc.
    let aggregatedKeys = null;
    if (!matchKey) {
      const tryPrefix = (wordList) => {
        for (let len = Math.min(wordList.length, 3); len >= 1; len--) {
          const prefix = wordList.slice(0, len).join(' ');
          const hits = Object.keys(dvsaMotPassRates).filter(
            k => k === prefix || k.startsWith(prefix + ' ')
          );
          if (hits.length > 0) return hits;
        }
        return null;
      };
      aggregatedKeys = tryPrefix(wordsH) || tryPrefix(words);
    }

    if (!matchKey && !aggregatedKeys) {
      return res.json({ found: false, carName });
    }

    // Aggregate year data across one or more matching keys (weighted by totalTests)
    const keysToUse = matchKey ? [matchKey] : aggregatedKeys;
    const yearMap = {};
    for (const key of keysToUse) {
      for (const [year, d] of Object.entries(dvsaMotPassRates[key])) {
        if (!yearMap[year]) yearMap[year] = { totalTests: 0, weightedPass: 0 };
        yearMap[year].totalTests   += d.totalTests;
        yearMap[year].weightedPass += d.passRate * d.totalTests;
        // Accumulate optional enriched fields weighted by totalTests
        if (d.advisoryRate !== undefined) {
          yearMap[year].weightedAdvisory = (yearMap[year].weightedAdvisory || 0) + d.advisoryRate * d.totalTests;
        }
        if (d.medianMileage !== undefined) {
          yearMap[year].weightedMileage = (yearMap[year].weightedMileage || 0) + d.medianMileage * d.totalTests;
        }
        if (d.sampleSize !== undefined) {
          yearMap[year].sampleSize = (yearMap[year].sampleSize || 0) + d.sampleSize;
        }
        if (d.failureBreakdown) {
          if (!yearMap[year].failureBreakdown) yearMap[year].failureBreakdown = {};
          for (const [cat, count] of Object.entries(d.failureBreakdown)) {
            yearMap[year].failureBreakdown[cat] = (yearMap[year].failureBreakdown[cat] || 0) + count;
          }
        }
      }
    }

    let totalTests = 0;
    let totalWeightedPass = 0;
    const yearBreakdown = {};
    for (const [year, d] of Object.entries(yearMap)) {
      const passRate = d.totalTests > 0
        ? Math.round((d.weightedPass / d.totalTests) * 10) / 10
        : null;
      yearBreakdown[year] = {
        passRate,
        totalTests: d.totalTests,
        ...(d.sampleSize                     && { sampleSize:        d.sampleSize }),
        ...(d.weightedAdvisory  !== undefined && { advisoryRate:      Math.round((d.weightedAdvisory  / d.totalTests) * 10) / 10 }),
        ...(d.weightedMileage   !== undefined && { medianMileage:     Math.round(d.weightedMileage   / d.totalTests) }),
        ...(d.failureBreakdown                && { failureBreakdown:  d.failureBreakdown }),
      };
      totalTests        += d.totalTests;
      totalWeightedPass += d.weightedPass;
    }

    // Sort year breakdown chronologically
    const sortedYearBreakdown = Object.fromEntries(
      Object.entries(yearBreakdown).sort(([a], [b]) => Number(a) - Number(b))
    );

    const avgPassRate = totalTests > 0
      ? Math.round((totalWeightedPass / totalTests) * 10) / 10
      : null;

    return res.json({
      found: true,
      carName,
      matchedKey: matchKey || `${keysToUse.length} variants`,
      passRate: avgPassRate,
      totalTests,
      yearBreakdown: sortedYearBreakdown,
      source: 'DVSA Anonymised MOT Bulk Dataset 2023'
    });
  } catch (error) {
    next(error);
  }
});

// NHTSA recall consequences for a car
app.get('/api/nhtsa-recalls/:carName', async (req, res) => {
  try {
    const carName = decodeURIComponent(req.params.carName).toLowerCase().trim();
    const nhtsaRaw = JSON.parse(readFileSync(join(__dirname, 'data', 'nhtsaComplaintData.json'), 'utf8'));
    const data = nhtsaRaw.data || {};

    // Direct lookup then fuzzy
    let entry = data[carName];
    if (!entry) {
      for (const [key, val] of Object.entries(data)) {
        if (carName.includes(key) || key.includes(carName)) { entry = val; break; }
      }
    }

    if (!entry) return res.json({ found: false });
    res.json({
      found: true,
      recallConsequences: entry.recallConsequences || [],
      totalDeaths: entry.totalDeaths || 0,
      crashComplaints: entry.crashComplaints || 0,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// UK DVSA recalls for a specific car and build year
// Returns only recalls that affected vehicles built in that year (not lifetime totals)
app.get('/api/uk-recalls/:carName/:year', (req, res) => {
  try {
    const carName = decodeURIComponent(req.params.carName).toLowerCase()
      .replace(/\d{4}/g, '').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
    const year = String(parseInt(req.params.year) || 0);

    const raw = JSON.parse(readFileSync(join(__dirname, 'data', 'ukRecallData.json'), 'utf8'));
    const data = raw.data || {};

    // Direct lookup then fuzzy
    let modelData = data[carName];
    if (!modelData) {
      for (const [key, val] of Object.entries(data)) {
        if (carName.includes(key) || key.includes(carName)) { modelData = val; break; }
      }
    }
    if (!modelData) return res.json({ found: false });

    // Try exact year then ±1, ±2
    let entry = null;
    let matchedYear = null;
    for (const delta of [0, -1, 1, -2, 2]) {
      const candidate = String(parseInt(year) + delta);
      if (modelData[candidate]) { entry = modelData[candidate]; matchedYear = candidate; break; }
    }
    if (!entry) return res.json({ found: false });

    res.json({
      found:            true,
      year:             matchedYear,
      recalls:          entry.recalls,
      vehiclesAffected: entry.vehiclesAffected,
      latestRecall:     entry.latestRecall,
      topCategory:      entry.topCategory,
      topConcerns:      entry.topConcerns || [],
      categoryBreakdown: entry.categoryBreakdown || {},
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Error handler middleware (must be last)
app.use(errorHandler);

// Global error handlers
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error.message);
  if (process.env.NODE_ENV === 'development') {
    console.error('Stack:', error.stack);
  }
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise);
  if (process.env.NODE_ENV === 'development') {
    console.error('Reason:', reason);
  }
});

// Check if port is already in use
const checkPort = (port) => {
  return new Promise((resolve) => {
    const server = createServer();
    server.listen(port, () => {
      server.once('close', () => resolve(false));
      server.close();
    });
    server.on('error', () => resolve(true));
  });
};

// Feedback / contact submission — delivered via Resend email to site owner
app.post('/api/feedback', apiLimiter, async (req, res) => {
  try {
    const { type, name, email, message } = req.body || {};
    if (!message || typeof message !== 'string' || message.trim().length < 3) {
      return res.status(400).json({ error: 'Message is required' });
    }
    const entry = {
      type: type === 'contact' ? 'contact' : 'feedback',
      name: (name || '').slice(0, 100) || null,
      email: (email || '').slice(0, 200) || null,
      message: message.trim().slice(0, 2000),
    };
    await sendFeedbackEmail(entry);
    res.json({ ok: true });
  } catch (err) {
    console.error('Feedback email error:', err);
    res.status(500).json({ error: 'Failed to send feedback' });
  }
});

// Start server
checkPort(PORT).then((portInUse) => {
  if (portInUse) {
    console.error(`\n❌ Port ${PORT} is already in use.`);
    console.error(`   The server is likely already running.`);
    console.error(`   To restart, first stop the existing server:`);
    console.error(`   pkill -f "node server.js"`);
    console.error(`   Or check if it's running: lsof -ti:${PORT}\n`);
    process.exit(1);
  }

  const httpServer = app.listen(PORT, () => {
    console.log(`✅ Backend server running on http://localhost:${PORT}`);
    console.log(`   Environment: ${process.env.NODE_ENV || 'development'}`);

    // Warm fuel price cache immediately (non-blocking) so first request doesn't wait
    initFuelPrices();

    // Start internal scheduled jobs unless GitHub Actions has taken ownership
    try {
      startScheduler();
    } catch (error) {
      console.error('⚠️ Failed to start scheduler:', error.message);
    }
  }).on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`\n❌ Port ${PORT} is already in use.`);
      console.error(`   To restart: pkill -f "node server.js"\n`);
    } else {
      console.error('Server startup error:', error.message);
    }
    process.exit(1);
  });

  // Graceful shutdown — finish in-flight requests before exiting
  const shutdown = (signal) => {
    console.log(`\n${signal} received — shutting down gracefully...`);
    httpServer.close(() => {
      console.log('✅ HTTP server closed. Exiting.');
      process.exit(0);
    });
    // Force exit after 10s if requests are still pending
    setTimeout(() => {
      console.error('⚠️ Forced shutdown after 10s timeout');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
});
