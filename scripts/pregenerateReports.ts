/**
 * Pre-generate Scout Reports for popular cars
 * Run this script to generate cached reports for instant loading
 *
 * Usage: npx tsx scripts/pregenerateReports.ts
 */

// Load environment variables
import { config } from 'dotenv';
config();

import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { fetchCarReportCombined } from '../services/geminiService';
import { slugify } from '../utils/slugify';
import { FEATURED_CARS } from '../data/featuredCars';
import { TOP_500_UK_CARS } from '../data/top100UKCars';
import { getHomepageCars } from '../data/homepageCars';
import generationData from '../data/carGenerations.json' assert { type: 'json' };
const CAR_GENERATIONS = generationData as Record<string, Array<{ code: string; displayName: string; startYear: number; endYear: number | null }>>;
const CACHE_REFRESH_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

// Use higher reasoning budget for pre-generation — only affects this script, not user requests
process.env.LLM_REASONING_BUDGET = '8000';

// ============================================================================
// HOMEPAGE CARS - These MUST be pre-generated for instant loading
// ============================================================================

// Homepage cars — single source of truth at data/homepageCars.ts
// Derived at runtime from monthly-recommendations.json (topCars + worstCars),
// FALLBACK_WORST_CAR_NAMES, FEATURED_EV_CAR_NAMES, and getWorstEvCars().
const UNIQUE_HOMEPAGE_CARS = getHomepageCars();

// 4. Additional Popular Cars (frequently searched)
const ADDITIONAL_POPULAR_CARS = [
  'Vauxhall Astra',
  'Mini Hatch',
  'Land Rover Discovery Sport',
  'Range Rover Evoque',
  'Volkswagen Tiguan',
  'Mazda CX-5',
  'Volvo XC40',
  'Skoda Octavia',
  'Seat Leon',
  'Peugeot 3008',
  'Audi Q5',
  'Range Rover Sport',
  'Audi A6',
  'Volkswagen Passat',
  'Kia Niro',
  'Hyundai Kona',
  'Honda CR-V',
  'Skoda Karoq',
  'Seat Ateca',
  'Peugeot 2008',
  'Renault Clio',
  'Dacia Sandero',
  'Fiat 500',
  'Citroen C3',
  'Hyundai i30',
  'Kia Ceed'
];

// Final list: Homepage cars first (priority), then full TOP_500 deduplicated
const TOP_PRIORITY_CARS = [
  ...UNIQUE_HOMEPAGE_CARS,
  ...ADDITIONAL_POPULAR_CARS.filter(car => !UNIQUE_HOMEPAGE_CARS.includes(car)),
  ...TOP_500_UK_CARS.filter(car =>
    !UNIQUE_HOMEPAGE_CARS.includes(car) && !ADDITIONAL_POPULAR_CARS.includes(car)
  )
];

// Expand each car to per-generation + model-level fallback entries
interface CarEntry {
  carName: string;
  generationContext: string | null; // e.g. "10th Generation (2017–2021)"
  slug: string;
  fileName: string;
  isHomepage: boolean;
}

const GENERATION_ENTRIES: CarEntry[] = [];

for (const carName of TOP_PRIORITY_CARS) {
  const slug = slugify(carName);
  const isHomepage = UNIQUE_HOMEPAGE_CARS.includes(carName);
  const gens = CAR_GENERATIONS[carName];

  if (gens && gens.length > 0) {
    for (const gen of gens) {
      const endLabel = gen.endYear ? String(gen.endYear) : 'present';
      const genSlug = `${slug}-${gen.code}`;
      GENERATION_ENTRIES.push({
        carName,
        generationContext: `${gen.displayName} (${gen.startYear}–${endLabel})`,
        slug: genSlug,
        fileName: `${genSlug}.json`,
        isHomepage
      });
    }
  }

  // Always include model-level entry as fallback
  GENERATION_ENTRIES.push({
    carName,
    generationContext: null,
    slug,
    fileName: `${slug}.json`,
    isHomepage
  });
}

