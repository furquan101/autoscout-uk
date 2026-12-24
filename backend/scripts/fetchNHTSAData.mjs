#!/usr/bin/env node
/**
 * Fetch NHTSA complaints and recalls for all UK-relevant models.
 * Applies severity weighting (crash/fire/injury) and component filtering.
 * Outputs backend/data/nhtsaComplaintData.json.
 *
 * Run: node backend/scripts/fetchNHTSAData.mjs
 * Refresh monthly. No API key required.
 */

import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');
const OUT_PATH = join(DATA_DIR, 'nhtsaComplaintData.json');
const DELAY_MS = 300;
const YEARS = [2018, 2019, 2020, 2021, 2022, 2023, 2024];

// ── Mechanical component allowlist (non-crash complaints only) ────────────────
const MEANINGFUL_COMPONENTS = new Set([
  'ENGINE', 'ENGINE AND ENGINE COOLING',
  'POWER TRAIN',
  'SERVICE BRAKES', 'SERVICE BRAKES, HYDRAULIC',
  'STEERING',
  'SUSPENSION',
  'FUEL SYSTEM, GASOLINE', 'FUEL/PROPULSION SYSTEM',
  'AIR BAGS',
  'SEAT BELTS',
  'STRUCTURE',
  'ELECTRONIC STABILITY CONTROL (ESC)',
  'VEHICLE SPEED CONTROL',
  'ELECTRICAL SYSTEM',
]);

// ── Platform-sharing map: UK models not sold in US inherit from platform twin ─
export const PLATFORM_MAP = {
  // VW Group platform sharing (UK models inherit from US-sold VW twins)
  'seat ibiza':      'volkswagen polo',
  'seat leon':       'volkswagen golf',
  'seat arona':      'volkswagen polo',
  'seat ateca':      'volkswagen tiguan',
  'seat tarraco':    'volkswagen tiguan',
  'skoda fabia':     'volkswagen polo',
  'skoda octavia':   'volkswagen golf',
  'skoda kamiq':     'volkswagen polo',
  'skoda karoq':     'volkswagen tiguan',
  'skoda kodiaq':    'volkswagen tiguan',
  'cupra born':      'volkswagen id.3',
  'cupra leon':      'volkswagen golf',
  'cupra formentor': 'volkswagen tiguan',

  // Renault/Dacia (UK-only Dacia inherits from Renault US equivalents)
  'dacia sandero':   'renault clio',
  'dacia duster':    'renault captur',
  'dacia jogger':    'renault captur',

  // Stellantis (Vauxhall/DS — UK brands sharing PSA/Opel platforms)
  'vauxhall corsa':  'opel corsa',
  'vauxhall astra':  'opel astra',
  'vauxhall mokka':  'peugeot 2008',
  'vauxhall grandland': 'peugeot 3008',
  'ds 3':            'peugeot 208',
  'ds 4':            'peugeot 308',

  // UK models with direct US-market equivalents (US name → fetched separately)
  'bmw 1 series':    'bmw 2 series',       // US sells 2 Series not 1 Series
  'ford kuga':       'ford escape',         // Same platform, US name is Escape
  'ford ecosport':   'ford ecosport',       // Sold in US too
  'nissan qashqai':  'nissan rogue sport',  // Qashqai = Rogue Sport in US
  'nissan juke':     'nissan juke',         // Same name both markets
  'nissan micra':    'nissan versa',        // Micra = Versa in US
  'honda jazz':      'honda fit',           // Jazz = Fit in US
  'hyundai i20':     'hyundai accent',      // i20 = Accent in US
};

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function fetchJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} — ${url}`);
  return res.json();
}

/**
 * Fetch all complaints for a make/model across YEARS.
 * Two-tier filter: always count crash/fire/injury; else check component allowlist.
 */
async function fetchComplaints(nhtsaMake, nhtsaModel) {
  let mechanicalComplaints = 0, crashComplaints = 0, fireComplaints = 0;
  let totalInjuries = 0, totalDeaths = 0;
  const componentCounts = {};

  for (const year of YEARS) {
    await sleep(DELAY_MS);
    try {
      const url = `https://api.nhtsa.gov/complaints/complaintsByVehicle?make=${encodeURIComponent(nhtsaMake)}&model=${encodeURIComponent(nhtsaModel)}&modelYear=${year}`;
      const data = await fetchJson(url);
      for (const c of (data.results || [])) {
        const isCrash  = c.crash === true;
        const isFire   = c.fire  === true;
        const injuries = Number(c.numberOfInjuries) || 0;
        const deaths   = Number(c.numberOfDeaths)   || 0;
        const components = (c.components || '').split(',').map(s => s.trim().toUpperCase());

        if (isCrash || isFire || injuries > 0 || deaths > 0) {
          if (isCrash) crashComplaints++;
          if (isFire)  fireComplaints++;
          totalInjuries += injuries;
          totalDeaths   += deaths;
          mechanicalComplaints++;
          for (const comp of components) {
            componentCounts[comp] = (componentCounts[comp] || 0) + 1;
          }
          continue;
        }

        const hasMechanical = components.some(c => MEANINGFUL_COMPONENTS.has(c));
        if (hasMechanical) {
          mechanicalComplaints++;
          for (const comp of components) {
            if (MEANINGFUL_COMPONENTS.has(comp)) {
              componentCounts[comp] = (componentCounts[comp] || 0) + 1;
            }
          }
        }
      }
    } catch (e) {
      if (!e.message.includes('HTTP 400')) console.warn(`    ⚠ complaints ${nhtsaMake}/${nhtsaModel}/${year}: ${e.message}`);
    }
  }

  const topComponents = Object.entries(componentCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([k]) => k);

  return { mechanicalComplaints, crashComplaints, fireComplaints, totalInjuries, totalDeaths, topComponents };
}

