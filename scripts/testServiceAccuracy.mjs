/**
 * testServiceAccuracy.mjs
 *
 * Validates service schedule data in scripts/service-data/cars.csv against
 * ~30 hardcoded "ground truth" reference entries from manufacturer documentation
 * and specialist forums.
 *
 * Checks per entry: interval_miles, timing_system, belt_miles, belt_years
 *
 * Run: node scripts/testServiceAccuracy.mjs
 */

import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);

// ---------------------------------------------------------------------------
// CSV parsing (no external dependencies)
// ---------------------------------------------------------------------------

/**
 * Parse a single CSV line, respecting double-quoted fields that may contain commas.
 * Handles the simple case used in cars.csv where quoted fields do not contain
 * escaped inner quotes.
 */
function parseLine(line) {
  const fields = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];

    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        // escaped double-quote inside a quoted field
        field += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(field);
      field = '';
    } else {
      field += ch;
    }
  }
  fields.push(field); // last field
  return fields;
}

function parseCSV(text) {
  const lines = text.split('\n').filter(l => l.trim() !== '');
  const [headerLine, ...dataLines] = lines;
  const headers = parseLine(headerLine);

  return dataLines.map(line => {
    const values = parseLine(line);
    const row = {};
    headers.forEach((h, i) => {
      row[h.trim()] = (values[i] || '').trim();
    });
    return row;
  });
}

// ---------------------------------------------------------------------------
// Load CSV
// ---------------------------------------------------------------------------

