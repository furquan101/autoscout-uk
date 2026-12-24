import { readFileSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import { getGenerationsForCar, generationRepresentativeYear } from './generationResolver.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Read TOP_500_UK_CARS from TypeScript source file.
 * Returns car names ordered by UK sales volume.
 * @returns {string[]}
 */
export const getTop500UKCars = () => {
  try {
    const dataPath = join(__dirname, '..', '..', 'data', 'top100UKCars.ts');
    const fileContent = readFileSync(dataPath, 'utf-8');

    let arrayMatch = fileContent.match(/export const TOP_500_UK_CARS = \[([\s\S]*?)\];/);
    if (!arrayMatch) {
      arrayMatch = fileContent.match(/export const TOP_100_UK_CARS = \[([\s\S]*?)\];/);
      if (!arrayMatch) return [];
    }

    const carMatches = arrayMatch[1].match(/"([^"]+)"/g);
    if (!carMatches) return [];
    return carMatches.map(m => m.replace(/"/g, ''));
  } catch (error) {
    console.error('Error reading TOP_500_UK_CARS:', error.message);
    return [];
  }
};

const CANDIDATE_REPRESENTATIVE_YEAR = new Date().getFullYear() - 4;

// Build a per-gen display name as "Model (Gen suffix)". The homepage card
// components split on the first "(" and push the parenthetical onto a second
// line — same pattern used for year-qualified WorstCar names like
// "Ford Focus (Mk4)". This keeps generation info secondary in the visual
// hierarchy and prevents the main title from getting noisy.
//
// Examples:
//   "Toyota Yaris" + "4th Generation" → "Toyota Yaris (4th Generation)"
//   "Vauxhall Corsa" + "Corsa F"      → "Vauxhall Corsa (F)"   (dedup the prefix)
//   "Ford Fiesta"   + "Mk5"           → "Ford Fiesta (Mk5)"
//   "BMW 3 Series"  + "G20/G21"       → "BMW 3 Series (G20/G21)"
const formatDisplayName = (modelName, gen) => {
  const parts = modelName.split(' ');
  const lastWord = parts[parts.length - 1] || '';
  let genName = gen.displayName || gen.code || '';
  // Strip the model's last word from the front of the gen name if duplicated,
  // e.g. "Corsa" model + "Corsa F" gen → just "F".
  if (lastWord && genName.toLowerCase().startsWith(lastWord.toLowerCase() + ' ')) {
    genName = genName.slice(lastWord.length + 1);
  }
  return genName ? `${modelName} (${genName})` : modelName;
};

const baseCandidate = (name) => ({
  car: name,
  reliabilityScore: 5,
  valueScore: 5,
  popularityScore: 0,
  recencyScore: 5,
  maintenanceScore: 5,
  sourceCount: 1,
  uniqueSourceCount: 1,
  reasons: [],
  tags: [],
  sampleUrls: [],
  totalMentions: 1,
});

/**
 * Build candidate objects for the top N UK cars, expanded per generation.
 *
 * For each model in TOP_500_UK_CARS:
 *   - If carGenerations.json has generations → emit one candidate per gen,
 *     each carrying { generation, year: representativeYear, displayName }.
 *   - If no gen data → emit a single model-level candidate with year: null
 *     (aggregate DVSA lookup) and faultYear: CANDIDATE_REPRESENTATIVE_YEAR.
 */
export const buildDatabaseCandidates = (n = 200) => {
  const cars = getTop500UKCars().slice(0, n);
  const candidates = [];
  for (const name of cars) {
    const gens = getGenerationsForCar(name);
    if (gens) {
      for (const gen of gens) {
        const repYear = generationRepresentativeYear(gen);
        candidates.push({
          ...baseCandidate(name),
          generation: gen,
          year: repYear,
          faultYear: repYear,
          displayName: formatDisplayName(name, gen),
        });
      }
    } else {
      candidates.push({
        ...baseCandidate(name),
        generation: null,
        year: null,
        faultYear: CANDIDATE_REPRESENTATIVE_YEAR,
        displayName: name,
      });
    }
  }
  return candidates;
};
