import generationData from '../data/carGenerations.json' assert { type: 'json' };
import { unslugify } from './slugify';

export interface CarGeneration {
  code: string;
  displayName: string;
  startYear: number;
  endYear: number | null;
}

const CAR_GENERATIONS = generationData as Record<string, CarGeneration[]>;

const YEAR_REGEX = /\b((?:19|20)\d{2})\b/g;

export function extractYearsFromSlug(slug: string): { base: string; years: number[] } {
  const years: number[] = [];
  let match: RegExpExecArray | null;
  YEAR_REGEX.lastIndex = 0;
  while ((match = YEAR_REGEX.exec(slug)) !== null) {
    years.push(parseInt(match[1], 10));
  }
  const base = slug
    .replace(/[-]?(?:19|20)\d{2}[-]?/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return { base, years };
}

export function resolveGeneration(carName: string, year: number): CarGeneration | null {
  // Try exact match first; fall back to title-case so "SEAT Leon" finds "Seat Leon" key etc.
  const titleCase = carName.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
  const gens = CAR_GENERATIONS[carName] ?? CAR_GENERATIONS[titleCase];
  if (!gens) return null;
  return gens.find(g => year >= g.startYear && (g.endYear === null || year <= g.endYear)) ?? null;
}

export function resolveGenerationCacheKey(slug: string): string | null {
  const { base, years } = extractYearsFromSlug(slug);
  if (years.length === 0) return null;
  const carName = unslugify(base);
  const gen = resolveGeneration(carName, years[0]);
  if (!gen) return null;
  return `${base}-${gen.code}`;
}

/**
 * Splits a generation-qualified query like "Honda Civic 10th Generation (2017–2021)"
 * into { baseCarName: "Honda Civic", generationContext: "10th Generation (2017–2021)" }.
 * Returns null if the query doesn't end with a known generation year range or the prefix
 * doesn't match a known car name.
 *
 * This lookup-based approach handles all carGenerations.json displayName styles correctly,
 * including "Corsa D (2006–2014)", "F10 (2010–2016)", "Mk4 (Typ 9N) (1997–2003)" etc.
 */
export function extractGenerationContext(query: string): { baseCarName: string; generationContext: string } | null {
  // Must end with (YYYY–YYYY) or (YYYY–present)
  const yearRangeMatch = query.match(/^(.+)\s+(\([0-9]{4}[–\-](?:[0-9]{4}|present)\))$/i);
  if (!yearRangeMatch) return null;

  // Try all known car names, longest first to prefer specific matches
  const knownCarNames = Object.keys(CAR_GENERATIONS).sort((a, b) => b.length - a.length);
  for (const carName of knownCarNames) {
    if (query.startsWith(carName + ' ')) {
      const generationContext = query.slice(carName.length + 1).trim();
      return { baseCarName: carName, generationContext };
    }
  }
  return null;
}
