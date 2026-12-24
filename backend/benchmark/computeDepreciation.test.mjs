import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
  assessScrapeHealth,
  buildDepreciationData,
} from './computeDepreciation.mjs';

const ROOT = join(import.meta.dirname, '..', '..');

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

const msrpTable = readJson(join(ROOT, 'backend', 'data', 'depreciationMSRP.json'));
const msrpAuditTable = readJson(join(ROOT, 'backend', 'data', 'depreciationMsrpAudit.json'));
const valueCitationTable = readJson(join(ROOT, 'backend', 'data', 'depreciationValueCitations.json'));

test('March scrape only recommends externally cited value-retention cars', () => {
  const scrape = readJson(join(ROOT, 'backend', 'benchmark', 'depreciation-prices-2026-03-29.json'));
  const output = buildDepreciationData(
    scrape,
    msrpTable,
    msrpAuditTable,
    valueCitationTable,
    '2026-04-26T00:00:00.000Z'
  );
  const carNames = output.cars.map(car => car.name);
  const exclusions = new Map(output.excludedFromHomepage.map(entry => [entry.car, entry]));
  const cars = new Map(output.fullRanking.map(car => [car.name, car]));

  assert.equal(output.rankingScope, 'popular_non_ev_under_50k');
  assert.equal(output.eligibility.minPriceSampleSize, 40);
  assert.equal(output.eligibility.minListingCount, 100);
  assert.equal(output.eligibility.maxMsrp, 50000);
  assert.equal(output.eligibility.maxPriceSpreadPct, 40);
  assert.equal(output.eligibility.requireAuditedMsrp, true);
  assert.equal(output.eligibility.requireExternalValueCitation, true);
  assert.equal(output.msrpAudit.sourceCount, msrpAuditTable.length);
  assert.equal(output.externalValueCitations.sourceCount, valueCitationTable.length);

  assert.ok(carNames.includes('Volkswagen Tiguan'));
  assert.ok(carNames.includes('Toyota Yaris'));
  assert.ok(output.cars.every(car => car.msrpAuditStatus.startsWith('AUDITED_')));
  assert.ok(output.cars.every(car => car.externalValueSourceUrl));
  assert.ok(output.cars.every(car => car.externalValueCitation));
  assert.ok(!carNames.includes('Honda CR-V'), 'Honda CR-V should wait for an external value-retention citation');

  assert.equal(cars.get('Volkswagen Tiguan').msrp, 34120);
  assert.equal(cars.get('Volkswagen Tiguan').retainedPct, 72.1);
  assert.match(cars.get('Volkswagen Tiguan').externalValueSourceLabel, /Carsa/);
  assert.equal(cars.get('Toyota Yaris').msrp, 23095);
  assert.equal(cars.get('Toyota Yaris').retainedPct, 70.9);
  assert.equal(cars.get('Dacia Jogger').msrp, 20000);
  assert.equal(cars.get('Dacia Jogger').retainedPct, 64.7);
  assert.match(cars.get('Dacia Jogger').externalValueSourceLabel, /Auto Express/);

  assert.match(
    exclusions.get('Honda CR-V').reason,
    /no external value-retention citation/
  );

  for (const car of ['Toyota Land Cruiser', 'Porsche Macan', 'Porsche Cayenne']) {
    assert.ok(!carNames.includes(car), `${car} should not be in the homepage top 20`);
    assert.ok(exclusions.has(car), `${car} should have an exclusion audit entry`);
    assert.match(
      exclusions.get(car).reason,
      /MSRP baseline exceeds £50,000 homepage cap|MSRP baseline not externally audited|only \d+ listings|price spread/
    );
  }
});

test('April scrape is refused by health checks because infrastructure failures dominate', () => {
  const scrape = readJson(join(ROOT, 'backend', 'benchmark', 'depreciation-prices-2026-04-12.json'));
  const health = assessScrapeHealth(scrape, msrpTable);

  assert.equal(health.healthy, false);
  assert.ok(health.usableCarCount < 50, `expected fewer than 50 usable cars, got ${health.usableCarCount}`);
  assert.ok(
    health.infrastructureErrorRate > 0.2,
    `expected infrastructure error rate above 20%, got ${health.infrastructureErrorRate}`
  );
});
