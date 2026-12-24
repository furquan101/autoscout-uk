import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveEngineFromDvsa } from './engineDerivation.js';

test('derives high-confidence engine labels from DVSA capacity and fuel', () => {
  assert.equal(deriveEngineFromDvsa('Citroen', 1560, 'Diesel'), '1.6 BlueHDi / 1.6 HDi');
  assert.equal(deriveEngineFromDvsa('Nissan', 1197, 'Petrol'), '1.2 DIG-T');
  assert.equal(deriveEngineFromDvsa('Citroen', 1199, 'Petrol'), '1.2 PureTech');
});

test('does not infer an engine when capacity/fuel is ambiguous', () => {
  assert.equal(deriveEngineFromDvsa('Honda', 1318, 'Petrol'), null);
  assert.equal(deriveEngineFromDvsa('Citroen', 1997, 'Diesel'), null);
});
