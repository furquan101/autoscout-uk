import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  getFuelPrices,
  parseFuelPricesCsv,
  readPersistedFuelPrices,
  resetFuelPriceCacheForTests,
} from './fuelPriceService.js';

test('parseFuelPricesCsv returns the latest valid row', () => {
  const csv = [
    'Date,ULSP Pump price in pence/litre,ULSD Pump price in pence/litre',
    '20/04/2026,157.42,190.10',
    '27/04/2026,156.99,189.81',
  ].join('\n');

  assert.deepEqual(parseFuelPricesCsv(csv), {
    petrolPencePerLitre: 156.99,
    dieselPencePerLitre: 189.81,
    petrolPerLitre: 1.5699,
    dieselPerLitre: 1.8981,
    date: '27/04/2026',
    source: 'gov_uk_desnz',
  });
});

test('readPersistedFuelPrices normalises persisted snapshots', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fuel-prices-'));
  const filePath = join(dir, 'fuelPrices.json');
  writeFileSync(filePath, JSON.stringify({
    petrolPencePerLitre: 156.99,
    dieselPencePerLitre: 189.81,
    date: '27/04/2026',
    source: 'gov_uk_desnz',
  }));

  assert.deepEqual(readPersistedFuelPrices(filePath), {
    petrolPencePerLitre: 156.99,
    dieselPencePerLitre: 189.81,
    petrolPerLitre: 1.5699,
    dieselPerLitre: 1.8981,
    date: '27/04/2026',
    source: 'gov_uk_desnz',
    updatedAt: null,
  });
});

test('getFuelPrices falls back to persisted snapshot when live fetch fails', async () => {
  resetFuelPriceCacheForTests();

  const dir = mkdtempSync(join(tmpdir(), 'fuel-prices-'));
  const filePath = join(dir, 'fuelPrices.json');
  writeFileSync(filePath, JSON.stringify({
    petrolPencePerLitre: 156.99,
    dieselPencePerLitre: 189.81,
    petrolPerLitre: 1.5699,
    dieselPerLitre: 1.8981,
    date: '27/04/2026',
    source: 'gov_uk_desnz',
    updatedAt: '2026-04-29T00:00:00.000Z',
  }));

  const prices = await getFuelPrices({
    bypassCache: true,
    persistedPath: filePath,
    fetchLive: async () => {
      throw new Error('network unavailable');
    },
  });

  assert.equal(prices.petrolPencePerLitre, 156.99);
  assert.equal(prices.dieselPencePerLitre, 189.81);
  assert.equal(prices.source, 'gov_uk_desnz');
  assert.equal(prices.date, '27/04/2026');
});
