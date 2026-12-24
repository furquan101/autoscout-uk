/**
 * wltpAnchors.ts
 *
 * Real EEA WLTP certified fuel consumption figures for 90 top UK models.
 * Injected into the Gemini prompt so keyStats.mpg is anchored to official data,
 * not invented from training memory.
 *
 * Real-world MPG is typically 78–88% of WLTP for petrol/diesel,
 * and close to WLTP for hybrids (test cycle favours hybrid operation).
 */

interface WLTPEntry {
  petrol: number;   // default / petrol WLTP MPG (0 for pure EVs)
  co2: number;      // CO2 g/km
  diesel?: number;  // diesel variant if available
  hybrid?: number;  // hybrid variant if available
  fuel: string;     // default fuel type
}

const WLTP: Record<string, WLTPEntry> = {
  'alfa romeo giulia':        { petrol: 33.6,  co2: 190, diesel: 47.9,  fuel: 'petrol' },
  'audi a3':                  { petrol: 40.4,  co2: 157, diesel: 54.3,  fuel: 'petrol' },
  'audi a4':                  { petrol: 38.7,  co2: 163, diesel: 52.3,  fuel: 'petrol' },
  'audi q3':                  { petrol: 38.7,  co2: 163, diesel: 44.8,  fuel: 'petrol' },
  'audi q5':                  { petrol: 40.9,  co2: 183, diesel: 40.9,  fuel: 'diesel' },
  'bmw 1 series':             { petrol: 40.9,  co2: 157, diesel: 52.3,  fuel: 'petrol' },
  'bmw 3 series':             { petrol: 37.7,  co2: 168, diesel: 52.3,  fuel: 'petrol' },
  'bmw 5 series':             { petrol: 35.8,  co2: 178, diesel: 47.9,  fuel: 'petrol' },
  'bmw x1':                   { petrol: 38.7,  co2: 163, diesel: 50.4,  fuel: 'petrol' },
  'bmw x3':                   { petrol: 32.5,  co2: 194, diesel: 40.9,  fuel: 'petrol' },
  'citroen c3':               { petrol: 44.8,  co2: 143,                fuel: 'petrol' },
  'citroen c5 aircross':      { petrol: 40.9,  co2: 155, diesel: 52.3,  fuel: 'petrol' },
  'dacia duster':             { petrol: 40.4,  co2: 157, diesel: 52.3,  fuel: 'petrol' },
  'dacia sandero':            { petrol: 47.9,  co2: 133,                fuel: 'petrol' },
  'fiat 500':                 { petrol: 52.3,  co2: 122,                fuel: 'petrol' },
  'ford fiesta':              { petrol: 47.9,  co2: 136, diesel: 72.4,  fuel: 'petrol' },
  'ford focus':               { petrol: 50.4,  co2: 126, diesel: 57.6,  fuel: 'petrol' },
  'ford kuga':                { petrol: 38.7,  co2: 166, diesel: 51.4,  fuel: 'petrol' },
  'ford mustang mach-e':      { petrol: 0,     co2: 0,                  fuel: 'electric' },
  'ford puma':                { petrol: 52.3,  co2: 122,                fuel: 'petrol' },
  'ford ranger':              { petrol: 35.8,  co2: 177, diesel: 35.8,  fuel: 'diesel' },
  'honda civic':              { petrol: 54.3,  co2: 118, hybrid: 54.3,  fuel: 'hybrid' },
  'honda hr-v':               { petrol: 52.3,  co2: 122, hybrid: 52.3,  fuel: 'hybrid' },
  'honda jazz':               { petrol: 62.8,  co2: 103, hybrid: 62.8,  fuel: 'hybrid' },
  'hyundai ioniq 5':          { petrol: 0,     co2: 0,                  fuel: 'electric' },
  'hyundai ioniq':            { petrol: 54.3,  co2: 118, hybrid: 54.3,  fuel: 'hybrid' },
  'hyundai kona':             { petrol: 40.4,  co2: 156, diesel: 50.4,  hybrid: 52.3, fuel: 'petrol' },
  'hyundai tucson':           { petrol: 35.3,  co2: 180, diesel: 45.6,  hybrid: 44.1, fuel: 'petrol' },
  'hyundai i10':              { petrol: 52.3,  co2: 122,                fuel: 'petrol' },
  'hyundai i20':              { petrol: 44.8,  co2: 142,                fuel: 'petrol' },
  'jaguar f-pace':            { petrol: 30.4,  co2: 208, diesel: 38.7,  fuel: 'petrol' },
  'jeep compass':             { petrol: 37.7,  co2: 169,                fuel: 'petrol' },
  'kia ceed':                 { petrol: 44.8,  co2: 140, diesel: 54.3,  fuel: 'petrol' },
  'kia ev6':                  { petrol: 0,     co2: 0,                  fuel: 'electric' },
  'kia niro':                 { petrol: 64.2,  co2: 102, hybrid: 64.2,  fuel: 'hybrid' },
  'kia sportage':             { petrol: 36.2,  co2: 177, diesel: 47.9,  hybrid: 52.3, fuel: 'petrol' },
  'kia stonic':               { petrol: 47.9,  co2: 119,                fuel: 'petrol' },
  'land rover discovery sport': { petrol: 40.9, co2: 181, diesel: 40.9, fuel: 'diesel' },
  'lexus rx':                 { petrol: 40.4,  co2: 159, hybrid: 40.4,  fuel: 'hybrid' },
  'lexus ux':                 { petrol: 57.6,  co2: 112, hybrid: 57.6,  fuel: 'hybrid' },
  'mg zs':                    { petrol: 40.4,  co2: 159,                fuel: 'petrol' },
  'mg4':                      { petrol: 0,     co2: 0,                  fuel: 'electric' },
  'mini hatch':               { petrol: 44.8,  co2: 142, diesel: 64.2,  fuel: 'petrol' },
  'mazda cx-5':               { petrol: 34.9,  co2: 187, diesel: 44.8,  fuel: 'petrol' },
  'mercedes-benz a-class':    { petrol: 40.9,  co2: 156, diesel: 54.3,  fuel: 'petrol' },
  'mercedes a-class':         { petrol: 40.9,  co2: 156, diesel: 54.3,  fuel: 'petrol' },
  'mercedes-benz c-class':    { petrol: 35.3,  co2: 180, diesel: 52.3,  fuel: 'petrol' },
  'mercedes c-class':         { petrol: 35.3,  co2: 180, diesel: 52.3,  fuel: 'petrol' },
  'mercedes-benz e-class':    { petrol: 50.4,  co2: 148, diesel: 50.4,  fuel: 'diesel' },
  'nissan juke':              { petrol: 43.5,  co2: 149, hybrid: 52.3,  fuel: 'petrol' },
  'nissan leaf':              { petrol: 0,     co2: 0,                  fuel: 'electric' },
  'nissan micra':             { petrol: 47.9,  co2: 133,                fuel: 'petrol' },
  'nissan qashqai':           { petrol: 40.9,  co2: 154, hybrid: 54.3,  fuel: 'petrol' },
  'peugeot 2008':             { petrol: 44.1,  co2: 143, diesel: 54.3,  fuel: 'petrol' },
  'peugeot 208':              { petrol: 47.9,  co2: 133, diesel: 60.1,  fuel: 'petrol' },
  'peugeot 3008':             { petrol: 38.7,  co2: 163, diesel: 52.3,  fuel: 'petrol' },
  'peugeot 308':              { petrol: 44.8,  co2: 143, diesel: 57.6,  fuel: 'petrol' },
  'range rover evoque':       { petrol: 32.5,  co2: 196, diesel: 40.9,  fuel: 'petrol' },
  'renault captur':           { petrol: 47.9,  co2: 133, hybrid: 54.3,  fuel: 'petrol' },
  'renault clio':             { petrol: 50.4,  co2: 126, hybrid: 60.1,  fuel: 'petrol' },
  'seat arona':               { petrol: 44.8,  co2: 143,                fuel: 'petrol' },
  'seat ibiza':               { petrol: 47.9,  co2: 133,                fuel: 'petrol' },
  'seat leon':                { petrol: 44.8,  co2: 141, diesel: 56.5,  fuel: 'petrol' },
  'skoda fabia':              { petrol: 47.9,  co2: 133,                fuel: 'petrol' },
  'skoda karoq':              { petrol: 44.1,  co2: 146, diesel: 50.4,  fuel: 'petrol' },
  'skoda octavia':            { petrol: 44.8,  co2: 141, diesel: 57.6,  fuel: 'petrol' },
  'skoda superb':             { petrol: 44.1,  co2: 143, diesel: 52.3,  fuel: 'petrol' },
  'suzuki swift':             { petrol: 55.4,  co2: 115,                fuel: 'petrol' },
  'suzuki vitara':            { petrol: 44.8,  co2: 143,                fuel: 'petrol' },
  'tesla model 3':            { petrol: 0,     co2: 0,                  fuel: 'electric' },
  'tesla model y':            { petrol: 0,     co2: 0,                  fuel: 'electric' },
  'toyota aygo x':            { petrol: 54.3,  co2: 118,                fuel: 'petrol' },
  'toyota aygo':              { petrol: 54.3,  co2: 118,                fuel: 'petrol' },
  'toyota c-hr':              { petrol: 60.1,  co2: 106, hybrid: 60.1,  fuel: 'hybrid' },
  'toyota camry':             { petrol: 54.3,  co2: 116, hybrid: 54.3,  fuel: 'hybrid' },
  'toyota corolla':           { petrol: 62.8,  co2: 102, hybrid: 62.8,  fuel: 'hybrid' },
  'toyota rav4':              { petrol: 47.9,  co2: 133, hybrid: 47.9,  fuel: 'hybrid' },
  'toyota yaris cross':       { petrol: 56.5,  co2: 113, hybrid: 56.5,  fuel: 'hybrid' },
  'toyota yaris':             { petrol: 68.9,  co2: 92,  hybrid: 68.9,  fuel: 'hybrid' },
  'vauxhall astra':           { petrol: 44.8,  co2: 142, diesel: 58.9,  fuel: 'petrol' },
  'vauxhall corsa':           { petrol: 47.9,  co2: 134, diesel: 65.7,  fuel: 'petrol' },
  'vauxhall mokka':           { petrol: 40.4,  co2: 156, diesel: 52.3,  fuel: 'petrol' },
  'volkswagen golf':          { petrol: 47.9,  co2: 133, diesel: 62.8,  fuel: 'petrol' },
  'volkswagen id.3':          { petrol: 0,     co2: 0,                  fuel: 'electric' },
  'volkswagen id.4':          { petrol: 0,     co2: 0,                  fuel: 'electric' },
  'volkswagen passat':        { petrol: 44.1,  co2: 143, diesel: 52.3,  fuel: 'petrol' },
  'volkswagen polo':          { petrol: 47.9,  co2: 133,                fuel: 'petrol' },
  'volkswagen t-cross':       { petrol: 44.1,  co2: 144,                fuel: 'petrol' },
  'volkswagen t-roc':         { petrol: 44.8,  co2: 143, diesel: 50.4,  fuel: 'petrol' },
  'volkswagen tiguan':        { petrol: 37.7,  co2: 169, diesel: 44.8,  fuel: 'petrol' },
  'volvo xc40':               { petrol: 40.9,  co2: 155, diesel: 47.9,  fuel: 'petrol' },
  'volvo xc60':               { petrol: 33.2,  co2: 190, diesel: 41.5,  fuel: 'petrol' },
};

