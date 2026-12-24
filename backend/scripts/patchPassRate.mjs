#!/usr/bin/env node

import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const FILES = [
  join(__dirname, '..', 'data', 'precomputed', 'monthly-recommendations.json'),
  join(__dirname, '..', '..', 'data', 'monthly-recommendations.json'),
];

const motPassRatesPath = join(__dirname, '..', 'data', 'motPassRates.json');
const motPassRatesRaw = JSON.parse(readFileSync(motPassRatesPath, 'utf8'));
const motPassRates = motPassRatesRaw.data || motPassRatesRaw;

const normalizeMOTKey = (key) => {
  let k = key
    .replace(/^mercedes-benz /, 'mercedes-benz ')
    .replace(/^mercedes benz /, 'mercedes-benz ')
    .replace(/^mercedes (?!benz)/, 'mercedes-benz ');
  if (/^range rover\b/.test(k)) k = 'land rover ' + k;
  return k;
};

const lookupAggregate = (make, model) => {
  const key = normalizeMOTKey(`${make} ${model}`.toLowerCase());
  const modelData = motPassRates[key];
  if (!modelData) return null;
  const entries = Object.values(modelData);
  if (entries.length === 0) return null;
  const totalTests = entries.reduce((s, e) => s + e.totalTests, 0);
  if (totalTests === 0) return null;
  const weightedPass = entries.reduce((s, e) => s + e.passRate * e.totalTests, 0);
  return {
    passRate: Math.round((weightedPass / totalTests) * 10) / 10,
    totalTests,
  };
};

const lookupGen = (make, model, gen) => {
  if (!gen) return null;
  const key = normalizeMOTKey(`${make} ${model}`.toLowerCase());
  const modelData = motPassRates[key];
  if (!modelData) return null;
  const end = gen.endYear ?? new Date().getFullYear();
  const entries = Object.entries(modelData)
    .filter(([y]) => {
      const yr = parseInt(y, 10);
      return Number.isFinite(yr) && yr >= gen.startYear && yr <= end;
    })
    .map(([, v]) => v);
  if (entries.length === 0) return null;
  const totalTests = entries.reduce((s, e) => s + e.totalTests, 0);
  if (totalTests === 0) return null;
  const weightedPass = entries.reduce((s, e) => s + e.passRate * e.totalTests, 0);
  return {
    passRate: Math.round((weightedPass / totalTests) * 10) / 10,
    totalTests,
  };
};

const splitMakeModel = (carName) => {
  // car.name is like "Honda CR-V (5th Generation)" — strip the gen suffix
  const noGen = carName.replace(/\s*\(.*\)\s*$/, '').trim();
  const parts = noGen.split(/\s+/);
  // Two-word makes
  const twoWord = ['Land Rover', 'Range Rover', 'Aston Martin', 'Alfa Romeo'];
  for (const m of twoWord) {
    if (noGen.toLowerCase().startsWith(m.toLowerCase())) {
      return { make: m, model: noGen.slice(m.length).trim() };
    }
  }
  return { make: parts[0], model: parts.slice(1).join(' ') };
};

const patch = (filePath) => {
  const data = JSON.parse(readFileSync(filePath, 'utf8'));
  const cars = data.topCars || [];
  let patched = 0;
  let missing = 0;

  for (const car of cars) {
    const br = car.reliabilityBreakdown;
    if (!br) continue;
    const { make, model } = splitMakeModel(car.name);
    const gen = br.generation;
    const dvsa = lookupGen(make, model, gen) || lookupAggregate(make, model);
    if (dvsa) {
      br.passRate = dvsa.passRate;
      br.passRateTests = dvsa.totalTests;
      patched++;
    } else {
      br.passRate = null;
      br.passRateTests = 0;
      missing++;
    }
  }

  // Same for worstCars if present
  for (const car of (data.worstCars || [])) {
    const br = car.reliabilityBreakdown;
    if (!br) continue;
    const { make, model } = splitMakeModel(car.name);
    const gen = br.generation;
    const dvsa = lookupGen(make, model, gen) || lookupAggregate(make, model);
    if (dvsa) {
      br.passRate = dvsa.passRate;
      br.passRateTests = dvsa.totalTests;
    } else {
      br.passRate = null;
      br.passRateTests = 0;
    }
  }

  writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  console.log(`✓ ${filePath}`);
  console.log(`  topCars: ${patched} patched with real pass rate, ${missing} no DVSA data`);
};

for (const f of FILES) patch(f);
