/**
 * AutoScout's own used-price estimates.
 *
 * Fills `typicalUsedPrice2026` in data/priceAnchors.ts and data/evData.ts from
 * a simple formula. It reads no used-car adverts and no third-party valuations:
 *
 *   estimate = new price × share of value left at that age
 *
 * - New price: the recommended trim's new price in that model's saved report,
 *   else the launch price in data/msrpPerGeneration.json (both AI estimates),
 *   else NEW_PRICES below (approximate UK list prices, typed in by hand).
 *   A launch price is raised 3% for each year between launch and the car's year.
 * - Value left: round-number assumptions, not fitted to market data. See
 *   valueLeft().
 *
 * Results are rough guides, rounded to £250 or £500, not valuations.
 *
 * Usage: npx tsx scripts/estimatePrices.ts [--check]
 *   --check  fail if the files don't match the formula, and change nothing
 */
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { slugify } from '../utils/slugify';

export const PRICE_YEAR = 2026;

/** Models with no report or launch price to use: [new price, registration year]. */
const NEW_PRICES: Record<string, [number, number]> = {
  'ford focus st': [32000, 2021],
  'volkswagen golf gtd': [33000, 2021],
  'bmw 2 series gran coupe': [30000, 2021],
  'kia carnival': [45000, 2022],
  'volkswagen up': [14000, 2020],
  'volkswagen multivan': [52000, 2022],
  'ford edge': [40000, 2020],
  'ford tourneo connect': [30000, 2022],
  'toyota proace city': [27000, 2021],
  'toyota gr86': [30000, 2022],
  'nissan leaf gen 2': [29000, 2020],
  'nissan leaf e+': [35000, 2020],
  'volkswagen e-golf': [31000, 2019],
  'audi q8 e-tron': [70000, 2023],
  'audi q6 e-tron': [62000, 2024],
  'bmw i7': [110000, 2023],
  'bmw ix2': [52000, 2024],
  'hyundai kona electric': [33000, 2021],
  'kia niro ev': [37000, 2022],
  'kia soul ev': [34000, 2021],
  'lexus ux 300e': [44000, 2021],
  'mg4': [28000, 2023],
  'mini cooper se': [30000, 2021],
  'mini aceman': [32000, 2024],
  'peugeot e-3008': [46000, 2024],
  'peugeot e-rifter': [32000, 2022],
  'renault scenic e-tech': [38000, 2024],
  'vauxhall corsa-e': [28000, 2021],
  'vauxhall mokka-e': [32000, 2021],
  'volvo ex40': [46000, 2024],
  'volvo xc40 recharge': [48000, 2022],
  'citroen e-c3': [23000, 2024],
  'cupra tavascan': [47000, 2024],
  'volkswagen id. buzz': [59000, 2023],
  'smart fortwo electric': [21000, 2019],
};

const HOLDS_VALUE = /^(toyota|lexus|honda|mazda|suzuki|porsche)\b/;
/** Sought-after or scarce models that are well known for losing little. */
const BARELY_LOSES =
  /^(suzuki jimny|porsche 911|porsche 718|alpine a110|toyota gr|toyota land cruiser|toyota supra|land rover defender|mercedes g.class|ford mustang|volkswagen amarok|honda civic type r)/;
const LOSES_FASTER = /^(land rover|range rover|jaguar|alfa romeo|maserati|jeep|ds)\b/;

/**
 * Share of the new price left after `age` years. Petrol, diesel and hybrid
 * lose 20% in year one, then 10% a year. Electric cars lose 25%, then 14%.
 * Brands known for holding value get 5 points more, faster losers 5 fewer,
 * and a few scarce models 20 more.
 */
export function valueLeft(age: number, electric: boolean, car: string): number {
  const [first, later] = electric ? [0.25, 0.14] : [0.2, 0.1];
  const base = (1 - first) * (1 - later) ** Math.max(0, age - 1);
  const brand = BARELY_LOSES.test(car) ? 0.2 : HOLDS_VALUE.test(car) ? 0.05 : LOSES_FASTER.test(car) ? -0.05 : 0;
  return Math.min(1, Math.max(0.08, base + brand));
}

export function roundEstimate(value: number): number {
  const step = value < 20000 ? 250 : 500;
  return Math.round(value / step) * step;
}

