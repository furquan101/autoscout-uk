#!/usr/bin/env node
/**
 * buildEvRecallData.mjs
 *
 * Distills the full 4.4 MB backend/data/ukRecallData.json down to a ~80 KB
 * EV-only slice that the frontend can ship. Used by utils/worstEvCars.ts to
 * penalise EVs with serious DVSA recalls.
 *
 * For shared-platform EVs where DVSA lumps ICE + EV variants under the same
 * model key (e.g. "fiat 500e" → DVSA only has "fiat 500"), we use an alias
 * map. These entries inherit the combined recall count — documented in the
 * output so the scorer can flag uncertainty.
 *
 * Output: data/evRecallData.json
 * Run: node scripts/buildEvRecallData.mjs
 */

import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);
const ROOT       = join(__dirname, '..');

// Build a launch-year index from carGenerations.json so we can drop DVSA year
// entries that predate the model's existence — fixes cross-family contamination
// where, e.g., Lexus RZ inherits 2021 recalls from a multi-model Toyota/Lexus
// batch recall even though the RZ didn't exist until 2023.
const GEN_DATA = JSON.parse(readFileSync(join(ROOT, 'data', 'carGenerations.json'), 'utf8'));
const LAUNCH_YEAR = {};
for (const [displayName, gens] of Object.entries(GEN_DATA)) {
  const starts = gens.map(g => g.startYear).filter(Number.isFinite);
  if (starts.length > 0) LAUNCH_YEAR[displayName.toLowerCase()] = Math.min(...starts);
}

function getLaunchYear(evKey) {
  if (LAUNCH_YEAR[evKey]) return LAUNCH_YEAR[evKey];
  // Trim suffix fallback — e.g. "volvo c40 recharge" → "volvo c40".
  const stripped = evKey.replace(/\s+(recharge|electric|pro|gt|e-tech|e-tense)\s*$/i, '').trim();
  if (stripped !== evKey && LAUNCH_YEAR[stripped]) return LAUNCH_YEAR[stripped];
  return null; // be permissive when we have no data
}

// -1 tolerance — DVSA sometimes logs pre-production test vehicles
// against the launch year minus one.
const PRE_LAUNCH_TOLERANCE = 1;

// Sanity cap on per-EV fleet size. Even UK's best-selling EVs (Tesla Model Y,
// Model 3) cumulatively sit at ~90-100k registrations. A pure-EV key claiming
// 250k+ cars is almost certainly contaminated with an ICE sibling's recall
// scope. ICE-lumped entries are exempt (inflation is expected + scorer already
// discounts 0.4× for them).
const EV_FLEET_SANITY_CAP = 250_000;

// Where DVSA recalls are keyed differently from EV_DATA.
// Left side = EV_DATA key, right side = ukRecallData key.
// `inheritsICE = true` means the recall count includes the ICE variant of the
// same nameplate — the scorer downgrades the confidence accordingly.
// Hyundai IONIQ (not IONIQ 5/6) is a mixed-fuel nameplate — the 2016-2022 car
// sold as hybrid, PHEV, and BEV all under one key.
const ALIASES = {
  'volkswagen e-golf':      { key: 'volkswagen golf',   inheritsICE: true  },
  'hyundai kona electric':  { key: 'hyundai kona',      inheritsICE: true  },
  'hyundai ioniq':          { key: 'hyundai ioniq',     inheritsICE: true  },
  'kia niro ev':            { key: 'kia niro',          inheritsICE: true  },
  'kia e-niro':             { key: 'kia niro',          inheritsICE: true  },
  'fiat 500e':              { key: 'fiat 500',          inheritsICE: true  },
  'citroen e-c4':           { key: 'citroen c4',        inheritsICE: true  },
  'vauxhall corsa-e':       { key: 'vauxhall corsa',    inheritsICE: true  },
  'vauxhall mokka-e':       { key: 'vauxhall mokka',    inheritsICE: true  },
  'peugeot e-208':          { key: 'peugeot 208',       inheritsICE: true  },
  'peugeot e-2008':         { key: 'peugeot 2008',      inheritsICE: true  },
  'mini electric':          { key: 'mini hatch',        inheritsICE: true  },
  'mini cooper se':         { key: 'mini hatch',        inheritsICE: true  },
  'volvo xc40 recharge':    { key: 'volvo xc40',        inheritsICE: true  },
  'volvo c40 recharge':     { key: 'volvo c40',         inheritsICE: true  },
  'mg zs ev':               { key: 'mg zs',             inheritsICE: true  },
  'lexus ux 300e':          { key: 'lexus ux',          inheritsICE: true  },
  'bmw ix1':                { key: 'bmw x1',            inheritsICE: true  },
  'bmw ix3':                { key: 'bmw x3',            inheritsICE: true  },
  'mazda mx-30':            { key: 'mazda mx-30',       inheritsICE: false },
};