function normalize(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

function findEntry(carName: string): WLTPEntry | null {
  const norm = normalize(carName);
  // Exact match
  if (WLTP[norm]) return WLTP[norm];
  // Longest prefix match (e.g. "volkswagen golf gti 2021" → "volkswagen golf")
  let best: WLTPEntry | null = null;
  let bestLen = 0;
  for (const [key, entry] of Object.entries(WLTP)) {
    if (norm.startsWith(key) || norm.includes(key)) {
      if (key.length > bestLen) { bestLen = key.length; best = entry; }
    }
  }
  return best;
}

/**
 * Returns a prompt block anchoring Gemini's MPG output to EEA certified figures.
 * Returns null if no WLTP data exists for this car (including EVs where mpg=0).
 */
export function buildWLTPBlock(carName: string): string | null {
  const entry = findEntry(carName);
  if (!entry || entry.petrol === 0) return null; // EV or unknown — skip

  const isHybrid = entry.fuel === 'hybrid';
  const realWorldNote = isHybrid
    ? 'Hybrid WLTP is close to real-world in mixed driving.'
    : 'Real-world is typically 78–88% of WLTP for mixed driving.';

  const parts: string[] = [`petrol ${entry.petrol} mpg WLTP`];
  if (entry.diesel) parts.push(`diesel ${entry.diesel} mpg WLTP`);
  if (entry.hybrid && !isHybrid) parts.push(`hybrid ${entry.hybrid} mpg WLTP`);

  return `WLTP CERTIFIED MPG (EEA official): ${parts.join(' | ')} | CO2: ${entry.co2} g/km. ${realWorldNote} Use these as your baseline — report keyStats.mpg as a realistic real-world range, not the official figure.`;
}
