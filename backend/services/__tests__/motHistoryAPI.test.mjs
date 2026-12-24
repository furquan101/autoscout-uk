import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseMOTHistory } from '../motHistoryAPI.js';

test('parseMOTHistory reads DVSA v1 defects into failures, advisories and issue summaries', () => {
  const parsed = parseMOTHistory({
    registration: 'QQ16QQB',
    make: 'NISSAN',
    model: 'JUKE',
    firstUsedDate: '2016-03-31',
    fuelType: 'Petrol',
    motTests: [
      {
        completedDate: '2026-02-14T11:17:12.000Z',
        testResult: 'PASSED',
        odometerValue: '60200',
        defects: [
          { text: 'Nearside Front Suspension arm ball joint has slight play', type: 'ADVISORY', dangerous: false },
          { text: 'Offside Front Suspension arm ball joint has slight play', type: 'ADVISORY', dangerous: false },
        ],
      },
      {
        completedDate: '2022-02-18T09:10:00.000Z',
        testResult: 'FAILED',
        odometerValue: '39604',
        defects: [
          { text: 'Nearside Front Suspension arm ball joint excessively worn', type: 'MAJOR', dangerous: false },
          { text: 'Rear tyre worn close to legal limit', type: 'ADVISORY', dangerous: false },
        ],
      },
    ],
  }, {
    colour: 'GREY',
    engineCapacity: 1197,
    co2Emissions: 128,
    taxStatus: 'Taxed',
    motStatus: 'Valid',
  });

  assert.equal(parsed.registration, 'QQ16QQB');
  assert.equal(parsed.engineCapacity, 1197);
  assert.equal(parsed.colour, 'GREY');
  assert.equal(parsed.mileageHistory[0].advisories.length, 2);
  assert.match(parsed.mileageHistory[0].advisories[0], /Suspension arm ball joint/i);
  assert.deepEqual(parsed.mileageHistory[1].failureReasons, ['Nearside Front Suspension arm ball joint excessively worn']);
  assert.equal(parsed.failureTypes.structural, 1);
  assert.ok(parsed.commonIssues.some((issue) => /Suspension/i.test(issue.issue)));
});

test('parseMOTHistory also reads legacy rfrAndComments', () => {
  const parsed = parseMOTHistory({
    registration: 'QQ16QQA',
    make: 'VOLKSWAGEN',
    model: 'UP',
    firstUsedDate: '2016-05-28',
    fuelType: 'Petrol',
    motTests: [
      {
        completedDate: '2023-02-20T10:00:00.000Z',
        testResult: 'FAILED',
        odometerValue: '40742',
        rfrAndComments: [
          { text: 'Fuel filler cap/sealing device sealing washer torn', type: 'FAIL' },
          { text: 'Steering rack inner joint has slight play', type: 'ADVISORY' },
        ],
      },
    ],
  });

  assert.deepEqual(parsed.mileageHistory[0].failureReasons, ['Fuel filler cap/sealing device sealing washer torn']);
  assert.deepEqual(parsed.mileageHistory[0].advisories, ['Steering rack inner joint has slight play']);
  assert.equal(parsed.failureTypes.engine, 1);
});

test('firstTimePassRate collapses fail-to-pass retests into the original failed event', () => {
  const parsed = parseMOTHistory({
    registration: 'RT20BAD',
    make: 'VAUXHALL',
    model: 'CORSA',
    firstUsedDate: '2019-03-01',
    fuelType: 'Petrol',
    motTests: [
      {
        completedDate: '2025-05-16',
        testResult: 'PASSED',
        odometerValue: '52000',
        defects: [],
      },
      {
        completedDate: '2025-05-10',
        testResult: 'FAILED',
        odometerValue: '51800',
        defects: [{ text: 'Wiper blade not clearing screen', type: 'MAJOR' }],
      },
      {
        completedDate: '2024-05-10',
        testResult: 'PASSED',
        odometerValue: '41000',
        defects: [],
      },
    ],
  });

  assert.equal(parsed.passRate, 66.7);
  assert.equal(parsed.firstTimePassRate, 50);
  assert.equal(parsed.mileageHistory[1].retestPassedAfterDays, 6);
});
