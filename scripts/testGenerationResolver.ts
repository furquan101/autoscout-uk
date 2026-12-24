import { extractYearsFromSlug, resolveGeneration, resolveGenerationCacheKey } from '../utils/generationResolver';

let passed = 0;
let failed = 0;

function assert(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    console.log(`  ✅ ${label}`);
    passed++;
  } else {
    console.error(`  ❌ ${label}`);
    console.error(`     Expected: ${JSON.stringify(expected)}`);
    console.error(`     Actual:   ${JSON.stringify(actual)}`);
    failed++;
  }
}

console.log('\n--- extractYearsFromSlug ---');
assert('single year', extractYearsFromSlug('honda-civic-2019'), { base: 'honda-civic', years: [2019] });
assert('year range', extractYearsFromSlug('honda-civic-2019-2020'), { base: 'honda-civic', years: [2019, 2020] });
assert('no year', extractYearsFromSlug('honda-civic'), { base: 'honda-civic', years: [] });
assert('bmw year range', extractYearsFromSlug('bmw-4-series-2021-2022'), { base: 'bmw-4-series', years: [2021, 2022] });

console.log('\n--- resolveGeneration ---');
assert('Honda Civic 2019 → fk8', resolveGeneration('Honda Civic', 2019)?.code, 'fk8');
assert('Honda Civic 2022 → fl5', resolveGeneration('Honda Civic', 2022)?.code, 'fl5');
assert('BMW 4 Series 2021 → g22', resolveGeneration('BMW 4 Series', 2021)?.code, 'g22');
assert('BMW 4 Series 2015 → f32', resolveGeneration('BMW 4 Series', 2015)?.code, 'f32');
assert('Unknown car → null', resolveGeneration('Fiat Punto', 2019), null);

console.log('\n--- resolveGenerationCacheKey ---');
assert('honda-civic-2019-2020 → honda-civic-fk8', resolveGenerationCacheKey('honda-civic-2019-2020'), 'honda-civic-fk8');
assert('bmw-4-series-2021 → bmw-4-series-g22', resolveGenerationCacheKey('bmw-4-series-2021'), 'bmw-4-series-g22');
assert('no year → null', resolveGenerationCacheKey('honda-civic'), null);
assert('unknown car → null', resolveGenerationCacheKey('fiat-punto-2019'), null);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