// Deduplicate by fileName
const seen = new Set<string>();
const FINAL_ENTRIES = GENERATION_ENTRIES.filter(e => {
  if (seen.has(e.fileName)) return false;
  seen.add(e.fileName);
  return true;
});

interface CacheManifest {
  generatedAt: string;
  totalCars: number;
  homepageCars: number;
  cars: {
    name: string;
    slug: string;
    fileName: string;
    isHomepage: boolean;
  }[];
}

const CACHE_DIR = join(process.cwd(), 'public', 'cache', 'reports');
const MANIFEST_PATH = join(process.cwd(), 'public', 'cache', 'manifest.json');

/**
 * Pre-generate reports for popular cars
 */
export const pregenerateReports = async (_cars: string[] = TOP_PRIORITY_CARS) => {
  console.log(`\n🚀 Starting pre-generation of ${FINAL_ENTRIES.length} car report files (${TOP_PRIORITY_CARS.length} models × generations + fallbacks)...`);
  console.log(`📁 Cache directory: ${CACHE_DIR}`);
  console.log(`\n📊 Breakdown:`);
  console.log(`   ✓ Total Homepage: ${UNIQUE_HOMEPAGE_CARS.length} cars (from data/homepageCars.ts)`);
  console.log(`   ✓ Additional Popular: ${ADDITIONAL_POPULAR_CARS.length} cars`);
  console.log(`   ✓ Grand Total: ${FINAL_ENTRIES.length} files (generation-specific + model-level fallbacks)\n`);

  // Create cache directory if it doesn't exist
  try {
    mkdirSync(CACHE_DIR, { recursive: true });
  } catch (error) {
    console.error('❌ Failed to create cache directory:', error);
    process.exit(1);
  }

  const manifest: CacheManifest = {
    generatedAt: new Date().toISOString(),
    totalCars: 0,
    homepageCars: 0,
    cars: []
  };

  let successful = 0;
  let failed = 0;
  let homepageSuccessful = 0;

  for (let i = 0; i < FINAL_ENTRIES.length; i++) {
    const entry = FINAL_ENTRIES[i];
    const { carName, generationContext, isHomepage } = entry;
    const slug = entry.slug;
    const fileName = entry.fileName;
    const filePath = join(CACHE_DIR, fileName);

    const tag = isHomepage ? '[HOMEPAGE]' : '[POPULAR]';
    const genLabel = generationContext ? ` [${generationContext}]` : ' [model-level]';

    // Resume support: skip only valid cache files that are not expired or close
    // to expiry. Generated age is not enough: an older run may have written a
    // short TTL, and serving stale homepage files is only a runtime emergency
    // fallback, not something the pregenerator should preserve.
    if (existsSync(filePath)) {
      try {
        const existing = JSON.parse(readFileSync(filePath, 'utf8'));
        const expiresAtMs = existing.expiresAt ? new Date(existing.expiresAt).getTime() : 0;
        const hasValidData = existing.data?.verdict && Object.keys(existing.data.verdict).length > 0 && existing.data?.details;
        if (hasValidData && expiresAtMs > Date.now() + CACHE_REFRESH_WINDOW_MS) {
          console.log(`[${i + 1}/${FINAL_ENTRIES.length}] ${tag} Skipping (fresh): ${carName}${genLabel}`);
          successful++;
          if (isHomepage) homepageSuccessful++;
          manifest.cars.push({ name: carName, slug, fileName, isHomepage });
          continue;
        }
        if (!hasValidData) {
          console.log(`[${i + 1}/${FINAL_ENTRIES.length}] ${tag} Regenerating (empty data): ${carName}${genLabel}`);
        } else {
          console.log(`[${i + 1}/${FINAL_ENTRIES.length}] ${tag} Regenerating (expired/near expiry): ${carName}${genLabel}`);
        }
      } catch {}
    }

    console.log(`[${i + 1}/${FINAL_ENTRIES.length}] ${tag} Processing: ${carName}${genLabel}`);

    try {
      // Fetch the report (uses LLM_REASONING_BUDGET=8000 for higher quality output)
      const startTime = Date.now();
      const queryWithContext = generationContext ? `${carName} ${generationContext}` : carName;
      const result = await fetchCarReportCombined(queryWithContext);
      const duration = ((Date.now() - startTime) / 1000).toFixed(1);

      const cacheData = {
        carName,
        slug,
        generationContext,
        generatedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + (120 + Math.floor(Math.random() * 14)) * 24 * 60 * 60 * 1000).toISOString(),
        isHomepage,
        data: {
          verdict: result.verdict,
          details: result.details
        }
      };

      // Save to public/cache/reports/ (served as static files by Vite/Vercel)
      writeFileSync(filePath, JSON.stringify(cacheData, null, 2), 'utf-8');

      // Also save to backend/cache/ so Express backend can serve it immediately
      const backendCacheDir = join(process.cwd(), 'backend', 'cache');
      mkdirSync(backendCacheDir, { recursive: true });
      const { setCache } = await import('../backend/utils/cache.js');
      const reportPayload = { verdict: result.verdict, details: result.details };
      // Save under multiple key variants for maximum cache hit rate
      setCache(`car_report_${carName.toLowerCase()}`, reportPayload);
      setCache(`car_report_${slug.replace(/-/g, ' ')}`, reportPayload);
      setCache(`car_report_${slug}`, reportPayload);

      // If this is a generation-specific entry, also save under the generation slug key
      if (entry.generationContext) {
        setCache(`car_report_${entry.slug}`, reportPayload);
      }

      manifest.cars.push({
        name: carName,
        slug,
        fileName,
        isHomepage
      });

      successful++;
      if (isHomepage) homepageSuccessful++;
      console.log(`  ✅ Generated in ${duration}s → ${fileName}`);

      // Rate limiting: wait 2 seconds between requests to avoid API limits
      if (i < FINAL_ENTRIES.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 2000));
      }

    } catch (error: any) {
      failed++;
      console.error(`  ❌ Failed: ${error.message}`);

      // Continue with next car instead of failing completely
      continue;
    }
  }

  // Save manifest
  manifest.totalCars = successful;
  manifest.homepageCars = homepageSuccessful;
  writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf-8');

  console.log(`\n✅ Pre-generation complete!`);
  console.log(`   Total Successful: ${successful}/${FINAL_ENTRIES.length}`);
  console.log(`   Homepage Cars: ${homepageSuccessful}/${UNIQUE_HOMEPAGE_CARS.length} ✓`);
  console.log(`   Additional Files: ${successful - homepageSuccessful}`);
  console.log(`   Failed: ${failed}`);
  console.log(`   Manifest: ${MANIFEST_PATH}`);

  if (homepageSuccessful === UNIQUE_HOMEPAGE_CARS.length) {
    console.log(`\n🎉 SUCCESS! All homepage cars pre-generated!`);
  } else {
    console.log(`\n⚠️  WARNING: ${UNIQUE_HOMEPAGE_CARS.length - homepageSuccessful} homepage cars failed!`);
  }

  console.log(`\n💡 ${homepageSuccessful} homepage cars will now load instantly!`);

  return {
    successful,
    failed,
    total: FINAL_ENTRIES.length,
    homepageSuccessful,
    homepageTotal: UNIQUE_HOMEPAGE_CARS.length
  };
};

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  pregenerateReports()
    .then(({ successful, failed, total, homepageSuccessful, homepageTotal }) => {
      // Exit with error if any homepage cars failed
      if (homepageSuccessful < homepageTotal) {
        console.error(`\n❌ CRITICAL: ${homepageTotal - homepageSuccessful} homepage cars failed to generate!`);
        process.exit(1);
      }
      // Exit with warning if other cars failed
      if (failed > 0) {
        console.warn(`\n⚠️  ${failed} additional cars failed (non-critical)`);
        process.exit(0); // Don't fail build for non-homepage cars
      }
      process.exit(0);
    })
    .catch((error) => {
      console.error('❌ Fatal error:', error);
      process.exit(1);
    });
}