// (The CONTAMINATED_DVSA_KEYS blocklist used to live here. It's no longer
// needed — the launch-year filter in filterPreLaunchYears drops the pre-
// existence entries that were causing Mercedes EQC and Lexus RZ to show
// impossible fleet numbers.)

// Drop year entries in a per-year recall map that predate the model's UK
// launch (minus tolerance). Returns null if everything got filtered out.
function filterPreLaunchYears(evKey, recallsByYear) {
  if (!recallsByYear) return null;
  const launchYear = getLaunchYear(evKey);
  if (!launchYear) return recallsByYear; // no launch-year info → trust DVSA
  const cutoff = launchYear - PRE_LAUNCH_TOLERANCE;
  const out = {};
  for (const [yr, entry] of Object.entries(recallsByYear)) {
    if (Number(yr) >= cutoff) out[yr] = entry;
  }
  return Object.keys(out).length > 0 ? out : null;
}

const FIRE_STRUCT_ENGINE = new Set(['fire', 'structural', 'engine']);

// Mirrors reliabilityEngine.js:classifyConcern so the score lines up with VSS.
// Re-implemented here (not imported) because this script needs to run at the
// project root without pulling in backend code. Extended with EV-specific
// drivetrain patterns (ICCU, HV contactors, DC/DC chargers, AC compressor,
// BCM brake software, battery pack thermal) that the ICE-oriented original
// doesn't catch.
function classifyConcern(concern) {
  const c = (concern || '').toLowerCase();

  // ─── EV-specific physical overrides (run BEFORE the electronics early-
  // return because several of these legitimately mention "software" or
  // "electronic" despite being real safety-critical drivetrain failures). ──

  // Brake Control Module — even described as a "software error", it's a brake
  // safety concern (Volvo C40 "BCM2 SW – Safety Notice").
  if (/brake.?control.?module|\bbcm\b.*(safety|brake|recall|notice)/.test(c)) return 'structural';

  // High-voltage main contactor overheat — thermal runaway risk in a BEV
  // (Ford Mach-E).
  if (/high.?voltage.?(main.?)?contactor|hv.?contactor|contactor.*overheat/.test(c)) return 'fire';

  // Battery pack thermal / rupture / busbar faults — direct fire risk.
  if (/battery.?(pack)?.*(thermal|overload|overheat|ruptur|cell.?defect|cell.*fire)/.test(c)) return 'fire';
  if (/\bbattery\b.*(busbar|loose|separat)|high.?voltage.?battery.*(fixings|loose|damage)/.test(c)) return 'fire';

  // ICCU / Integrated Charging Control Unit (loss of 12V + loss of traction).
  // Typo-tolerant: Kia EV6's DVSA text has "Intergrated Charge Control Unit".
  if (/\biccu\b|inte[a-z]*rated.?charg[a-z]*.?control|charge.?control.?unit/.test(c)) return 'engine';

  // DC/DC chip / on-board charger — any recall on these means loss of charging
  // or stranded driver (Vauxhall Corsa-e, Mokka-e, Mazda MX-30).
  if (/dc.?dc.?(chip|converter|unit)|on.?board.?charger|\bobc\b/.test(c)) return 'engine';

  // AC / electric compressor — on BEVs the compressor runs the battery's active
  // cooling loop, so failure = loss of pack thermal management (Vauxhall
  // Corsa-e, Mokka-e; Lexus RZ).
  if (/ac.?compressor.*(stator|wiring|current.?loss|fail)|electric.?compressor.*(fail|fault|recall|replace|damage)/.test(c)) return 'engine';

  // Airbag replacement / defective unit — covers "airbag" and "air bag" variants.
  // Catches VW ID.Buzz front passenger airbag replace + Mazda MX-30 "AIR BAG
  // COULD SPLIT AT THE SEAM" that DVSA mis-tagged as electronics.
  if (/air.?bag.*(replace|defect(?!.*(sensor|warning))|recall|split|tear|seam)|replace.*air.?bag|air.?bag.*(not.?secur|loose|bolted?)/.test(c)) return 'structural';

  // Seat / backrest structural — anchor, bolt, bracket, frame failures
  // (Volvo EX90 "2nd Row Seat Bolts", VW ID.Buzz "Backrest bolted connection").
  if (/\bseat.*(bolt|frame|anchor|bracket).*(fail|loose|crack|weld|defect|recall)|backrest.*(bolt|connection|bracket|anchor).*(fail|loose|defect|recall|incorrect)|seat.?bolts?/.test(c)) return 'structural';

  // ─── Original ICE-oriented classification flow ───────────────────────────

  if (
    /\b(tpms|ecall|mil|malfunction.?indicator|ecu.?(reprogram|reflash|update)|ota|over.?the.?air)\b/.test(c) ||
    /\b(software|firmware|instrument.?cluster|dashboard|display|screen|rearview.?camera|reverse.?light|parking.?assist|lane.?(keep|assist)|adaptive.?cruise|forward.?recognition|cruise.?control|infotainment)\b/.test(c) ||
    /\b(sensor|reminder|warning.?(lamp|light|indicator)|electrical.?noise)\b/.test(c) ||
    /seat.?belt.*(sensor|reminder|warning|webbing.?sensor)/.test(c) ||
    /airbag.*(warning|lamp|light|indicator(?!.*not.?deploy))/.test(c) ||
    /vin.?(label|plate|number)|owner.?s?.?manual|label.*(incorrect|wrong|not.*correct)/.test(c)
  ) return 'electronics';

  if (
    /\bfire\b|ignit|\bburn(?:ing|ed|s|t)?\b|explod|thermal.?(runaway|damage)/.test(c) ||
    /fuel.?(leak|spill|vapor|pump.*crack)|fuel.?line.?(chaf|leak|rupture)/.test(c) ||
    /short.?circuit/.test(c)
  ) return 'fire';

  if (
    /brake.?(fail|loss|servo|assist.?(lost|reduc|delay)|perform.?reduc|pipe.?(damage|leak)|fluid.?loss|booster.*(stop|fail))/.test(c) ||
    /pre.?crash.?brake|loss.*brak(e|ing)/.test(c) ||
    /steer.?(fail|loss|seiz|lock|detach)|steering.?(shaft|nut)|loosen.*steering/.test(c) ||
    /steering.?column.*(bolt|fail|loose|disconnect|detach)|steering.?wheel.*(detach|separ|disconnect)/.test(c) ||
    /power.?steer.*(assist|loss|fail)|loss.*power.?steer/.test(c) ||
    /wheel.*(detach|separ|come.?off|fall.?off|lost|drop)/.test(c) ||
    /\blateral.?link\b|suspension.*(separ|collaps|arm.*separ|fail)/.test(c) ||
    /\baxle\b.*(mount|separ|fail|bolt)/.test(c) ||
    /airbag.*(fail.?to.?deploy|not.?deploy|will.?not.?deploy|ruptur|inflator.?ruptur|metal.?fragment|propellant.?degrad|not.?inflate|inflate.*(too.?slow|quickly.?enough|delay))/.test(c) ||
    /air.?bag.*(not.?inflate|inflate.*(too.?slow|quickly.?enough))/.test(c) ||
    /seat.?belt.*(webbing.?separ|pretensioner|anchor.?detach|retractor.?fail|assembly.?disconnect|d.?ring|torque)/.test(c) ||
    /\bpawl\b|rollaway|roll.?over|handbrake.*(fail|release)/.test(c) ||
    /(frame|chassis).*(crack|fracture)|seat.?frame.*(crack|fail)/.test(c)
  ) return 'structural';

  if (
    /engine.*(stall|stop|seiz|shut.?down|destroy|rupture|explod|fire)/.test(c) ||
    /hybrid.?(system|vehicle)?.*(shut.?down|stop|fail)/.test(c) ||
    /loss.*(drive|motive|propuls|propulsion)|drive.?(lost|interrupt)/.test(c) ||
    /\b12.?volt\b.*(loss|fail|drain.*(stop|stall))|loss.*12.?volt/.test(c) ||
    /iccu|integrated.?charging.?control/.test(c) ||
    /drive.?shaft.?(separ|fail)|transmission.?(malfunction|fail|loss.*drive)|gearbox.?(fail|malfunction)/.test(c) ||
    /engine.?rev.*(inadvertent|unintend|uncontrol|increas.*inadvertent)|unintended.?acceler/.test(c) ||
    /fuel.?pump.?(crack|fail)|too.?little.?torque|insufficient.?torque|low.?engine.?torque/.test(c)
  ) return 'engine';

  return 'other';
}

