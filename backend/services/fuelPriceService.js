/**
 * Fuel Price Service
 * Fetches live UK pump prices from the GOV.UK DESNZ weekly road fuel prices
 * dataset. The live value is cached in memory for 24 hours. If GOV.UK cannot
 * be reached, the service falls back to the persisted weekly snapshot written
 * by the scheduled refresh job, then finally to a hardcoded fallback.
 */

import axios from 'axios';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export const FUEL_PRICES_FILE = join(__dirname, '..', 'data', 'fuelPrices.json');

// Fallback prices are only used when both live GOV.UK and the persisted
// snapshot are unavailable.
export const FALLBACK_PRICES = {
  petrolPencePerLitre: 156.99,
  dieselPencePerLitre: 189.81,
  petrolPerLitre: 1.5699,
  dieselPerLitre: 1.8981,
  date: '27/04/2026',
  source: 'fallback',
  updatedAt: '2026-04-29T00:00:00.000Z',
};

// GOV.UK Content API path for weekly road fuel prices.
const GOV_UK_CONTENT_API =
  'https://www.gov.uk/api/content/government/statistics/weekly-road-fuel-prices';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

let _cache = null;
let _cachedAt = null;

function isValidPence(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 80 && n <= 300;
}

export function normaliseFuelPricesSnapshot(value) {
  if (!value || typeof value !== 'object') return null;

  const petrolPence = Number(value.petrolPencePerLitre);
  const dieselPence = Number(value.dieselPencePerLitre);
  if (!isValidPence(petrolPence) || !isValidPence(dieselPence)) return null;

  return {
    petrolPencePerLitre: petrolPence,
    dieselPencePerLitre: dieselPence,
    petrolPerLitre: Number.isFinite(Number(value.petrolPerLitre))
      ? Number(value.petrolPerLitre)
      : +(petrolPence / 100).toFixed(4),
    dieselPerLitre: Number.isFinite(Number(value.dieselPerLitre))
      ? Number(value.dieselPerLitre)
      : +(dieselPence / 100).toFixed(4),
    date: value.date ? String(value.date) : null,
    source: value.source ? String(value.source) : 'gov_uk_desnz',
    updatedAt: value.updatedAt ? String(value.updatedAt) : null,
  };
}

/**
 * Parse the DESNZ weekly fuel prices CSV.
 *
 * Values are in pence per litre. Column 1 is ULSP petrol, column 2 is ULSD
 * diesel in the current GOV.UK CSV layout.
 */
export function parseFuelPricesCsv(csvText) {
  const text = String(csvText || '').replace(/^\uFEFF/, '');
  const lines = text
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);

  let petrolCol = -1;
  let dieselCol = -1;
  let dataStartRow = -1;

  for (let i = 0; i < Math.min(lines.length, 10); i++) {
    const cols = lines[i].split(',').map(col => col.toLowerCase().trim());
    const pumpCols = cols.reduce((acc, col, idx) => {
      if (col.includes('pump price')) acc.push(idx);
      return acc;
    }, []);

    if (pumpCols.length >= 2) {
      petrolCol = pumpCols[0];
      dieselCol = pumpCols[1];
      dataStartRow = i + 1;
      break;
    }

    if (pumpCols.length === 1 && petrolCol === -1) {
      petrolCol = pumpCols[0];
      dataStartRow = i + 1;
    }
  }

  if (petrolCol === -1) {
    petrolCol = 1;
    dieselCol = 2;
    dataStartRow = 1;
  }

  for (let i = lines.length - 1; i >= dataStartRow; i--) {
    const cols = lines[i].split(',');
    const petrolVal = parseFloat(cols[petrolCol]);
    const rawDiesel = dieselCol >= 0 ? parseFloat(cols[dieselCol]) : NaN;

    if (isValidPence(petrolVal)) {
      const dieselVal = isValidPence(rawDiesel) ? rawDiesel : petrolVal + 6;
      return {
        petrolPencePerLitre: petrolVal,
        dieselPencePerLitre: dieselVal,
        petrolPerLitre: +(petrolVal / 100).toFixed(4),
        dieselPerLitre: +(dieselVal / 100).toFixed(4),
        date: cols[0]?.trim() || null,
        source: 'gov_uk_desnz',
      };
    }
  }

  return null;
}

async function findCSVUrl() {
  const response = await axios.get(GOV_UK_CONTENT_API, { timeout: 10000 });
  const attachments = response.data?.details?.attachments || [];
  const csvAttachments = attachments.filter(a => a.content_type === 'text/csv');
  if (csvAttachments.length === 0) return null;

  const currentYear = String(new Date().getFullYear());
  const preferred = csvAttachments.find(a => (a.title || '').includes(currentYear));
  return (preferred || csvAttachments[0]).url || null;
}

export async function fetchLiveFuelPrices() {
  const csvUrl = await findCSVUrl();
  if (!csvUrl) throw new Error('CSV URL not found in GOV.UK Content API response');

  const csvResponse = await axios.get(csvUrl, {
    timeout: 30000,
    responseType: 'text',
  });

  const parsed = parseFuelPricesCsv(csvResponse.data);
  if (!parsed) throw new Error('Could not extract pump prices from CSV');
  return parsed;
}

export function readPersistedFuelPrices(filePath = FUEL_PRICES_FILE) {
  if (!existsSync(filePath)) return null;

  try {
    return normaliseFuelPricesSnapshot(JSON.parse(readFileSync(filePath, 'utf8')));
  } catch {
    return null;
  }
}

export function writeFuelPricesSnapshot(prices, filePath = FUEL_PRICES_FILE) {
  const normalised = normaliseFuelPricesSnapshot(prices);
  if (!normalised) throw new Error('Invalid fuel price snapshot');

  const payload = {
    ...normalised,
    updatedAt: new Date().toISOString(),
  };

  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`);
  return payload;
}

/**
 * Return the latest UK pump fuel prices.
 *
 * @returns {{ petrolPencePerLitre, dieselPencePerLitre, petrolPerLitre, dieselPerLitre, date, source, updatedAt? }}
 */
export async function getFuelPrices(options = {}) {
  const now = typeof options.now === 'number' ? options.now : Date.now();

  if (!options.bypassCache && _cache && _cachedAt && now - _cachedAt < CACHE_TTL_MS) {
    return _cache;
  }

  const fetchLive = options.fetchLive || fetchLiveFuelPrices;
  const persistedPath = options.persistedPath || FUEL_PRICES_FILE;

  try {
    const parsed = normaliseFuelPricesSnapshot(await fetchLive());
    if (!parsed) throw new Error('Live response did not contain valid fuel prices');

    _cache = parsed;
    _cachedAt = now;
    console.log(
      `[fuel-prices] Live update: petrol ${parsed.petrolPencePerLitre}p/L, ` +
      `diesel ${parsed.dieselPencePerLitre}p/L (${parsed.date || 'latest'})`
    );
    return _cache;
  } catch (error) {
    const persisted = readPersistedFuelPrices(persistedPath);
    if (persisted) {
      console.warn(
        `[fuel-prices] Live fetch failed: ${error.message}. ` +
        `Using persisted snapshot from ${persisted.date || persisted.updatedAt || 'unknown date'}.`
      );
      _cache = persisted;
      _cachedAt = now;
      return _cache;
    }

    console.warn(`[fuel-prices] Live fetch failed: ${error.message}. Using hardcoded fallback.`);
    return FALLBACK_PRICES;
  }
}

export async function initFuelPrices() {
  await getFuelPrices().catch(() => {});
}

export function resetFuelPriceCacheForTests() {
  _cache = null;
  _cachedAt = null;
}