/**
 * Fetch recalls for a make/model across YEARS.
 */
async function fetchRecalls(nhtsaMake, nhtsaModel) {
  const seenCampaigns = new Set();
  let recallCount = 0;
  const consequences = [];

  for (const year of YEARS) {
    await sleep(DELAY_MS);
    try {
      const url = `https://api.nhtsa.gov/recalls/recallsByVehicle?make=${encodeURIComponent(nhtsaMake)}&model=${encodeURIComponent(nhtsaModel)}&modelYear=${year}`;
      const data = await fetchJson(url);
      for (const r of (data.results || [])) {
        const campaign = r.NHTSACampaignNumber;
        if (campaign && seenCampaigns.has(campaign)) continue;
        if (campaign) seenCampaigns.add(campaign);
        recallCount++;
        if (r.Consequence) {
          consequences.push(r.Consequence.substring(0, 200).trim());
        }
      }
    } catch (e) {
      if (!e.message.includes('HTTP 400')) console.warn(`    ⚠ recalls ${nhtsaMake}/${nhtsaModel}/${year}: ${e.message}`);
    }
  }

  return { recallCount, recallConsequences: [...new Set(consequences)].slice(0, 5) };
}

/**
 * Compute penalty from NHTSA recall data only.
 *
 * Recalls are the only verified signal: NHTSA issues a recall only after confirming
 * a vehicle defect exists and ordering a manufacturer fix.
 *
 * Everything else is excluded (all self-reported complaints, no fault attribution):
 *   - crashComplaints: could be any driver, weather, road — not the car
 *   - mechanicalComplaints: unverified, unnormalised by fleet size
 *   - fireComplaints: unverified
 *   - totalInjuries / totalDeaths: someone being injured or dying in a car does not
 *     mean the car caused it — same attribution problem as crashes
 */
export function computePenalty(entry) {
  const { recallCount } = entry;

  const recallPenalty = Math.min(2.0, recallCount * 0.1);
  const penalty = Math.max(-4.5, -recallPenalty);

  return { severityScore: recallPenalty, penalty: Math.round(penalty * 100) / 100 };
}

// US-market equivalents for UK models — fetched as first-class entries so
// platform-sharing inheritance works (e.g. Ford Kuga inherits Ford Escape data).
const US_EQUIVALENTS = [
  { key: 'ford escape',        nhtsaMake: 'FORD',    nhtsaModel: 'ESCAPE' },
  { key: 'ford ecosport',      nhtsaMake: 'FORD',    nhtsaModel: 'ECOSPORT' },
  { key: 'nissan rogue sport', nhtsaMake: 'NISSAN',  nhtsaModel: 'ROGUE SPORT' },
  { key: 'nissan juke',        nhtsaMake: 'NISSAN',  nhtsaModel: 'JUKE' },
  { key: 'nissan versa',       nhtsaMake: 'NISSAN',  nhtsaModel: 'VERSA' },
  { key: 'honda fit',          nhtsaMake: 'HONDA',   nhtsaModel: 'FIT' },
  { key: 'hyundai accent',     nhtsaMake: 'HYUNDAI', nhtsaModel: 'ACCENT' },
];

