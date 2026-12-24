import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const generationData = JSON.parse(
  readFileSync(join(__dirname, '..', '..', 'data', 'carGenerations.json'), 'utf-8')
);

// lowercase canonical name → canonical name
const CANONICAL_LOOKUP = new Map();
for (const name of Object.keys(generationData)) {
  CANONICAL_LOOKUP.set(name.toLowerCase(), name);
}

// DVSA returns make/model in inconsistent case; map common variants to the
// canonical form used in carGenerations.json. All-caps marques (BMW, BYD, MG,
// DS) need explicit entries because titleCase would produce "Bmw" / "Byd".
const MAKE_CANONICAL = {
  bmw: 'BMW',
  byd: 'BYD',
  mg: 'MG',
  ds: 'DS',
  kgm: 'KGM',
  'mercedes-benz': 'Mercedes',
  'mercedes benz': 'Mercedes',
  mercedes: 'Mercedes',
  vw: 'Volkswagen',
  volkswagen: 'Volkswagen',
  'land-rover': 'Land Rover',
  'land rover': 'Land Rover',
  landrover: 'Land Rover',
  'rolls-royce': 'Rolls-Royce',
  'rolls royce': 'Rolls-Royce',
  'aston-martin': 'Aston Martin',
  'aston martin': 'Aston Martin',
  'alfa-romeo': 'Alfa Romeo',
  'alfa romeo': 'Alfa Romeo',
};

const titleCase = (s) =>
  s.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());

const canonicaliseMake = (rawMake) => {
  const lower = (rawMake || '').toLowerCase().trim();
  return MAKE_CANONICAL[lower] || titleCase(lower);
};

const carNameToSlugInternal = (name) =>
  (name || '')
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

const yearFromDateLike = (value) => {
  if (!value) return null;
  const match = String(value).match(/\b(19|20)\d{2}\b/);
  return match ? parseInt(match[0], 10) : null;
};

const resolveGenerationForYear = (canonical, year) => {
  if (!canonical || !year) return { generation: null, generationSlug: null };
  const gens = generationData[canonical];
  if (!Array.isArray(gens)) return { generation: null, generationSlug: null };
  const generation = gens.find((g) => year >= g.startYear && (g.endYear == null || year <= g.endYear)) ?? null;
  return {
    generation,
    generationSlug: generation ? `${carNameToSlugInternal(canonical)}-${generation.code}` : null,
  };
};

const isLikelyAudiRs3 = ({ canonicalMake, words, engineSize, fuelType }) => {
  const isAudiA3 = canonicalMake === 'Audi' && (words[0] === 'a3' || words.includes('a3'));
  const cc = Number(engineSize);
  const fuel = String(fuelType || '').toLowerCase();
  return isAudiA3 && Number.isFinite(cc) && cc >= 2400 && cc <= 2600 && (!fuel || fuel.includes('petrol'));
};