// Light EV_DATA parser — just the top-level keys, no import of the .ts file.
function evDataKeys() {
  const src = readFileSync(join(ROOT, 'data', 'evData.ts'), 'utf8');
  return [...src.matchAll(/^\s*'([^']+)':\s*\{/gm)].map(m => m[1]);
}

// Aggregate every year's entry for one key into a single summary.
//
// DVSA indexes each recall against every affected model year, so one recall
// that covers 2019-2025 builds appears seven times. We need to dedup without
// over-correcting: "Tesla Model X had 8 recalls across 13 years" is a real
// count, but "Mercedes EQC had 70 recalls" is the same handful of recalls
// repeated per model year. The trick: count DISTINCT concern strings across
// all years, not raw year totals. That deduplicates repeated recalls while
// preserving truly different ones. Fleet size uses MAX per year (one recall's
// 700k-car scope doesn't get summed into 4.2M across its 7 model years).
function summarise(recallsByYear) {
  if (!recallsByYear) return null;
  const years = Object.entries(recallsByYear);

  let maxRecallsInAnyYear = 0;
  let vehiclesAffected    = 0;
  let latestRecall        = null;
  const yearsWithRecalls  = [];
  const uniqueConcerns    = new Set();
  // Each physical bucket holds the UNIQUE concern strings that classified
  // into it — size = count of distinct physical recalls for that category.
  const physicalByCat     = { fire: new Set(), structural: new Set(), engine: new Set() };

  for (const [year, entry] of years) {
    const n = entry.recalls || 0;
    if (n > 0) yearsWithRecalls.push(Number(year));
    maxRecallsInAnyYear = Math.max(maxRecallsInAnyYear, n);
    vehiclesAffected    = Math.max(vehiclesAffected, entry.vehiclesAffected || 0);

    for (const concern of entry.topConcerns || []) {
      const t = concern.trim();
      uniqueConcerns.add(t);

      // Classifier first (catches EV-specific drivetrain patterns); DVSA
      // topCategory as a fallback when the concern text is too terse to
      // classify (e.g. just "Electric Compressor" with no verb).
      let cat = classifyConcern(concern);
      if (!FIRE_STRUCT_ENGINE.has(cat) && FIRE_STRUCT_ENGINE.has(entry.topCategory)) {
        cat = entry.topCategory;
      }
      if (FIRE_STRUCT_ENGINE.has(cat)) {
        physicalByCat[cat].add(t);
      }
    }

    if (entry.latestRecall && (!latestRecall || entry.latestRecall > latestRecall)) {
      latestRecall = entry.latestRecall;
    }
  }

  const physical = {
    fire:       physicalByCat.fire.size,
    structural: physicalByCat.structural.size,
    engine:     physicalByCat.engine.size,
  };
  // Recall total: max-per-year is a ceiling when topConcerns lists are short
  // (DVSA only stores top-3 concerns per year), but uniqueConcerns is better
  // when recalls are truly distinct across years. Take the larger.
  const recalls = Math.max(maxRecallsInAnyYear, uniqueConcerns.size);
  const physicalTotal = physical.fire + physical.structural + physical.engine;

  return {
    recalls,
    physicalRecalls: Math.min(physicalTotal, recalls),
    vehiclesAffected,
    latestRecall,
    yearRange: yearsWithRecalls.length
      ? [Math.min(...yearsWithRecalls), Math.max(...yearsWithRecalls)]
      : null,
    topConcerns: [...uniqueConcerns].slice(0, 6),
  };
}