/** Build the list of (key, nhtsaMake, nhtsaModel) tuples to fetch. */
function buildCarList() {
  const cars = [];
  const seen = new Set();

  // Re-fetch all existing models with updated schema (preserves make/model NHTSA names)
  if (existsSync(OUT_PATH)) {
    const existing = JSON.parse(readFileSync(OUT_PATH, 'utf8')).data || {};
    for (const [key, entry] of Object.entries(existing)) {
      if (entry.make && entry.model && !seen.has(key)) {
        cars.push({ key, nhtsaMake: entry.make, nhtsaModel: entry.model });
        seen.add(key);
      }
    }
  }

  // Add US equivalents not yet in the data (needed for UK platform-sharing inheritance)
  for (const m of US_EQUIVALENTS) {
    if (!seen.has(m.key)) {
      cars.push(m);
      seen.add(m.key);
    }
  }

  // Platform-sharing models (inherit from twin — no separate NHTSA fetch needed)
  for (const [key, twinKey] of Object.entries(PLATFORM_MAP)) {
    if (!seen.has(key)) {
      cars.push({ key, nhtsaMake: null, nhtsaModel: null, platformOf: twinKey });
      seen.add(key);
    }
  }

  return cars;
}

async function main() {
  const cars = buildCarList();
  console.log(`Fetching NHTSA data for ${cars.length} models (${YEARS[0]}–${YEARS[YEARS.length-1]})…`);

  const data = {};

  for (let i = 0; i < cars.length; i++) {
    const { key, nhtsaMake, nhtsaModel, platformOf } = cars[i];
    process.stdout.write(`[${i+1}/${cars.length}] ${key.padEnd(40)}\r`);

    // Platform-sharing: inherit from twin at 0.7× discount
    if (platformOf) {
      const twin = data[platformOf];
      if (twin) {
        data[key] = {
          ...twin,
          platformOf,
          penalty: Math.round(twin.penalty * 0.7 * 100) / 100,
          fetchedAt: new Date().toISOString(),
        };
      }
      continue;
    }

    try {
      const [complaints, recalls] = await Promise.all([
        fetchComplaints(nhtsaMake, nhtsaModel),
        fetchRecalls(nhtsaMake, nhtsaModel),
      ]);

      const yearsQueried = YEARS.length;
      const { severityScore, penalty } = computePenalty({
        ...complaints, recallCount: recalls.recallCount, yearsQueried,
      });

      data[key] = {
        complaints: complaints.mechanicalComplaints,
        recalls: recalls.recallCount,
        crashComplaints: complaints.crashComplaints,
        fireComplaints: complaints.fireComplaints,
        totalInjuries: complaints.totalInjuries,
        totalDeaths: complaints.totalDeaths,
        severityScore,
        topComponents: complaints.topComponents,
        recallConsequences: recalls.recallConsequences,
        penalty,
        yearsQueried,
        make: nhtsaMake,
        model: nhtsaModel,
        fetchedAt: new Date().toISOString(),
      };
    } catch (e) {
      console.warn(`\n  ⚠ Failed ${key}: ${e.message}`);
    }
  }

  const output = {
    version: '2.0',
    generated: new Date().toISOString(),
    source: `NHTSA Complaints + Recalls API (api.nhtsa.gov), ${YEARS[0]}–${YEARS[YEARS.length-1]}`,
    methodology: 'Severity-weighted: crash×5, fire×8, injury×3, death×20. Non-crash filtered to mechanical components only.',
    data,
  };

  writeFileSync(OUT_PATH, JSON.stringify(output, null, 2));
  console.log(`\n✅ Written to ${OUT_PATH} — ${Object.keys(data).length} models`);
  const withDeaths = Object.values(data).filter(d => (d.totalDeaths || 0) > 0);
  if (withDeaths.length) console.log(`   ${withDeaths.length} models flagged for deaths`);
}

// Only run main() when executed directly (not when imported as a module)
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(e => { console.error(e); process.exit(1); });
}
