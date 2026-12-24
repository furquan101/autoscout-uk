import test from 'node:test';
import assert from 'node:assert/strict';
import { carNameToSlug, normalizeDvsaModel } from './normalizeDvsaModel.js';

test('normalizes 2.5-litre petrol Audi A3 registrations to Audi RS3', () => {
  const normalized = normalizeDvsaModel('AUDI', 'A3', {
    engineSize: 2480,
    fuelType: 'Petrol',
    firstUsedDate: '2015-08-10',
  });

  assert.equal(normalized.canonical, 'Audi RS3');
  assert.equal(normalized.variant, 'Audi RS3');
  assert.equal(carNameToSlug(normalized.canonical), 'audi-rs3');
  assert.equal(normalized.generationSlug, 'audi-rs3-8v');
  assert.match(normalized.warnings[0], /2\.5-litre petrol/);
});

test('uses first-used year to select the Nissan Juke F15 report', () => {
  const normalized = normalizeDvsaModel('NISSAN', 'JUKE', {
    firstUsedDate: '2016-03-31',
  });

  assert.equal(normalized.canonical, 'Nissan Juke');
  assert.equal(normalized.variant, 'Nissan Juke');
  assert.equal(normalized.generationSlug, 'nissan-juke-f15');
  assert.equal(normalized.generation.code, 'f15');
});

test('keeps Citroen C4 Cactus identity while using the C4 generation cache family', () => {
  const normalized = normalizeDvsaModel('CITROEN', 'C4 CACTUS', {
    firstUsedDate: '2015-03-23',
  });

  assert.equal(normalized.canonical, 'Citroen C4');
  assert.equal(normalized.variant, 'Citroen C4 Cactus');
  assert.equal(normalized.generationSlug, 'citroen-c4-gen2');
});
