#!/usr/bin/env node
/**
 * generateServiceSchedules.mjs
 *
 * Reads:
 *   scripts/service-data/templates.json  — 8 master service templates
 *   scripts/service-data/cars.csv        — one row per car model (140+ cars)
 *
 * Outputs:
 *   data/serviceSchedules.ts             — auto-generated TypeScript data file
 *
 * Usage:
 *   node scripts/generateServiceSchedules.mjs
 *
 * Adding a new car: just append a row to cars.csv and re-run this script.
 */

import { readFileSync, writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

// ---------------------------------------------------------------------------
// Load inputs
// ---------------------------------------------------------------------------

const templatesRaw = JSON.parse(
  readFileSync(resolve(__dirname, 'service-data/templates.json'), 'utf8')
);
const templates = templatesRaw.templates;

const csvRaw = readFileSync(resolve(__dirname, 'service-data/cars.csv'), 'utf8');

// ---------------------------------------------------------------------------
// CSV parser (handles quoted fields with commas inside)
// ---------------------------------------------------------------------------

function parseCSV(text) {
  const lines = text.trim().split('\n');
  const headers = parseLine(lines[0]);
  return lines.slice(1).map(line => {
    const values = parseLine(line);
    const obj = {};
    headers.forEach((h, i) => { obj[h.trim()] = (values[i] || '').trim(); });
    return obj;
  });
}

function parseLine(line) {
  const fields = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

const cars = parseCSV(csvRaw).filter(c => c.make && c.model);

// ---------------------------------------------------------------------------
// Build lookup map: normalised name -> schedule
// We group multiple rows for the same make+model (e.g. Golf petrol + Golf diesel)
// The first (or only) row per model wins for the top-level schedule.
// Where petrol and diesel differ we note it in the description.
// ---------------------------------------------------------------------------

// De-dupe: keep only unique make+model combos (first occurrence)
const seen = new Set();
const uniqueCars = cars.filter(c => {
  const key = `${c.make}|${c.model}`;
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
});

// ---------------------------------------------------------------------------
// Normalise name for lookup (matches how CarPage.tsx calls getServiceSchedule)
// ---------------------------------------------------------------------------

function normaliseName(name) {
  return name.toLowerCase()
    .replace(/['']/g, '')
    .replace(/[-_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildLookupKey(make, model) {
  return normaliseName(`${make} ${model}`);
}

// ---------------------------------------------------------------------------
// Generate schedule entries
// ---------------------------------------------------------------------------

function buildEntry(car) {
  const tpl = templates[car.template];
  if (!tpl) {
    console.warn(`  ⚠  Unknown template "${car.template}" for ${car.make} ${car.model}`);
    return null;
  }

  const intervalMiles = car.interval_miles ? parseInt(car.interval_miles, 10) : tpl.interval_miles;
  const intervalMonths = car.interval_months ? parseInt(car.interval_months, 10) : tpl.interval_months;
  const timingSystem = car.timing_system || tpl.timing_system;
  const beltMiles = car.belt_miles ? parseInt(car.belt_miles, 10) : null;
  const beltYears = car.belt_years ? parseInt(car.belt_years, 10) : null;

  return {
    make: car.make,
    model: car.model,
    lookupKey: buildLookupKey(car.make, car.model),
    intervalMiles,
    intervalMonths,
    timingSystem,
    beltMiles,
    beltYears,
    notes: car.notes || '',
    milestones: tpl.milestones,
    timeBased: tpl.time_based,
  };
}

const entries = uniqueCars.map(buildEntry).filter(Boolean);

console.log(`✓ Loaded ${entries.length} unique car models from CSV`);

// ---------------------------------------------------------------------------
// Emit TypeScript
// ---------------------------------------------------------------------------

function ts(value) {
  return JSON.stringify(value, null, 2)
    .replace(/"([^"]+)":/g, '$1:')   // unquote keys
    .replace(/"/g, "'");             // single quotes
}

function tsArr(arr, indent = 2) {
  const pad = ' '.repeat(indent);
  return JSON.stringify(arr, null, 2)
    .split('\n')
    .map((l, i) => i === 0 ? l : pad + l)
    .join('\n')
    .replace(/"([^"' ]+)":/g, '$1:')
    .replace(/"/g, "'");
}

let out = `// ============================================================
// data/serviceSchedules.ts
// AUTO-GENERATED — do not edit by hand.
// Re-generate by running: node scripts/generateServiceSchedules.mjs
// ============================================================

export interface ServiceItem {
  item: string;
  category: 'oil' | 'filters' | 'fluids' | 'ignition' | 'timing' | 'brakes' | 'tyres' | 'general';
  note?: string;
}

export interface ServiceMilestone {
  mileage: number;
  label: string;
  items: ServiceItem[];
}

export interface TimeBasedItem {
  interval: string;
  item: string;
  note: string;
}

export interface ServiceSchedule {
  make: string;
  model: string;
  intervalMiles: number;
  intervalMonths: number;
  timingSystem: 'belt' | 'chain' | 'none';
  /** Mileage at which timing belt should be replaced (belt engines only) */
  beltMiles: number | null;
  /** Max years before timing belt replacement (belt engines only) */
  beltYears: number | null;
  /** Extra notes specific to this model */
  notes: string;
  milestones: ServiceMilestone[];
  timeBased: TimeBasedItem[];
}

/** All service schedules keyed by normalised car name (lowercase, spaces) */
const schedules: Record<string, ServiceSchedule> = {
`;

for (const e of entries) {
  const key = e.lookupKey;

  out += `
  // ${e.make} ${e.model}
  '${key}': {
    make: '${e.make.replace(/'/g, "\\'")}',
    model: '${e.model.replace(/'/g, "\\'")}',
    intervalMiles: ${e.intervalMiles},
    intervalMonths: ${e.intervalMonths},
    timingSystem: '${e.timingSystem}',
    beltMiles: ${e.beltMiles ?? 'null'},
    beltYears: ${e.beltYears ?? 'null'},
    notes: '${e.notes.replace(/'/g, "\\'").replace(/\n/g, ' ')}',
    milestones: ${tsArr(e.milestones, 4)},
    timeBased: ${tsArr(e.timeBased, 4)},
  },
`;
}

out += `};

// ---------------------------------------------------------------------------
// Lookup helpers
// ---------------------------------------------------------------------------

function normalise(name: string): string {
  return name
    .toLowerCase()
    .replace(/['']/g, '')
    .replace(/[-_]/g, ' ')
    .replace(/\\s+/g, ' ')
    .trim();
}

/**
 * Look up a service schedule by car name.
 * Tries:
 *   1. Exact normalised match (e.g. "volkswagen golf")
 *   2. Partial match — name contains the lookup key
 *   3. null (caller should show generic fallback)
 */
export function getServiceSchedule(carName: string): ServiceSchedule | null {
  const n = normalise(carName);

  // 1. Exact match
  if (schedules[n]) return schedules[n];

  // 2. Scan for a key that is contained within the input name
  //    e.g. "Volkswagen Golf 2.0 TDI" → matches "volkswagen golf"
  for (const key of Object.keys(schedules)) {
    if (n.includes(key)) return schedules[key];
  }

  // 3. Try matching on model name alone (last resort)
  for (const [key, sched] of Object.entries(schedules)) {
    const modelNorm = normalise(sched.model);
    if (n.includes(modelNorm) && modelNorm.length > 3) return sched;
  }

  return null;
}

/** Returns all schedules — useful for admin/debug pages */
export function getAllServiceSchedules(): ServiceSchedule[] {
  return Object.values(schedules);
}
`;

const outPath = resolve(ROOT, 'data/serviceSchedules.ts');
writeFileSync(outPath, out, 'utf8');

console.log(`✓ Written ${entries.length} schedules → ${outPath}`);
console.log(`  File size: ${(out.length / 1024).toFixed(1)} KB`);
