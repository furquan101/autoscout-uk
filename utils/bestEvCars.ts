import { EV_DATA, getEVSpecs, type EVSpecs } from '../data/evData';
import knownFaultsData from '../data/knownFaults.json';
import evRecallData from '../data/evRecallData.json';
import monthlyRecommendations from '../data/monthly-recommendations.json';
import { toDisplay } from './evDisplayName';
import { getWorstCarGenerationLabel } from './worstCarGenerationLabel';
import { hasDisqualifyingEvSpecs } from './recommendationFilters';

// Empirical max of `scoreEv` output across the current EV_DATA set. Used to
// project the EV-native raw score into a 0-10 scale so it can be fairly
// combined with VSS (also 0-10). If `scoreEv` gains weight in a future tune,
// re-calibrate this constant from its observed max.
const EV_NATIVE_SCORE_CALIBRATION_MAX = 70;

// Weights for the hybrid carousel score. VSS carries half the signal where it
// exists (canonical reliability + depreciation + TCO) and the EV-native scorer
// carries the other half (EV-specific: thermal, DC, range, degradation).
// VSS is blind to EV-specific factors and EV-native is blind to financial/MOT
// signal, so neither alone is a fair ranking on its own.
const VSS_WEIGHT = 0.5;
const EV_NATIVE_WEIGHT = 0.5;

// EV_DATA key → VSS score (0-10), built once from monthly-recommendations.json.
// Only a minority of EVs (~4/112 today) have VSS entries; the rest rank on
// EV-native scoring alone. Resolves VSS entry names via getEVSpecs + reference
// equality against EV_DATA so the existing name-normalisation logic is reused.
//
// We only try the generation-suffixed `name` ("Vauxhall Corsa (F)") and not the
// bare `baseName` ("Vauxhall Corsa") — the latter substring-matches EV variants
// of petrol/EV dual-fuel nameplates (e.g. petrol Corsa F → Corsa-e specs),
// attributing the petrol entry's VSS score to the electric car incorrectly.
// The generation suffix usually provides enough distinguishing tokens to either
// match the correct EV entry (e.g. "Nissan Leaf (Gen 2)" → 'nissan leaf gen 2')
// or return null cleanly (e.g. "Vauxhall Corsa (F)" → null).
const VSS_SCORE_BY_EV_KEY: Record<string, number> = (() => {
  const out: Record<string, number> = {};
  const entries: any[] = [
    ...((monthlyRecommendations as any).topCars ?? []),
    ...((monthlyRecommendations as any).worstCars ?? []),
  ];
  const evKeys = Object.keys(EV_DATA);
  for (const e of entries) {
    if (typeof e?.score !== 'number' || typeof e?.name !== 'string') continue;
    const specs = getEVSpecs(e.name);
    if (!specs) continue;
    const matchedKey = evKeys.find(k => EV_DATA[k] === specs);
    if (matchedKey && out[matchedKey] === undefined) {
      out[matchedKey] = e.score;
    }
  }
  return out;
})();

const normaliseEvNativeScore = (raw: number): number => {
  const scaled = (raw / EV_NATIVE_SCORE_CALIBRATION_MAX) * 10;
  return Math.max(0, Math.min(10, scaled));
};

const combineHybridScore = (evNativeRaw: number, evKey: string): number => {
  const evNative10 = normaliseEvNativeScore(evNativeRaw);
  const vss = VSS_SCORE_BY_EV_KEY[evKey];
  if (vss == null) return evNative10;
  return evNative10 * EV_NATIVE_WEIGHT + vss * VSS_WEIGHT;
};

type Fault = {
  make?: string;
  affectedModels?: string[];
  years?: (string | number)[];
  severity?: string;
  issue?: string;
  fuelType?: string;
};

type RecallSummary = {
  recalls: number;
  physicalRecalls: number;
  vehiclesAffected: number;
  latestRecall: string | null;
  yearRange: [number, number] | null;
  topConcerns: string[];
  aliasUsed: string | null;
  inheritsICE: boolean;
};

export type BestEvCard = {
  name: string;
  spec: string;
  priceTotal: string;
  tag: string;
  tagColor: string;
  photos: number;
};

const FAULTS: Fault[] = ((knownFaultsData as any).faults ?? []) as Fault[];
const RECALLS: Record<string, RecallSummary> = (evRecallData as any).data ?? {};

