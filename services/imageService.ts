/**
 * Image Service
 * Handles fetching car images from the backend database
 */

import carGenerationsData from '../data/carGenerations.json';
import parkersSlugMapData from '../data/parkersSlugMap.json';
import { envTrim } from '../utils/env';

const parkersSlugMap = parkersSlugMapData as Record<string, string>;

/**
 * Normalize a car display name to a parkersSlugMap lookup key.
 * Mirrors the normalize() function in backend/services/parkersCache.js exactly.
 */
function normalizeForParkers(carName: string): string {
  let s = carName
    .replace(/\(.*?\)/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const stripped = s.replace(/\b(19|20)\d{2}\b/g, '').replace(/\s+/g, ' ').trim();
  const origWords = s.split(/\s+/).filter(Boolean).length;
  const keptWords = stripped.split(/\s+/).filter(Boolean).length;
  if (!(origWords >= 2 && keptWords < 2)) s = stripped;

  s = s.replace(/^mercedes (?!benz |amg )/, 'mercedes benz ');
  s = s.replace(/^(mercedes benz )(gl[abcesx])$/, '$1$2 class');
  s = s.replace(/\bvolkswagen id (\d)/, 'volkswagen id$1');
  return s;
}

/**
 * Find the Parkers "make/model" slug for a display name.
 * Tries exact match, then progressively drops trailing words (handles trim variants).
 * Returns e.g. "ford/fiesta", "mercedes-benz/a-class", or null if not found.
 */
function findParkersSlug(carName: string): string | null {
  const key = normalizeForParkers(carName);
  if (parkersSlugMap[key]) return parkersSlugMap[key];
  const words = key.split(' ');
  for (let len = words.length - 1; len >= 2; len--) {
    const shorter = words.slice(0, len).join(' ');
    if (parkersSlugMap[shorter]) return parkersSlugMap[shorter];
  }
  return null;
}

const BACKEND_URL = envTrim(import.meta.env?.VITE_BACKEND_URL) || envTrim(typeof process !== 'undefined' ? process.env.VITE_BACKEND_URL : '') || 'http://localhost:3001/api';

// R2 public CDN — set via VITE_IMAGE_BASE_URL env var, falls back to hardcoded public URL
const IMAGE_BASE_URL: string =
  import.meta.env?.VITE_IMAGE_BASE_URL ||
  (typeof process !== 'undefined' ? process.env.VITE_IMAGE_BASE_URL : '') ||
  'https://pub-b18601d6056e423d9bf7d3fb123e3d56.r2.dev';

const carGenerations = carGenerationsData as Record<string, Array<{
  code: string;
  startYear: number;
  endYear: number | null;
}>>;

/**
 * Find the generation code for a car name + year.
 * Returns e.g. "g20" for "BMW 3 Series" + 2021, or null if not found.
 */
export const getGenerationSlug = (carName: string, year: number): string | null => {
  const simplified = simplifyCarNameForImage(carName);
  const key = Object.keys(carGenerations).find(k =>
    k.toLowerCase() === simplified.toLowerCase() ||
    k.toLowerCase() === carName.toLowerCase()
  );
  if (!key) return null;
  const match = carGenerations[key].find(g =>
    year >= g.startYear && (g.endYear === null || year <= g.endYear)
  );
  return match?.code ?? null;
};

/**
 * Strip year information, model codes, and trim levels from car name for image lookup
 * @param carName - Full car name (e.g., "Toyota Yaris (2020-2021)", "Range Rover (L405)", "Vauxhall/Opel Insignia")
 * @returns Simplified name (e.g., "Toyota Yaris", "Range Rover", "Vauxhall Insignia")
 */
const simplifyCarNameForImage = (carName: string): string => {
  if (!carName) return '';

  let simplified = carName;

  // Handle "Vauxhall/Opel" -> "Vauxhall", "Alfa Romeo" -> "Alfa Romeo", etc.
  simplified = simplified.replace(/Vauxhall\/Opel/gi, 'Vauxhall');
  simplified = simplified.replace(/Opel\/Vauxhall/gi, 'Vauxhall');

  // Remove ALL text in parentheses (years, model codes, etc.)
  // This handles: (2020-2021), (L405), (J10), (E60/E61), (Mk3), (pre-2016), etc.
  // Loop to handle nested parens like "Mazda MX-5 (Mk4 (ND))" — a single pass
  // would leave a stray ")" because [^)]* stops at the first ")".
  let prev: string;
  do {
    prev = simplified;
    simplified = simplified.replace(/\s*\([^()]*\)\s*/g, ' ');
  } while (simplified !== prev);

  // Remove standalone years only when they appear in parentheses (already handled above)
  // Do NOT strip standalone years like "2008" — they can be model numbers (Peugeot 2008, 3008, etc.)

  // Remove "Mk" model codes (e.g., "Mk3", "Mk2")
  simplified = simplified.replace(/\s+Mk\d+\b/gi, '');

  // Restore hyphens that Gemini or unslugify drops for EV/crossover model names.
  // These must run BEFORE the GT-strip below so "e-tron GT" is preserved correctly.
  simplified = simplified.replace(/\be[\s]+tron\b/gi, 'e-tron');       // Audi e-tron
  simplified = simplified.replace(/\be[\s]+c4\b/gi, 'e-c4');           // Citroen e-C4
  simplified = simplified.replace(/\be[\s]+niro\b/gi, 'e-niro');       // Kia e-Niro
  simplified = simplified.replace(/\be[\s]+pace\b/gi, 'e-pace');       // Jaguar e-Pace
  simplified = simplified.replace(/\bf[\s]+pace\b/gi, 'f-pace');       // Jaguar F-Pace
  simplified = simplified.replace(/\bf[\s]+type\b/gi, 'f-type');       // Jaguar F-Type
  simplified = simplified.replace(/\bi[\s]+pace\b/gi, 'i-pace');       // Jaguar I-Pace
  simplified = simplified.replace(/\be[\s]+tech\b/gi, 'e-tech');       // Renault e-Tech
  simplified = simplified.replace(/\be[\s]+tense\b/gi, 'e-tense');     // DS e-Tense
  simplified = simplified.replace(/\bmach[\s]+e\b/gi, 'mach-e');       // Ford Mustang Mach-E
  simplified = simplified.replace(/\bcorsa[\s]+e\b/gi, 'corsa-e');     // Vauxhall Corsa-e
  simplified = simplified.replace(/\bmokka[\s]+e\b/gi, 'mokka-e');     // Vauxhall Mokka-e
  simplified = simplified.replace(/\bcr[\s]+v\b/gi, 'cr-v');           // Honda CR-V
  simplified = simplified.replace(/\bhr[\s]+v\b/gi, 'hr-v');           // Honda HR-V
  simplified = simplified.replace(/\bbr[\s]+v\b/gi, 'br-v');           // Honda BR-V
  simplified = simplified.replace(/\bzr[\s]+v\b/gi, 'zr-v');           // Honda ZR-V
  simplified = simplified.replace(/\bc[\s]+hr\b/gi, 'c-hr');           // Toyota C-HR
  simplified = simplified.replace(/\bx[\s]+trail\b/gi, 'x-trail');     // Nissan X-Trail
  simplified = simplified.replace(/\bgt[\s]+r\b/gi, 'gt-r');           // Nissan GT-R
  simplified = simplified.replace(/\bs[\s]+max\b/gi, 's-max');         // Ford S-Max
  simplified = simplified.replace(/\bt[\s]+cross\b/gi, 't-cross');     // VW T-Cross
  simplified = simplified.replace(/\bt[\s]+roc\b/gi, 't-roc');         // VW T-Roc
  simplified = simplified.replace(/\bs[\s]+cross\b/gi, 's-cross');     // Suzuki S-Cross
  simplified = simplified.replace(/\be[\s]+nv200\b/gi, 'e-nv200');     // Nissan e-NV200

  // Remove common trim levels and suffixes.
  // Note 1: "Electric" is intentionally excluded — it's a model name for Mini Electric, etc.
  // Note 2: GT is KEPT when it follows "e-tron" — "e-tron GT" is a distinct model from "e-tron".
  // Note 3: Protect model names that happen to contain trim-level keywords (GT-R, GT86, AMG GT).
  const hasEtronGT = /\be-tron\s+gt\b/i.test(simplified);
  // Temporarily encode compound model names before stripping trim tokens
  simplified = simplified.replace(/\bGT-R\b/gi, '__GTR__');           // Nissan GT-R
  simplified = simplified.replace(/\bGT86\b/gi, '__GT86__');           // Toyota GT86
  simplified = simplified.replace(/\bGT4\b/gi, '__GT4__');             // Porsche GT4
  simplified = simplified.replace(/\bAMG\s+GT\b/gi, '__AMGGT__');     // Mercedes AMG GT (standalone model)
  simplified = simplified.replace(/\bMcLaren\s+GT\b/gi, '__MCLARENGT__'); // McLaren GT (standalone model)
  simplified = simplified.replace(/\s+(GT|GTI|GTE|GTD|ST|RS|R|M Sport|S-Line|AMG|Type R)\b/gi, '');
  // Restore encoded model names
  simplified = simplified.replace(/__GTR__/gi, 'GT-R');
  simplified = simplified.replace(/__GT86__/gi, 'GT86');
  simplified = simplified.replace(/__GT4__/gi, 'GT4');
  simplified = simplified.replace(/__AMGGT__/gi, 'AMG GT');
  simplified = simplified.replace(/__MCLARENGT__/gi, 'McLaren GT');
  // Restore "GT" for the Audi e-tron GT sports car (audi_e-tron_gt.jpg exists separately)
  if (hasEtronGT) simplified = simplified.replace(/\be-tron\b/i, 'e-tron GT');
  simplified = simplified.replace(/\s+(\d+\.\d+[A-Z]?)\b/gi, ''); // Engine size
  simplified = simplified.replace(/\s+(EcoBoost|TDI|TSI|HDi|BlueHDi|VTEC|PureTech|VTi|VVT-i|CDTI|CDTi|i-VTEC|dCi|CRDi|SCe|TCe|Turbo|Hybrid|EV|e-Tech|MHEV|Electrified|e-Power|eHEV|Electric\s+Drive)\b/gi, '');

  // Remove trailing year ranges like "2019+" or "2018+" not already caught by parens stripping
  // Use $ not \b — word boundary fails after non-word chars like "+"
  simplified = simplified.replace(/\s+\d{4}[+\-]\d*$/, '');

  // Remove specific model variant suffixes
  simplified = simplified.replace(/\s+Cactus$/gi, ''); // Citroen C4 Cactus -> Citroen C4
  simplified = simplified.replace(/\s+X-Type$/gi, ''); // Jaguar X-Type
  simplified = simplified.replace(/\s+\d{3}h\b/gi, ''); // Lexus CT 200h, IS 300h, NX 300h, RX 450h -> base models

  // Remove EV model badges that aren't part of the stored filename
  // NOTE: do NOT strip "e-tron" — audi_e-tron.jpg and audi_q4_e-tron.jpg use it as part of the name
  simplified = simplified.replace(/\s+iV\b/g, '');         // Skoda Enyaq iV -> Skoda Enyaq
  simplified = simplified.replace(/\s+Plug-In\b/gi, '');   // remove PHEV badge words

  // Clean up extra spaces
  simplified = simplified.replace(/\s+/g, ' ').trim();

  return simplified;
};

/**
 * Get car image URL from backend database
 * @param carName - Full car name (e.g., "Ford Fiesta" or "Toyota Yaris (2020-2021)")
 * @returns Image URL or null if not available
 */
// Cars where the generic R2 image is known-bad — skip it so Parkers image is used instead.
const SKIP_GENERIC_R2 = new Set([
  'toyota prius',
  'hyundai ioniq electric',  // hyundai_ioniq_electric.webp not in R2; parkers version works
  'lexus rz',                // lexus_rz.webp is a panoramic sunroof interior shot; parkers is a proper exterior
]);

// Display names where the generic simplified lookup would collapse an EV to an
// ICE model. Keep this separate from SKIP_GENERIC_R2 because the simplified key
// for "Ford Explorer EV" is "ford explorer", which is valid for the petrol SUV.
const SKIP_GENERIC_R2_DISPLAY_NAMES = new Set([
  'ford explorer ev',
]);

const normalizeDisplayNameForImageSkip = (carName: string): string =>
  carName
    .split('(')[0]
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const canonicalizeCarImageName = (carName: string): string => {
  const normalized = carName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized.startsWith('hyundai ioniq')) return carName;
  const explicitIoniqModel = normalized.match(/\bioniq\s*(5|6|9)\b/);
  if (explicitIoniqModel) return `Hyundai IONIQ ${explicitIoniqModel[1]}`;
  if (/\b(electric|ae)\b/.test(normalized)) return 'Hyundai IONIQ Electric';

  return carName;
};

