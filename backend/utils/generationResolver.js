import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const generationData = JSON.parse(
  readFileSync(join(__dirname, '..', '..', 'data', 'carGenerations.json'), 'utf-8')
);

const titleCase = (name) =>
  name.split(' ').map(w => w[0]?.toUpperCase() + w.slice(1).toLowerCase()).join(' ');

export const getGenerationsForCar = (carName) => {
  if (!carName) return null;
  const gens = generationData[carName] ?? generationData[titleCase(carName)];
  return Array.isArray(gens) && gens.length > 0 ? gens : null;
};

export const resolveGeneration = (carName, year) => {
  const gens = getGenerationsForCar(carName);
  if (!gens) return null;
  if (year) {
    return gens.find(g => year >= g.startYear && (g.endYear == null || year <= g.endYear)) ?? null;
  }
  return gens.find(g => g.endYear == null) ?? gens.reduce((a, b) => a.startYear > b.startYear ? a : b);
};

export const generationRepresentativeYear = (gen) => {
  const end = gen.endYear ?? new Date().getFullYear();
  return Math.floor((gen.startYear + end) / 2);
};

export const generationYearRange = (gen) => ({
  start: gen.startYear,
  end: gen.endYear ?? new Date().getFullYear(),
});
