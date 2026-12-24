import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFinancialScore } from './financialEngine.js';

const financialData = {
  originalMSRP: 18000,
  currentUsedPrice: 9000,
  depreciationPct: 50,
};

test('derives PureTech engine from reg data before known-fault matching', async () => {
  const result = await calculateFinancialScore({
    car: 'Citroen C4',
    make: 'Citroen',
    model: 'C4',
    year: 2015,
    fuelType: 'Petrol',
    engineSize: 1199,
  }, financialData, 'value');

  assert.equal(result.faultDepreciationImpact, 10);
});

test('does not apply PureTech petrol faults to a 1.6 diesel reg', async () => {
  const result = await calculateFinancialScore({
    car: 'Citroen C4',
    make: 'Citroen',
    model: 'C4',
    year: 2015,
    fuelType: 'Diesel',
    engineSize: 1560,
  }, financialData, 'value');

  assert.equal(result.faultDepreciationImpact, 0);
});