// Make-specific rules that map a trim-laden DVSA model string to the canonical
// model name. Each rule receives the model words array (lowercased) and
// returns a canonical model name in the form used by carGenerations.json
// (e.g. "3 Series", "X3", "A-Class", "A4", "iX1") — or null to fall through.
const MAKE_RULES = {
  BMW: (words) => {
    const first = words[0] || '';
    if (!first) return null;
    // M2..M8 (one digit only — pure M model)
    if (/^m\d$/.test(first)) return first.toUpperCase();
    // M Performance variants: M340i, M550d → strip M, treat as series
    const mPerf = first.match(/^m(\d)\d{1,2}[a-z]*$/);
    if (mPerf) return `${mPerf[1]} Series`;
    // i3, i4, i5, i7, i8 — keep lowercase i
    if (/^i\d$/.test(first)) return first;
    // iX, iX1, iX3
    if (/^ix\d?$/.test(first)) return 'iX' + first.slice(2);
    // X1..X7, Z3, Z4
    if (/^[xz]\d$/.test(first)) return first.toUpperCase();
    // 1xx-8xx series, optional letters: 320d, 330e, 118i, 540i M Sport
    const series = first.match(/^(\d)\d{1,2}[a-z]*$/);
    if (series) return `${series[1]} Series`;
    // Alpina B3, Alpina B5
    if (first === 'alpina' && words[1]) return `Alpina ${words[1].toUpperCase()}`;
    return null;
  },
  Mercedes: (words) => {
    const first = words[0] || '';
    const second = words[1] || '';
    if (!first) return null;
    // A180, B200, C220, E300, S500 → "A-Class" etc. (also a 180, b 200 split form)
    const cls = first.match(/^([abces])\d{2,3}[a-z]*$/);
    if (cls) return `${cls[1].toUpperCase()}-Class`;
    if (/^[abces]$/.test(first) && /^\d{2,3}/.test(second)) {
      return `${first.toUpperCase()}-Class`;
    }
    // GLA, GLB, GLC, GLE, GLS, EQA, EQB, EQC, EQE, EQS
    const suv = first.match(/^(gla|glb|glc|gle|gls|eqa|eqb|eqc|eqe|eqs)\b/);
    if (suv) return suv[1].toUpperCase();
    // GT (AMG GT, Mercedes-AMG GT)
    if (first === 'gt' || (first === 'amg' && second === 'gt')) return 'GT';
    // V-Class, X-Class, G-Class, CLA, CLS
    if (/^(v|x|g)$/.test(first) && /^class/i.test(second)) {
      return `${first.toUpperCase()}-Class`;
    }
    if (/^(cla|cls|sl|slc|slk)\b/.test(first)) return first.toUpperCase();
    return null;
  },
  Audi: (words) => {
    const first = (words[0] || '').toLowerCase();
    if (!first) return null;
    // A1..A8, Q1..Q8 (Q4 e-tron also covered if in canonical list)
    if (/^[aq]\d$/.test(first)) return first.toUpperCase();
    // RS3, RS4, RS6, RSQ8, S3, S4, S6, S8
    if (/^rs\d$/.test(first)) return first.toUpperCase();
    if (/^s\d$/.test(first)) return first.toUpperCase();
    if (/^rsq\d$/.test(first)) return first.toUpperCase();
    // TT, R8
    if (first === 'tt' || first === 'r8') return first.toUpperCase();
    // e-tron, e-tron GT
    if (first === 'e-tron' || first === 'etron') {
      if ((words[1] || '').toLowerCase() === 'gt') return 'e-tron GT';
      return 'e-tron';
    }
    return null;
  },
  Volvo: (words) => {
    const first = (words[0] || '').toLowerCase();
    if (!first) return null;
    // XC40, XC60, XC90, S60, S90, V60, V90, EX30, EX90, EC40
    const m = first.match(/^(xc|s|v|ex|ec)(\d{2,3})$/);
    if (m) return `${m[1].toUpperCase()}${m[2]}`;
    return null;
  },
  Lexus: (words) => {
    const first = (words[0] || '').toUpperCase();
    if (!first) return null;
    // CT, IS, ES, GS, LS, LC, RC, NX, RX, UX, RZ, LBX, LM
    if (/^(CT|IS|ES|GS|LS|LC|RC|NX|RX|UX|RZ|LBX|LM)\d{0,3}H?$/.test(first)) {
      return first.replace(/\d.*/, '').replace(/H$/, '');
    }
    return null;
  },
  Vauxhall: (words) => {
    // DVSA often returns model as just "ASTRA SRI 1.4 TURBO" — first word IS
    // usually the model. Title-case it and let longest-prefix pick it up.
    const first = words[0] || '';
    if (!first) return null;
    return titleCase(first);
  },
};

/**
 * Normalize a (make, model) pair from the DVSA MOT API.
 *
 * DVSA's `model` field often contains trim/variant strings (e.g.
 * "330e SPORT PRO AUTO" or "YARIS HYBRID ICON"). The slug derived from this
 * raw string almost never matches a pre-generated cache file, which causes
 * the VRM lookup flow to fail in production where live LLM is disabled.
 *
 * Returns:
 *   - canonical: series-level cache key that's likely to hit the static
 *     cache today (e.g. "BMW 3 Series", "Mercedes A-Class").
 *   - variant: more specific identifier suitable for variant-level cache or
 *     on-demand generation (e.g. "BMW 330e", "Mercedes A180"). Equal to
 *     `canonical` when the DVSA first word IS the canonical model
 *     (e.g. "BMW X3", "Audi A4") — i.e. there is no extra granularity to
 *     extract from the model string.
 *
 * Returns null when both inputs are empty/missing.
 *
 * Strategy for canonical:
 *   1. Direct match — full "make model" already canonical
 *   2. Longest-prefix match — drop trailing words until canonical hit
 *   3. Make-specific rule — BMW/Mercedes/Audi etc. derive series from variant
 *   4. Fallback — title-cased make + first model word
 */