const FAULT_PENALTY: Record<string, number> = { critical: 15, high: 8, medium: 3, low: 0 };

// Thermal-type defaults from evData.ts. When degradationPctPerYear matches the
// default for its thermal class it's the Geotab generic rate, not per-model
// empirical — we halve the bonus weight to avoid rewarding an unearned number.
const DEFAULT_DEGRADATION_BY_THERMAL: Record<string, number> = {
  liquid:  1.8,
  passive: 2.5,
  air:     4.2,
};

// Minimum DVSA year-span before we trust a "clean record" as a positive signal
// rather than "not enough time for issues to surface".
const MATURE_RECALL_HISTORY_YEARS = 3;

// Minimum UK fleet signal before a car is eligible for the Top EVs list. Uses
// DVSA vehiclesAffected (summed UK cars within logged recall scope) as a proxy
// for fleet size — imperfect but the only real-road signal we have for EVs
// (DVSA MOT data barely covers EVs since most launched <3 years ago). Aiming
// for "~1k cars" — 900 allows a small tolerance for figures that round up.
const MIN_UK_FLEET_VEHICLES = 900;

const recallYearSpan = (recall: RecallSummary | undefined): number =>
  recall?.yearRange ? recall.yearRange[1] - recall.yearRange[0] + 1 : 0;

const KNOWN_MAKES = new Set([
  'bmw', 'nissan', 'renault', 'dacia', 'jaguar', 'hyundai', 'kia', 'tesla', 'porsche',
  'volkswagen', 'audi', 'mercedes', 'mini', 'peugeot', 'vauxhall', 'citroen', 'ds',
  'fiat', 'ford', 'mg', 'polestar', 'skoda', 'seat', 'cupra', 'honda', 'mazda',
  'toyota', 'subaru', 'lexus', 'volvo', 'genesis', 'byd', 'gwm', 'ora', 'smart',
  'aiways', 'maxus', 'lotus', 'mitsubishi',
]);

const getModelPart = (evKey: string): string => {
  const tokens = evKey.toLowerCase().split(' ');
  let start = 0;
  while (start < tokens.length && KNOWN_MAKES.has(tokens[start])) start++;
  return tokens.slice(start).join(' ').trim();
};

const findFaultsForEv = (evKey: string): Fault[] => {
  const modelPart = getModelPart(evKey);
  if (modelPart.length < 2) return [];
  const escaped = modelPart.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matcher = new RegExp('^' + escaped + '(?:\\s|\\(|$|[.,])', 'i');
  return FAULTS.filter(f => {
    if ((f.fuelType ?? '').toUpperCase() !== 'EV') return false;
    return (f.affectedModels ?? []).some(m => matcher.test(m.trim()));
  });
};

