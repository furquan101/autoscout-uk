import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runRuleChecks } from '../reportValidator.mjs';

const make = (mutate = (f) => f) => {
  const fixture = {
    data: {
      verdict: {
        year: 2020,
        keyStats: { fuelType: 'Petrol', mpg: '50 mpg' },
        recommendation: {
          targetPrice: 15000,
          idealTrim: 'Sport',
          idealMileage: '40,000-50,000 miles',
          maxOwners: 2,
        },
      },
      details: {
        depreciationAnalysis: {
          curve: [
            { year: '2026', value: 15000 },
            { year: '2027', value: 13000 },
          ],
        },
        listings: [],
        trims: [],
      },
    },
  };
  mutate(fixture);
  return fixture;
};

test('clean fixture passes with no flags', () => {
  const r = runRuleChecks(make());
  assert.equal(r.pass, true, `expected pass, got flags: ${r.flags.join(', ')}`);
});

// ── Fix #2: PHEV WLTP mpg is no longer flagged ──────────────────────────────
test('PHEV with 250 mpg WLTP no longer triggers phev_wltp_mpg', () => {
  const r = runRuleChecks(make(f => {
    f.data.verdict.keyStats = { fuelType: 'Plug-in Hybrid', mpg: '250 mpg' };
  }));
  assert.equal(
    r.flags.filter(x => x.startsWith('phev_wltp_mpg')).length, 0,
    'phev_wltp_mpg should not fire — UI handles PHEV mpg display separately',
  );
});

test('mpg_hallucinated still fires for petrol cars over 70 mpg', () => {
  const r = runRuleChecks(make(f => {
    f.data.verdict.keyStats = { fuelType: 'Petrol', mpg: '95 mpg' };
  }));
  assert.ok(
    r.flags.some(x => x.startsWith('mpg_hallucinated')),
    'non-PHEV mpg sanity check must still fire',
  );
});

// ── Fix #1: depreciation rule skips budget-too-low affordance reports ───────
test('depreciation_start_mismatch skips when idealTrim is "N/A"', () => {
  const r = runRuleChecks(make(f => {
    f.data.verdict.recommendation.targetPrice = 950;
    f.data.verdict.recommendation.idealTrim = 'N/A - Porsche 911 is not available in the £911-£991 budget';
    f.data.details.depreciationAnalysis.curve = [{ year: '2026', value: 90100 }];
  }));
  assert.equal(
    r.flags.filter(x => x.startsWith('depreciation_start_mismatch')).length, 0,
    'rule should skip when targetPrice is the user budget, not market price',
  );
});

test('depreciation_start_mismatch skips on plain "N/A" idealTrim', () => {
  const r = runRuleChecks(make(f => {
    f.data.verdict.recommendation.targetPrice = 950;
    f.data.verdict.recommendation.idealTrim = 'N/A';
    f.data.details.depreciationAnalysis.curve = [{ year: '2026', value: 90100 }];
  }));
  assert.equal(
    r.flags.filter(x => x.startsWith('depreciation_start_mismatch')).length, 0,
  );
});

test('depreciation_start_mismatch still fires for normal reports with curve mismatch', () => {
  const r = runRuleChecks(make(f => {
    f.data.verdict.recommendation.targetPrice = 15000;
    f.data.verdict.recommendation.idealTrim = 'Sport';
    f.data.details.depreciationAnalysis.curve = [
      { year: '2026', value: 30000 },
      { year: '2027', value: 27000 },
    ];
  }));
  assert.ok(
    r.flags.some(x => x.startsWith('depreciation_start_mismatch')),
    'rule must still fire when targetPrice and curve genuinely disagree',
  );
});