const csvPath = join(__dirname, 'service-data', 'cars.csv');
let rows;
try {
  const csvText = readFileSync(csvPath, 'utf8');
  rows = parseCSV(csvText);
} catch (err) {
  console.error(`ERROR: Could not read ${csvPath}`);
  console.error(err.message);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Reference ground-truth data
// ---------------------------------------------------------------------------
// Sources: UK manufacturer documentation, VW Group technical bulletins,
// Ford, PSA/Stellantis, Renault, Hyundai/Kia, BMW CBS guides,
// specialist forums (HonestJohn, AutoTrader, BCA reports).
//
// Fields checked:
//   interval_miles  – allow ±1,000 tolerance (model-year variation)
//   timing_system   – must match exactly
//   belt_miles      – allow ±10,000 tolerance; null matches null
//   belt_years      – must match exactly if both non-null; null matches null
// ---------------------------------------------------------------------------

const REFERENCE = [
  // VW Group — EA211 belt @ 140k, no time limit post-Jul 2023
  { make: 'Volkswagen', model: 'Golf',    interval_miles: 10000, timing_system: 'belt',  belt_miles: 140000, belt_years: null },
  { make: 'Volkswagen', model: 'Polo',    interval_miles: 10000, timing_system: 'belt',  belt_miles: 140000, belt_years: null },
  { make: 'Volkswagen', model: 'Passat',  interval_miles: 10000, timing_system: 'belt',  belt_miles: 140000, belt_years: null },
  // SEAT uses same EA211 but quotes 180k/15yr on their own documentation
  { make: 'SEAT',       model: 'Ibiza',   interval_miles: 10000, timing_system: 'belt',  belt_miles: 180000, belt_years: 15   },
  { make: 'SEAT',       model: 'Leon',    interval_miles: 10000, timing_system: 'belt',  belt_miles: 180000, belt_years: 15   },
  // Skoda shares EA211 — 140k per Skoda UK
  { make: 'Skoda',      model: 'Octavia', interval_miles: 10000, timing_system: 'belt',  belt_miles: 140000, belt_years: null },
  // Renault/Dacia TCe — chain, 18k interval
  { make: 'Renault',    model: 'Clio',    interval_miles: 18000, timing_system: 'chain', belt_miles: null,   belt_years: null },
  { make: 'Renault',    model: 'Captur',  interval_miles: 18000, timing_system: 'chain', belt_miles: null,   belt_years: null },
  { make: 'Dacia',      model: 'Sandero', interval_miles: 18000, timing_system: 'chain', belt_miles: null,   belt_years: null },
  // PSA wet belt cars — 1.2 PureTech EB2, 60k/5yr (Peugeot/Citroen) or 60k/6yr (Vauxhall Corsa)
  { make: 'Vauxhall',   model: 'Corsa',   interval_miles: 10000, timing_system: 'belt',  belt_miles:  60000, belt_years: 6    },
  { make: 'Peugeot',    model: '208',     interval_miles: 10000, timing_system: 'belt',  belt_miles:  60000, belt_years: 5    },
  { make: 'Citroen',    model: 'C3',      interval_miles: 10000, timing_system: 'belt',  belt_miles:  60000, belt_years: 5    },
  // Ford
  { make: 'Ford',       model: 'Fiesta',  interval_miles: 10000, timing_system: 'belt',  belt_miles:  60000, belt_years: 6    },
  { make: 'Ford',       model: 'Focus',   interval_miles: 10000, timing_system: 'belt',  belt_miles:  60000, belt_years: 6    },
  { make: 'Ford',       model: 'Puma',    interval_miles: 10000, timing_system: 'chain', belt_miles: null,   belt_years: null },
  // Hyundai/Kia — chain, 10k
  { make: 'Hyundai',    model: 'i30',     interval_miles: 10000, timing_system: 'chain', belt_miles: null,   belt_years: null },
  { make: 'Hyundai',    model: 'Tucson',  interval_miles: 10000, timing_system: 'chain', belt_miles: null,   belt_years: null },
  { make: 'Kia',        model: 'Sportage',interval_miles: 10000, timing_system: 'chain', belt_miles: null,   belt_years: null },
  { make: 'Kia',        model: 'Ceed',    interval_miles: 10000, timing_system: 'chain', belt_miles: null,   belt_years: null },
  // BMW — CBS adaptive, chain, ~18k/2yr
  { make: 'BMW',        model: '3 Series',interval_miles: 18000, timing_system: 'chain', belt_miles: null,   belt_years: null },
  { make: 'BMW',        model: '1 Series',interval_miles: 18000, timing_system: 'chain', belt_miles: null,   belt_years: null },
  // Toyota — chain, 10k
  { make: 'Toyota',     model: 'Yaris',   interval_miles: 10000, timing_system: 'chain', belt_miles: null,   belt_years: null },
  { make: 'Toyota',     model: 'Corolla', interval_miles: 10000, timing_system: 'chain', belt_miles: null,   belt_years: null },
  // Tesla — EV (not expected to be in CSV; tests "not found" path)
  { make: 'Tesla',      model: 'Model 3', interval_miles: 18000, timing_system: 'none',  belt_miles: null,   belt_years: null },
  // Honda
  { make: 'Honda',      model: 'Civic',   interval_miles: 12500, timing_system: 'chain', belt_miles: null,   belt_years: null },
  // Mercedes (CSV uses "Mercedes", not "Mercedes-Benz")
  { make: 'Mercedes',   model: 'A-Class', interval_miles: 15500, timing_system: 'chain', belt_miles: null,   belt_years: null },
  // Nissan Juke — reference says belt/90k but CSV (post-F16 refresh) shows chain
  // We keep the ORIGINAL reference values as supplied; mismatches are expected & informative
  { make: 'Nissan',     model: 'Juke',    interval_miles:  9000, timing_system: 'belt',  belt_miles:  90000, belt_years: null },
  // Mazda
  { make: 'Mazda',      model: '3',       interval_miles: 12500, timing_system: 'chain', belt_miles: null,   belt_years: null },
  // Volvo
  { make: 'Volvo',      model: 'XC40',    interval_miles: 18000, timing_system: 'chain', belt_miles: null,   belt_years: null },
  // Audi
  { make: 'Audi',       model: 'A3',      interval_miles: 10000, timing_system: 'belt',  belt_miles: 140000, belt_years: null },
];

// ---------------------------------------------------------------------------
// Tolerances
// ---------------------------------------------------------------------------

const INTERVAL_TOL   = 1000;   // ±1,000 miles
const BELT_MILES_TOL = 10000;  // ±10,000 miles

// ---------------------------------------------------------------------------
// Helper utilities
// ---------------------------------------------------------------------------

function parseNum(val) {
  if (val === '' || val === undefined || val === null) return null;
  const n = Number(val);
  return isNaN(n) ? null : n;
}

/**
 * Find all CSV rows matching make + model (case-insensitive).
 * Where multiple fuel variants exist we pick the first petrol row, then
 * the first row overall — so we always compare against the most common variant.
 */
function findRow(make, model) {
  const candidates = rows.filter(
    r =>
      r.make.toLowerCase()  === make.toLowerCase() &&
      r.model.toLowerCase() === model.toLowerCase()
  );
  if (candidates.length === 0) return null;
  // Prefer petrol or hybrid over diesel/electric for cross-variant references
  const petrol = candidates.find(r => r.fuel === 'petrol');
  return petrol || candidates[0];
}

function withinTol(a, b, tol) {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  return Math.abs(a - b) <= tol;
}

function exactOrBothNull(a, b) {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  return a === b;
}

// ---------------------------------------------------------------------------
// Run checks
// ---------------------------------------------------------------------------

const FIELDS = ['interval_miles', 'timing_system', 'belt_miles', 'belt_years'];

const results = []; // { car, field, expected, got, pass }

let intervalPass = 0, intervalTotal = 0;
let timingPass   = 0, timingTotal   = 0;
let beltSpecPass = 0, beltSpecTotal = 0;

for (const ref of REFERENCE) {
  const label = `${ref.make} ${ref.model}`;
  const row   = findRow(ref.make, ref.model);

  // ---- interval_miles ----
  intervalTotal++;
  const csvInterval = row ? parseNum(row.interval_miles) : null;
  const intervalOk  = row
    ? withinTol(ref.interval_miles, csvInterval, INTERVAL_TOL)
    : false;
  if (intervalOk) intervalPass++;
  results.push({
    car:      label,
    field:    'interval_miles',
    expected: ref.interval_miles !== null ? String(ref.interval_miles) : 'null',
    got:      row ? (csvInterval !== null ? String(csvInterval) : '(empty)') : '(NOT FOUND)',
    pass:     intervalOk,
  });

  // ---- timing_system ----
  timingTotal++;
  const csvTiming = row ? (row.timing_system || '').toLowerCase().trim() : null;
  const timingOk  = row
    ? csvTiming === ref.timing_system.toLowerCase()
    : false;
  if (timingOk) timingPass++;
  results.push({
    car:      label,
    field:    'timing_system',
    expected: ref.timing_system,
    got:      row ? (csvTiming || '(empty)') : '(NOT FOUND)',
    pass:     timingOk,
  });

  // ---- belt_miles ----
  beltSpecTotal++;
  const csvBeltMiles = row ? parseNum(row.belt_miles) : null;
  const beltMilesOk  = row
    ? withinTol(ref.belt_miles, csvBeltMiles, BELT_MILES_TOL)
    : false;
  if (beltMilesOk) beltSpecPass++;
  results.push({
    car:      label,
    field:    'belt_miles',
    expected: ref.belt_miles !== null ? String(ref.belt_miles) : 'null',
    got:      row ? (csvBeltMiles !== null ? String(csvBeltMiles) : 'null') : '(NOT FOUND)',
    pass:     beltMilesOk,
  });

  // ---- belt_years ----
  beltSpecTotal++;
  const csvBeltYears = row ? parseNum(row.belt_years) : null;
  const beltYearsOk  = row
    ? exactOrBothNull(ref.belt_years, csvBeltYears)
    : false;
  if (beltYearsOk) beltSpecPass++;
  results.push({
    car:      label,
    field:    'belt_years',
    expected: ref.belt_years !== null ? String(ref.belt_years) : 'null',
    got:      row ? (csvBeltYears !== null ? String(csvBeltYears) : 'null') : '(NOT FOUND)',
    pass:     beltYearsOk,
  });
}

// ---------------------------------------------------------------------------
// Output — detailed table
// ---------------------------------------------------------------------------

const COL_CAR    = 28;
const COL_FIELD  = 16;
const COL_EXP    = 12;
const COL_GOT    = 12;
const COL_RESULT =  8;

function pad(str, len) {
  return String(str).padEnd(len, ' ');
}

const SEP = '-'.repeat(COL_CAR + COL_FIELD + COL_EXP + COL_GOT + COL_RESULT + 4);

console.log('');
console.log('SERVICE SCHEDULE ACCURACY TEST');
console.log('Source: scripts/service-data/cars.csv');
console.log(SEP);
console.log(
  pad('Car', COL_CAR) +
  pad('Field', COL_FIELD) +
  pad('Expected', COL_EXP) +
  pad('Got', COL_GOT) +
  pad('Result', COL_RESULT)
);
console.log(SEP);

let lastCar = null;
for (const r of results) {
  if (r.car !== lastCar) {
    if (lastCar !== null) console.log('');
    lastCar = r.car;
  }
  const marker = r.pass ? 'PASS' : 'FAIL';
  console.log(
    pad(r.car, COL_CAR) +
    pad(r.field, COL_FIELD) +
    pad(r.expected, COL_EXP) +
    pad(r.got, COL_GOT) +
    marker
  );
}

console.log('');
console.log(SEP);

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

const totalPass  = results.filter(r => r.pass).length;
const totalTotal = results.length;
const pct = n => ((n / (totalTotal / FIELDS.length)) * 100).toFixed(1);

console.log('');
console.log('SUMMARY');
console.log('');

// Overall
const overallPct = ((totalPass / totalTotal) * 100).toFixed(1);
console.log(`Overall:            ${totalPass}/${totalTotal} checks passed  (${overallPct}%)`);
console.log('');

// By category
const beltSpecPct    = ((beltSpecPass    / beltSpecTotal)    * 100).toFixed(1);
const intervalPct    = ((intervalPass    / intervalTotal)    * 100).toFixed(1);
const timingPct      = ((timingPass      / timingTotal)      * 100).toFixed(1);

console.log('By category:');
console.log(`  Interval accuracy:      ${intervalPass}/${intervalTotal} passed  (${intervalPct}%)`);
console.log(`  Timing system accuracy: ${timingPass}/${timingTotal} passed  (${timingPct}%)`);
console.log(`  Belt spec accuracy:     ${beltSpecPass}/${beltSpecTotal} passed  (${beltSpecPct}%)`);
console.log('');

// Failures breakdown
const failures = results.filter(r => !r.pass);
if (failures.length === 0) {
  console.log('No failures.');
} else {
  console.log(`Failed checks (${failures.length}):`);
  for (const f of failures) {
    console.log(`  [FAIL] ${f.car.padEnd(28)} ${f.field.padEnd(16)} expected=${f.expected}  got=${f.got}`);
  }
}

console.log('');
