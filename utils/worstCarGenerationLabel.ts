import carGenerations from '../data/carGenerations.json';
import knownFaultsData from '../data/knownFaults.json';

type Generation = { code: string; displayName: string; startYear: number; endYear?: number | null };
type Fault = { make?: string; affectedModels?: string[]; years?: (string | number)[]; fuelType?: string };

const GENERATIONS = carGenerations as Record<string, Generation[]>;
const FAULTS: Fault[] = (knownFaultsData as any).faults ?? [];

// Multi-word makes must be tried first when splitting a car name into make + model.
const MULTI_WORD_MAKES = ['Land Rover', 'Range Rover', 'Aston Martin', 'Alfa Romeo'];

const stripMake = (carName: string): string => {
  const baseName = stripParentheticalSuffix(carName);
  for (const make of MULTI_WORD_MAKES) {
    if (baseName.toLowerCase().startsWith(make.toLowerCase() + ' ')) {
      return baseName.slice(make.length + 1).trim();
    }
  }
  const firstSpace = baseName.indexOf(' ');
  return firstSpace > 0 ? baseName.slice(firstSpace + 1).trim() : baseName;
};

// Normalise inconsistent displayName values from carGenerations.json so every
// label reads as a short UK-canonical gen code (e.g. "Mk7", "F15", "DM", "Gen2").
const cleanDisplayName = (displayName: string): string => {
  let s = displayName.replace(/\s*\([^)]*Generation[^)]*\)\s*$/i, '').trim();
  const genMatch = s.match(/^(\d+)(?:st|nd|rd|th)?\s+Generation$/i) || s.match(/^(First|Second|Third|Fourth|Fifth)\s+Generation$/i);
  if (genMatch) {
    const wordToNum: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5 };
    const n = /^\d+$/.test(genMatch[1]) ? Number(genMatch[1]) : wordToNum[genMatch[1].toLowerCase()];
    if (n) return `Gen${n}`;
  }
  return s;
};

const getFaultYearsForModel = (model: string, fuelType?: string): number[] => {
  const modelLc = model.toLowerCase();
  if (modelLc.length < 2) return [];
  const escaped = modelLc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Match fault model strings that start with our model at a word boundary
  // — handles "Leaf (24kWh, 30kWh)", "I-Pace EV400", "Focus" and "Focus (2019+)" alike.
  const matcher = new RegExp('^' + escaped + '(?:\\s|\\(|$|[.,])', 'i');
  const years: number[] = [];
  for (const f of FAULTS) {
    if (!f.affectedModels) continue;
    if (fuelType && f.fuelType && f.fuelType.toUpperCase() !== fuelType.toUpperCase()) continue;
    if (!f.affectedModels.some(m => matcher.test(m.trim()))) continue;
    for (const y of f.years ?? []) {
      const n = typeof y === 'number' ? y : parseInt(y, 10);
      if (Number.isFinite(n)) years.push(n);
    }
  }
  return years;
};

const stripParentheticalSuffix = (carName: string): string =>
  carName.replace(/\s*\([^)]*\)\s*$/g, '').trim();

const normaliseGenerationToken = (label: string): string =>
  cleanDisplayName(label)
    .replace(/\b\d{4}\s*[-\u2013]\s*(?:\d{4}|present)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const generationTokens = (label: string): string[] =>
  normaliseGenerationToken(label)
    .split(/[^a-z0-9]+/i)
    .filter(Boolean);

const getExplicitGenerationToken = (carName: string): string | null => {
  const match = carName.match(/\(([^()]+)\)\s*$/);
  return match?.[1]?.trim() || null;
};

const findExplicitGeneration = (gens: Generation[], token: string): Generation | undefined => {
  const normalisedToken = normaliseGenerationToken(token);
  const tokenParts = new Set(generationTokens(token));

  return gens.find((g) => {
    const code = normaliseGenerationToken(g.code);
    const displayName = normaliseGenerationToken(g.displayName);
    const displayParts = generationTokens(g.displayName);

    return (
      code === normalisedToken ||
      displayName === normalisedToken ||
      displayParts.includes(normalisedToken) ||
      displayParts.some(part => tokenParts.has(part)) ||
      tokenParts.has(code)
    );
  });
};

// Look up generations for a car name, falling back to a base-name strip of
// EV trim suffixes (Electric, EV, E-Tech, e-tech) for cases where carGenerations
// only contains the ICE/base variant (e.g. "Hyundai Kona Electric" → "Hyundai Kona").
const lookupGenerations = (carName: string): Generation[] | null => {
  if (GENERATIONS[carName]?.length) return GENERATIONS[carName];
  const baseName = stripParentheticalSuffix(carName);
  if (baseName !== carName && GENERATIONS[baseName]?.length) return GENERATIONS[baseName];
  const stripped = baseName.replace(/\s+(Electric|EV|E-Tech|e-Tech|e-tech)$/, '').trim();
  if (stripped !== carName && GENERATIONS[stripped]?.length) return GENERATIONS[stripped];
  return null;
};

export const getWorstCarGenerationLabel = (carName: string, fuelType?: 'EV' | 'ICE'): string | null => {
  const gens = lookupGenerations(carName);
  if (!gens) return null;

  const model = stripMake(carName);
  const faultYears = getFaultYearsForModel(model, fuelType);
  const explicitGenerationToken = getExplicitGenerationToken(carName);

  let gen: Generation;
  const explicitGen = explicitGenerationToken ? findExplicitGeneration(gens, explicitGenerationToken) : null;

  if (explicitGen) {
    gen = explicitGen;
  } else if (faultYears.length > 0) {
    const latestFaultYear = Math.max(...faultYears);
    gen =
      gens.find(g => g.startYear <= latestFaultYear && (g.endYear == null || g.endYear >= latestFaultYear)) ??
      gens[gens.length - 1];
  } else {
    gen = gens[gens.length - 1];
  }

  const name = cleanDisplayName(gen.displayName);
  const end = gen.endYear ?? 'present';
  return `${name} ${gen.startYear}\u2013${end}`;
};
