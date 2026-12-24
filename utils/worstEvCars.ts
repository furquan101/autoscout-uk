import { EV_DATA, type EVSpecs } from '../data/evData';
import knownFaultsData from '../data/knownFaults.json';
import evRecallData from '../data/evRecallData.json';
import { getWorstCarGenerationLabel } from './worstCarGenerationLabel';
import { toDisplay } from './evDisplayName';
import { humanizeRecallConcern } from './humanizeRecall';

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

const RECALLS: Record<string, RecallSummary> = (evRecallData as any).data ?? {};

export type WorstEvCard = {
  name: string;
  spec: string;
  priceTotal: string;
  tag: string;
  tagColor: string;
  photos: number;
  staticIssues: { label: string; detail: string }[];
};

const FAULTS: Fault[] = ((knownFaultsData as any).faults ?? []) as Fault[];

const SEVERITY_SCORE: Record<string, number> = { critical: 15, high: 10, medium: 5, low: 2 };

const compactWhitespace = (s: string): string => s.replace(/\s+/g, ' ').trim();

const sentence = (s: string): string => {
  const clean = compactWhitespace(s);
  return /[.!?…]$/.test(clean) ? clean : `${clean}.`;
};

const truncateAtWord = (s: string, max: number): string => {
  const clean = compactWhitespace(s);
  if (clean.length <= max) return clean;

  const truncated = clean
    .slice(0, max - 1)
    .replace(/\s+\S*$/, '')
    .replace(/[.,;:–—-]\s*$/, '');

  return `${truncated || clean.slice(0, max - 1)}…`;
};

// Makes appearing as the first token of keys in EV_DATA — stripped out to get the model part.
const KNOWN_MAKES = new Set([
  'bmw', 'nissan', 'renault', 'dacia', 'jaguar', 'hyundai', 'kia', 'tesla', 'porsche',
  'volkswagen', 'audi', 'mercedes', 'mini', 'peugeot', 'vauxhall', 'citroen', 'ds',
  'fiat', 'ford', 'mg', 'polestar', 'skoda', 'seat', 'cupra', 'honda', 'mazda',
  'toyota', 'subaru', 'lexus', 'byd', 'gwm', 'ora', 'smart', 'aiways', 'maxus',
  'lotus', 'mitsubishi',
]);

const getModelPart = (evKey: string): string => {
  const tokens = evKey.toLowerCase().split(' ');
  let start = 0;
  while (start < tokens.length && KNOWN_MAKES.has(tokens[start])) start++;
  return tokens.slice(start).join(' ').trim();
};

const findFaultsForEv = (evKey: string): Fault[] => {
  const modelPart = getModelPart(evKey);
  // Skip models shorter than 2 chars (e.g. "Honda e") — too ambiguous to match safely.
  if (modelPart.length < 2) return [];
  const escaped = modelPart.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Match fault model strings that start with our model part at a word boundary
  // — handles "Leaf (24kWh, 30kWh)", "I-Pace EV400", "Kona Electric (39kWh, 64kWh)".
  const matcher = new RegExp('^' + escaped + '(?:\\s|\\(|$|[.,])', 'i');
  // Restrict to EV-tagged faults only — many model names (e.g. "Ford Explorer",
  // "Vauxhall Corsa") exist as both ICE and EV variants in the dataset; without
  // this filter the EV would inherit the ICE variant's faults.
  return FAULTS.filter(f => {
    if ((f.fuelType ?? '').toUpperCase() !== 'EV') return false;
    return (f.affectedModels ?? []).some(m => matcher.test(m.trim()));
  });
};

