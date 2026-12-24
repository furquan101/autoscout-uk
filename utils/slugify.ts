/**
 * Utility functions for converting car names to URL-friendly slugs
 * and vice versa
 */

import { POPULAR_CARS } from '../data/popularCars';
import carGenerations from '../data/carGenerations.json' assert { type: 'json' };

/**
 * Convert a car name to a URL-friendly slug
 * Example: "Toyota Yaris" → "toyota-yaris"
 * Example: "BMW 3 Series" → "bmw-3-series"
 */
export const slugify = (carName: string): string => {
  return carName
    .toLowerCase()
    .trim()
    // Replace spaces and special characters with hyphens
    .replace(/[^\w\s-]/g, '') // Remove special characters except word chars, spaces, hyphens
    .replace(/\s+/g, '-') // Replace spaces with hyphens
    .replace(/-+/g, '-') // Replace multiple hyphens with single hyphen
    .replace(/^-+|-+$/g, ''); // Remove leading/trailing hyphens
};

/**
 * Slug → canonical name lookup, built once from all known car names.
 *
 * Covers every car in POPULAR_CARS and carGenerations.json — no manual
 * entries needed. If two names produce the same slug (e.g. "Smart #1" and
 * "Smart 1"), the first insertion wins, which is the correct real car name
 * because POPULAR_CARS lists real names and is processed first.
 */
const _slugToName = new Map<string, string>();

(function buildSlugToName() {
  const sources: string[] = [
    ...POPULAR_CARS,
    ...Object.keys(carGenerations as Record<string, unknown>),
  ];
  for (const name of sources) {
    const s = slugify(name);
    if (s && !_slugToName.has(s)) {
      _slugToName.set(s, name);
    }
  }
})();

/**
 * Convert a slug back to a car name.
 *
 * Resolution order:
 *   1. Known-name map (derived from POPULAR_CARS + carGenerations.json)
 *   2. General fallback — capitalize first letter of each segment
 *
 * The map covers all cars in the system, so special-case entries are no
 * longer needed and the fallback only fires for unknown/user-typed slugs.
 *
 * Example: "volvo-xc90" → "Volvo XC90"  (from map)
 * Example: "toyota-yaris" → "Toyota Yaris"  (from map)
 * Example: "some-new-model" → "Some New Model"  (fallback)
 */
export const unslugify = (slug: string): string => {
  const known = _slugToName.get(slug);
  if (known) return known;

  // Fallback: capitalize first letter of each hyphen-separated word
  return slug
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
};

/**
 * Normalize a car name for consistent comparison
 * Converts to lowercase and trims whitespace
 */
export const normalizeCarName = (carName: string): string => {
  return carName.toLowerCase().trim();
};
