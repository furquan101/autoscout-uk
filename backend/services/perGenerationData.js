import { readFileSync, existsSync, statSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = join(__dirname, '..', '..', 'data');

const PARKERS_PATH = join(dataDir, 'parkersPerGeneration.json');
const MSRP_PATH = join(dataDir, 'msrpPerGeneration.json');
const ANCHORS_PATH = join(dataDir, 'priceAnchorsPerGeneration.json');

const cache = {
  parkers: { data: null, mtime: 0 },
  msrp: { data: null, mtime: 0 },
  anchors: { data: null, mtime: 0 },
};

// Lazy-load with mtime check so the data is picked up as the enrichment
// scripts write entries — no need to restart the backend.
const loadIfStale = (slot, path) => {
  if (!existsSync(path)) {
    slot.data = slot.data || {};
    return slot.data;
  }
  const mtime = statSync(path).mtimeMs;
  if (slot.mtime !== mtime || slot.data === null) {
    try {
      slot.data = JSON.parse(readFileSync(path, 'utf-8'));
      slot.mtime = mtime;
    } catch {
      slot.data = slot.data || {};
    }
  }
  return slot.data;
};

const keyOf = (carName, genCode) => `${carName}__${genCode}`;

export const getParkersPerGen = (carName, genCode) => {
  if (!carName || !genCode) return null;
  const data = loadIfStale(cache.parkers, PARKERS_PATH);
  return data[keyOf(carName, genCode)] || null;
};

export const getMSRPPerGen = (carName, genCode) => {
  if (!carName || !genCode) return null;
  const data = loadIfStale(cache.msrp, MSRP_PATH);
  return data[keyOf(carName, genCode)] || null;
};

export const getPriceAnchorPerGen = (carName, genCode) => {
  if (!carName || !genCode) return null;
  const data = loadIfStale(cache.anchors, ANCHORS_PATH);
  return data[keyOf(carName, genCode)] || null;
};