export const normalizeDvsaModel = (rawMake, rawModel, opts = {}) => {
  const make = (rawMake || '').trim();
  const model = (rawModel || '').trim();
  if (!make || !model) return null;

  const canonicalMake = canonicaliseMake(make);
  const makeLower = canonicalMake.toLowerCase();
  const words = model.split(/\s+/).map((w) => w.toLowerCase());
  const firstWord = words[0] || '';
  const warnings = [];

  let canonical = null;
  let forcedVariant = null;

  // DVSA sometimes reports RS3s under the type-approved A3 model. A 2.5-litre
  // petrol A3 is safely the RS3 five-cylinder, and pricing must not use the
  // ordinary A3 report.
  if (isLikelyAudiRs3({
    canonicalMake,
    words,
    engineSize: opts.engineSize,
    fuelType: opts.fuelType,
  })) {
    canonical = 'Audi RS3';
    forcedVariant = 'Audi RS3';
    warnings.push('DVSA reports this as Audi A3, but the 2.5-litre petrol engine identifies it as Audi RS3.');
  }

  // DVSA C4 Cactus values normally arrive as "C4 CACTUS". The static model
  // data is keyed under Citroen C4 generations, but the UI should still name
  // the specific body style.
  if (!canonical && canonicalMake === 'Citroen' && words[0] === 'c4' && words.includes('cactus')) {
    canonical = 'Citroen C4';
    forcedVariant = 'Citroen C4 Cactus';
  }

  // 1. Direct full-string match
  if (!canonical) {
    const direct = CANONICAL_LOOKUP.get(`${makeLower} ${words.join(' ')}`);
    if (direct) canonical = direct;
  }

  // 2. Longest-prefix match: walk word-by-word, longest to shortest. Try both
  // "make + prefix" (e.g. "BMW 3 Series") and bare "prefix" (e.g. "Range Rover
  // Evoque" — Land Rover models are listed in carGenerations.json without the
  // "Land Rover" prefix on Range Rover entries).
  if (!canonical) {
    for (let len = words.length; len >= 1; len--) {
      const prefix = words.slice(0, len).join(' ');
      const withMake = CANONICAL_LOOKUP.get(`${makeLower} ${prefix}`);
      if (withMake) { canonical = withMake; break; }
      const bare = CANONICAL_LOOKUP.get(prefix);
      if (bare) { canonical = bare; break; }
    }
  }

  // 3. Make-specific rule
  if (!canonical) {
    const rule = MAKE_RULES[canonicalMake];
    if (rule) {
      const ruleResult = rule(words);
      if (ruleResult) {
        const ruled = CANONICAL_LOOKUP.get(`${makeLower} ${ruleResult.toLowerCase()}`);
        canonical = ruled || `${canonicalMake} ${ruleResult}`;
      }
    }
  }

  // 4. Fallback: title-cased make + first model word.
  if (!canonical) {
    canonical = `${canonicalMake} ${titleCase(firstWord)}`;
  }

  // Variant id: more specific name for on-demand variant-level cache.
  // For BMW "330e SPORT PRO AUTO" → "BMW 330e" (canonical is "BMW 3 Series").
  // For Audi "A4 AVANT TFSI" → "Audi A4" (canonical is also "Audi A4" — no
  // extra granularity to extract; variant equals canonical).
  // For Mercedes "A180 AMG Line" → "Mercedes A180".
  // When the DVSA first word is already part of the canonical name (e.g.
  // "RANGE" in "Range Rover Evoque", "GOLF" in "Volkswagen Golf GTI"), the
  // canonical IS the right variant — there is no additional engine/fuel
  // identifier in the leading model token.
  const canonicalLower = canonical.toLowerCase();
  const variant = forcedVariant ?? (firstWord && !canonicalLower.split(/\s+/).includes(firstWord)
    ? `${canonicalMake} ${formatVariantToken(firstWord)}`
    : canonical);
  const year = opts.year ?? yearFromDateLike(opts.firstUsedDate ?? opts.registrationDate);
  const { generation, generationSlug } = resolveGenerationForYear(canonical, year);

  return { canonical, variant, generation, generationSlug, warnings };
};

/**
 * Format a raw DVSA token (lowercased) for display in a variant string.
 * Preserves lowercase 'i' / 'iX' for BMW EVs; otherwise uppercases letters.
 * Examples: "330e" → "330e", "ix3" → "iX3", "i3" → "i3", "a180" → "A180",
 * "x3" → "X3", "rs6" → "RS6".
 */
const formatVariantToken = (token) => {
  if (/^i\d+$/.test(token)) return token; // i3, i4, i5, i7, i8
  if (/^ix\d*$/.test(token)) return 'iX' + token.slice(2); // iX, iX1, iX3
  // Letters+digits ("330e", "a180", "x3", "m340i") — uppercase letters except
  // a trailing single fuel-type letter (d/e/i) which stays lowercase.
  if (/^[a-z]+\d+[a-z]?$/.test(token) || /^\d+[a-z]?$/.test(token)) {
    return token.replace(/^[a-z]+/, (s) => s.toUpperCase());
  }
  return titleCase(token);
};

/**
 * Build the URL slug for a normalized car name. Mirrors the slugify rules in
 * backend/server.js's mot-history handler so existing URLs don't change.
 */
export const carNameToSlug = (name) =>
  carNameToSlugInternal(name);
