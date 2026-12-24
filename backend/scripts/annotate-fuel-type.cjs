/**
 * annotate-fuel-type.cjs
 * Adds fuelType field to each fault in knownFaults.json
 * Rules:
 *   "ICE" — timing chain/belt/wet belt, DPF/diesel, oil dilution/consumption/leak,
 *            turbo, injector/EGR, DSG/dual-clutch/CVT/Easytronic/mechatronic/flywheel,
 *            AdBlue, EcoBoost/PureTech/VTEC/TSI/TDCi/CDTi/VVT-i, head gasket/coolant loss,
 *            petrol engine/timing/wet belt
 *   "EV"  — battery degradation/high-voltage battery, charging issues/onboard charger,
 *            drive unit (Tesla), drive battery (Mitsubishi), battery fire risk,
 *            electrical/software faults and charging (Kia EV)
 *            + specific make/issue overrides (Tesla, Nissan Battery Degradation, etc.)
 *   absent — universal (air suspension, rust, build quality, general software gremlins,
 *            steering, structural, CVT hesitation on Toyota hybrid)
 */

const fs = require('fs');
const path = require('path');

const faultsPath = path.join(__dirname, '..', 'data', 'knownFaults.json');
const raw = JSON.parse(fs.readFileSync(faultsPath, 'utf8'));
const faults = raw.faults || [];

// ── ICE regex ──────────────────────────────────────────────────────────────
const ICE_RE = /timing\s*chain|timing\s*belt|wet\s*belt|cambelt|dpf\b|diesel\s*particulate|diesel\s*engine|diesel\s*emission|oil\s*dilut|oil\s*consump|oil\s*leak|turbocharger|turbo\s*fail|injector|fuel\s*inject|egr\b|dsg\b|dual[- ]?clutch|dct\b|ddct\b|easytronic|dualogic|s[- ]tron\b|cvt\b|mechatronic|flywheel|adblue|ecoboost|puretech|vtec\b|tsi\b|tdci\b|cdti\b|vvt[- ]?i\s*pull|head\s*gasket|coolant\s*loss|cylinder\s*head|petrol\s*(engine|timing|wet\s*belt)/i;

// ── EV regex ───────────────────────────────────────────────────────────────
const EV_RE = /battery\s*degrad|high[- ]voltage\s*battery|charging\s*(issue|problem|fault)|onboard\s*charger|drive\s*unit\s*(fail|issue)|drive\s*battery|battery\s*fire\s*risk|electrical.*software.*charging|software.*charging/i;

// ── Make/issue overrides — always EV ──────────────────────────────────────
function isEVByMakeIssue(fault) {
  const make = (fault.make || '').toLowerCase();
  const issue = (fault.issue || '').toLowerCase();

  if (make === 'tesla') return true;
  if (make === 'mitsubishi' && issue.includes('drive battery')) return true;
  if (make === 'hyundai' && issue.includes('battery fire risk')) return true;
  if (make === 'kia' && issue.includes('charging')) return true;
  if (make === 'jaguar' && issue.includes('high-voltage')) return true;
  if (make === 'nissan' && issue.includes('battery degradation')) return true;
  if (make === 'renault' && issue.includes('battery degradation')) return true;
  return false;
}

let iceCount = 0;
let evCount = 0;
let universalCount = 0;

const annotated = faults.map(fault => {
  // Build the text to match against
  const text = `${fault.issue || ''} ${fault.description || ''}`;

  // Check EV by make/issue first (authoritative)
  if (isEVByMakeIssue(fault)) {
    evCount++;
    return { ...fault, fuelType: 'EV' };
  }

  // Check EV by regex
  if (EV_RE.test(text)) {
    evCount++;
    return { ...fault, fuelType: 'EV' };
  }

  // Check ICE by regex
  if (ICE_RE.test(text)) {
    iceCount++;
    return { ...fault, fuelType: 'ICE' };
  }

  // Universal — no fuelType added
  universalCount++;
  return { ...fault };
});

// Write back
raw.faults = annotated;
fs.writeFileSync(faultsPath, JSON.stringify(raw, null, 2) + '\n', 'utf8');

console.log('=== fuelType annotation complete ===');
console.log(`ICE:       ${iceCount}`);
console.log(`EV:        ${evCount}`);
console.log(`Universal: ${universalCount}`);
console.log(`Total:     ${iceCount + evCount + universalCount}`);