const scoreEv = (
  evKey: string,
  displayName: string,
  specs: EVSpecs,
): { score: number; issues: { label: string; detail: string }[] } => {
  let score = 0;
  const issues: { label: string; detail: string }[] = [];

  if (specs.thermal === 'air') {
    score += 15;
    issues.push({
      label: 'Air-cooled battery',
      detail: `No active thermal management — expect ~${specs.degradationPctPerYear}%/yr degradation, roughly 2× faster than modern liquid-cooled EVs. Always check battery State of Health before buying.`,
    });
  } else if (specs.thermal === 'passive') {
    score += 10;
    issues.push({
      label: 'Passive battery cooling',
      detail: `No liquid cooling loop. Typical degradation ~${specs.degradationPctPerYear}%/yr, and the small pack amplifies range loss over time.`,
    });
  }

  // DVSA recall penalty — mirrors the VSS reliability recall logic for ICE cars,
  // but scaled to fit this scorer's 2–15 point range.
  // Physical recalls (fire / structural / engine loss-of-drive) weigh 4× software/sensor.
  // ICE-lumped aliases get a 0.4 confidence discount because we can't be sure how much
  // of the count applies to the EV variant specifically.
  const recall = RECALLS[evKey];
  if (recall && recall.recalls > 0) {
    const physicalPts    = Math.min(20, recall.physicalRecalls * 2);
    const nonPhysicalPts = Math.min(5,  (recall.recalls - recall.physicalRecalls) * 0.5);
    const rawPenalty     = physicalPts + nonPhysicalPts;
    const penalty        = recall.inheritsICE ? rawPenalty * 0.4 : rawPenalty;
    score += penalty;

    const physicalCount = recall.physicalRecalls;
    const totalCount    = recall.recalls;
    const headline = physicalCount > 0
      ? `${totalCount} DVSA recall${totalCount !== 1 ? 's' : ''} (${physicalCount} safety-critical)`
      : `${totalCount} DVSA recall${totalCount !== 1 ? 's' : ''}`;

    const topConcern = recall.topConcerns[0];
    const plainConcern = topConcern
      ? humanizeRecallConcern(topConcern, undefined, displayName)
      : null;
    const latest = recall.latestRecall ? ` Latest: ${recall.latestRecall.slice(0, 7)}.` : '';
    const iceNote = recall.inheritsICE
      ? ' DVSA counts include petrol/diesel siblings (shared nameplate) so some may not apply to the EV.'
      : '';
    const detail = plainConcern
      ? `${sentence(plainConcern)}${latest}${iceNote}`
      : `${totalCount} open DVSA recall${totalCount !== 1 ? 's' : ''} on this model.${latest}${iceNote}`;

    // Only surface as a card issue if meaningfully bad (physical or clearly heavy volume).
    if (physicalCount >= 1 || totalCount >= 4) {
      issues.push({ label: headline, detail });
    }
  }

  if (specs.dcChargeKw == null) {
    score += 8;
    issues.push({
      label: 'No DC rapid charging',
      detail: 'AC-only charging. Motorway top-ups impractical — public rapid-charger networks (Gridserve, BP Pulse, Ionity) are inaccessible.',
    });
  } else if (specs.dcChargeKw < 40) {
    score += 4;
    issues.push({
      label: 'Slow DC charging',
      detail: `Max ${specs.dcChargeKw}kW DC — long charging stops on longer trips.`,
    });
  }

  if (specs.wltpMiles != null) {
    if (specs.wltpMiles < 100) {
      score += 5;
      issues.push({
        label: 'Very limited range',
        detail: `WLTP ${specs.wltpMiles} miles — often 50–70mi in real conditions after a few years of degradation, especially in winter.`,
      });
    } else if (specs.wltpMiles < 150) {
      score += 3;
      issues.push({
        label: 'Limited range',
        detail: `WLTP ${specs.wltpMiles} miles — tight for anything beyond short-distance daily use.`,
      });
    }
  }

  score += specs.degradationPctPerYear * 3;

  // Known faults — weight by severity
  const faults = findFaultsForEv(evKey);
  for (const f of faults) {
    const sev = (f.severity ?? '').toLowerCase();
    score += SEVERITY_SCORE[sev] ?? 3;
    if (f.issue) {
      const yr = (f.years ?? []).map(String);
      const yearRange = yr.length > 0 ? ` (${yr[0]}–${yr[yr.length - 1]})` : '';
      issues.push({
        label: f.issue,
        detail: `${sev ? sev.charAt(0).toUpperCase() + sev.slice(1) + ' severity' : 'Reported fault'}${yearRange}. Source: UK owner reports and recall data.`,
      });
    }
  }

  return { score, issues };
};

export const getWorstEvCars = (limit: number = 4): WorstEvCard[] => {
  const scored = Object.entries(EV_DATA)
    // Exclude hydrogen fuel-cell "EVs" like Toyota Mirai — user intent is battery EVs.
    .filter(([, specs]) => specs.batteryKwh != null)
    .map(([key, specs]) => {
      const displayName = toDisplay(key);
      const { score, issues } = scoreEv(key, displayName, specs);
      return { key, displayName, specs, score, issues };
    });

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, limit);

  return top.map(({ displayName, specs, issues }) => {
    const genLabel = getWorstCarGenerationLabel(displayName, 'EV');
    const name = genLabel ? `${displayName} (${genLabel})` : displayName;

    const cleanSpec = (specs.notes ?? '')
      .replace(/^[⚠️]+\s*/u, '')
      .replace(/^\p{Extended_Pictographic}+\s*/u, '')
      .trim();
    const spec = cleanSpec || issues[0]?.detail || 'Reliability or battery concerns flagged in UK owner data.';

    const priceTotal = specs.typicalUsedPrice2026
      ? `£${specs.typicalUsedPrice2026.toLocaleString('en-GB')}`
      : 'Price on request';

    const primaryTag = issues[0]?.label ?? 'Not Recommended';

    return {
      name,
      spec: truncateAtWord(spec, 200),
      priceTotal,
      tag: primaryTag,
      tagColor: 'bg-slate-100 text-slate-600 font-bold',
      photos: 9,
      staticIssues: issues.slice(0, 3),
    };
  });
};