// Positive score. Higher = better candidate for the Top EVs carousel.
// Tuned for UK used-market buyers (2021-2023 model year reality), not £90k flagships.
const scoreEv = (evKey: string, specs: EVSpecs): number => {
  let score = 0;

  // Thermal: liquid cooling is almost a prerequisite — it keeps degradation low.
  if (specs.thermal === 'liquid') score += 20;
  else if (specs.thermal === 'passive') score += 5;
  // air-cooled → 0 (drops them below the fold)

  // DC rapid charging — capped at 150kW band. UK's used public network is mostly
  // 150kW max anyway, so 350kW doesn't help a 3-year-old buyer much.
  const dc = specs.dcChargeKw;
  if (dc != null) {
    if      (dc >= 150) score += 10;
    else if (dc >= 100) score += 8;
    else if (dc >= 75)  score += 6;
    else if (dc >= 50)  score += 4;
    else                score += 1;
  }

  // WLTP range — capped at 300mi band. More than that is overkill for UK use.
  const mi = specs.wltpMiles;
  if (mi != null) {
    if      (mi >= 300) score += 10;
    else if (mi >= 250) score += 8;
    else if (mi >= 200) score += 5;
    else if (mi >= 150) score += 2;
  }

  // Degradation — lower is better. Halve the weight when the number is just the
  // thermal-class default (Geotab generic) rather than a per-model measurement —
  // otherwise every liquid-cooled EV gets +4.8 for an unearned "low degradation".
  const degBonus = Math.max(0, (3 - specs.degradationPctPerYear) * 4);
  const isDefaultDeg = DEFAULT_DEGRADATION_BY_THERMAL[specs.thermal] === specs.degradationPctPerYear;
  score += isDefaultDeg ? degBonus * 0.5 : degBonus;

  // DVSA recall signal — inverse of worstEvCars logic. Post-filter, every car
  // has a recall entry. The "clean record" bonus is gated on 3+ years of DVSA
  // history; with only 1-2 years on record, a clean slate could just mean "too
  // new for issues to surface" rather than "reliable".
  const recall = RECALLS[evKey]!;
  const phys       = recall.physicalRecalls;
  const nonPh      = recall.recalls - phys;
  const yearSpan   = recallYearSpan(recall);
  const hasMatureHistory = yearSpan >= MATURE_RECALL_HISTORY_YEARS;
  let recallScore  = 0;
  if      (phys === 0)  recallScore += hasMatureHistory ? 5 : 2;
  else if (phys <= 2)   recallScore += 1;
  else if (phys <= 5)   recallScore -= 10;
  else                  recallScore -= 25;
  if      (nonPh >= 10) recallScore -= 6;
  else if (nonPh >= 4)  recallScore -= 3;
  score += recall.inheritsICE ? recallScore * 0.4 : recallScore;

  // Known-fault penalty.
  for (const f of findFaultsForEv(evKey)) {
    score -= FAULT_PENALTY[(f.severity ?? '').toLowerCase()] ?? 1;
  }

  // Maturity bonus: a real used price + 3+ years of DVSA history both signal "actually
  // on UK roads long enough to trust". Short history (1-2 yrs) still beats no data at
  // all but doesn't earn the full confidence boost.
  const hasPrice  = specs.typicalUsedPrice2026 != null;
  const hasRecall = recall != null;
  const mature    = recall && recallYearSpan(recall) >= MATURE_RECALL_HISTORY_YEARS;
  if (hasPrice && hasRecall)      score += mature ? 10 : 5;
  else if (hasPrice)              score += 3;
  else if (hasRecall)             score += 2;

  // Used-market accessibility — the homepage carousel is for mainstream used buyers,
  // not £50k+ flagship shoppers. Reward affordable price bands.
  const p = specs.typicalUsedPrice2026;
  if (p != null) {
    if      (p <  15000) score += 8;
    else if (p <  22000) score += 5;
    else if (p <  30000) score += 2;
    else if (p >= 50000) score -= 4;
  }

  return score;
};

// Rank every candidate "tag" this car qualifies for, best-first. The outer loop
// picks the highest-priority unused tag so the carousel doesn't get eight cards
// all labelled "Ultra-fast charging".
const tagCandidates = (
  specs: EVSpecs,
  recall: RecallSummary | undefined,
): string[] => {
  const dc = specs.dcChargeKw ?? 0;
  const mi = specs.wltpMiles ?? 0;
  const p  = specs.typicalUsedPrice2026 ?? Infinity;
  const deg = specs.degradationPctPerYear;
  const out: string[] = [];

  if (p < 13000)                          out.push('Best value');
  if (dc >= 220)                          out.push('Ultra-fast charging');
  if (mi >= 330)                          out.push('Long range');
  if (dc >= 150 && dc < 220)              out.push('Fast DC charging');
  if (mi >= 280 && mi < 330)              out.push('Strong range');
  if (deg <= 1.5)                         out.push('Low degradation');
  if (recall && !recall.inheritsICE && recall.physicalRecalls === 0 && recall.recalls <= 3
      && recallYearSpan(recall) >= MATURE_RECALL_HISTORY_YEARS) {
    out.push('Clean recall record');
  }
  if (p < 18000 && p >= 13000)            out.push('Affordable used EV');
  if (specs.thermal === 'liquid' && deg <= 2) out.push('Holds range well');
  out.push('Solid EV pick');
  return out;
};

const formatPrice = (n?: number): string =>
  n ? `£${n.toLocaleString('en-GB')}` : 'Price on request';

const roundToNearest = (n: number, step: number) => Math.round(n / step) * step;