function main() {
  const full = JSON.parse(readFileSync(join(ROOT, 'backend', 'data', 'ukRecallData.json'), 'utf8')).data;
  const evKeys = evDataKeys();

  const out = {};
  let withData = 0, withoutData = 0;

  let preLaunchDropped = 0;
  for (const key of evKeys) {
    let recallEntry = full[key];
    let aliasUsed = null;
    let inheritsICE = false;

    // ALIASES entries with `key === self` (e.g. 'hyundai ioniq' → 'hyundai ioniq')
    // exist only to flag the primary key as ICE-lumped; treat them here.
    if (ALIASES[key]) {
      if (ALIASES[key].key !== key) {
        recallEntry = full[ALIASES[key].key];
        aliasUsed = ALIASES[key].key;
      }
      inheritsICE = ALIASES[key].inheritsICE;
    }

    // Drop pre-launch year entries — cross-family contamination mostly lives there.
    const beforeYears = recallEntry ? Object.keys(recallEntry).length : 0;
    const filtered = filterPreLaunchYears(key, recallEntry);
    const afterYears = filtered ? Object.keys(filtered).length : 0;
    preLaunchDropped += (beforeYears - afterYears);

    const summary = summarise(filtered);
    if (!summary) { withoutData++; continue; }

    // Sanity cap — catches residual cross-model contamination within the
    // post-launch year range (e.g. Mercedes EQC's data still carries a
    // 700k-car eCall recall inherited from E-Class under the same brand key).
    if (!inheritsICE && summary.vehiclesAffected > EV_FLEET_SANITY_CAP) {
      console.log(`  ! dropping ${key} — implausible fleet ${summary.vehiclesAffected.toLocaleString('en-GB')} (>${EV_FLEET_SANITY_CAP.toLocaleString('en-GB')} cap)`);
      withoutData++;
      continue;
    }

    out[key] = { ...summary, aliasUsed, inheritsICE };
    withData++;
  }
  if (preLaunchDropped > 0) {
    console.log(`  (dropped ${preLaunchDropped} pre-launch year entries across all EVs)`);
  }

  const bundle = {
    generatedAt: new Date().toISOString(),
    source: 'backend/data/ukRecallData.json (DVSA UK vehicle recalls since 1992)',
    coverage: { withData, withoutData, total: evKeys.length },
    data: out,
  };

  const outPath = join(ROOT, 'data', 'evRecallData.json');
  writeFileSync(outPath, JSON.stringify(bundle, null, 2));
  const sizeKb = (Buffer.byteLength(JSON.stringify(bundle)) / 1024).toFixed(1);
  console.log(`✓ wrote ${outPath} (${sizeKb} KB)`);
  console.log(`  coverage: ${withData}/${evKeys.length} EVs have recall data`);

  // Top 5 worst-offender report
  const worst = Object.entries(out)
    .map(([k, v]) => ({ k, ...v }))
    .sort((a, b) => b.physicalRecalls * 3 + b.recalls - (a.physicalRecalls * 3 + a.recalls))
    .slice(0, 5);
  console.log('\n  top 5 by recall burden:');
  for (const w of worst) {
    console.log(`    ${w.k.padEnd(28)} ${String(w.recalls).padStart(3)} total (${w.physicalRecalls} physical)${w.inheritsICE ? ' [ICE+EV lumped]' : ''}`);
  }
}

main();
