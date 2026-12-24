/**
 * Verify that all homepage cars have been pre-generated
 * Run this after pregenerateReports to check coverage
 * 
 * Usage: npx tsx scripts/verifyCache.ts
 */

import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { slugify } from '../utils/slugify';
import { TOP_500_UK_CARS } from '../data/top100UKCars';

// Homepage cars that MUST be cached
const HOMEPAGE_FEATURED_CARS = [
  'Suzuki Swift',
  'Toyota Yaris',
  'Tesla Model 3',
  'Honda Civic',
  'BMW 3 Series'
];

const HOMEPAGE_TOP_CARS = TOP_500_UK_CARS.slice(0, 10);

const ALL_HOMEPAGE_CARS = [...new Set([
  ...HOMEPAGE_FEATURED_CARS,
  ...HOMEPAGE_TOP_CARS
])];

const CACHE_DIR = join(process.cwd(), 'public', 'cache', 'reports');
const MANIFEST_PATH = join(process.cwd(), 'public', 'cache', 'manifest.json');

interface CacheEntry {
  name: string;
  slug: string;
  fileName: string;
  isHomepage: boolean;
}

interface CacheManifest {
  generatedAt: string;
  totalCars: number;
  homepageCars: number;
  cars: CacheEntry[];
}

export const verifyCache = () => {
  console.log('Verifying cache coverage...');

  if (!existsSync(MANIFEST_PATH)) {
    console.error('Manifest file not found!');
    return false;
  }

  const manifestContent = readFileSync(MANIFEST_PATH, 'utf-8');
  const manifest: CacheManifest = JSON.parse(manifestContent);

  const missing: string[] = [];
  const found: string[] = [];

  for (const carName of ALL_HOMEPAGE_CARS) {
    const slug = slugify(carName);
    const filePath = join(CACHE_DIR, slug + '.json');

    if (!existsSync(filePath)) {
      missing.push(carName);
      console.log('MISSING: ' + carName);
      continue;
    }

    found.push(carName);
    console.log('CACHED: ' + carName);
  }

  console.log('Cached: ' + found.length + '/' + ALL_HOMEPAGE_CARS.length);
  console.log('Missing: ' + missing.length);

  if (missing.length === 0) {
    console.log('SUCCESS! All homepage cars are cached!');
    return true;
  } else {
    console.log('FAILURE! Missing homepage cars.');
    return false;
  }
};

if (require.main === module) {
  const success = verifyCache();
  process.exit(success ? 0 : 1);
}
