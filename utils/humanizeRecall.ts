// DVSA recall concerns arrive as raw technical text — often SHOUTING CAPS, with
// manufacturer recall codes, and jargon like "torqued to specification". This
// normaliser turns them into something a used-car buyer can act on.
//
// Strategy: pattern-match well-known recall topics to a buyer-facing action
// ("Before buying, ask…", "Before buying, check…"). Anything unmatched falls
// back to a category-based action, or — as a last resort — a cleaned-up
// sentence-case version of the original.

type Pattern = {
  match: RegExp;
  plain: string; // phrased as a verifiable check or question for the seller
};

// Order matters — more specific patterns first.
const PATTERNS: Pattern[] = [
  { match: /wiring.*(crankshaft|crank\b).*sensor/i,
    plain: 'Before buying, ask the dealer to confirm the crankshaft-sensor wiring recall has been completed — the car can suddenly lose power if it isn\'t' },
  { match: /fuel line.*(chafing|chafe|rub)/i,
    plain: 'Before buying, ask for proof the fuel-line recall has been completed at a main dealer (look for the stamp in the service book) — unfixed cars are a fire risk' },
  { match: /seatbelt.*(low\s*g|locking mechanism|defective)/i,
    plain: 'Before buying, ask the dealer to confirm the front-seatbelt recall has been done — unfixed belts may not lock in a crash' },
  { match: /(air\s*bag|airbag).*warning (light|lamp).*(not|won'?t|fail).*illuminat/i,
    plain: 'On cold start, check the airbag warning light comes on for ~5 seconds then goes out — if it never lights at all, the recall fix hasn\'t been applied' },
  { match: /warning (light|lamp).*(not|won'?t|fail).*illuminat/i,
    plain: 'On cold start, check the dashboard warning lights illuminate briefly then go out — if they never light, the recall software fix hasn\'t been applied' },
  { match: /(airbag|srs).*inflat/i,
    plain: 'Before buying, ask for proof the airbag inflator recall has been completed — unfixed airbags may not deploy correctly' },
  { match: /airbag/i,
    plain: 'Before buying, ask for proof the airbag recall has been completed at a main dealer' },
  { match: /(combined charging unit|\bccu\b|on-?board charger|obc)/i,
    plain: 'Before buying, plug into a DC rapid charger and confirm the car accepts 50kW+ — if charging is slow or failing, the charging-unit recall hasn\'t been fixed' },
  { match: /\bhigh[- ]?voltage\b.*(isolation|insulat|short)/i,
    plain: 'Before buying, ask for proof the high-voltage isolation recall has been completed — unfixed cars are a shock risk during servicing' },
  { match: /\bev\b.*charg|charging.*software|charging.*fail/i,
    plain: 'Before buying, try charging the car at both a home-speed charger and a rapid charger to confirm charging works reliably' },
  { match: /(brake|braking).*(fluid|hose|line|failure)/i,
    plain: 'Before buying, ask the dealer to confirm the brake-system recall has been completed — stopping distances can increase if it hasn\'t' },
  { match: /\bbrake\b/i,
    plain: 'Before buying, ask for proof the braking-system recall has been applied at a main dealer' },
  { match: /engine oil sep[ae]rator/i,
    plain: 'Before buying, ask for proof the engine oil-separator recall has been completed — unfixed cars risk oil leaks and engine damage' },
  { match: /oil (leak|seal|seep)/i,
    plain: 'Before buying, check under the car for fresh oil marks and ask for the oil-seal recall fix stamp' },
  { match: /coolant (loss|leak)/i,
    plain: 'Before buying, check the coolant level is between min/max and ask for proof the coolant-leak recall has been completed' },
  { match: /head gasket/i,
    plain: 'Before buying, ask for a head-gasket recall fix stamp AND check the oil cap for white/creamy residue — head-gasket repair is expensive' },
  { match: /wet belt|timing belt in oil/i,
    plain: 'Before buying, ask to see the service history for a wet-belt change stamp (due every 60–100k miles) — failure destroys the engine' },
  { match: /timing chain.*(stretch|tension|fail)/i,
    plain: 'Before buying, listen for a rattle at cold start — timing-chain stretch is an expensive engine repair if unfixed' },
  { match: /turbo(charger)?.*(fail|oil|bearing)/i,
    plain: 'Before buying, ask for proof the turbocharger recall has been done and watch for blue smoke on acceleration' },
  { match: /(suspension|ball joint|control arm).*(bolt|nut|torque)/i,
    plain: 'Before buying, ask the dealer to confirm the suspension-bolt torque recall has been completed — loose bolts can fail while driving' },
  { match: /suspension (knuckle|arm|bush)/i,
    plain: 'Before buying, ask for proof the suspension-component recall has been applied and listen for knocking on bumps' },
  { match: /steering.*(rack|column|shaft|loose)/i,
    plain: 'Before buying, ask for proof the steering recall has been completed — unfixed cars can feel loose or unresponsive' },
  { match: /(48v|mhev|hybrid) battery.*(torque|nut|bolt|connection)/i,
    plain: 'Before buying, ask the dealer to confirm the hybrid-battery connection recall has been done — loose terminals cause power loss and warning lights' },
  { match: /(battery|lithium).*(fire|thermal|short)/i,
    plain: 'Before buying, ask for proof the battery-fire-risk recall has been completed at a main dealer — do not accept a car without this fix' },
  { match: /hybrid system fault/i,
    plain: 'Before buying, ask for proof the hybrid-drivetrain recall has been applied and take a test drive to confirm no warning lights' },
  { match: /(rear[- ]?view|reversing|reverse) camera/i,
    plain: 'On a test drive, check the reversing camera lights up and shows a clear picture — if it\'s frozen, the recall software fix hasn\'t been applied' },
  { match: /(sync|infotainment|instrument cluster|ipc).*(software|update|display)/i,
    plain: 'Before buying, ask the dealer to apply the latest infotainment/dashboard software update (free recall fix)' },
  { match: /lane (centering|keep|assist)/i,
    plain: 'Before buying, ask the dealer to apply the lane-assist software recall update (free fix)' },
  { match: /ecall/i,
    plain: 'Before buying, ask the dealer to apply the eCall software recall — otherwise emergency calling after a crash may not work' },
  { match: /restraint control module|rcm/i,
    plain: 'Before buying, ask the dealer to apply the restraint-control-module recall — unfixed cars risk airbags/seatbelts not deploying' },
  { match: /beltminder|seat belt (chime|warning)/i,
    plain: 'Before buying, ask the dealer to apply the seat-belt chime software recall (free fix)' },
  { match: /door (latch|lock)/i,
    plain: 'Before buying, ask for proof the door-latch recall has been completed — unfixed doors can open while driving' },
  { match: /tail lamp|tail light|headlamp|headlight/i,
    plain: 'Before buying, check all lights work and ask the dealer for the lighting-recall fix stamp' },
  { match: /egr|emission|exhaust/i,
    plain: 'Before buying, ask for proof the emissions recall has been completed (some trigger MOT failures if unfixed)' },
  { match: /transmission|gearbox|cvt|dsg/i,
    plain: 'Before buying, take a test drive with several gear changes and listen for slipping or jerks — and ask for the gearbox recall fix stamp' },
  { match: /(fuel pump|fuel tank|fuel rail)/i,
    plain: 'Before buying, ask for proof the fuel-system recall has been completed — unfixed cars risk leaks or stalling' },
  { match: /ground (cable|wire|connection)/i,
    plain: 'Before buying, ask the dealer to confirm the electrical-ground recall has been done — loose grounds cause intermittent electrical faults' },
  { match: /tape .*wiring|wiring .*tape/i,
    plain: 'Before buying, ask the dealer to confirm the wiring-tape recall has been applied (free fix)' },
];

// Strip leading manufacturer recall codes like "25S10 – ", "24C18 Puma - ",
// "SRPC2506 - ", "R/2024/123: " etc.
const stripCode = (s: string): string => {
  let out = s.trim();
  out = out.replace(/^\s*[A-Z]{2,6}\d{3,6}[A-Z]?\b\s*[–\-—:]?\s*/i, '');
  out = out.replace(/^\s*\d{2}[A-Z]{1,3}\d{1,3}\b.*?[–\-—:]\s*/i, '');
  out = out.replace(/^\s*R\/\d{2,4}\/\d+\b\s*[–\-—:]?\s*/i, '');
  return out.trim();
};

// DVSA concerns often begin with the model name ("Civic Wheel Steel Bushes…",
// "Puma Restraint Control Module…"). Drop it so the buyer sees the fault topic.
const COMMON_MODELS = [
  'Fiesta', 'Focus', 'Puma', 'Kuga', 'Mondeo', 'Mustang', 'EcoSport', 'Galaxy',
  'Civic', 'CR-V', 'HR-V', 'Jazz', 'Accord', 'Prelude',
  'Corsa', 'Astra', 'Insignia', 'Mokka', 'Grandland', 'Crossland',
  'Golf', 'Polo', 'Passat', 'Tiguan', 'T-Roc', 'T-Cross', 'ID.3', 'ID.4', 'ID.5',
  'A1', 'A3', 'A4', 'A5', 'A6', 'Q2', 'Q3', 'Q5', 'Q7', 'Q8',
  '1 Series', '2 Series', '3 Series', '5 Series', 'X1', 'X2', 'X3', 'X5',
  'A-Class', 'B-Class', 'C-Class', 'E-Class', 'GLA', 'GLB', 'GLC',
  'Clio', 'Captur', 'Megane', 'Kadjar', 'Zoe',
  '208', '2008', '308', '3008', '5008',
  'Qashqai', 'Juke', 'Leaf', 'Micra', 'Navara',
  'Yaris', 'Corolla', 'Aygo', 'RAV4', 'C-HR', 'Prius',
  'Sportage', 'Ceed', 'Picanto', 'Niro', 'Stonic', 'EV6',
  'i10', 'i20', 'i30', 'Tucson', 'Kona', 'IONIQ 5', 'IONIQ 6',
  'Panda', '500', '500X', 'Tipo',
  'MX-5', 'CX-3', 'CX-5', 'CX-30', '2', '3', '6',
  'Leon', 'Ibiza', 'Ateca', 'Arona', 'Tarraco',
  'Octavia', 'Fabia', 'Kodiaq', 'Karoq', 'Scala', 'Enyaq',
  'Defender', 'Discovery', 'Range Rover', 'Evoque', 'Velar',
  'XC40', 'XC60', 'XC90', 'V40', 'V60', 'V90', 'S60', 'S90',
  'Model 3', 'Model Y', 'Model S', 'Model X',
];

const stripModelPrefix = (s: string, carName?: string): string => {
  let out = s;
  // 1) Drop the specific car's model name (the token(s) after the make) if it
  //    leads the string. Works for "Honda Civic" → strip "Civic " prefix.
  if (carName) {
    const parts = carName.trim().split(/\s+/);
    const tail = parts.slice(1).join(' ');
    if (tail && out.toLowerCase().startsWith(tail.toLowerCase() + ' ')) {
      out = out.slice(tail.length + 1).trim();
    }
  }
  // 2) Fall back to the common-models list
  for (const m of COMMON_MODELS) {
    const re = new RegExp('^' + m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+', 'i');
    if (re.test(out)) { out = out.replace(re, ''); break; }
  }
  return out;
};

// Sentence-case SHOUTY text without mangling acronyms we want to keep loud.
const KEEP_UPPER = new Set(['DVSA', 'ABS', 'ESP', 'SRS', 'EV', 'ECU', 'DSG', 'CVT', 'DPF', 'AC', 'AWD', 'FWD', 'RWD', 'UK', 'US', 'MOT', 'TPMS', 'EGR', 'SYNC', 'IPC', 'MHEV', 'HEV', 'PHEV']);

const prettyCase = (s: string): string => {
  // If the string isn't mostly uppercase, leave it alone.
  const letters = s.replace(/[^A-Za-z]/g, '');
  if (!letters) return s;
  const upperRatio = letters.replace(/[^A-Z]/g, '').length / letters.length;
  if (upperRatio < 0.6) return s;

  // Drop terminal period, sentence-case, keep acronyms loud.
  const cleaned = s.replace(/\.+$/, '').trim();
  const cased = cleaned
    .toLowerCase()
    .split(/(\s+|[,–\-—:\/()])/)
    .map(word => {
      const upper = word.toUpperCase();
      if (KEEP_UPPER.has(upper)) return upper;
      return word;
    })
    .join('');
  return cased.charAt(0).toUpperCase() + cased.slice(1);
};

// Action-flavoured category fallback — used when DVSA text is truncated or we
// can't pattern-match the topic. Still tells the buyer what to do.
const CATEGORY_FALLBACK: Record<string, string> = {
  fire: 'Before buying, ask for written proof every outstanding fire-risk recall has been completed at a main dealer — do not accept the car without it',
  structural: 'Before buying, ask the dealer for proof the brakes/steering recall has been applied (look for the stamp in the service book)',
  engine: 'Before buying, ask for proof the engine or fuel-system recall has been completed and listen for unusual noises on a test drive',
  electronics: 'Before buying, ask the dealer to apply any outstanding electrical/software recalls (usually a free software update)',
  consumables: 'Before buying, check the tyres and related parts, and ask for the recall fix stamp in the service book',
  other: 'Before buying, ask the dealer to confirm all outstanding paperwork recalls have been cleared',
};

const looksTruncated = (s: string): boolean => {
  const t = s.trim();
  if (!t) return true;
  // Ends with a conjunction, preposition, or bare verb — almost certainly cut off
  if (/\b(the|a|an|and|or|but|of|to|for|on|in|at|with|by|if|been|be|have|has|had|was|were|is|are|may|might|could|would|should|illuminate|display|damage[d]?|affect[eds]?)\s*$/i.test(t)) return true;
  // No sentence-terminating punctuation at all
  if (!/[.!?]$/.test(t) && t.length > 60) return true;
  return false;
};

export const humanizeRecallConcern = (raw: string, category?: string, carName?: string): string => {
  if (!raw) return raw;
  const stripped = stripModelPrefix(stripCode(raw), carName);
  for (const p of PATTERNS) {
    if (p.match.test(stripped)) return p.plain;
  }
  // No pattern matched — truncated text gets a category-based action.
  if (category && CATEGORY_FALLBACK[category] && looksTruncated(stripped)) {
    return CATEGORY_FALLBACK[category];
  }
  return prettyCase(stripped);
};

// Returns whether a humanised concern line is the generic category fallback
// (as opposed to a specific pattern hit or a pretty-cased original). Useful for
// suppressing fallback bullets when we have substantive ones too.
export const isGenericFallback = (line: string): boolean => {
  for (const v of Object.values(CATEGORY_FALLBACK)) {
    if (line === v) return true;
  }
  return false;
};

// Priority derived from concern categories. fire/structural/engine → High,
// electronics → Medium, everything else → Low.
export type RecallPriority = 'high' | 'medium' | 'low';

export const recallPriority = (categories: string[]): RecallPriority => {
  if (categories.some(c => c === 'fire' || c === 'structural' || c === 'engine')) return 'high';
  if (categories.some(c => c === 'electronics')) return 'medium';
  return 'low';
};

export const recallPriorityCopy = (p: RecallPriority): string => {
  if (p === 'high')   return 'Priority: High — don\'t buy unless the seller can prove the recall has been completed';
  if (p === 'medium') return 'Priority: Medium — ask the dealer to apply the free recall software update';
  return 'Priority: Low — worth mentioning when negotiating, but not a dealbreaker';
};
