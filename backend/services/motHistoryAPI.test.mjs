import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMOTHistory } from './motHistoryAPI.js';

test('parseMOTHistory reads current DVSA defects and first-time pass rate', () => {
  const parsed = parseMOTHistory(
    {
      registration: 'AB12CDE',
      make: 'NISSAN',
      model: 'JUKE',
      firstUsedDate: '2016-03-31',
      fuelType: 'Petrol',
      primaryColour: 'GREY',
      engineSize: '1197',
      motTests: [
        {
          completedDate: '2024-05-01T10:00:00.000Z',
          testResult: 'PASSED',
          odometerValue: '50000',
          motTestNumber: '1',
          location: 'A',
          defects: [],
        },
        {
          completedDate: '2025-05-10T09:00:00.000Z',
          testResult: 'FAILED',
          odometerValue: '59000',
          motTestNumber: '2',
          location: 'B',
          defects: [
            { type: 'MAJOR', text: 'Nearside front tyre tread depth below requirements' },
            { type: 'ADVISORY', text: 'Rear brake pipe corroded but not seriously weakened' },
          ],
        },
        {
          completedDate: '2025-05-16T09:30:00.000Z',
          testResult: 'PASSED',
          odometerValue: '59010',
          motTestNumber: '3',
          location: 'B',
          defects: [],
        },
      ],
    },
    {
      taxStatus: 'Taxed',
      motStatus: 'Valid',
      colour: 'Grey',
      motExpiryDate: '2026-05-15',
      taxDueDate: '2026-04-01',
      co2Emissions: 128,
      engineCapacity: 1197,
      euroStatus: 'EURO 6',
      dateOfLastV5CIssued: '2024-01-01',
      monthOfFirstRegistration: '2016-03',
      markedForExport: false,
    },
  );

  assert.equal(parsed.registration, 'AB12CDE');
  assert.equal(parsed.passRate, 66.7);
  assert.equal(parsed.firstTimePassRate, 50);
  assert.equal(parsed.engineSize, 1197);
  assert.equal(parsed.primaryColour, 'GREY');
  assert.equal(parsed.colour, 'Grey');
  assert.equal(parsed.vesDetails.motExpiryDate, '2026-05-15');
  assert.equal(parsed.distinctMotCentres, 2);

  const failedEntry = parsed.mileageHistory.find((entry) => entry.result === 'FAILED');
  assert.deepEqual(failedEntry.failureReasons, ['Nearside front tyre tread depth below requirements']);
  assert.deepEqual(failedEntry.advisories, ['Rear brake pipe corroded but not seriously weakened']);
  assert.equal(failedEntry.retestPassedAfterDays, 6);
});

test('parseMOTHistory keeps legacy rfrAndComments failures and advisories', () => {
  const parsed = parseMOTHistory({
    registration: 'XY99ZZZ',
    make: 'HONDA',
    model: 'JAZZ',
    firstUsedDate: '2015.03.23',
    fuelType: 'Petrol',
    colour: 'BLUE',
    motTests: [
      {
        completedDate: '2023.04.01 08:30:00',
        testResult: 'FAILED',
        odometerValue: '42000',
        motTestNumber: 'legacy-1',
        testedByMotcentre: 'Legacy Centre',
        rfrAndComments: [
          { type: 'FAIL', text: 'Stop lamp not working' },
          { type: 'ADVISORY', text: 'Front brake disc worn but not seriously weakened' },
        ],
      },
    ],
  });

  assert.equal(parsed.passRate, 0);
  assert.equal(parsed.firstTimePassRate, 0);
  assert.equal(parsed.firstUsedDate, '2015-03-23');
  assert.deepEqual(parsed.mileageHistory[0].failureReasons, ['Stop lamp not working']);
  assert.deepEqual(parsed.mileageHistory[0].advisories, ['Front brake disc worn but not seriously weakened']);
  assert.equal(parsed.mileageHistory[0].retestPassedAfterDays, null);
  assert.equal(parsed.commonIssues[0].issue, 'Lighting issues');
});
