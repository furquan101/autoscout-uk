import { getBestEvCars } from '../utils/bestEvCars.ts';
import { getWorstEvCars } from '../utils/worstEvCars.ts';
import monthlyRecommendations from '../data/monthly-recommendations.json' with { type: 'json' };
import fs from 'fs';
const cached = new Set(fs.readdirSync('./public/cache/reports').filter(f=>f.endsWith('.json')).map(f=>f.replace(/\.json$/,'')));
const slugify = (s) => s.toLowerCase().trim().replace(/[^\w\s-]/g,'').replace(/\s+/g,'-').replace(/-+/g,'-').replace(/^-+|-+$/g,'');
const strip = (n) => n.split('(')[0].trim();

const TOP_CAR_BASE_NAMES = new Set(
  (monthlyRecommendations.topCars ?? [])
    .map(c => ((c.baseName ?? c.name ?? '').split('(')[0]).trim().toLowerCase())
    .filter(Boolean)
);

const best = getBestEvCars(8);
const worstEv = getWorstEvCars(20)
  .filter(car => !TOP_CAR_BASE_NAMES.has(car.name.split('(')[0].trim().toLowerCase()))
  .slice(0, 10);

const showCarousel = (label, cards) => {
  console.log(`\n=== ${label} (${cards.length}) ===`);
  let miss = 0;
  for (const c of cards) {
    const slug = slugify(strip(c.name));
    const hit = cached.has(slug);
    if (!hit) miss++;
    console.log(`${hit?'HIT ':'MISS'} ${c.name} -> ${slug}`);
  }
  console.log(`MISSES: ${miss}`);
  return miss;
};

let totalMiss = 0;
totalMiss += showCarousel('TOP ELECTRIC (8 cards)', best);
totalMiss += showCarousel('WORST EVs in Poor Performers (10 cards)', worstEv);
console.log(`\nTOTAL MISSES: ${totalMiss}`);
