/**
 * Verify that every car linked from the homepage has a deployable static report.
 *
 * This is intentionally stricter than the runtime cache loader: production may
 * serve stale-but-valid static reports to avoid live LLM calls, but builds must
 * fail once homepage reports are missing, malformed, or expired.
 *
 * Usage:
 *   npx tsx scripts/verifyHomepageCache.ts
 */

import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { getHomepageCars } from '../data/homepageCars';
import { slugify } from '../utils/slugify';

type CacheProblem = {
  carName: string;
  slug: string;
  fileName: string;
  problem: string;
};

type Manifest = {
  cars?: Array<{
    name?: string;
    slug?: string;
    fileName?: string;
    isHomepage?: boolean;
  }>;
};

const CACHE_DIR = join(process.cwd(), 'public', 'cache', 'reports');
const MANIFEST_PATH = join(process.cwd(), 'public', 'cache', 'manifest.json');

const hasObjectData = (value: unknown): boolean =>
  !!value && typeof value === 'object' && Object.keys(value as Record<string, unknown>).length > 0;

const loadManifest = (): Manifest | null => {
  if (!existsSync(MANIFEST_PATH)) return null;
  try {
    return JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as Manifest;
  } catch {
    return null;
  }
};

export const verifyHomepageCache = (): boolean => {
  const homepageCars = getHomepageCars();
  const manifest = loadManifest();
  const manifestFiles = new Set((manifest?.cars || []).map(entry => entry.fileName).filter(Boolean));
  const manifestSlugs = new Set((manifest?.cars || []).map(entry => entry.slug).filter(Boolean));
  const problems: CacheProblem[] = [];
  const now = new Date();

  if (!manifest) {
    problems.push({
      carName: '(manifest)',
      slug: '(manifest)',
      fileName: 'public/cache/manifest.json',
      problem: 'missing or invalid manifest',
    });
  }

  for (const carName of homepageCars) {
    const slug = slugify(carName);
    const fileName = `${slug}.json`;
    const filePath = join(CACHE_DIR, fileName);

    if (!existsSync(filePath)) {
      problems.push({ carName, slug, fileName, problem: 'missing report file' });
      continue;
    }

    let cacheData: any;
    try {
      cacheData = JSON.parse(readFileSync(filePath, 'utf8'));
    } catch {
      problems.push({ carName, slug, fileName, problem: 'invalid JSON' });
      continue;
    }

    if (!hasObjectData(cacheData?.data?.verdict)) {
      problems.push({ carName, slug, fileName, problem: 'missing data.verdict' });
    }

    if (!hasObjectData(cacheData?.data?.details)) {
      problems.push({ carName, slug, fileName, problem: 'missing data.details' });
    }

    if (!cacheData?.expiresAt) {
      problems.push({ carName, slug, fileName, problem: 'missing expiresAt' });
    } else {
      const expiresAt = new Date(cacheData.expiresAt);
      if (Number.isNaN(expiresAt.getTime())) {
        problems.push({ carName, slug, fileName, problem: `invalid expiresAt: ${cacheData.expiresAt}` });
      } else if (expiresAt <= now) {
        problems.push({ carName, slug, fileName, problem: `expired at ${cacheData.expiresAt}` });
      }
    }

    if (manifest && !manifestFiles.has(fileName) && !manifestSlugs.has(slug)) {
      problems.push({ carName, slug, fileName, problem: 'missing from cache manifest' });
    }
  }

  if (problems.length > 0) {
    console.error(`Homepage cache verification failed: ${problems.length} problem(s) across ${homepageCars.length} car(s).`);
    for (const problem of problems) {
      console.error(`- ${problem.carName} (${problem.slug}) -> ${problem.fileName}: ${problem.problem}`);
    }
    return false;
  }

  console.log(`Homepage cache verification passed: ${homepageCars.length}/${homepageCars.length} homepage cars are cached, fresh, valid, and listed in the manifest.`);
  return true;
};

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exit(verifyHomepageCache() ? 0 : 1);
}
