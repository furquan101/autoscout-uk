import { TOP_500_UK_CARS } from '../data/top100UKCars';

export const slugifyCarName = (carName: string): string =>
  carName
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

export const toBaseCarName = (name: string): string => name.split('(')[0].trim();

const canonicalCarsBySlug = new Map<string, string>();
TOP_500_UK_CARS.forEach((car) => {
  const slug = slugifyCarName(car);
  if (slug && !canonicalCarsBySlug.has(slug)) {
    canonicalCarsBySlug.set(slug, car);
  }
});

export const CANONICAL_CARS = Array.from(canonicalCarsBySlug.values());

export const KNOWN_CAR_SLUGS = new Set(CANONICAL_CARS.map(slugifyCarName));

const MULTI_WORD_MAKES = [
  'Alfa Romeo',
  'Aston Martin',
  'Land Rover',
  'Range Rover',
  'Rolls Royce',
  'Rolls-Royce',
  'DS Automobiles',
];

export const getCarMake = (carName: string): string => {
  const baseName = toBaseCarName(carName);
  const knownMake = MULTI_WORD_MAKES.find((make) => baseName.startsWith(`${make} `));
  return knownMake || baseName.split(' ')[0] || baseName;
};

export const canonicalizeCarSlug = (slug: string): string | null => {
  const cleanSlug = slug.replace(/\.md$/i, '').replace(/\/+$/g, '');
  if (KNOWN_CAR_SLUGS.has(cleanSlug)) return cleanSlug;

  const aliases = [
    cleanSlug.startsWith('vw-') ? cleanSlug.replace(/^vw-/, 'volkswagen-') : null,
    cleanSlug.startsWith('mercedes-benz-') ? cleanSlug.replace(/^mercedes-benz-/, 'mercedes-') : null,
  ].filter((candidate): candidate is string => Boolean(candidate));

  return aliases.find((candidate) => KNOWN_CAR_SLUGS.has(candidate)) || null;
};

export const carPathFromName = (carName: string): string => `/cars/${slugifyCarName(toBaseCarName(carName))}`;