// Generate a 1-2 sentence spec from specs + recall signal.
const buildSpec = (specs: EVSpecs, recall: RecallSummary | undefined): string => {
  const parts: string[] = [];

  if (specs.wltpMiles != null) {
    parts.push(`${roundToNearest(specs.wltpMiles, 5)} mi WLTP range`);
  }
  if (specs.dcChargeKw != null) {
    parts.push(`${specs.dcChargeKw}kW DC rapid charging`);
  }
  if (specs.thermal === 'liquid') {
    parts.push('liquid-cooled battery');
  }

  const lead = parts.length > 0
    ? parts.join(' · ').replace(/^./, c => c.toUpperCase())
    : 'Electric drivetrain with usable real-world range';

  // Second sentence — pick the sharpest extra signal. Only cite the recall record
  // as a positive when we have ≥3 years of DVSA history — a short clean slate is
  // "no news", not "good news".
  let extra = '';
  if (recall && !recall.inheritsICE && recallYearSpan(recall) >= MATURE_RECALL_HISTORY_YEARS) {
    if (recall.physicalRecalls === 0 && recall.recalls === 0) {
      extra = 'No DVSA recalls on record.';
    } else if (recall.physicalRecalls === 0) {
      extra = `${recall.recalls} minor DVSA recall${recall.recalls !== 1 ? 's' : ''} only, no safety-critical issues.`;
    }
  }
  if (!extra && specs.degradationPctPerYear <= 1.5) {
    extra = `Degrades just ${specs.degradationPctPerYear}%/yr — expect strong battery health over 100k+ miles.`;
  }
  if (!extra && (specs.typicalUsedPrice2026 ?? 99999) < 13000) {
    extra = `Under £${Math.round((specs.typicalUsedPrice2026 ?? 0) / 1000)}k on the used market — the cheap entry into modern EVs.`;
  }

  return extra ? `${lead}. ${extra}` : `${lead}.`;
};

export const getBestEvCars = (limit: number = 8): BestEvCard[] => {
  const scored = Object.entries(EV_DATA)
    // Exclude hydrogen (batteryKwh null) — not BEVs.
    .filter(([, specs]) => specs.batteryKwh != null)
    // Shared EV gate: air/passive cooling, no DC charging, <150mi WLTP, or
    // elevated degradation. Same thresholds as the top-recommendations filter,
    // so a car can never show in both the carousel and "Poor performers".
    .filter(([, specs]) => !hasDisqualifyingEvSpecs(specs))
    // Hard cut-off: any confirmed safety-critical recall (2+ physical) bars a
    // car from the Top EVs list. 0-1 is the tolerance band — a single recall
    // can be a one-off; 2+ is a pattern and belongs on the Poor Performers list.
    .filter(([key]) => {
      const r = RECALLS[key];
      if (!r || r.inheritsICE) return true;
      return r.physicalRecalls < 2;
    })
    // Must have a real UK used-market price — the carousel shows prices, and a card
    // without one just reads "Price on request" which is useless on a "top picks" list.
    .filter(([, specs]) => specs.typicalUsedPrice2026 != null)
    // Must have at least MIN_UK_FLEET_VEHICLES worth of DVSA fleet signal. Anything
    // below that (or with no DVSA entry at all) is too thin to validate as a
    // recommendation — we'd be scoring from specs alone with no real-road evidence.
    .filter(([key]) => {
      const r = RECALLS[key];
      return r != null && r.vehiclesAffected >= MIN_UK_FLEET_VEHICLES;
    })
    .map(([key, specs]) => ({
      key,
      specs,
      score: combineHybridScore(scoreEv(key, specs), key),
    }));

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, limit);

  // Pick a distinct tag per card — walk the priority list, falling through to the
  // next candidate if an earlier card already claimed this tag. Max 2 duplicates
  // allowed (e.g. two cars can both be "Long range" if nothing else fits).
  const tagUseCount: Record<string, number> = {};

  return top.map(({ key, specs }) => {
    const displayName = toDisplay(key);
    const recall = RECALLS[key];
    const candidates = tagCandidates(specs, recall);
    let chosenTag = candidates[candidates.length - 1]; // fallback = "Solid EV pick"
    for (const t of candidates) {
      if ((tagUseCount[t] ?? 0) < 2) { chosenTag = t; break; }
    }
    tagUseCount[chosenTag] = (tagUseCount[chosenTag] ?? 0) + 1;

    const genLabel = getWorstCarGenerationLabel(displayName, 'EV');
    const name = genLabel ? `${displayName} (${genLabel})` : displayName;

    return {
      name,
      spec: buildSpec(specs, recall),
      priceTotal: formatPrice(specs.typicalUsedPrice2026),
      tag: chosenTag,
      tagColor: 'bg-gray-100 text-gray-700 font-bold',
      photos: 13,
    };
  });
};