const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const generations: Record<string, { code: string; startYear: number; endYear: number | null }[]> =
  readJson('data/carGenerations.json');
const launchPrices: Record<string, { msrp: number; msrpYear: number }> = readJson('data/msrpPerGeneration.json');
const nameByLowercase = new Map(Object.keys(generations).map((name) => [name.toLowerCase(), name]));

function savedReport(car: string): { newPrice: number; year: number } | null {
  const path = `public/cache/reports/${slugify(car)}.json`;
  if (!existsSync(path)) return null;
  const { verdict, details } = readJson(path).data ?? {};
  const trimName = verdict?.recommendation?.idealTrim;
  const trims: { name: string; priceNew?: number }[] = details?.trims ?? [];
  const trim = trims.find((t) => t.name === trimName) ?? trims[Math.floor(trims.length / 2)];
  const year = Number(verdict?.year);
  return trim?.priceNew && trim.priceNew > 5000 && year ? { newPrice: trim.priceNew, year } : null;
}

export function estimateFor(rawCar: string, electricFile: boolean, refYear?: number): { price: number; year: number } | null {
  const car = rawCar.replace(/^vw /, 'volkswagen ');
  const electric = electricFile || car === 'mazda mx-30'; // electric, but listed in both files
  let newPrice: number;
  let year: number;
  const report = savedReport(car);
  if (NEW_PRICES[car]) {
    [newPrice, year] = NEW_PRICES[car];
  } else if (report && (!refYear || Math.abs(report.year - refYear) <= 1)) {
    newPrice = report.newPrice;
    year = refYear ?? report.year;
  } else {
    const name = nameByLowercase.get(car);
    if (!name) return null;
    const list = [...generations[name]].sort((a, b) => a.startYear - b.startYear);
    const wanted = refYear ?? 2022;
    const gen = [...list].reverse().find((g) => g.startYear <= wanted) ?? list[0];
    const launch = launchPrices[`${name}__${gen.code}`];
    if (!launch?.msrp) return null;
    year = Math.max(gen.startYear, Math.min(wanted, gen.endYear ?? wanted));
    newPrice = launch.msrp * 1.03 ** Math.max(0, year - launch.msrpYear);
  }
  return { price: roundEstimate(newPrice * valueLeft(PRICE_YEAR - year, electric, car)), year };
}

/** Returns the file with every price re-estimated, plus what changed. */
export function applyEstimates(source: string, electric: boolean) {
  const changes: { car: string; from: number; to: number; year: number }[] = [];
  const missing: string[] = [];
  const text = source.replace(
    /^( {2}'([^']+)':\s*\{)([\s\S]*?)(\n {2}\},|\},[^\n]*(?=\n))/gm,
    (entry, _open, car: string) => {
      const current = entry.match(/typicalUsedPrice2026:\s*(\d+)/);
      if (!current) return entry;
      const refYear = Number(entry.match(/ref:\s*'[^']*?\b(20[012]\d)\b[^']*'/)?.[1]) || undefined;
      const estimate = estimateFor(car, electric, refYear);
      if (!estimate) {
        missing.push(car);
        return entry;
      }
      changes.push({ car, from: Number(current[1]), to: estimate.price, year: estimate.year });
      return entry.replace(/typicalUsedPrice2026:\s*\d+/, `typicalUsedPrice2026: ${estimate.price}`);
    },
  );
  return { text, changes, missing };
}

if (process.argv[1]?.endsWith('estimatePrices.ts')) {
  const check = process.argv.includes('--check');
  let stale = 0;
  for (const [path, electric] of [['data/priceAnchors.ts', false], ['data/evData.ts', true]] as const) {
    const source = readFileSync(path, 'utf8');
    const { text, changes, missing } = applyEstimates(source, electric);
    if (missing.length) throw new Error(`${path}: no new price for ${missing.join(', ')}`);
    const changed = changes.filter((c) => c.from !== c.to).length;
    console.log(`${path}: ${changes.length} estimates, ${changed} ${check ? 'out of date' : 'updated'}`);
    stale += changed;
    if (!check) writeFileSync(path, text);
  }
  if (check && stale) process.exit(1);
}