export const getCarImageUrl = (carName: string, year?: number): string | null => {
  if (!carName) return null;

  const canonicalName = canonicalizeCarImageName(carName);

  if (SKIP_GENERIC_R2_DISPLAY_NAMES.has(normalizeDisplayNameForImageSkip(canonicalName))) return null;

  // Simplify car name by removing years and trim levels — also what the SKIP
  // check runs against, so it matches regardless of gen-label suffix
  // (e.g. "Lexus RZ (Gen1 2023–present)" → "lexus rz").
  const simplifiedName = simplifyCarNameForImage(canonicalName);
  console.log(`[ImageService] Simplified "${carName}" to "${simplifiedName}"`);
  if (SKIP_GENERIC_R2.has(simplifiedName.toLowerCase())) return null;

  // Convert to storage filename format (lowercase with underscores)
  const storageFileName = simplifiedName.toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[!#.+]/g, '');

  // If year provided and a generation match exists, try generation-specific image first
  if (year) {
    const genCode = getGenerationSlug(canonicalName, year);
    if (genCode) {
      return `${IMAGE_BASE_URL}/${storageFileName}_${genCode}.webp`;
    }
  }

  return `${IMAGE_BASE_URL}/${storageFileName}.webp`;
};

/**
 * Get the R2 URL for a Parkers-sourced image of a car.
 * Returns e.g. IMAGE_BASE_URL/ford_fiesta_parkers.webp
 * Returns null if the slug map has no entry for this car or IMAGE_BASE_URL is unset.
 */
export const getParkersImageUrl = (carName: string): string | null => {
  if (!carName) return null;
  const slug = findParkersSlug(canonicalizeCarImageName(carName));
  if (!slug) return null;
  const [make, model] = slug.split('/');
  const key = `${make.replace(/-/g, '_')}_${model.replace(/-/g, '_')}_parkers.webp`;
  return `${IMAGE_BASE_URL}/${key}`;
};

/**
 * Check if car image exists in database
 * Uses a lightweight HEAD request to avoid downloading the full image
 * @param carName - Full car name
 * @returns Promise that resolves to true if image exists
 */
export const checkCarImageExists = async (carName: string): Promise<boolean> => {
  try {
    const imageUrl = getCarImageUrl(carName);
    if (!imageUrl) return false;
    
    const response = await fetch(imageUrl, { method: 'HEAD' });
    return response.ok;
  } catch (error) {
    console.warn(`Image check failed for ${carName}:`, error);
    return false;
  }
};

/**
 * Get car image with fallback support
 * Tries backend database first, then falls back to provided fallback URL
 * @param carName - Full car name
 * @param fallbackUrl - Fallback image URL if database image not available
 * @returns Promise that resolves to the best available image URL
 */
export const getCarImageWithFallback = async (
  carName: string, 
  fallbackUrl?: string
): Promise<string | null> => {
  try {
    const imageUrl = getCarImageUrl(carName);
    if (!imageUrl) return fallbackUrl || null;
    
    // Try to fetch image metadata (lightweight check)
    const exists = await checkCarImageExists(carName);
    
    if (exists) {
      return imageUrl;
    }
    
    return fallbackUrl || null;
  } catch (error) {
    console.warn(`Error fetching car image for ${carName}:`, error);
    return fallbackUrl || null;
  }
};

/**
 * Preload car image
 * Useful for preloading images before they're displayed
 * @param carName - Full car name
 */
export const preloadCarImage = (carName: string): void => {
  const imageUrl = getCarImageUrl(carName);
  if (!imageUrl) return;
  
  const img = new Image();
  img.src = imageUrl;
};

/**
 * Extract make and model from car name
 * Useful for generating fallback image URLs from third-party services
 * @param carName - Full car name (e.g., "Ford Fiesta 1.0 EcoBoost")
 * @returns Object with make and model
 */
export const extractMakeModel = (carName: string): { make: string; model: string } => {
  if (!carName) return { make: '', model: '' };
  
  // Remove common suffixes and trim
  const cleaned = carName
    .replace(/\b(20\d{2})\b/g, '') // Remove year
    .replace(/\b\d+\.\d+[A-Z]?\b/g, '') // Remove engine size (e.g., "1.0", "2.0T")
    .replace(/\b(EcoBoost|TDI|TSI|GTI|GT|GTE|R-Line|S-Line|M Sport|AMG|Hybrid|Electric|Diesel|Petrol)\b/gi, '') // Remove trim
    .trim();
  
  const parts = cleaned.split(/\s+/).filter(part => part.length > 0);
  
  if (parts.length === 0) return { make: '', model: '' };
  
  const make = parts[0];
  const model = parts.slice(1, Math.min(3, parts.length)).join(' ');
  
  return { make, model };
};

/**
 * Generate AutoTrader search URL for a car
 * Useful as a fallback when direct listing URLs aren't available
 * @param carName - Full car name
 * @returns AutoTrader search URL
 */
export const generateAutoTraderUrl = (carName: string): string => {
  const { make, model } = extractMakeModel(carName);
  
  if (!make) {
    return 'https://www.autotrader.co.uk/car-search';
  }
  
  const params = new URLSearchParams();
  params.set('make', make.toLowerCase());
  
  if (model) {
    // Normalize model for URL (replace spaces with hyphens)
    const normalizedModel = model.toLowerCase().replace(/\s+/g, '-');
    params.set('model', normalizedModel);
  }
  
  return `https://www.autotrader.co.uk/car-search?${params.toString()}`;
};
