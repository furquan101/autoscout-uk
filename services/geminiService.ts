
import { Type } from "@google/genai";
import { VerdictData, DetailsData } from "../types";
import { slugify } from "../utils/slugify";
import { resolveGenerationCacheKey, extractGenerationContext } from '../utils/generationResolver';
import { buildEVPromptBlock, getEVSpecs } from "../data/evData";
import { getCarImageUrl } from "./imageService";
import { envTrim } from "../utils/env";
import { createOpenRouterCompatibleClient, getOpenRouterApiKey, getOpenRouterModel } from "./openRouterCompat";
import type { MOTHistory } from "./regPlateService";
import { parsePartialJson } from "../utils/partialJson";
import { ageRatio, keeperFactor, mileageFactor, normaliseFuel } from "../utils/carDepreciation";

// Build a vehicle-specific MOT history anchor. Only injected for reg-plate lookups,
// so the LLM can talk about THIS car, not just the model. Kept tight — long MOT
// histories blow out token count.
const buildMOTHistoryBlock = (mot: MOTHistory | null | undefined): string => {
  if (!mot || !mot.totalTests) return '';
  const lines: string[] = [];
  const latest = mot.mileageHistory?.[0];
  const currentMileage = latest?.mileage;
  const regYear = mot.firstUsedDate ? new Date(mot.firstUsedDate).getFullYear() : null;
  const engineCapacity = mot.engineCapacity ?? mot.vesDetails?.engineCapacity ?? null;

  const summary: string[] = [`VRM: ${mot.registration}`];
  if (regYear) summary.push(`first registered: ${regYear}`);
  if (currentMileage) summary.push(`latest mileage: ${currentMileage.toLocaleString()}`);
  if (mot.engine) summary.push(`engine: ${mot.engine}`);
  else if (engineCapacity) summary.push(`engine: ${engineCapacity}cc`);
  if (mot.fuelType) summary.push(`fuel: ${mot.fuelType}`);
  if (mot.colour) summary.push(`colour: ${mot.colour}`);
  if (typeof mot.firstTimePassRate === 'number') {
    summary.push(`first-time MOT pass rate: ${Math.round(mot.firstTimePassRate)}% over ${mot.totalTests} test${mot.totalTests !== 1 ? 's' : ''}`);
  }
  if (mot.distinctMotCentres > 1) {
    summary.push(`${mot.distinctMotCentres} different MOT centres (possible multi-keeper or mobile lifestyle)`);
  }
  if (mot.taxStatus) summary.push(`tax: ${mot.taxStatus}`);
  if (mot.motStatus) summary.push(`MOT status: ${mot.motStatus}`);
  lines.push(summary.join(' | '));

  const topIssues = (mot.commonIssues || []).slice(0, 5);
  if (topIssues.length > 0) {
    lines.push(`This specific car's recurring MOT issues: ${topIssues.map(i => `${i.issue} (×${i.count})`).join('; ')}`);
  }

  const recentFailures = (mot.mileageHistory || [])
    .filter(e => /fail/i.test(e.result) && e.failureReasons?.length)
    .slice(0, 2)
    .flatMap(e => e.failureReasons || [])
    .slice(0, 4);
  if (recentFailures.length > 0) {
    lines.push(`Recent fail reasons on this car: ${recentFailures.join('; ')}`);
  }

  const recentAdvisories = (mot.mileageHistory || [])
    .slice(0, 2)
    .flatMap(e => e.advisories || [])
    .slice(0, 4);
  if (recentAdvisories.length > 0) {
    lines.push(`Recent advisories on this car: ${recentAdvisories.join('; ')}`);
  }

  return lines.join('\n');
};

const getMotRegistrationYear = (mot: MOTHistory | null | undefined): number | null => {
  if (!mot?.firstUsedDate) return null;
  const year = new Date(mot.firstUsedDate).getFullYear();
  return Number.isFinite(year) ? year : null;
};

const humanizeVehicleText = (value?: string | null): string => {
  const acronyms = new Set(['GTI', 'GTD', 'GTE', 'GT', 'SE', 'S', 'R', 'TDI', 'TSI', 'MHEV', 'PHEV', 'DSG', 'CVT', 'AWD', 'FWD', 'RWD', 'SUV', 'UX', 'UP']);
  return (value || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => {
      const upper = token.toUpperCase();
      if (upper === 'TGDI') return 'TGDi';
      if (upper === 'SA') return 'Auto';
      if (acronyms.has(upper)) return upper;
      if (/^\d/.test(token)) return token;
      return token.charAt(0).toUpperCase() + token.slice(1).toLowerCase();
    })
    .join(' ');
};

const normalizeVehicleToken = (value: string): string =>
  value.toLowerCase().replace(/[^a-z0-9]/g, '');

const extractRegisteredTrim = (
  mot: MOTHistory | null | undefined,
  query?: string,
): string => {
  const modelTokens = (mot?.model || '').trim().split(/\s+/).filter(Boolean);
  if (modelTokens.length === 0) return 'Exact registered vehicle';

  const baseTokens = new Set(
    `${mot?.make || ''} ${query || ''}`
      .split(/\s+/)
      .map(normalizeVehicleToken)
      .filter(Boolean)
  );
  const trimTokens = modelTokens.filter(token => !baseTokens.has(normalizeVehicleToken(token)));
  const trim = humanizeVehicleText(trimTokens.join(' '));
  return trim || 'Exact registered vehicle';
};

const buildExactVehicleRecommendationFields = (
  mot: MOTHistory | null | undefined,
  query?: string,
): { bestValueYear?: string; idealMileage?: string; idealTrim?: string } => {
  if (!mot?.registration) return {};
  const regYear = getMotRegistrationYear(mot);
  const latestMileage = mot.mileageHistory?.[0]?.mileage;
  return {
    ...(regYear ? { bestValueYear: String(regYear) } : {}),
    ...(typeof latestMileage === 'number' && latestMileage > 0
      ? { idealMileage: `${latestMileage.toLocaleString('en-GB')} miles` }
      : {}),
    idealTrim: extractRegisteredTrim(mot, query),
  };
};

const buildExactVehiclePricingBlock = (
  mot: MOTHistory | null | undefined,
  askingPrice?: number | null,
  query?: string,
): string => {
  if (!mot?.registration) return '';
  const latest = mot.mileageHistory?.[0];
  const regYear = getMotRegistrationYear(mot);
  const currentMileage = latest?.mileage;
  const engineCapacity = mot.engineCapacity ?? mot.vesDetails?.engineCapacity ?? null;
  const exactFields = buildExactVehicleRecommendationFields(mot, query);
  const currentAdvisories = latest?.advisories?.length
    ? latest.advisories.join('; ')
    : 'none recorded on latest MOT';
  const askingLine = typeof askingPrice === 'number'
    ? `Asking price to judge: £${askingPrice.toLocaleString('en-GB')}.`
    : 'No asking price was provided; return a fair value range only.';

  return [
    'REG-SPECIFIC PRICING MODE:',
    'Price this exact registered vehicle, not the generic best-value model/year.',
    `Vehicle: ${mot.make || ''} ${mot.model || ''}, VRM ${mot.registration}, ${regYear ? `${regYear}, ` : ''}${mot.fuelType || 'unknown fuel'}${engineCapacity ? `, ${engineCapacity}cc` : ''}.`,
    currentMileage ? `Mileage: ${currentMileage.toLocaleString('en-GB')} miles.` : 'Mileage: use latest MOT mileage if available.',
    `Latest MOT advisories: ${currentAdvisories}.`,
    askingLine,
    'Return recommendation.targetPrice as the central fair private/dealer market value for THIS car today.',
    exactFields.bestValueYear ? `Set recommendation.bestValueYear exactly to "${exactFields.bestValueYear}".` : '',
    exactFields.idealMileage ? `Set recommendation.idealMileage exactly to "${exactFields.idealMileage}".` : '',
    exactFields.idealTrim ? `Set recommendation.idealTrim to "${exactFields.idealTrim}"; this is the registered vehicle/trim, not a recommended alternative trim.` : '',
    'Also return recommendation.priceComparison with fairPrice, fairLow, fairHigh, verdict, confidence and source. Verdict must be Good if askingPrice is below fairLow, Fair if askingPrice is within fairLow-fairHigh, or High if askingPrice is above fairHigh.',
  ].filter(Boolean).join('\n');
};

const normalizeRegistration = (registration?: string | null): string =>
  (registration || '').replace(/\s/g, '').toUpperCase();

const buildCombinedCacheKey = (
  query: string,
  opts?: {
    budget?: { min: number; max: number };
    motHistory?: MOTHistory | null;
    askingPrice?: number | null;
  },
): string => {
  const normalizedQuery = query.trim().toLowerCase();
  const reg = normalizeRegistration(opts?.motHistory?.registration);
  if (reg) {
    const latestDate = opts?.motHistory?.mileageHistory?.[0]?.date || opts?.motHistory?.firstUsedDate || 'unknown';
    const asking = typeof opts?.askingPrice === 'number' ? Math.round(opts.askingPrice) : 'none';
    return `car:${normalizedQuery}|reg:${reg}|mot:${latestDate}|asking:${asking}`;
  }
  if (opts?.budget) return `${normalizedQuery}|budget:${opts.budget.min}-${opts.budget.max}`;
  return normalizedQuery;
};

const normalizePriceComparison = (
  recommendation: VerdictData['recommendation'],
  motHistory?: MOTHistory | null,
  askingPrice?: number | null,
) => {
  if (!motHistory?.registration || !recommendation) return;

  const raw = recommendation.priceComparison || ({} as NonNullable<typeof recommendation.priceComparison>);
  const fairPriceCandidate =
    typeof raw.fairPrice === 'number' && isFinite(raw.fairPrice) && raw.fairPrice > 0
      ? raw.fairPrice
      : recommendation.targetPrice;
  let fairPrice = Math.round(fairPriceCandidate || 0);
  let fairLow =
    typeof raw.fairLow === 'number' && isFinite(raw.fairLow) && raw.fairLow > 0
      ? Math.round(raw.fairLow)
      : Math.round(fairPrice * 0.93);
  let fairHigh =
    typeof raw.fairHigh === 'number' && isFinite(raw.fairHigh) && raw.fairHigh > 0
      ? Math.round(raw.fairHigh)
      : Math.round(fairPrice * 1.07);

  if (fairLow > fairHigh) [fairLow, fairHigh] = [fairHigh, fairLow];
  if (fairPrice <= 0 && fairLow > 0 && fairHigh > 0) fairPrice = Math.round((fairLow + fairHigh) / 2);
  if (fairPrice < fairLow || fairPrice > fairHigh) fairPrice = Math.round((fairLow + fairHigh) / 2);

  const cleanAsking = typeof askingPrice === 'number' && isFinite(askingPrice) && askingPrice > 0
    ? Math.round(askingPrice)
    : null;
  const verdict = cleanAsking == null
    ? (raw.verdict || 'Fair')
    : cleanAsking < fairLow
      ? 'Good'
      : cleanAsking > fairHigh
        ? 'High'
        : 'Fair';

  recommendation.priceComparison = {
    askingPrice: cleanAsking,
    fairPrice,
    fairLow,
    fairHigh,
    verdict,
    confidence: raw.confidence || 'Medium',
    source: raw.source || 'Grok exact-reg valuation',
  };
  recommendation.targetPrice = fairPrice;
};

const normalizeExactVehicleRecommendation = (
  verdict: VerdictData,
  motHistory?: MOTHistory | null,
  query?: string,
) => {
  if (!motHistory?.registration || !verdict?.recommendation) return;
  const exactFields = buildExactVehicleRecommendationFields(motHistory, query);
  if (exactFields.bestValueYear) {
    verdict.recommendation.bestValueYear = exactFields.bestValueYear;
    verdict.year = Number(exactFields.bestValueYear);
  }
  if (exactFields.idealMileage) verdict.recommendation.idealMileage = exactFields.idealMileage;
  if (exactFields.idealTrim) verdict.recommendation.idealTrim = exactFields.idealTrim;
};

const cloneReport = <T,>(value: T): T => {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
};

const firstYearInText = (value?: string | number | null): number | null => {
  const match = String(value ?? '').match(/\b(19|20)\d{2}\b/);
  return match ? parseInt(match[0], 10) : null;
};

const roundMarketPrice = (value: number): number => {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.max(500, Math.round(value / 50) * 50);
};

const askingPriceSanityAnchor = (
  estimatedFairPrice: number,
  askingPrice: number | null,
): { fairPrice: number; note?: string } => {
  if (!askingPrice || !Number.isFinite(askingPrice) || askingPrice <= 0) {
    return { fairPrice: estimatedFairPrice };
  }

  if (estimatedFairPrice <= askingPrice * 1.35) {
    return { fairPrice: estimatedFairPrice };
  }

  return {
    fairPrice: roundMarketPrice(askingPrice * 0.975),
    note: 'The dealer asking price was used as a market sanity check because the cached model extrapolation was much higher than the live listing signal.',
  };
};

const buildRegAdjustedReportFromCache = (
  modelReport: { verdict: VerdictData; details: DetailsData },
  motHistory: MOTHistory,
  query: string,
  askingPrice?: number | null,
): { verdict: VerdictData; details: DetailsData } | null => {
  if (!motHistory?.registration || !modelReport?.verdict?.recommendation) return null;

  const report = cloneReport(modelReport);
  const { verdict, details } = report;
  const recommendation = verdict.recommendation;
  const regYear = getMotRegistrationYear(motHistory);
  const referenceYear =
    firstYearInText(recommendation.bestValueYear) ||
    firstYearInText(verdict.year) ||
    regYear;
  const currentYear = new Date().getFullYear();
  const basePrice =
    recommendation.priceComparison?.fairPrice ||
    recommendation.targetPrice ||
    details.trims?.find(trim => trim.priceUsed > 0)?.priceUsed ||
    0;

  if (!basePrice || !referenceYear) return null;

  const fuel = normaliseFuel(motHistory.fuelType || verdict.keyStats?.fuelType);
  const actualAge = regYear ? Math.max(0, currentYear - regYear) : Math.max(0, currentYear - referenceYear);
  const referenceAge = Math.max(0, currentYear - referenceYear);
  let adjustedPrice = basePrice * ageRatio(actualAge, referenceAge, fuel, query);

  const mileage = motHistory.mileageHistory?.[0]?.mileage ?? null;
  const mileageAdj = mileageFactor(mileage, regYear, currentYear);
  if (mileageAdj) adjustedPrice *= mileageAdj.factor;

  const keeperAdj = keeperFactor(motHistory.distinctMotCentres, actualAge);
  if (keeperAdj) adjustedPrice *= keeperAdj.factor;

  const cleanAsking = typeof askingPrice === 'number' && Number.isFinite(askingPrice) && askingPrice > 0
    ? Math.round(askingPrice)
    : null;
  const askingSanity = askingPriceSanityAnchor(roundMarketPrice(adjustedPrice), cleanAsking);
  const fairPrice = askingSanity.fairPrice;
  if (!fairPrice) return null;

  const fairLow = roundMarketPrice(fairPrice * 0.93);
  const fairHigh = roundMarketPrice(fairPrice * 1.07);
  const listingVerdict = cleanAsking == null
    ? 'Fair'
    : cleanAsking < fairLow
      ? 'Good'
      : cleanAsking > fairHigh
        ? 'High'
        : 'Fair';

  const exactFields = buildExactVehicleRecommendationFields(motHistory, query);
  recommendation.targetPrice = fairPrice;
  recommendation.priceComparison = {
    askingPrice: cleanAsking,
    fairPrice,
    fairLow,
    fairHigh,
    verdict: listingVerdict,
    confidence: 'Medium',
    source: askingSanity.note
      ? 'Cached model report adjusted from MOT history and asking price'
      : 'Cached model report adjusted from MOT history',
  };
  if (exactFields.bestValueYear) {
    recommendation.bestValueYear = exactFields.bestValueYear;
    verdict.year = Number(exactFields.bestValueYear);
  }
  if (exactFields.idealMileage) recommendation.idealMileage = exactFields.idealMileage;
  if (exactFields.idealTrim) recommendation.idealTrim = exactFields.idealTrim;

  const latestAdvisories = (motHistory.mileageHistory?.[0]?.advisories || []).slice(0, 3);
  const vehicleSpecificChecks = [
    ...latestAdvisories,
    keeperAdj?.note,
  ].filter((item): item is string => !!item);
  if (vehicleSpecificChecks.length > 0) {
    recommendation.commonIssues = Array.from(new Set([
      ...vehicleSpecificChecks,
      ...(recommendation.commonIssues || []),
    ])).slice(0, 6);
  }

  if (details.depreciationAnalysis?.curve?.length) {
    const originalCurve = details.depreciationAnalysis.curve.filter(point => point?.value > 0);
    const firstCurveValue = originalCurve[0]?.value || basePrice;
    details.depreciationAnalysis.curve = originalCurve.map((point) => ({
      ...point,
      value: roundMarketPrice(fairPrice * (point.value / firstCurveValue)),
    }));

    const firstValue = details.depreciationAnalysis.curve[0]?.value || fairPrice;
    const lastValue = details.depreciationAnalysis.curve[details.depreciationAnalysis.curve.length - 1]?.value || firstValue;
    details.depreciationAnalysis.annualProjectedLoss = Math.max(
      0,
      Math.round((firstValue - lastValue) / Math.max(1, details.depreciationAnalysis.curve.length - 1)),
    );

    const referenceTrim = details.trims?.find(trim => normalizeTrimName(trim.name) === normalizeTrimName(recommendation.idealTrim));
    const newPrice = referenceTrim?.priceNew || Math.max(...(details.trims || []).map(trim => trim.priceNew || 0), 0);
    if (newPrice > fairPrice) {
      details.depreciationAnalysis.totalValueLostPercent = Math.round(((newPrice - fairPrice) / newPrice) * 100);
    }

    const parts = [
      regYear ? `registered in ${regYear}` : null,
      mileage ? `${mileage.toLocaleString('en-GB')} miles` : null,
      motHistory.totalTests ? `${motHistory.totalTests} MOT test${motHistory.totalTests === 1 ? '' : 's'}` : null,
    ].filter(Boolean);
    const adjustmentNotes = [mileageAdj?.note, keeperAdj?.note, askingSanity.note].filter(Boolean);
    const noteSuffix = adjustmentNotes.length > 0 ? ` ${adjustmentNotes.join(' ')}` : '';
    details.depreciationAnalysis.sweetSpotReasoning = parts.length
      ? `This cached model report has been adjusted for this exact vehicle: ${parts.join(', ')}.${noteSuffix}`
      : `This cached model report has been adjusted for this exact vehicle.${noteSuffix}`;
  }

  normalizeReportPricing(report, `reg-cache:${query}`);
  return report;
};

// Calibration-only hint so the LLM tone ("cheap/expensive to run") matches today's
// pump prices. The "do not quote per-litre" rule below still applies — the live
// widget is the source of truth for the £/year figure.
const buildFuelPriceBlock = (fp: { petrolPerLitre?: number | null; dieselPerLitre?: number | null } | null | undefined): string => {
  if (!fp) return '';
  const parts: string[] = [];
  if (fp.petrolPerLitre) parts.push(`petrol £${fp.petrolPerLitre.toFixed(3)}/L`);
  if (fp.dieselPerLitre) parts.push(`diesel £${fp.dieselPerLitre.toFixed(3)}/L`);
  if (parts.length === 0) return '';
  return `Current UK pump prices: ${parts.join(', ')}. Use these to calibrate your qualitative running-costs tone ("cheap to run", "a bit thirsty"). DO NOT quote the per-litre figure — the app shows a live-calculated £/year widget beside your prose.`;
};

// Manufacturer background context for newer or less-familiar brands
const MANUFACTURER_CONTEXT: Record<string, string> = {
  'chery': 'Chery is a Chinese state-owned automaker founded in 1997 and one of China\'s largest car exporters. It entered the UK market in 2023 via Omoda and Jaecoo sub-brands. Build quality has improved significantly since 2020, but UK service network and parts supply are still maturing.',
  'omoda': 'Omoda is a sub-brand of Chery, China\'s largest car exporter. It launched in the UK in 2023 with a 5-year warranty. As a very new brand in the UK, resale values and long-term reliability data are limited — buyers should factor in higher uncertainty.',
  'jaecoo': 'Jaecoo is an adventure-focused sub-brand of Chinese state-owned automaker Chery. It arrived in the UK in 2023 and targets the SUV market. Long-term reliability and resale value data for the UK are scarce given how new the brand is here.',
  'genesis': 'Genesis is the luxury arm of Hyundai, launched as a standalone brand in 2017. Despite being relatively new to the UK (arriving in 2021), it benefits from Hyundai\'s proven engineering — many components are shared with Hyundai/Kia. It\'s backed by a 5-year unlimited mileage warranty.',
  'polestar': 'Polestar is a Swedish-Chinese EV brand (jointly owned by Volvo Cars and Geely). Originally Volvo\'s performance sub-brand, it became standalone in 2017. Cars are designed in Sweden and manufactured in China. Polestar 2 shares its platform with Volvo C40, providing well-tested underpinnings, though the brand itself is still building its UK service network.',
  'byd': 'BYD (Build Your Dreams) is the world\'s largest EV manufacturer, founded in Shenzhen, China in 1995. It sold 1.76 million EVs globally in 2023. BYD entered the UK in 2023 with a 6-year/150,000-mile warranty — longer than most European rivals. European market data from Norway/Netherlands (where BYD has been sold since 2020) shows broadly positive reliability.',
  'mg': 'MG is a historic British brand now owned by SAIC Motor of China since 2007. Modern MGs are designed in Britain and manufactured in China. Despite Chinese ownership, MG has strong UK dealer coverage and offers a market-leading 7-year/80,000-mile warranty. Reliability data from DVSA MOT records shows improving trends since 2019.',
  'nio': 'NIO is a premium Chinese EV startup founded in 2014, known for its battery-swap technology. It launched in the UK in 2023. As a very new entrant with limited UK MOT history, resale values and long-term reliability data are uncertain.',
  'xpeng': 'Xpeng (XPEV) is a Chinese EV startup founded in 2014, competing with NIO and Tesla in China. It entered European markets in 2021 but is very new to the UK. Limited UK sales history means resale values and service coverage are still developing.',
  'leapmotor': 'Leapmotor is a Chinese EV startup partly owned by Stellantis (Jeep, Peugeot, Vauxhall). It launched in the UK in 2024 and is sold through Stellantis dealer networks, which gives it better service coverage than most Chinese newcomers. Still very early-stage in the UK market.',
  'zeekr': 'Zeekr is a premium EV brand from Chinese giant Geely (which also owns Volvo and Lotus). It launched in the UK in 2024 with high-spec EVs. Limited UK history means resale values and servicing network are still establishing.',
  'lynk': 'Lynk & Co is a Chinese-Swedish car brand owned by Geely (which also owns Volvo). Designed in Sweden and built in China, models share platforms with Volvo cars. Subscription-based ownership model is unusual in the UK market. Very limited UK history.',
  'dacia': 'Dacia is a Romanian brand owned by Renault since 1999. It\'s positioned as Europe\'s budget car brand, offering exceptional value — Dacia parts and servicing use the Renault dealer network, which is well-established in the UK.',
  'cupra': 'CUPRA is the performance sub-brand of SEAT (part of the Volkswagen Group), launched as standalone in 2018. It shares its mechanical platform with VW Golf and Audi A3, so parts and reliability characteristics are well-understood. Strong growing dealer network in the UK.',
  'ora': 'ORA is a sub-brand of Great Wall Motors (China\'s largest truck/SUV maker). It launched the Funky Cat in the UK in 2023. UK service network and resale value data are still very limited.',
  'mhero': 'MHERO is a luxury off-road EV brand from Dongfeng (a Chinese state-owned automaker). Extremely new to the UK with virtually no resale history or independent reliability data yet.',
  'smart': 'Smart is now a joint venture between Mercedes-Benz and Geely (China). The modern Smart range (2023+) is designed in Germany and manufactured in China, pivoting fully to electric vehicles. Earlier pre-2023 Smarts were German-built Mercedes products with a very different character.',
};

/**
 * Return a 1–2 sentence manufacturer background note for brands that buyers
 * may be unfamiliar with, or null for mainstream brands where it's not needed.
 */
const buildManufacturerContextBlock = (carName: string): string | null => {
  // Car names always start with the make (e.g. "MG ZS", "MG5"), so startsWith is safe
  // and avoids false positives like 'mg' matching "Mercedes AMG C63".
  const lower = carName.toLowerCase();
  for (const [brand, context] of Object.entries(MANUFACTURER_CONTEXT)) {
    if (lower.startsWith(brand)) return context;
  }
  return null;
};

// Initialize OpenRouter client through a Gemini-compatible adapter.
const getApiKey = (): string | undefined => {
  return getOpenRouterApiKey();
};

const getAI = () => {
  const apiKey = getApiKey();
  if (!apiKey) {
    return null;
  }
  return createOpenRouterCompatibleClient(apiKey);
};

// Lazy initialization - will be created when needed
let ai: ReturnType<typeof getAI> | null = null;

const ensureAI = () => {
  if (!ai) {
    ai = getAI();
    if (!ai) {
      const apiKey = getApiKey();
      if (!apiKey) {
        console.error("OPENROUTER_API_KEY is not set. Please set OPENROUTER_API_KEY in your .env file");
      }
    }
  }
  return ai;
};
// Default: best-value Gemini model via OpenRouter. Override with OPENROUTER_MODEL.
const model = getOpenRouterModel();

// Timeout for each LLM API call (45s, generous for a large prompt)
const LLM_TIMEOUT_MS = 45000;


/**
 * Wraps an LLM generateContent call with a timeout and 1 automatic retry
 * on 429 (rate limit) or 503 (service unavailable) responses.
 */
const callWithRetry = async (fn: () => Promise<any>, maxRetries = 1): Promise<any> => {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), LLM_TIMEOUT_MS);
    try {
      const result = await fn();
      clearTimeout(timeoutId);
      return result;
    } catch (err: any) {
      clearTimeout(timeoutId);
      const isRetryable = err?.status === 429 || err?.status === 503 || err?.name === 'AbortError';
      if (attempt < maxRetries && isRetryable) {
        const delay = err?.status === 429 ? 5000 : 2000;
        console.warn(`[LLM] Retrying after ${delay}ms (attempt ${attempt + 1}, reason: ${err?.status || err?.name})`);
        await new Promise(r => setTimeout(r, delay));
        continue;
      }
      throw err;
    }
  }
};

/**
 * Streaming twin of callWithRetry. Retries only the *opening* of the stream
 * (pulling the first chunk triggers the underlying HTTP request) on 429/503.
 * Once any chunk has been yielded to the caller, mid-stream errors bubble up
 * as-is — replaying a partial stream would re-emit progress the caller has
 * already acted on via onProgress.
 */
async function* callStreamWithRetry<T>(
  factory: () => AsyncGenerator<T>,
  maxRetries = 1,
): AsyncGenerator<T> {
  let gen: AsyncGenerator<T> | null = null;
  let first: IteratorResult<T> | null = null;

  for (let attempt = 0; ; attempt++) {
    gen = factory();
    try {
      first = await gen.next();
      break;
    } catch (err: any) {
      const isRetryable = err?.status === 429 || err?.status === 503;
      if (attempt < maxRetries && isRetryable) {
        const delay = err?.status === 429 ? 5000 : 2000;
        console.warn(`[LLM] Retrying stream open after ${delay}ms (attempt ${attempt + 1}, reason: ${err?.status})`);
        await new Promise(r => setTimeout(r, delay));
        continue;
      }
      throw err;
    }
  }

  if (first!.done) return;
  yield first!.value;
  while (true) {
    const next = await gen!.next();
    if (next.done) return;
    yield next.value;
  }
}

// OPTIMIZATION: Request deduplication - prevent duplicate in-flight requests
const inFlightRequests = new Map<string, Promise<{ verdict: VerdictData; details: DetailsData }>>();

// Test function to verify API is working (can be called from browser console)
export const testGeminiAPI = async (): Promise<string> => {
  const client = ensureAI();
  if (!client) {
    throw new Error("AI client not initialized - check OPENROUTER_API_KEY");
  }
  try {
    console.log("[Test] Testing OpenRouter API...");
    const response = await client.models.generateContent({
      model: model,
      contents: "Say 'API is working' in JSON format: {status: 'working'}",
      config: {
        responseMimeType: "application/json"
      }
    });
    console.log("[Test] ✅ API is working! Response:", response.text);
    return response.text || "No text in response";
  } catch (error: any) {
    console.error("[Test] ❌ API test failed:", error);
    throw error;
  }
};

// Supabase anon key — required for edge function requests (public client-side credential)
const SUPABASE_ANON_KEY = envTrim(import.meta.env?.VITE_SUPABASE_ANON_KEY as string) || '';
const SUPABASE_AUTH_HEADERS = { 'Authorization': `Bearer ${SUPABASE_ANON_KEY}`, 'apikey': SUPABASE_ANON_KEY };

// Simple in-memory cache
const verdictCache = new Map<string, VerdictData>();
const detailsCache = new Map<string, DetailsData>();
const combinedCache = new Map<string, { verdict: VerdictData; details: DetailsData }>();

// Performance monitoring
const performanceStats = {
  totalRequests: 0,
  cacheHits: {
    frontend: 0,
    backend: 0,
    total: 0
  },
  cacheMisses: 0,
  llmApiCalls: 0,
  averageLoadTime: 0,
  loadTimes: [] as number[]
};

// Get performance stats (for monitoring)
export const getPerformanceStats = () => {
  return {
    ...performanceStats,
    cacheHitRate: performanceStats.totalRequests > 0 
      ? ((performanceStats.cacheHits.total / performanceStats.totalRequests) * 100).toFixed(1) + '%'
      : '0%',
    averageLoadTimeMs: performanceStats.loadTimes.length > 0
      ? Math.round(performanceStats.loadTimes.reduce((a, b) => a + b, 0) / performanceStats.loadTimes.length)
      : 0
  };
};

// Log performance stats periodically
if (typeof window !== 'undefined') {
  // Log stats to console every minute
  setInterval(() => {
    const stats = getPerformanceStats();
    if (stats.totalRequests > 0) {
      console.log('[Performance Stats]', {
        totalRequests: stats.totalRequests,
        cacheHitRate: stats.cacheHitRate,
        frontendCacheHits: stats.cacheHits.frontend,
        backendCacheHits: stats.cacheHits.backend,
        llmApiCalls: stats.llmApiCalls,
        averageLoadTimeMs: stats.averageLoadTimeMs
      });
    }
  }, 60000); // Log every minute
  
  // Make stats available globally for debugging
  (window as any).__autoscoutPerformanceStats = getPerformanceStats;
}

// localStorage cache keys
const CACHE_PREFIX = 'autoscout_cache_';
const COMBINED_CACHE_KEY = `${CACHE_PREFIX}combined`;
const CACHE_TIMESTAMP_KEY = `${CACHE_PREFIX}timestamp`;
const CACHE_EXPIRY_DAYS = 7; // Cache expires after 7 days
const RECOMMENDED_TRIM_PRICE_TOLERANCE = 0.10;
const recommendedTrimPriceWarnings = new Set<string>();

const isPositiveFinitePrice = (price: unknown): price is number =>
  typeof price === 'number' && Number.isFinite(price) && price > 0;

const normalizeTrimName = (name: unknown): string =>
  String(name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

const normalizeReportPricing = <T extends { verdict?: any; details?: any }>(
  report: T,
  context: string,
): T => {
  const targetPrice = report?.verdict?.recommendation?.targetPrice;
  const idealTrim = normalizeTrimName(report?.verdict?.recommendation?.idealTrim);
  const trims = report?.details?.trims;

  if (!isPositiveFinitePrice(targetPrice) || !idealTrim || !Array.isArray(trims)) {
    return report;
  }

  const canonicalPrice = Math.round(targetPrice);

  report.details.trims = trims.map((trim: any) => {
    if (normalizeTrimName(trim?.name) !== idealTrim) return trim;

    const trimPrice = trim?.priceUsed;
    const alreadyCanonical = isPositiveFinitePrice(trimPrice) && Math.round(trimPrice) === canonicalPrice;
    if (alreadyCanonical) return trim;

    const shouldWarn = !isPositiveFinitePrice(trimPrice) ||
      Math.abs(trimPrice - canonicalPrice) / canonicalPrice > RECOMMENDED_TRIM_PRICE_TOLERANCE;

    const warningKey = `${context}:${report.verdict?.makeModel ?? 'unknown'}:${idealTrim}:${trimPrice}:${canonicalPrice}`;
    if (shouldWarn && !recommendedTrimPriceWarnings.has(warningKey)) {
      recommendedTrimPriceWarnings.add(warningKey);
      console.warn(
        `[Pricing] Recommended trim price mismatch in ${context}: ` +
        `${report.verdict?.makeModel ?? 'unknown car'} ${report.verdict?.recommendation?.idealTrim ?? 'trim'} ` +
        `priceUsed=${trimPrice ?? 'missing'}, targetPrice=${canonicalPrice}. Using targetPrice for the selected trim.`
      );
    }

    return { ...trim, priceUsed: canonicalPrice };
  });

  return report;
};

// Load cache from localStorage on initialization
const loadCacheFromStorage = () => {
  if (typeof window === 'undefined') return; // SSR check
  
  try {
    const cachedData = localStorage.getItem(COMBINED_CACHE_KEY);
    const timestamp = localStorage.getItem(CACHE_TIMESTAMP_KEY);
    
    if (cachedData && timestamp) {
      const cacheAge = Date.now() - parseInt(timestamp, 10);
      const maxAge = CACHE_EXPIRY_DAYS * 24 * 60 * 60 * 1000;
      
      if (cacheAge < maxAge) {
        const parsed = JSON.parse(cachedData);
        Object.entries(parsed).forEach(([key, value]: [string, any]) => {
          const normalized = normalizeReportPricing(value, `localStorage:${key}`);
          combinedCache.set(key, normalized);
          if (normalized.verdict) verdictCache.set(key, normalized.verdict);
          if (normalized.details) detailsCache.set(key, normalized.details);
        });
        console.log(`[Cache] Loaded ${Object.keys(parsed).length} entries from localStorage`);
      } else {
        // Cache expired, clear it
        localStorage.removeItem(COMBINED_CACHE_KEY);
        localStorage.removeItem(CACHE_TIMESTAMP_KEY);
        console.log('[Cache] Cache expired, cleared localStorage');
      }
    }
  } catch (error) {
    console.warn('[Cache] Failed to load cache from localStorage:', error);
  }
};

// Save cache to localStorage
const saveCacheToStorage = () => {
  if (typeof window === 'undefined') return; // SSR check
  
  try {
    const cacheObject: Record<string, { verdict: VerdictData; details: DetailsData }> = {};
    combinedCache.forEach((value, key) => {
      cacheObject[key] = value;
    });
    
    localStorage.setItem(COMBINED_CACHE_KEY, JSON.stringify(cacheObject));
    localStorage.setItem(CACHE_TIMESTAMP_KEY, Date.now().toString());
    console.log(`[Cache] Saved ${combinedCache.size} entries to localStorage`);
  } catch (error) {
    console.warn('[Cache] Failed to save cache to localStorage:', error);
    // localStorage might be full, try to clear old entries
    if (error instanceof DOMException && error.code === 22) {
      console.warn('[Cache] localStorage is full, clearing old cache');
      localStorage.removeItem(COMBINED_CACHE_KEY);
      localStorage.removeItem(CACHE_TIMESTAMP_KEY);
    }
  }
};

// Clear cache for a specific car (used by regenerate)
export const clearCarCache = (query: string) => {
  const normalizedQuery = query.toLowerCase().trim();
  verdictCache.delete(normalizedQuery);
  detailsCache.delete(normalizedQuery);
  combinedCache.delete(normalizedQuery);
  
  // Update localStorage
  if (typeof window !== 'undefined') {
    try {
      const cachedData = localStorage.getItem(COMBINED_CACHE_KEY);
      if (cachedData) {
        const parsed = JSON.parse(cachedData);
        delete parsed[normalizedQuery];
        localStorage.setItem(COMBINED_CACHE_KEY, JSON.stringify(parsed));
      }
    } catch (error) {
      console.warn('[Cache] Failed to clear cache from localStorage:', error);
    }
  }
  
  console.log(`[Cache] Cleared cache for: ${query}`);
};

// Initialize: load cache from localStorage
loadCacheFromStorage();

/**
 * Check for pre-generated static cache files
 * These are generated during build time for popular cars
 */
const isUsableStaticCacheReport = (cacheData: any): boolean => {
  const verdict = cacheData?.data?.verdict;
  const details = cacheData?.data?.details;
  return !!verdict && Object.keys(verdict).length > 0 && !!details && Object.keys(details).length > 0;
};

const logStaleStaticCache = (query: string, slug: string, expiresAt?: string) => {
  if (!expiresAt) return;
  const expiryDate = new Date(expiresAt);
  if (!Number.isNaN(expiryDate.getTime()) && expiryDate < new Date()) {
    console.warn(`[Static Cache] Serving stale-but-valid report for: ${query} (${slug}, expired ${expiresAt})`);
  }
};

const stripYearFromSlug = (slug: string): string =>
  slug
    .replace(/-\d{4}-\d{4}$/, '')
    .replace(/-\d{4}$/, '');

const stripPowertrainFromSlug = (slug: string): string =>
  slug
    .replace(/-plug-in-hybrid$/, '')
    .replace(/-self-charging-hybrid$/, '')
    .replace(/-mild-hybrid$/, '')
    .replace(/-hybrid$/, '')
    .replace(/-phev$/, '')
    .replace(/-mhev$/, '')
    .replace(/-300h$/, '')
    .replace(/-400h$/, '')
    .replace(/-450h$/, '')
    .replace(/-e$/, '');

const REMOVABLE_REPORT_SLUG_SUFFIXES = new Set([
  'amg',
  'auto',
  'automatic',
  'black',
  'blk',
  'cvt',
  'coupe',
  'dci',
  'ed',
  'edition',
  'ecoblue',
  'ecoboost',
  'estate',
  'hev',
  'gt',
  'hybrid',
  'icon',
  'iconic',
  'iv',
  'line',
  'm',
  'mhev',
  'phev',
  'pdk',
  'plus',
  'pro',
  'quattro',
  's',
  'saloon',
  'se',
  'sel',
  'sport',
  'sportback',
  'technik',
  'tdi',
  'titanium',
  'turbo',
  'tfsi',
  'touring',
  'vignale',
  'vorsprung',
  'x',
  'xdrive',
]);

const MODEL_FAMILY_SLUG_PREFIXES = [
  'audi-a3',
  'audi-q5',
  'audi-rs3',
  'audi-s3',
  'bmw-1-series',
  'bmw-3-series',
  'bmw-4-series',
  'ford-fiesta',
  'honda-jazz',
  'mercedes-gle',
  'mercedes-gls',
  'porsche-911',
  'porsche-cayenne',
  'skoda-enyaq',
  'smart-fortwo',
  'toyota-corolla',
  'toyota-yaris-cross',
  'volkswagen-up',
];

const stripVariantSuffixesFromSlug = (slug: string): string[] => {
  const candidates: string[] = [];
  const parts = slug.split('-').filter(Boolean);
  while (parts.length > 2 && REMOVABLE_REPORT_SLUG_SUFFIXES.has(parts[parts.length - 1])) {
    parts.pop();
    candidates.push(parts.join('-'));
  }
  return candidates;
};

const getSemanticReportSlugAliases = (slug: string): string[] => {
  const aliases = new Set<string>();
  const add = (value: string) => {
    const clean = value.replace(/-+/g, '-').replace(/^-+|-+$/g, '');
    if (clean && clean !== slug) aliases.add(clean);
  };

  if (slug.startsWith('mercedes-benz-')) add(slug.replace(/^mercedes-benz-/, 'mercedes-'));
  if (slug.startsWith('vw-')) add(slug.replace(/^vw-/, 'volkswagen-'));
  if (slug.startsWith('landrover-')) add(slug.replace(/^landrover-/, 'land-rover-'));
  if (slug.startsWith('rangerover-')) add(slug.replace(/^rangerover-/, 'range-rover-'));

  if (slug.startsWith('skoda-enyaq-iv')) add(slug.replace(/^skoda-enyaq-iv/, 'skoda-enyaq'));
  if (slug.startsWith('honda-jazz-hybrid')) add(slug.replace(/^honda-jazz-hybrid/, 'honda-jazz'));
  if (slug.startsWith('smart-mcc-fortwo')) add(slug.replace(/^smart-mcc-fortwo/, 'smart-fortwo'));

  for (const familySlug of MODEL_FAMILY_SLUG_PREFIXES) {
    if (slug.startsWith(`${familySlug}-`)) add(familySlug);
  }

  const bmwSeries = slug.match(/^bmw-([1-8])\d{2}[a-z0-9]*(?:-|$)/);
  if (bmwSeries) add(`bmw-${bmwSeries[1]}-series`);

  const bmwMPerformance = slug.match(/^bmw-m([1-8])\d{2}[a-z0-9]*(?:-|$)/);
  if (bmwMPerformance) add(`bmw-${bmwMPerformance[1]}-series`);

  const bmwXModel = slug.match(/^bmw-(x[1-7])(?:-|$)/);
  if (bmwXModel) add(`bmw-${bmwXModel[1]}`);

  const audiBaseModel = slug.match(/^audi-([aq][1-8])(?:-|$)/);
  if (audiBaseModel) add(`audi-${audiBaseModel[1]}`);

  const audiSportModel = slug.match(/^audi-((?:rs|s)[1-8])(?:-|$)/);
  if (audiSportModel) add(`audi-${audiSportModel[1]}`);

  const audiSq = slug.match(/^audi-sq([23578])(?:-|$)/);
  if (audiSq) add(`audi-q${audiSq[1]}`);

  return Array.from(aliases);
};

const buildReportSlugCandidates = (query: string): string[] => {
  const candidates = new Set<string>();
  const add = (slug: string) => {
    const clean = slug.replace(/-+/g, '-').replace(/^-+|-+$/g, '');
    if (clean) candidates.add(clean);
  };
  const expand = (slug: string) => {
    const derived = new Set<string>([slug]);
    const yearStripped = stripYearFromSlug(slug);
    const powertrainStripped = stripPowertrainFromSlug(slug);
    derived.add(yearStripped);
    derived.add(powertrainStripped);
    derived.add(stripPowertrainFromSlug(yearStripped));
    derived.add(stripYearFromSlug(powertrainStripped));
    for (const variantStripped of stripVariantSuffixesFromSlug(slug)) {
      derived.add(variantStripped);
      derived.add(stripYearFromSlug(variantStripped));
      derived.add(stripPowertrainFromSlug(variantStripped));
    }
    const primaryCandidates = Array.from(derived);
    primaryCandidates.forEach(add);
    primaryCandidates.flatMap(getSemanticReportSlugAliases).forEach(add);
  };

  expand(slugify(query));
  return Array.from(candidates);
};

const liveLlmFallbackEnabled = (): boolean => {
  // Server-side scripts (including pregeneration) may call the LLM intentionally.
  if (typeof window === 'undefined') return true;

  if ((import.meta as any).env?.VITE_E2E === '1') {
    return new URLSearchParams(window.location.search).get('e2eLlm') === '1';
  }

  const configured = envTrim((import.meta as any).env?.VITE_ENABLE_LIVE_LLM_FALLBACK);
  if (configured) return /^(1|true|yes|on)$/i.test(configured);

  // Keep local development ergonomic while preventing production/preview browser
  // sessions from spending tokens when cache coverage regresses.
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1';
};

/**
 * Ask the backend to generate a fresh report for `query`. Used when every
 * cache layer has missed and live LLM from the browser is disabled.
 *
 * Returns the report on success, null when generation isn't possible (rate
 * limit, budget cap, network error). Caller falls through to whatever error
 * surface they had before — this is a "best-effort upgrade" path.
 *
 * Behavior:
 *   - 200 + success: return data
 *   - 202 (another request mid-generation): poll the GET endpoint up to 30s
 *   - 429 (budget cap reached): return null (caller handles)
 *   - other errors: log and return null
 */
const tryOnDemandGeneration = async (
  query: string,
  opts?: { onProgress?: (update: { verdict?: any; details?: any }) => void },
): Promise<{ verdict: VerdictData; details: DetailsData } | null> => {
  const backendUrl =
    envTrim((import.meta as any).env?.VITE_GENERATION_BACKEND_URL) ||
    envTrim(typeof process !== 'undefined' ? process.env.VITE_GENERATION_BACKEND_URL : '') ||
    envTrim((import.meta as any).env?.VITE_BACKEND_URL) ||
    envTrim(typeof process !== 'undefined' ? process.env.VITE_BACKEND_URL : '') ||
    'http://localhost:3001/api';

  const url = `${backendUrl}/car-report/${encodeURIComponent(query)}/generate`;
  console.log(`[Performance] 🛠 Requesting on-demand generation for: ${query}`);

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...SUPABASE_AUTH_HEADERS },
      body: JSON.stringify({}),
      // Generation can take 15-30s — give it room.
      signal: AbortSignal.timeout(45000),
    });
  } catch (e: any) {
    console.warn(`[On-demand] Network error: ${e?.message || e}`);
    return null;
  }

  if (response.status === 429) {
    console.warn(`[On-demand] Daily generation budget reached for: ${query}`);
    return null;
  }

  if (response.status === 202) {
    // Another visitor's generation is in flight — poll the GET endpoint until
    // their result lands or we time out.
    console.log(`[On-demand] Generation in progress elsewhere — polling for: ${query}`);
    const pollUrl = `${backendUrl}/car-report/${encodeURIComponent(query)}`;
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 2000));
      try {
        const r = await fetch(pollUrl, {
          headers: { Accept: 'application/json', ...SUPABASE_AUTH_HEADERS },
          signal: AbortSignal.timeout(5000),
        });
        if (r.ok) {
          const result = await r.json();
          if (result.success && result.data) {
            return result.data as { verdict: VerdictData; details: DetailsData };
          }
        }
      } catch {}
    }
    console.warn(`[On-demand] Polling timed out for: ${query}`);
    return null;
  }

  if (!response.ok) {
    console.warn(`[On-demand] Backend returned ${response.status} for: ${query}`);
    return null;
  }

  // 200 — read the NDJSON stream line by line.
  if (!response.body) {
    console.warn(`[On-demand] Response body is null for: ${query}`);
    return null;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let final: { verdict: VerdictData; details: DetailsData } | null = null;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line) continue;
        let parsed: any;
        try { parsed = JSON.parse(line); } catch { continue; }
        if (parsed.type === 'progress' && opts?.onProgress) {
          try { opts.onProgress(parsed.data); } catch { /* don't kill stream */ }
        } else if (parsed.type === 'final') {
          final = parsed.data;
        } else if (parsed.type === 'error') {
          console.warn(`[On-demand] backend error: ${parsed.data?.message}`);
          return null;
        }
      }
    }
  } catch (e: any) {
    console.warn(`[On-demand] Stream read error: ${e?.message || e}`);
    return null;
  }

  // Flush the decoder and parse any trailing partial line.
  buffer += decoder.decode();
  if (buffer.trim()) {
    try {
      const parsed = JSON.parse(buffer);
      if (parsed.type === 'final') final = parsed.data;
    } catch { /* skip */ }
  }

  return final;
};

const checkStaticCache = async (query: string): Promise<{ verdict: VerdictData; details: DetailsData } | null> => {
  if (typeof window === 'undefined') return null; // Only works in browser

  try {
    const slug = slugify(query);

    // Try generation-resolved cache key first (e.g. /cache/reports/honda-civic-fk8.json)
    const genKey = resolveGenerationCacheKey(slug);
    if (genKey) {
      try {
        const genUrl = `/cache/reports/${genKey}.json`;
        const genResp = await fetch(genUrl, { signal: AbortSignal.timeout(3000) });
        if (genResp.ok) {
          const data = await genResp.json();
          if (isUsableStaticCacheReport(data)) {
            logStaleStaticCache(query, genKey, data.expiresAt);
            console.log(`[Performance] ✅ Static Cache HIT (generation): ${query} → ${genKey}`);
            return normalizeReportPricing(
              { verdict: data.data.verdict, details: data.data.details },
              `static:${genKey}`,
            );
          }
        }
      } catch {
        // Generation cache miss — fall through to model-level check
      }
    }

    // Build slugs to try: exact slug first, then year/powertrain-stripped fallback.
    // e.g. "kia-sportage-hybrid" → "kia-sportage"; "lexus-is-300h" → "lexus-is".
    const slugsToTry = buildReportSlugCandidates(query);

    for (const trySlug of slugsToTry) {
      const cacheUrl = `/cache/reports/${trySlug}.json`;

      const response = await fetch(cacheUrl, {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
        cache: 'force-cache' // Use browser cache for faster subsequent loads
      });

      if (response.ok) {
        const cacheData = await response.json();

        if (isUsableStaticCacheReport(cacheData)) {
          logStaleStaticCache(query, trySlug, cacheData.expiresAt);
          console.log(`[Static Cache] ✅ Found pre-generated report for: ${query}${trySlug !== slug ? ` (via ${trySlug})` : ''}`);
          return normalizeReportPricing(
            { verdict: cacheData.data.verdict, details: cacheData.data.details },
            `static:${trySlug}`,
          );
        }
      }
    }
  } catch (error) {
    // Silently fail - static cache is optional
    // Don't log to avoid console noise for non-cached cars
  }

  return null;
};

// Image cache to preserve successful image URLs
const imageCache = new Map<string, string>();

/**
 * Generate multiple name variations for cache lookup
 * Handles variations like "BMW 3 Series" vs "BMW 3-Series" vs "bmw 3series"
 */
const generateNameVariations = (carName: string): string[] => {
  if (!carName || typeof carName !== 'string') {
    return [];
  }

  const variations = new Set<string>();

  const addBasicVariations = (value: string) => {
    const normalized = value.toLowerCase().trim();
    if (!normalized) return;
    variations.add(normalized);

    const singleSpace = normalized.replace(/\s+/g, ' ');
    variations.add(singleSpace);

    const noHyphens = normalized.replace(/-/g, ' ');
    variations.add(noHyphens);
    variations.add(noHyphens.replace(/\s+/g, ' '));

    const withHyphens = normalized.replace(/\s+/g, '-');
    variations.add(withHyphens);

    variations.add(normalized.replace(/\s+/g, ''));
    variations.add(normalized.replace(/-/g, '').replace(/\s+/g, ''));

    const abbrevMap: Record<string, string> = {
      'vw': 'volkswagen',
      'mercedes benz': 'mercedes',
      'mercedes-benz': 'mercedes',
      'landrover': 'land rover',
      'rangerover': 'range rover',
    };

    let withAbbrev = normalized;
    for (const [abbrev, full] of Object.entries(abbrevMap)) {
      if (withAbbrev.includes(abbrev)) {
        withAbbrev = withAbbrev.replace(abbrev, full);
        variations.add(withAbbrev);
      }
    }
  };

  addBasicVariations(carName);
  for (const slug of buildReportSlugCandidates(carName)) {
    addBasicVariations(slug);
    addBasicVariations(slug.replace(/-/g, ' '));
  }
  
  return Array.from(variations).filter(v => v.length > 0);
};

/**
 * Try to find cached data using multiple name variations
 */
const findCachedData = (query: string): { verdict: VerdictData; details: DetailsData } | null => {
  const variations = generateNameVariations(query);
  
  for (const variation of variations) {
    if (combinedCache.has(variation)) {
      console.log(`[Cache] Found cached data using variation: "${variation}" (original: "${query}")`);
      return normalizeReportPricing(combinedCache.get(variation)!, `memory:${variation}`);
    }
  }
  
  return null;
};

const checkBackendModelCache = async (
  query: string,
): Promise<{ report: { verdict: VerdictData; details: DetailsData }; variation: string; cacheHit: string | null } | null> => {
  const backendUrl =
    envTrim(import.meta.env?.VITE_BACKEND_URL) ||
    envTrim(typeof process !== 'undefined' ? process.env.VITE_BACKEND_URL : '') ||
    'http://localhost:3001/api';
  const variations = generateNameVariations(query);

  const results = await Promise.all(variations.map(async (variation) => {
    try {
      const response = await fetch(`${backendUrl}/car-report/${encodeURIComponent(variation)}`, {
        method: 'GET',
        headers: { 'Accept': 'application/json', ...SUPABASE_AUTH_HEADERS },
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return null;
      const result = await response.json();
      if (!result.success || !result.data) return null;
      return {
        report: normalizeReportPricing(
          result.data as { verdict: VerdictData; details: DetailsData },
          `backend:${variation}`,
        ),
        variation,
        cacheHit: response.headers.get('X-Cache-Hit'),
      };
    } catch {
      return null;
    }
  }));

  return results.find((result): result is NonNullable<typeof result> => !!result) ?? null;
};

const checkRegSpecificModelCacheFallback = async (
  query: string,
  motHistory: MOTHistory | null | undefined,
  askingPrice?: number | null,
): Promise<{
  report: { verdict: VerdictData; details: DetailsData };
  source: 'memory' | 'static' | 'backend';
  matched: string;
} | null> => {
  if (!motHistory?.registration) return null;

  const cachedModel = findCachedData(query);
  if (cachedModel) {
    const report = buildRegAdjustedReportFromCache(cachedModel, motHistory, query, askingPrice);
    if (report) return { report, source: 'memory', matched: query };
  }

  const staticModel = await checkStaticCache(query);
  if (staticModel) {
    const report = buildRegAdjustedReportFromCache(staticModel, motHistory, query, askingPrice);
    if (report) return { report, source: 'static', matched: query };
  }

  const backendModel = await checkBackendModelCache(query);
  if (backendModel) {
    const report = buildRegAdjustedReportFromCache(backendModel.report, motHistory, query, askingPrice);
    if (report) return { report, source: 'backend', matched: backendModel.variation };
  }

  return null;
};

// Track failed API attempts per query to avoid retry storms
const pexelsFailedAttempts = new Map<string, number>();
const MAX_PEXELS_RETRIES = 2;

// Helper to detect if a URL is generic/placeholder/fabricated
const isGenericOrInvalidUrl = (url: string): boolean => {
  if (!url || url.length < 10) return true;
  
  // Must start with http:// or https://
  if (!url.startsWith('http://') && !url.startsWith('https://')) return true;
  
  try {
    const urlObj = new URL(url);
    const hostname = urlObj.hostname.toLowerCase();
    const pathname = urlObj.pathname.toLowerCase();
    
    // Check for known placeholder patterns
    const placeholderPatterns = [
      'example.com',
      'placeholder',
      'test.com',
      'localhost',
      'dummy',
      'fake'
    ];
    
    if (placeholderPatterns.some(pattern => hostname.includes(pattern))) {
      return true;
    }
    
    // Check if URL looks like a generic search page without specific parameters
    // Generic search URLs often have minimal path or just query params
    const isGenericSearch = pathname === '/' || pathname === '/search' || pathname === '/cars';
    const hasSpecificParams = urlObj.searchParams.toString().length > 10; // Has meaningful query params
    
    // If it's a generic search page without specific params, it's likely generic
    if (isGenericSearch && !hasSpecificParams) {
      return true;
    }
    
    // Check for known car listing site patterns - if URL doesn't match expected patterns, might be fabricated
    const validCarSites = [
      'autotrader.co.uk',
      'cinch.co.uk',
      'cazoo.co.uk',
      'motorway.co.uk',
      'cargurus.co.uk',
      'pistonheads.com',
      'ebay.co.uk',
      'gumtree.com'
    ];
    
    // Check for manufacturer sites (these are new car pages, not used car listings)
    const manufacturerSites = [
      'kia.com',
      'hyundai.com',
      'toyota.com',
      'ford.com',
      'bmw.com',
      'mercedes-benz.com',
      'audi.com',
      'volkswagen.com',
      'nissan.com',
      'honda.com',
      'mazda.com',
      'skoda.com',
      'seat.com',
      'vauxhall.com',
      'peugeot.com',
      'citroen.com',
      'renault.com',
      'fiat.com',
      'suzuki.com',
      'mini.com',
      'lexus.com',
      'jaguar.com',
      'landrover.com',
      'tesla.com',
      'porsche.com',
      'volvo.com',
      'subaru.com'
    ];
    
    const isManufacturerSite = manufacturerSites.some(site => hostname.includes(site));
    if (isManufacturerSite) {
      return true; // Manufacturer sites are new car pages, not used car listings
    }
    
    const isKnownCarSite = validCarSites.some(site => hostname.includes(site));
    
    // If it's not a known car site and looks generic, treat as invalid
    if (!isKnownCarSite && isGenericSearch) {
      return true;
    }
    
    return false;
  } catch (e) {
    // Invalid URL format
    return true;
  }
};

// Helper to extract year from title (e.g., "2022 Hyundai Ioniq 5" -> "2022")
const extractYearFromTitle = (title?: string): string | null => {
  if (!title) return null;
  const yearMatch = title.match(/\b(20\d{2})\b/);
  return yearMatch ? yearMatch[1] : null;
};

// Helper to extract make and model from title (e.g., "2022 Hyundai Ioniq 5 Premium" -> {make: "Hyundai", model: "Ioniq 5"})
const extractMakeModelFromTitle = (title?: string): { make: string; model: string } => {
  if (!title) return { make: '', model: '' };
  
  // Remove year and common suffixes (Premium, SE, GT, etc.)
  const cleaned = title.replace(/\b(20\d{2})\b/g, '').trim();
  const parts = cleaned.split(/\s+/).filter(part => {
    // Filter out common trim/suffix words
    const lower = part.toLowerCase();
    return !['premium', 'se', 'gt', 'gti', 'r', 's', 't', 'connect', 'ultimate', 'luxury', 'sport', 'line', 'edition', 'trim'].includes(lower);
  });
  
  if (parts.length === 0) return { make: '', model: '' };
  
  const make = parts[0];
  // Model is typically the next 1-3 words (e.g., "Ioniq 5", "Model 3", "3 Series")
  const model = parts.slice(1, Math.min(4, parts.length)).join(' ');
  
  return { make: make.toLowerCase(), model: model.toLowerCase() };
};

// Helper to generate functional search URLs for different sources
const getCinchUrl = (makeModel: string) => {
  const parts = makeModel.toLowerCase().split(' ');
  const make = parts[0];
  return `https://www.cinch.co.uk/used-cars/${make}`;
};

const getSourceUrl = (source: string, makeModel: string, title?: string): string => {
  const s = source.toLowerCase();
  
  // Prefer extracting from title if available (more accurate), otherwise use makeModel query
  let make: string;
  let model: string;
  
  if (title) {
    const extracted = extractMakeModelFromTitle(title);
    make = extracted.make || makeModel.toLowerCase().split(' ')[0];
    model = extracted.model || makeModel.toLowerCase().split(' ').slice(1).join('-');
  } else {
    const parts = makeModel.toLowerCase().split(' ');
    make = parts[0];
    model = parts.slice(1).join('-');
  }
  
  // Normalize model for URL (replace spaces with hyphens, lowercase)
  model = model.replace(/\s+/g, '-').toLowerCase();
  
  const year = extractYearFromTitle(title);
  
  let generatedUrl: string;
  
  // Build more specific URLs with make, model, and year when available
  if (s.includes('autotrader')) {
    // AutoTrader UK search with make, model, and year
    const params = new URLSearchParams();
    params.set('make', make);
    if (model) params.set('model', model);
    if (year) params.set('year-from', year);
    generatedUrl = `https://www.autotrader.co.uk/car-search?${params.toString()}`;
  } else if (s.includes('cinch')) {
    // Cinch search - use make and model in path
    const searchTerm = model ? `${make}/${model}` : make;
    generatedUrl = `https://www.cinch.co.uk/used-cars/${searchTerm}`;
  } else if (s.includes('motorway')) {
    // Motorway doesn't have a search page, use AutoTrader instead
    const params = new URLSearchParams();
    params.set('make', make);
    if (model) params.set('model', model);
    generatedUrl = `https://www.autotrader.co.uk/car-search?${params.toString()}`;
  } else if (s.includes('cazoo')) {
    // Cazoo search - construct proper search URL
    const searchTerm = model ? `${make}-${model}` : make;
    generatedUrl = `https://www.cazoo.co.uk/cars/${searchTerm}/`;
  } else if (s.includes('cargurus')) {
    // CarGurus UK search
    const params = new URLSearchParams();
    params.set('make', make);
    if (model) params.set('model', model);
    generatedUrl = `https://www.cargurus.co.uk/Cars/inventorylisting/viewDetailsFilterViewInventoryListing.action?${params.toString()}`;
  } else if (s.includes('pistonheads')) {
    // PistonHeads search
    const params = new URLSearchParams();
    params.set('Category', 'used-cars');
    params.set('Make', make);
    if (model) params.set('Model', model);
    generatedUrl = `https://www.pistonheads.com/buy?${params.toString()}`;
  } else {
    // Default fallback - AutoTrader search with make and model
    const params = new URLSearchParams();
    params.set('make', make);
    if (model) params.set('model', model);
    generatedUrl = `https://www.autotrader.co.uk/car-search?${params.toString()}`;
  }
  
  return generatedUrl;
};

// Helper to detect budget in query
const detectBudgetFromQuery = (query: string): string | null => {
  const lowerQuery = query.toLowerCase();
  
  // Pattern: "under 5000" (from slugified queries like "under-5000" -> "under 5000")
  const underMatch = lowerQuery.match(/under\s+(\d+)/);
  if (underMatch) {
    const amount = parseInt(underMatch[1]);
    if (amount >= 500 && amount <= 500000) { // Sanity check
      return `STRICT BUDGET CONSTRAINT: User budget is strictly UNDER £${amount.toLocaleString()}. ONLY recommend cars and listings below this price. Do NOT suggest cars significantly above this budget.`;
    }
  }
  
  // Pattern: "2500 5000" (range from dropdown)
  // Ensure these look like prices (not years like 2020 2024)
  const rangeMatch = lowerQuery.match(/(\d{3,})\s+(\d{3,})/);
  if (rangeMatch) {
     const min = parseInt(rangeMatch[1]);
     const max = parseInt(rangeMatch[2]);
     
     // Sanity check: years are typically 1990-2030
     // If both look like years, ignore. If one doesn't, treat as budget.
     // Also, budgets are usually multiples of 100 or 1000, but let's be flexible.
     const looksLikeYears = (min >= 1990 && min <= 2030) && (max >= 1990 && max <= 2030);
     
     if (!looksLikeYears && min < max) {
         return `STRICT BUDGET CONSTRAINT: User budget is strictly between £${min.toLocaleString()} and £${max.toLocaleString()}. ONLY recommend cars and listings within this price range.`;
     }
  }
  
  return null;
};

// OPTIMIZATION: Cache worst cars list in memory (avoid repeated API calls)
let worstCarsCache: { cars: any[]; timestamp: number } | null = null;
const WORST_CARS_CACHE_TTL = 1000 * 60 * 30; // 30 minutes

/**
 * Check if a car is in the "worst cars" list (OPTIMIZED with caching)
 * Returns true if the car should show WARNING content instead of recommendations
 */
const checkIfWorstCar = async (query: string): Promise<boolean> => {
  try {
    // Check cache first
    const now = Date.now();
    if (worstCarsCache && (now - worstCarsCache.timestamp) < WORST_CARS_CACHE_TTL) {
      const worstCars = worstCarsCache.cars;
      return isCarInWorstList(query, worstCars);
    }

    // Cache miss - fetch from API
    const backendUrl = envTrim(import.meta.env?.VITE_BACKEND_URL) || envTrim(typeof process !== 'undefined' ? process.env.VITE_BACKEND_URL : '') || 'http://localhost:3001/api';
    const response = await fetch(`${backendUrl}/worst-cars`, {
      method: 'GET',
      headers: { 'Accept': 'application/json', ...SUPABASE_AUTH_HEADERS }
    });

    if (!response.ok) {
      console.warn('Could not fetch worst cars list for validation');
      return false;
    }

    const data = await response.json();
    const worstCars = data.cars || [];

    // Update cache
    worstCarsCache = { cars: worstCars, timestamp: now };

    return isCarInWorstList(query, worstCars);
  } catch (error) {
    console.error('Error checking worst cars list:', error);
    return false; // Default to normal recommendations if check fails
  }
};

/**
 * Helper: Check if query matches any car in worst list
 */
const isCarInWorstList = (query: string, worstCars: any[]): boolean => {
  const queryLower = query.toLowerCase().trim();

  const isWorst = worstCars.some((car: any) => {
    const carNameLower = car.name.toLowerCase();

    // Direct match
    if (carNameLower === queryLower) return true;

    // Partial match (e.g., "Ford Focus" matches "Ford Focus Mk4")
    if (carNameLower.includes(queryLower) || queryLower.includes(carNameLower)) {
      // Only match if substantial overlap (avoid false positives)
      const words = queryLower.split(/\s+/);
      const carWords = carNameLower.split(/\s+/);
      const matchingWords = words.filter(w => carWords.includes(w));

      // Match if 2+ words overlap or if it's the exact make+model
      return matchingWords.length >= 2;
    }

    return false;
  });

  if (isWorst) {
    console.log(`🚨 [WARNING] "${query}" is in the worst cars list - generating warning content`);
  }

  return isWorst;
};

// OPTIMIZED: Combined fetch - gets both verdict and details in ONE API call (2x faster!)
export const fetchCarReportCombined = async (
  query: string,
  opts?: {
    budget?: { min: number; max: number };
    motHistory?: MOTHistory | null;
    askingPrice?: number;
    fuelPrices?: { petrolPerLitre?: number | null; dieselPerLitre?: number | null } | null;
    /**
     * Fired as the LLM streams. Only invoked when the partial JSON has enough
     * fields to safely render (see hasMinimalVerdict / hasMinimalDetails below).
     * Enables progressive rendering in CarPage.tsx without render-time crashes
     * from half-built objects.
     */
    onProgress?: (partial: {
      verdict?: Partial<VerdictData>;
      details?: Partial<DetailsData>;
    }) => void;
  }
): Promise<{ verdict: VerdictData; details: DetailsData }> => {
  const trimmed = query.trim();
  if (!trimmed || trimmed.length > 120) {
    throw new Error('Invalid car name.');
  }
  const startTime = Date.now();
  const normalizedQuery = trimmed.toLowerCase();
  const isRegSpecific = !!normalizeRegistration(opts?.motHistory?.registration);

  // Cache key: reg-plate lookups are per-VRM (personalised via MOT history),
  // budget lookups are per-band, everything else shares a model-wide cache.
  const cacheKey = buildCombinedCacheKey(query, opts);

  // OPTIMIZATION: Request deduplication - return existing promise if already in flight
  if (inFlightRequests.has(cacheKey)) {
    console.log(`[Performance] 🔄 Request deduplication - reusing in-flight request for: ${query}`);
    return inFlightRequests.get(cacheKey)!;
  }

  // Create promise that will be stored in flight
  const requestPromise = (async () => {
    try {
      performanceStats.totalRequests++;

      // Budget instruction: prefer explicit budget from opts, fall back to detecting from query string
      const budgetInstruction = opts?.budget
        ? `STRICT BUDGET CONSTRAINT: User budget is strictly between £${opts.budget.min.toLocaleString()} and £${opts.budget.max.toLocaleString()}. Recommend the best version of this specific car that fits within this budget — focus on the year, trim, and mileage range that gives best value at this price. If the typical price for this car exceeds the budget, tell the user what compromises they'll need to make (older year, higher mileage, entry-level trim) to stay within budget.`
        : detectBudgetFromQuery(query);

      // If we have a budget instruction, log it
      if (budgetInstruction) {
        console.log(`[LLM] Detected budget constraint: ${budgetInstruction}`);
      }


      // PRIORITY 1a: Budget pre-generated cache — check backend report_cache table
      if (opts?.budget && !isRegSpecific) {
        const backendUrl = envTrim(import.meta.env?.VITE_BACKEND_URL) || envTrim(typeof process !== 'undefined' ? process.env.VITE_BACKEND_URL : '') || 'http://localhost:3001/api';
        const nameVariations = generateNameVariations(query);
        for (const variation of nameVariations) {
          try {
            const r = await fetch(
              `${backendUrl}/car-report/${encodeURIComponent(variation)}?budgetMin=${opts.budget.min}&budgetMax=${opts.budget.max}`,
              { signal: AbortSignal.timeout(8000), headers: { ...SUPABASE_AUTH_HEADERS } }
            );
            if (r.status === 404) {
              const d = await r.json().catch(() => null);
              if (d?.viable === false) {
                throw Object.assign(new Error(d.message || 'Car not available in this budget'), { viable: false, estimatedMinPrice: d.estimatedMinPrice });
              }
              continue; // not pre-generated yet — try next variation
            }
            if (r.ok) {
              const result = await r.json();
              if (result.success && result.data) {
                const loadTime = Date.now() - startTime;
                performanceStats.cacheHits.backend++;
                performanceStats.cacheHits.total++;
                performanceStats.loadTimes.push(loadTime);
                console.log(`[Performance] ✅ Budget Cache HIT — ${query} @ £${opts.budget.min.toLocaleString()}–£${opts.budget.max.toLocaleString()} (${loadTime}ms)`);
                return normalizeReportPricing(
                  result.data as { verdict: VerdictData; details: DetailsData },
                  `budget-cache:${variation}`,
                );
              }
            }
          } catch (e: any) {
            if (e?.viable === false) throw e;
          }
        }
      }

      // PRIORITY 1b: Check static pre-generated cache (fastest - build time generated).
      // Budget-specific cache still wins above, but a missing budget report should
      // fall back to the generic model report rather than failing the page.
      const staticCacheData = !isRegSpecific ? await checkStaticCache(query) : null;
      if (staticCacheData) {
        const loadTime = Date.now() - startTime;
        performanceStats.cacheHits.frontend++;
        performanceStats.cacheHits.total++;
        performanceStats.loadTimes.push(loadTime);

        console.log(`[Performance] ⚡ Static Cache HIT - Instant load for: ${query} (${loadTime}ms)`);

        // Store in memory cache for even faster next access
        const normalized = query.toLowerCase().trim();
        combinedCache.set(normalized, staticCacheData);

        return staticCacheData;
      }

      // PRIORITY 2: Check combined cache (memory + localStorage). As with static
      // cache, generic model data is a valid fallback after a budget cache miss.
      const cachedData = isRegSpecific
        ? combinedCache.get(cacheKey) || null
        : findCachedData(query);
      if (cachedData) {
        const loadTime = Date.now() - startTime;
        performanceStats.cacheHits.frontend++;
        performanceStats.cacheHits.total++;
        performanceStats.loadTimes.push(loadTime);
    
        console.log(`[Performance] ✅ Frontend Cache HIT - Using ${isRegSpecific ? 'reg-specific' : 'cached combined'} report for: ${query} (${loadTime}ms)`);
    
        // Validate and fix URLs in cached data (in case cache has old invalid URLs)
        if (cachedData.details?.listings) {
      cachedData.details.listings = cachedData.details.listings.map((l: any) => {
        let listingUrl = l.url;
        
        // Validate URL - must be a valid HTTP/HTTPS URL and not generic/placeholder
        const isValidUrl = listingUrl && 
                           listingUrl.length >= 10 && 
                           (listingUrl.startsWith('http://') || listingUrl.startsWith('https://')) &&
                           !isGenericOrInvalidUrl(listingUrl);
        
        if (!isValidUrl) {
          // Generate a proper URL based on source
          listingUrl = getSourceUrl(l.source || 'AutoTrader', query, l.title);
        }
        
        return {
          ...l,
          url: listingUrl
        };
      });
        }
    
        return cachedData;
      } else {
        performanceStats.cacheMisses++;
        console.log(`[Performance] ❌ Frontend Cache MISS - No cached data found for: ${query}`);
      }

      if (!opts?.budget && isRegSpecific) {
        const regCacheFallback = await checkRegSpecificModelCacheFallback(query, opts?.motHistory, opts?.askingPrice);
        if (regCacheFallback) {
          const loadTime = Date.now() - startTime;
          if (regCacheFallback.source === 'backend') {
            performanceStats.cacheHits.backend++;
          } else {
            performanceStats.cacheHits.frontend++;
          }
          performanceStats.cacheHits.total++;
          performanceStats.loadTimes.push(loadTime);

          console.log(
            `[Performance] ✅ Reg Cache FALLBACK (${regCacheFallback.source}) - ` +
            `Using ${regCacheFallback.matched} model report adjusted for ${normalizeRegistration(opts?.motHistory?.registration)} (${loadTime}ms)`,
          );

          const { verdict, details } = regCacheFallback.report;
          combinedCache.set(cacheKey, { verdict, details });
          verdictCache.set(cacheKey, verdict);
          detailsCache.set(cacheKey, details);
          saveCacheToStorage();

          return { verdict, details };
        }
      }

      // Start worst-car check in parallel with cache checks (don't block on it)
      const isWorstCarPromise = checkIfWorstCar(query);

      // OPTIMIZATION: Check backend for pre-generated report (PARALLEL requests)
      // Race all name variations in parallel instead of sequential checks
      // Note: generation key static-file check is handled above in checkStaticCache()
      // Budget-specific cache was already checked in Priority 1a above; if it
      // missed, generic backend cache is still preferable to a dead-end error.
      // Skip for reg-plate requests — generic cached reports don't reflect this specific
      // vehicle's mileage/failures/advisories, which is the whole point of the reg flow.
      if (!isRegSpecific) {
        const nameVariations = generateNameVariations(query);
        const backendUrl = envTrim(import.meta.env?.VITE_BACKEND_URL) || envTrim(typeof process !== 'undefined' ? process.env.VITE_BACKEND_URL : '') || 'http://localhost:3001/api';

        console.log(`[Performance] Checking backend cache with ${nameVariations.length} variations in PARALLEL`);

        try {
          // Create parallel fetch promises for all variations
          const backendPromises = nameVariations.map(async (variation) => {
            const response = await fetch(`${backendUrl}/car-report/${encodeURIComponent(variation)}`, {
              method: 'GET',
              headers: { 'Accept': 'application/json', ...SUPABASE_AUTH_HEADERS },
              signal: AbortSignal.timeout(5000) // 5s timeout per request
            });

            if (response.ok) {
              const result = await response.json();
              if (result.success && result.data) {
                return {
                  success: true,
                  data: result.data,
                  variation,
                  cacheHit: response.headers.get('X-Cache-Hit')
                };
              }
            }

            // Return null for failed/404 responses (will be filtered out)
            return null;
          });

          const backendResult = (await Promise.allSettled(backendPromises))
            .map((result) => result.status === 'fulfilled' ? result.value : null)
            .find((result) => result?.success) ?? null;

          if (backendResult && backendResult.success) {
            const loadTime = Date.now() - startTime;
            performanceStats.cacheHits.backend++;
            performanceStats.cacheHits.total++;
            performanceStats.loadTimes.push(loadTime);

            console.log(`[Performance] ✅ Backend Cache HIT (${backendResult.cacheHit || 'unknown'}) - Using pre-generated report for: ${query} (matched: "${backendResult.variation}") (${loadTime}ms)`);

            const normalizedBackendData = normalizeReportPricing(
              backendResult.data as { verdict: VerdictData; details: DetailsData },
              `backend:${backendResult.variation}`,
            );
            const { verdict, details } = normalizedBackendData;

            // Store in local cache for future use (store under all variations)
            for (const varName of nameVariations) {
              combinedCache.set(varName, { verdict, details });
            }
            saveCacheToStorage();

            return { verdict, details };
          }

          // All variations failed — try year-stripped fallback before hitting the LLM
          // e.g. "Toyota Yaris 2020" → try "Toyota Yaris"
          const yearStrippedQuery = query.replace(/\b(19|20)\d{2}\b/g, '').replace(/\s+/g, ' ').trim();
          if (yearStrippedQuery && yearStrippedQuery !== query) {
            try {
              const strippedVariations = generateNameVariations(yearStrippedQuery);
              const strippedPromises = strippedVariations.map(async (variation) => {
                const r = await fetch(`${backendUrl}/car-report/${encodeURIComponent(variation)}`, { signal: AbortSignal.timeout(5000), headers: { ...SUPABASE_AUTH_HEADERS } });
                if (!r.ok) return Promise.reject();
                const d = await r.json();
                if (!d.success) return Promise.reject();
                return d;
              });
              const strippedResult = await Promise.any(strippedPromises).catch(() => null);
              if (strippedResult?.success) {
                const { verdict, details } = normalizeReportPricing(
                  strippedResult.data as { verdict: VerdictData; details: DetailsData },
                  `backend:${yearStrippedQuery}`,
                );
                for (const varName of nameVariations) combinedCache.set(varName, { verdict, details });
                saveCacheToStorage();
                console.log(`[Performance] ✅ Year-stripped cache HIT: "${query}" → "${yearStrippedQuery}"`);
                return { verdict, details };
              }
            } catch {}
          }

          console.log(`[Performance] ❌ Backend Cache MISS - No pre-generated report found for any variation of: ${query}`);
          console.log(`[Performance] Tried ${nameVariations.length} variations in parallel:`, nameVariations.slice(0, 5).join(', '), nameVariations.length > 5 ? '...' : '');

        } catch (error: any) {
          console.log(`[Performance] Backend cache check failed:`, error.message);
        }
      } // end if (!isRegSpecific)

      // No cache hit anywhere. Fall through to live LLM when permitted
      // (localhost or VITE_ENABLE_LIVE_LLM_FALLBACK=true). In production
      // browser sessions, ask the backend to generate the report on demand
      // — the backend keeps the API key safe and enforces a daily budget
      // cap + dedup lock so concurrent visitors don't all fire the LLM.
      // Skip the on-demand path for budget queries (priced cache is its
      // own pipeline) and reg-plate queries (the series-level cache check
      // above already gave us something to render; B will improve over A
      // for variant-specific reports in a follow-up).
      if (!liveLlmFallbackEnabled() && !opts?.budget && !opts?.motHistory) {
        const onDemandResult = await tryOnDemandGeneration(query, { onProgress: opts?.onProgress });
        if (onDemandResult) {
          const loadTime = Date.now() - startTime;
          performanceStats.cacheHits.backend++;
          performanceStats.cacheHits.total++;
          performanceStats.loadTimes.push(loadTime);
          console.log(`[Performance] ✅ On-demand generation completed for: ${query} (${loadTime}ms)`);
          return normalizeReportPricing(onDemandResult, `on-demand:${query}`);
        }
      }

      if (!liveLlmFallbackEnabled()) {
        // The user-facing message is intentionally generic — exposing
        // "live analysis disabled" reads like a deployment misconfig
        // rather than the more accurate "this car isn't pre-generated
        // and on-demand backend isn't reachable right now."
        throw new Error(`Sorry, we don't have a report for ${query} yet. Try a more popular model (e.g. "BMW 3 Series", "Ford Focus", "Toyota Yaris") or check back later.`);
      }

      try {
        const apiStartTime = Date.now();
        performanceStats.llmApiCalls++;
        const client = ensureAI();
        console.log(`[Performance] 🚀 Starting OpenRouter API call for: ${query} (API call #${performanceStats.llmApiCalls})`);
        console.log(`[Debug] API Key present: ${!!getApiKey()}`);
        console.log(`[Debug] AI client initialized: ${!!client}`);
    
        if (!client) {
      throw new Error("AI client not initialized - check OPENROUTER_API_KEY");
        }

        // 🚨 CHECK IF CAR IS IN WORST CARS LIST (started in parallel with cache checks above)
        const isWorstCar = await isWorstCarPromise;
        const carTone = isWorstCar ? 'WARNING' : 'RECOMMENDED';

        // Extract generation context if present in query
      // e.g. "Honda Civic 10th Generation (2017–2021)" → baseCarName="Honda Civic", generationNote="..."
      // Uses carGenerations.json lookup for accurate splitting (handles all displayName styles:
      // "10th Generation", "Corsa D", "F10", "Mk4 (Typ 9N)" etc.)
      const genCtx = extractGenerationContext(query);
      const baseCarName = genCtx ? genCtx.baseCarName : query;
      const generationNote = genCtx
        ? `\n- GENERATION CONTEXT: This report covers the ${genCtx.generationContext}. Specify which year within this generation is the sweet spot to buy and why (mention any early build issues, mid-cycle fixes, or improvements).`
        : '';

      // Build EV battery data block (null for non-EVs)
        const evPromptBlock = buildEVPromptBlock(baseCarName);
        // Build ICE/hybrid price anchor — try live Redis price first, fall back to static anchors.
        // The backend /api/live-price/ endpoint reads from Upstash Redis (warmed bi-weekly by Browserbase).
        let icePriceBlock = '';
        try {
          const backendUrl =
            envTrim((import.meta as any).env?.VITE_BACKEND_URL) ||
            envTrim(typeof process !== 'undefined' ? process.env?.VITE_BACKEND_URL : '') ||
            'http://localhost:3001/api';
          const livePriceRes = await fetch(
            `${backendUrl}/live-price/${encodeURIComponent(baseCarName)}`,
            { signal: AbortSignal.timeout(2000) }
          );
          if (livePriceRes.ok) {
            const liveData = await livePriceRes.json();
            if (liveData.found && liveData.consensus) {
              const fmt = (n: number) =>
                new Intl.NumberFormat('en-GB', {
                  style: 'currency', currency: 'GBP', maximumFractionDigits: 0,
                }).format(n);
              const scraped = liveData.scrapedAt ? liveData.scrapedAt.slice(0, 10) : 'recent';
              const s = liveData.sources || {};
              const sourceStr = s.autotrader ? `AutoTrader ${fmt(s.autotrader)}` : 'AutoTrader';
              const bracket = liveData.mileageBracket
                ? liveData.mileageBracket.replace('-', '–') + ' miles'
                : 'dealer listings';
              icePriceBlock =
                `• VERIFIED USED PRICE: ${fmt(liveData.consensus)} (${sourceStr}) — ${bracket}, scraped ${scraped}\n` +
                `  ⚠️ HARD CONSTRAINT: targetPrice MUST be within ±10% of ${fmt(liveData.consensus)}. Do not use 2022-2023 peak prices.`;
            }
          }
        } catch {
          // Network error or timeout — fall through to static anchors silently
        }
        if (!icePriceBlock) {
          // Static fallback: manually-calibrated anchors used when Redis has no entry for this car
          const { buildICEPriceBlock } = await import('../data/priceAnchors');
          icePriceBlock = buildICEPriceBlock(baseCarName);
        }
        // Build WLTP MPG anchor block (null for EVs and unknown models)
        const { buildWLTPBlock } = await import('../data/wltpAnchors');
        const wltpBlock = buildWLTPBlock(baseCarName);
        // Build AutoTrader scraped-median anchor (covers 24 benchmark cars, empty otherwise)
        const { buildAutoTraderBlock } = await import('../data/autoTraderBenchmark');
        const autoTraderBlock = buildAutoTraderBlock(baseCarName);
        // Build manufacturer origin/context block for newer or less-familiar brands
        const manufacturerContextBlock = buildManufacturerContextBlock(baseCarName);
        // Build Parkers / NHTSA / DVSA anchor blocks in parallel — they're
        // independent backend fetches; running them serially cost up to 4.5s
        // of blocking before the LLM call even started.
        const anchorBackendUrl =
          envTrim((import.meta as any).env?.VITE_BACKEND_URL) ||
          envTrim(typeof process !== 'undefined' ? process.env?.VITE_BACKEND_URL : '') ||
          'http://localhost:3001/api';
        const recallYear = (budgetInstruction?.match(/\b(20\d{2})\b/)?.[1]) || '2022';

        const parkersPromise = (async (): Promise<string> => {
          try {
            const res = await fetch(
              `${anchorBackendUrl}/parkers/${encodeURIComponent(baseCarName)}`,
              { signal: AbortSignal.timeout(2000) }
            );
            if (!res.ok) return '';
            const pd = await res.json();
            if (!pd.found) return '';
            const lines: string[] = [];
            const stats: string[] = [];
            if (pd.insuranceGroup) stats.push(`Insurance group: ${pd.insuranceGroup}`);
            if (pd.roadTax)        stats.push(`Annual road tax: £${pd.roadTax}`);
            if (pd.expertRating)   stats.push(`Parkers expert rating: ${pd.expertRating}/5`);
            if (pd.mpg)            stats.push(`MPG (official): ${pd.mpg}`);
            if (stats.length > 0) lines.push(stats.join(' | '));
            if (pd.knownFaults?.length > 0) {
              lines.push(`Known faults: ${pd.knownFaults.slice(0, 8).join('; ')}`);
            }
            if (pd.cons?.length > 0) {
              lines.push(`Reported weaknesses: ${pd.cons.slice(0, 6).join('; ')}`);
            }
            return lines.length > 0 ? lines.join('\n    ') : '';
          } catch {
            return '';
          }
        })();

        const nhtsaPromise = (async (): Promise<string> => {
          try {
            const res = await fetch(
              `${anchorBackendUrl}/api/nhtsa-recalls/${encodeURIComponent(baseCarName)}`,
              { signal: AbortSignal.timeout(1000) }
            );
            if (!res.ok) return '';
            const nd = await res.json();
            if (nd.recallConsequences?.length > 0) {
              return `Verified recall consequences (NHTSA):\n    ${nd.recallConsequences.slice(0, 3).join('\n    ')}`;
            }
            return '';
          } catch {
            return '';
          }
        })();

        // DVSA recall block — uses actual concern text so the LLM can name
        // specific recalls (e.g. ICCU 12V charging failure on Ioniq 5).
        const dvsaPromise = (async (): Promise<string> => {
          try {
            const res = await fetch(
              `${anchorBackendUrl}/uk-recalls/${encodeURIComponent(baseCarName)}/${recallYear}`,
              { signal: AbortSignal.timeout(1500) }
            );
            if (!res.ok) return '';
            const dd = await res.json();
            if (!dd.found || !(dd.recalls ?? 0)) return '';
            const concerns = (dd.topConcerns ?? []).slice(0, 3);
            return `${dd.recalls} UK DVSA recall${dd.recalls !== 1 ? 's' : ''} for build year ${dd.year}` +
              (dd.vehiclesAffected ? ` — ${dd.vehiclesAffected.toLocaleString()} vehicles affected` : '') +
              (concerns.length ? `:\n    - ${concerns.join('\n    - ')}` : '');
          } catch {
            return '';
          }
        })();

        const [parkersBlock, nhtsaBlock, dvsaBlock] = await Promise.all([
          parkersPromise,
          nhtsaPromise,
          dvsaPromise,
        ]);

        const exactVehiclePricingBlock = buildExactVehiclePricingBlock(opts?.motHistory, opts?.askingPrice, query);

        // Build the LLM request args once so streaming and non-streaming paths stay in sync.
        const llmArgs: Parameters<typeof client.models.generateContent>[0] = {
          model: model,
      contents: `You're helping someone ${isWorstCar ? 'AVOID a problematic' : 'buy a'} used car in the UK. Car: "${baseCarName}". ${budgetInstruction || ''}

    ${isWorstCar ? `
    🚨 CRITICAL WARNING: This car is known to have serious reliability, safety, or cost issues in the UK market.
    Your job is to WARN THE USER and explain WHY they should AVOID this car.

    CRITICAL RULES FOR WARNING:
    1. Start with WHY this car is NOT recommended (critical faults, recalls, common failures)
    2. Be honest and direct about the specific problems
    3. Explain the financial risk (expensive repairs, poor reliability, high depreciation)
    4. Provide BETTER alternatives they should consider instead
    5. If they insist on buying, tell them exactly what to check and what it will cost to fix

    Focus on:
    - Critical known faults and their repair costs
    - Safety issues or recalls
    - Why depreciation is worse than average
    - Real owner experiences and common complaints
    - What will likely go wrong and when
    ` : `
    CRITICAL RULES:
    1. Base ALL answers on real UK market knowledge (2023-2026 data)
    2. For prices, use ACTUAL AutoTrader/CarGuru patterns from your training data
    3. Use UK-specific retention curves (NOT US depreciation patterns)
    4. Check against known common faults for this specific model if you're aware of any
    5. Be honest about data confidence - don't make up precise numbers if uncertain

    LIMITED UK DATA — CHECK THIS FIRST:
    If this car is from BYD, Omoda, Jaecoo, Xpeng, NIO, Leapmotor, Zeekr, or any brand that entered the UK after 2021:
    - State the limited data warning ONCE ONLY at the start of modelReasoning: "⚠️ Limited UK data — [Brand] only arrived in the UK in [year], so we have fewer MOT tests and less resale history than established brands."
    - Do NOT repeat this warning anywhere else in the response (not in priceAnalysis, trimReasoning, or any other field).
    - Use wider price ranges (add ±20% uncertainty band to any estimates)
    - Reference Euro NCAP safety where available: BYD Atto 3 ★★★★★ (2022), BYD Seal ★★★★★ (2023), BYD Dolphin ★★★★★ (2023), MG4 ★★★★★ (2022)
    - Use manufacturer warranty as a quality signal: BYD 6yr/150k miles, MG 7yr/80k miles (longer than most European rivals)
    - Use European market data for reliability context: BYD and MG have been sold in Norway/Netherlands since 2020 with broadly positive owner feedback
    - Mention global scale where relevant: BYD is China's #1 EV brand (1.76M EVs sold in 2023), which supports parts supply and service network growth
    `}

    Write everything in simple, friendly language like you're chatting with a friend. Be honest and helpful - no jargon or overly technical stuff.

    Give me JSON with fields in THIS exact order (so streaming UI can reveal
    the LEFT column first, then the RIGHT column — do not reorder):

    FIRST, the recommendation object (populates the left-column Overview):
    - Which year to look for ${isWorstCar ? '(if they must buy this car, which year is least bad)' : ''} — put ONLY the year number in bestValueYear, e.g. "2021" or "2025". No parenthetical notes.
    - Which version/trim is ${isWorstCar ? 'least problematic' : 'best value'}
    - What mileage to aim for — put ONLY the range in idealMileage, e.g. "40,000–60,000 miles". No parenthetical notes.
    - How many previous owners is okay
    - What they should actually pay (the real price, not the asking price)
    - ${isWorstCar ? 'Why this car is NOT recommended and what problems to expect (be honest about the risks)' : 'Why this car\'s a good choice (talk like a human - "it\'s reliable and cheap to run", not "exhibits superior durability metrics")'}
    - ${isWorstCar ? 'Why this specific version has fewer problems than others' : 'Why this specific version is worth getting'}
    - Things to watch out for when viewing it (${isWorstCar ? 'CRITICAL FAULTS to check before buying - be very specific about what will break' : 'include known faults if applicable'})
    - What it ${isWorstCar ? 'will likely cost when things go wrong (repair costs, depreciation losses)' : 'costs to run — for EVs: use the HOME CHARGING COSTS figures from EV-SPECIFIC DATA above (standard rate p/mile, smart tariff p/mile, yearly cost). Mention Octopus Go/Intelligent Octopus as cheap overnight options. Also cover road tax (EVs free until 2025, now £195/yr from April 2025 first year, £195/yr ongoing for EVs under £40k new) and insurance. For ICE: mention real-world MPG and describe running costs qualitatively (e.g. "cheap/expensive to run, about Xp per mile"). Do NOT quote a specific fuel price per litre — the app displays a live-calculated fuel cost figure separately so quoting a price here will conflict with it. Cover VED band and insurance group.'}
    - 3 ${isWorstCar ? 'BETTER alternatives they should buy instead (safer, more reliable options)' : 'other cars they should check out (genuinely comparable alternatives)'}

    THEN the right-column data:
    - 3 different trim levels with ACCURATE January 2026 UK used prices (check AutoTrader/Motorway current listings for 2019-2020 models)
    - Future depreciation curve (REQUIRED even for budget cars — buyers need to know what they'll get when they sell): Show what this car will be worth from 2026 through 2030. Start "2026" at the CURRENT market value for this age/mileage/budget (e.g. if the car costs £9,000 today, start at 9000). Project realistic UK used-car values for "2027", "2028", "2029", "2030". Budget cars depreciate more slowly in absolute £ terms — a £9k car might drop £800/yr, not £5,000/yr.

    PRICING (February 2026 UK used market — AI training data is stale, ALWAYS use these anchors):
    EV prices (Tesla 2023-24 price cuts drove the whole used EV market down significantly):
    - Tesla Model 3 SR 2021: ~£15,500 | Tesla Model 3 LR 2021: ~£20,000 | Tesla Model Y RWD 2022: ~£20,500
    - Nissan Leaf 40kWh 2019-21: ~£9,500 | Renault Zoe 52kWh 2020: ~£8,000 | VW ID.3 Pro 2021: ~£15,000
    - Hyundai IONIQ 5 2022: ~£16,500 | Kia EV6 2022: ~£20,000 | BMW i4 eDrive40 2022: ~£23,000
    - MG4 2022: ~£12,000 | Peugeot e-208 2021: ~£12,000 | Vauxhall Corsa-e 2021: ~£11,000
    - Skoda Enyaq 58 2022: ~£17,000 | Cupra Born 2022: ~£16,000 | VW ID.4 2022: ~£19,000
    - Jaguar I-Pace 2020: ~£18,000 | Audi e-tron 2020: ~£26,000 | Polestar 2 2022: ~£20,000
    - Average used EV UK Q4 2025: ~£16,826 (down 9.3% YoY — market still softening)
    Petrol/diesel/hybrid (3-4yr old mid-trim, ~30-50k miles, Feb 2026):
    ONS second-hand cars index: down ~6% from Oct 2022 pandemic peak (Q4 2025: 112.4 vs peak 119.6).
    Ford: Fiesta 1.0T 2021 ~£9,500 | Focus 1.0T 2021 ~£12,000 | Puma ST-Line 2021 ~£14,000 | Kuga 2021 ~£21,000
    VW: Polo SE 2021 ~£11,000 | Golf SE 2021 ~£16,000 | Golf GTI 2021 ~£26,000 | T-Roc 2021 ~£16,000 | Tiguan 2021 ~£21,000
    Vauxhall: Corsa 2021 ~£10,000 | Astra 2021 ~£13,000 | Mokka 2022 ~£14,000 | Grandland 2021 ~£17,000
    BMW: 1 Series 2021 ~£18,000 | 3 Series 2021 ~£24,000 | 5 Series 2020 ~£28,000 | X3 2021 ~£30,000
    Mercedes: A-Class 2021 ~£20,000 | C-Class 2021 ~£25,000 | E-Class 2020 ~£28,000 | GLC 2021 ~£30,000
    Audi: A3 2021 ~£20,000 | A4 2020 ~£21,000 | Q3 2021 ~£23,000 | Q5 2020 ~£29,000
    Toyota (holds value well +5%): Yaris Hybrid 2021 ~£14,500 | Corolla Hybrid 2021 ~£19,000 | RAV4 Hybrid 2021 ~£27,000
    Kia: Picanto 2021 ~£8,500 | Ceed 2021 ~£14,000 | Sportage 2021 ~£19,000
    Hyundai: i10 2021 ~£8,500 | i20 2021 ~£12,000 | Tucson 2021 ~£20,000
    Nissan: Juke 2021 ~£15,500 | Qashqai 2021 ~£20,000 | X-Trail 2022 ~£27,000
    Skoda: Fabia 2022 ~£12,500 | Octavia 2021 ~£15,000 | Karoq 2021 ~£18,500
    Renault: Clio 2021 ~£10,000 | Captur 2021 ~£13,000
    Peugeot: 208 2021 ~£11,500 | 2008 2021 ~£15,000 | 3008 2021 ~£20,000
    Land Rover: Discovery Sport 2021 ~£28,000 | Range Rover Evoque 2021 ~£26,000 | Defender 110 2021 ~£45,000
    Trim price differences: £1,500–£4,000 between entry/mid/top trim
    - Listings: use "AutoTrader", "Motors.co.uk", real UK cities. For url, generate a real search URL ONLY — e.g. "https://www.autotrader.co.uk/car-search?make=ford&model=fiesta&year-from=2019". NEVER generate a /car-details/ URL or any URL with a numeric ID — those are fake and will break.

    KEY POINTS:
    - fuelType: exactly one of "Petrol", "Diesel", "Hybrid", "Plug-in Hybrid", "Electric", "Mild Hybrid"
    - mpg: For Plug-in Hybrid (PHEV) cars, do NOT use the official WLTP figure (which can reach 100-400+ mpg due to unrealistic test conditions). Instead report real-world mpg in petrol-only/uncharged mode, e.g. "40-50 mpg (petrol mode, uncharged)". Max realistic mpg for any non-EV car is ~75 mpg.
    - Mileage: tight range, 10k-15k span (e.g. "40,000–50,000 miles")
    - Reliable brands (Toyota, Honda, Mazda): mention they handle 100k+ miles fine
    - Write conversationally: "it's a solid choice because..." not corporate speak
    ${budgetInstruction ? `- BUDGET: ${budgetInstruction}` : ''}${generationNote}
    ${icePriceBlock ? `\n    ── VERIFIED PRICE ANCHOR ─────────────────────────────────\n    ${icePriceBlock.split('\n').join('\n    ')}\n    Use this as your starting price. Adjust ±15% for condition/mileage/trim — do not deviate more than 20% without strong justification.\n    ─────────────────────────────────────────────────────────` : ''}
    ${wltpBlock ? `\n    ── VERIFIED FUEL ECONOMY (EEA WLTP) ─────────────────────\n    ${wltpBlock}\n    ─────────────────────────────────────────────────────────` : ''}
    ${parkersBlock ? `\n    ── PARKERS RUNNING COSTS (SCRAPED) ───────────────────────\n    ${parkersBlock}\n    Use these exact figures for insurance group, road tax, and MPG. Do not estimate — these are scraped from Parkers.co.uk.\n    ─────────────────────────────────────────────────────────` : ''}
    ${evPromptBlock ? `\n    ── EV-SPECIFIC DATA ──────────────────────────────────────\n    ${evPromptBlock.split('\n').join('\n    ')}\n    Use this real data in your analysis. Reference the battery kWh, cooling type, and degradation rate in priceAnalysis and runningCosts. If thermal is "air", flag battery health risk prominently in commonIssues.\n    ─────────────────────────────────────────────────────────` : ''}
    ${manufacturerContextBlock ? `\n    ── MANUFACTURER BACKGROUND ───────────────────────────────\n    ${manufacturerContextBlock}\n    Include 1-2 sentences about this in your modelReasoning — help buyers understand who makes this car and what that means for them.\n    ─────────────────────────────────────────────────────────` : ''}
    ${nhtsaBlock ? `\n    ── NHTSA RECALL SAFETY DATA ──────────────────────────────\n    ${nhtsaBlock}\n    Include the most serious recall consequence in commonIssues if safety-critical.\n    ─────────────────────────────────────────────────────────` : ''}
    ${dvsaBlock ? `\n    ── UK DVSA RECALL DATA ───────────────────────────────────\n    ${dvsaBlock}\n    Name the most safety-critical recall from this list in commonIssues (e.g. "ICCU 12V charging failure", "suspension lateral link", "power steering assist loss"). Do NOT invent recalls — only use items from the list above.\n    ─────────────────────────────────────────────────────────` : ''}
    ${autoTraderBlock ? `\n    ── AUTOTRADER MARKET PRICE REFERENCE (SCRAPED) ───────────\n    ${autoTraderBlock.split('\n').join('\n    ')}\n    Use these real scraped medians to ground targetPrice and the trim priceUsed figures. Reference the p25-p75 band when discussing bargaining room in priceAnalysis.\n    ─────────────────────────────────────────────────────────` : ''}
    ${(() => { const mb = buildMOTHistoryBlock(opts?.motHistory); return mb ? `\n    ── THIS SPECIFIC VEHICLE'S MOT HISTORY ───────────────────\n    ${mb.split('\n').join('\n    ')}\n    Use this to personalise the advice. In commonIssues, surface items that have actually shown up on THIS car (recurring failures or repeated advisories) ahead of generic model-wide faults. In priceAnalysis, account for the actual mileage above. Speak to the owner about their specific car, not the model in the abstract.\n    ─────────────────────────────────────────────────────────` : ''; })()}
    ${exactVehiclePricingBlock ? `\n    ── EXACT VEHICLE PRICING REQUIRED ─────────────────────────\n    ${exactVehiclePricingBlock.split('\n').join('\n    ')}\n    ─────────────────────────────────────────────────────────` : ''}
    ${(() => { const fb = buildFuelPriceBlock(opts?.fuelPrices); return fb ? `\n    ── CURRENT UK FUEL PRICES ────────────────────────────────\n    ${fb}\n    ─────────────────────────────────────────────────────────` : ''; })()}

    JSON only please.`,
      config: {
        responseMimeType: "application/json",
        // Simplified schema - only required fields to speed up generation
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            makeModel: { type: Type.STRING },
            year: { type: Type.INTEGER },
            keyStats: {
              type: Type.OBJECT,
              properties: {
                mpg: { type: Type.STRING },
                horsepower: { type: Type.STRING },
                safetyRating: { type: Type.STRING },
                reliabilityScore: { type: Type.STRING },
                fuelType: { type: Type.STRING },
              }
            },
            // Top-level order tuned for streaming priority: LEFT COLUMN
            // (Overview — `recommendation` object) streams first, then RIGHT
            // COLUMN (trims + depreciationAnalysis). Inside `recommendation`,
            // overview stats + prose come first, tab-hidden content last.
            // priceAnalysis removed — field wasn't rendered anywhere (grep-verified).
            recommendation: {
              type: Type.OBJECT,
              properties: {
                bestValueYear: { type: Type.STRING },
                idealTrim: { type: Type.STRING },
                idealMileage: { type: Type.STRING },
                maxOwners: { type: Type.NUMBER },
                targetPrice: { type: Type.NUMBER },
                priceComparison: {
                  type: Type.OBJECT,
                  properties: {
                    askingPrice: { type: Type.NUMBER },
                    fairPrice: { type: Type.NUMBER },
                    fairLow: { type: Type.NUMBER },
                    fairHigh: { type: Type.NUMBER },
                    verdict: { type: Type.STRING },
                    confidence: { type: Type.STRING },
                    source: { type: Type.STRING }
                  }
                },
                modelReasoning: { type: Type.STRING },
                trimReasoning: { type: Type.STRING },
                commonIssues: { type: Type.ARRAY, items: { type: Type.STRING } },
                runningCosts: { type: Type.STRING },
                alternatives: { type: Type.ARRAY, items: { type: Type.STRING } }
              }
            },
            trims: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  priceNew: { type: Type.NUMBER },
                  priceUsed: { type: Type.NUMBER },
                  features: { type: Type.ARRAY, items: { type: Type.STRING } }
                }
              }
            },
            depreciationAnalysis: {
              type: Type.OBJECT,
              properties: {
                curve: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      year: { type: Type.STRING },
                      value: { type: Type.NUMBER },
                      percentage: { type: Type.NUMBER }
                    }
                  }
                },
                totalValueLostPercent: { type: Type.NUMBER },
                annualProjectedLoss: { type: Type.NUMBER },
                sweetSpotReasoning: { type: Type.STRING }
              }
            }
          },
          required: ["makeModel", "year", "keyStats", "recommendation", "trims", "depreciationAnalysis"]
        },
        // Generation config optimized for speed
        temperature: 0.3,
        topP: 0.7,
        topK: 15,
        // When reasoning is active, reasoning tokens consume part of the output budget.
        // Use 12000 tokens for pre-gen runs (reasoningBudget=8000) to avoid truncation.
        // 6000 is the safe ceiling — Grok's median is ~1,600 tokens but anchored
        // prompts with full data blocks can push to 4,000+ in rare runs, and
        // truncation means recommendation is the last block to stream so the WHOLE
        // verdict is lost. max_tokens only matters for truncation; the model still
        // terminates naturally when done, so the headroom costs nothing on typical
        // responses. Pregen paths get 12000 for reasoning overhead.
        maxOutputTokens: parseInt((typeof process !== 'undefined' && process.env?.LLM_REASONING_BUDGET) || '0') > 0 ? 12000 : 6000,
        // LLM_REASONING_BUDGET lets pregenerateReports use higher quality (e.g. 8000).
        // At runtime this stays 0 — disabling reasoning cuts user-facing latency.
        thinkingConfig: { thinkingBudget: parseInt((typeof process !== 'undefined' && process.env?.LLM_REASONING_BUDGET) || '0') }
      }
        };

        // Progressive-rendering predicates — gate the first fire, then let
        // onProgress re-fire on every delta so the UI fills in continuously.
        //
        // hasMinimalVerdict fires once the Overview stat boxes have enough
        // populated fields to render safely. modelReasoning / trimReasoning /
        // commonIssues / runningCosts / alternatives are all optional-chained
        // or fallback-guarded downstream, so they fill in progressively on
        // subsequent onProgress fires without crashing render code.
        const hasMinimalVerdict = (p: any): boolean =>
          !!p?.makeModel &&
          !!p?.year &&
          !!p?.keyStats &&
          !!p?.recommendation?.bestValueYear &&
          !!p?.recommendation?.idealTrim &&
          !!p?.recommendation?.idealMileage &&
          typeof p?.recommendation?.targetPrice === 'number';
        const hasMinimalDetails = (p: any): boolean =>
          Array.isArray(p?.trims) && p.trims.length > 0 &&
          Array.isArray(p?.depreciationAnalysis?.curve) && p.depreciationAnalysis.curve.length > 0;

        let response: { text: string };
        if (opts?.onProgress) {
          // Streaming path: fire onProgress as fields complete, accumulate fullText
          // for the existing post-processing to run on at the end.
          let fullText = '';
          for await (const chunk of callStreamWithRetry(() => client.models.generateContentStream(llmArgs))) {
            fullText = chunk.fullText;
            if (chunk.done) break;
            const partial = parsePartialJson<any>(fullText);
            if (!partial) continue;
            // Fire on every delta once the thresholds are met. Each call has
            // strictly more data than the last, so re-setting verdictData /
            // detailsData gives the UI a growing object. React 18 batches the
            // setState calls — no perf concern.
            const update: { verdict?: any; details?: any } = {};
            const hasVerdict = hasMinimalVerdict(partial);
            const hasDetails = hasMinimalDetails(partial);
            if (hasVerdict && hasDetails) {
              const normalized = normalizeReportPricing(
                { verdict: partial, details: partial },
                `stream:${query}`,
              );
              update.verdict = normalized.verdict;
              update.details = normalized.details;
            } else {
              if (hasVerdict) update.verdict = partial;
              if (hasDetails) update.details = partial;
            }
            if (update.verdict || update.details) {
              if (update.verdict?.recommendation) {
                normalizePriceComparison(update.verdict.recommendation as VerdictData['recommendation'], opts?.motHistory, opts?.askingPrice);
                normalizeExactVehicleRecommendation(update.verdict as VerdictData, opts?.motHistory, query);
              }
              try { opts.onProgress(update); } catch { /* caller error shouldn't break the stream */ }
            }
          }
          response = { text: fullText };
        } else {
          response = await callWithRetry(() => client.models.generateContent(llmArgs));
        }

        if (!response) {
      const elapsed = Date.now() - startTime;
      console.error(`[Performance] ❌ API returned null/undefined after ${elapsed}ms`);
      throw new Error("API returned null response - check API key and network connection");
        }
    
        if (!response.text) {
      const elapsed = Date.now() - startTime;
      console.error(`[Performance] ❌ API returned no text after ${elapsed}ms`);
      console.error(`[Debug] Response object keys:`, Object.keys(response));
      console.error(`[Debug] Response:`, JSON.stringify(response, null, 2).substring(0, 500));
      throw new Error("No text in API response - check API key and model availability");
        }
    
        const apiTime = Date.now() - startTime;
        console.log(`[Performance] API response received in ${(apiTime / 1000).toFixed(1)}s`);
    
        let fullData: any;
        try {
      const trimmedText = response.text.trim();
      if (!trimmedText.startsWith('{')) {
        console.error("⚠️ Response doesn't start with {. First 200:", trimmedText.substring(0, 200));
        throw new Error("Incomplete JSON response - response may have been truncated");
      }
      // Try strict parse first; if the tail is truncated (streaming cut off),
      // fall back to partial-json which closes open containers best-effort.
      // Callers already relied on progressive setVerdictData via onProgress,
      // so even a truncated tail typically leaves the UI in a usable state.
      try {
        fullData = JSON.parse(trimmedText);
      } catch {
        const repaired = parsePartialJson<any>(trimmedText);
        if (!repaired || typeof repaired !== 'object' || !repaired.recommendation) {
          throw new Error("Incomplete JSON response - response may have been truncated");
        }
        console.warn("⚠️ Strict JSON parse failed; recovered via partial-json. Length:", trimmedText.length);
        fullData = repaired;
      }
        } catch (parseError: any) {
      console.error("❌ Failed to parse combined JSON");
      console.error("Parse error:", parseError.message);
      console.error("Response length:", response.text?.length || 0);
      console.error("Response preview (first 500 chars):", response.text?.substring(0, 500));
      console.error("Response preview (last 500 chars):", response.text?.substring(Math.max(0, (response.text?.length || 0) - 500)));
      
      // If JSON is incomplete, try to fix common issues
      if (parseError.message?.includes('Unterminated') || parseError.message?.includes('Unexpected end')) {
        throw new Error("API response was truncated. The response is too large. Try a simpler query or contact support.");
      }
      
      throw new Error(`Invalid JSON response from API: ${parseError.message}`);
        }

        // Split into verdict and details
        const verdict: VerdictData = {
      makeModel: fullData.makeModel,
      year: fullData.year,
      keyStats: fullData.keyStats,
      recommendation: fullData.recommendation
        };

        const details: DetailsData = {
      trims: fullData.trims || [],
      depreciationAnalysis: fullData.depreciationAnalysis,
      listings: fullData.listings || []
        };

        // Fallback: if the LLM omitted depreciationAnalysis (common for budget requests),
        // synthesise a basic curve from targetPrice using a flat ~9%/yr depreciation rate.
        if (!details.depreciationAnalysis?.curve?.length) {
          const startPrice = fullData.recommendation?.targetPrice || opts?.budget?.max || opts?.budget?.min || 0;
          if (startPrice > 0) {
            const curve = [];
            let val = startPrice;
            for (let yr = 2026; yr <= 2030; yr++) {
              curve.push({ year: String(yr), value: Math.round(val), percentage: Math.round((startPrice - val) / startPrice * 100) });
              val = Math.round(val * 0.91); // ~9% per year
            }
            details.depreciationAnalysis = {
              curve,
              totalValueLostPercent: fullData.depreciationAnalysis?.totalValueLostPercent ?? 0,
              annualProjectedLoss: Math.round(startPrice * 0.09),
              sweetSpotReasoning: fullData.depreciationAnalysis?.sweetSpotReasoning ?? 'Depreciation estimate based on typical used-car retention curves.'
            };
          }
        }

        // Sanitise curve: strip non-finite values; derive summary stats from curve if the LLM omitted them.
        if (details.depreciationAnalysis) {
          const dep = details.depreciationAnalysis;
          // Filter bad points
          if (Array.isArray(dep.curve)) {
            dep.curve = dep.curve.filter(
              (p: any) => typeof p.value === 'number' && isFinite(p.value) && p.value > 0
            );
          }
          // Derive summary from curve if missing
          if (dep.curve?.length >= 2) {
            const first = dep.curve[0].value as number;
            const last  = dep.curve[dep.curve.length - 1].value as number;
            if (!(dep.annualProjectedLoss > 0)) {
              dep.annualProjectedLoss = Math.round((first - last) / (dep.curve.length - 1));
            }
            if (!(dep.totalValueLostPercent > 0) && fullData.recommendation?.targetPrice > 0) {
              const origPrice = fullData.recommendation.targetPrice;
              dep.totalValueLostPercent = Math.round(Math.max(0, (origPrice - first) / origPrice * 100));
            }
          }
        }

        // Validate and fix data
        if (!verdict.recommendation || typeof verdict.recommendation.targetPrice !== 'number') {
      if (!verdict.recommendation) verdict.recommendation = {} as any;
      if (typeof verdict.recommendation.targetPrice !== 'number') {
        verdict.recommendation.targetPrice = 0;
      }
        }
        normalizePriceComparison(verdict.recommendation, opts?.motHistory, opts?.askingPrice);
        normalizeExactVehicleRecommendation(verdict, opts?.motHistory, query);

        // Validate listings prices
        if (details.listings) {
      details.listings = details.listings.map((listing: any) => ({
        ...listing,
        price: typeof listing.price === 'number' ? listing.price : 0
      }));
        }

        // Validate trim prices
        if (details.trims) {
      details.trims = details.trims.map((trim: any) => ({
        ...trim,
        priceNew: typeof trim.priceNew === 'number' ? trim.priceNew : 0,
        priceUsed: typeof trim.priceUsed === 'number' ? trim.priceUsed : 0
      }));
        }

        normalizeReportPricing({ verdict, details }, `llm:${query}`);

        /**
         * Calculate confidence score for report data
         * Helps users understand data reliability
         */
        const calculateDataConfidence = (
      carName: string,
      motData: any,
      financialData: any,
      tcoData: any,
      faultImpact: number,
      isEVCar: boolean
        ): { overall: string; score: number; details: string[] } => {

      let score = 40; // Start at 40 (AI baseline)
      const confidenceDetails: string[] = [];

      // Real MOT data available (+25 points)
      if (motData?.dataSource === 'DVSA_API' && motData?.totalTests > 20) {
        score += 25;
        confidenceDetails.push(`✅ Real MOT data (${motData.totalTests} tests)`);
      } else if (motData?.passRate) {
        score += 10;
        confidenceDetails.push('⚠️ Estimated MOT data');
      }

      // Known faults checked (+15 points if faults found, +10 if checked but none found)
      if (faultImpact > 0) {
        score += 15;
        confidenceDetails.push(`⚠️ ${faultImpact.toFixed(0)}% depreciation penalty for known faults`);
      } else if (typeof faultImpact === 'number') {
        score += 10;
        confidenceDetails.push('✅ No known critical faults found');
      }

      // Real MPG data available (+10 points)
      if (tcoData?.dataSource === 'HONEST_JOHN' && tcoData?.realMPG > 0) {
        score += 10;
        confidenceDetails.push(`✅ Real-world MPG: ${tcoData.realMPG.toFixed(1)} mpg`);
      }

      // Market pricing data (+10 points)
      if (financialData?.depreciationPct && financialData?.dataSource === 'AUTOTRADER') {
        score += 10;
        confidenceDetails.push('✅ Real market pricing data');
      } else {
        confidenceDetails.push('⚠️ AI-estimated pricing');
      }

      // EV-specific scoring
      if (isEVCar) {
        const evSpecs = getEVSpecs(carName);
        if (evSpecs) {
          // We have real battery/thermal data from the dataset
          score += 10;
          confidenceDetails.push(`✅ EV battery data: ${evSpecs.batteryKwh ?? '?'}kWh, ${evSpecs.thermal}-cooled, ${evSpecs.degradationPctPerYear}%/yr degradation`);
          if (evSpecs.thermal === 'air') {
            score -= 15;
            confidenceDetails.push('⚠️ Air-cooled battery — high degradation risk, battery health check essential');
          } else if (evSpecs.thermal === 'passive') {
            score -= 8;
            confidenceDetails.push('⚠️ Passively cooled battery — moderate degradation risk');
          }
        } else {
          score -= 5;
          confidenceDetails.push('⚠️ Electric vehicle (limited long-term UK battery data)');
        }
      }

      // Battery-size-aware EV depreciation
      if (isEVCar && financialData?.evDepreciationAdjustment) {
        score += 5;
        confidenceDetails.push('✅ Battery-size-aware EV depreciation');
      }

      // New-to-UK-market brand penalty (limited DVSA MOT history)
      const newUKBrands = ['byd', 'omoda', 'jaecoo', 'xpeng', 'nio', 'leapmotor', 'zeekr'];
      const isNewUKBrand = newUKBrands.some(b => carName.toLowerCase().includes(b));
      if (isNewUKBrand) {
        score -= 15;
        confidenceDetails.push('⚠️ Limited UK market history (brand <3 years in UK — figures are estimates)');
      }

      // Cap score
      score = Math.max(0, Math.min(100, score));

      // Overall rating
      let overall = 'Low';
      if (score >= 75) overall = 'High';
      else if (score >= 55) overall = 'Medium';

      return { overall, score, details: confidenceDetails };
        };

        // Calculate data confidence
        const dataConfidence = calculateDataConfidence(
      query,
      fullData.motData || {},
      fullData.financialData || {},
      fullData.tcoData || {},
      fullData.financialData?.faultDepreciationImpact || 0,
      fullData.fuelType?.toLowerCase().includes('electric') ||
      query.toLowerCase().includes('electric') ||
      query.toLowerCase().includes('tesla') ||
      query.toLowerCase().includes('zoe') ||
      query.toLowerCase().includes('leaf')
        );

        // Add to verdict and details
        verdict.dataConfidence = dataConfidence;
        details.dataConfidence = dataConfidence;

        // Log confidence
        console.log(`📊 Data Confidence: ${dataConfidence.overall} (${dataConfidence.score}/100)`);
        dataConfidence.details.forEach(d => console.log(`   ${d}`));

        // Fetch images for listings (non-blocking, but try to get them)
        if (details.listings) {
      // Set URLs first - validate and generate proper URLs
      details.listings = details.listings.map((l: any) => {
        let listingUrl = l.url;
        
        // Validate URL - must be a valid HTTP/HTTPS URL and not generic/placeholder
        const isValidUrl = listingUrl && 
                           listingUrl.length >= 10 && 
                           (listingUrl.startsWith('http://') || listingUrl.startsWith('https://')) &&
                           !isGenericOrInvalidUrl(listingUrl);
        
        if (!isValidUrl) {
          // Generate a proper URL based on source
          listingUrl = getSourceUrl(l.source || 'AutoTrader', query, l.title);
        }
        
        return {
          ...l,
          image: undefined, // Will be fetched by component or in background
          url: listingUrl
        };
      });
      
      // Use cached model image for all listings — instant, no extra network requests
      const modelImageUrl = getCarImageUrl(query);
      if (modelImageUrl) {
        details.listings.forEach((_l: any, idx: number) => {
          if (details.listings[idx]) details.listings[idx].image = modelImageUrl;
        });
      }
        }

        const endTime = Date.now();
        const totalDuration = endTime - startTime;
        const apiDuration = endTime - apiStartTime;
        const seconds = (totalDuration / 1000).toFixed(1);
        const apiSeconds = (apiDuration / 1000).toFixed(1);
    
        performanceStats.loadTimes.push(totalDuration);
    
        console.log(`[Performance] ✅ Combined report completed in ${seconds}s (total: ${totalDuration}ms, API: ${apiDuration}ms)`);
        console.log(`[Performance] 📊 Stats: ${performanceStats.cacheHits.total} cache hits, ${performanceStats.cacheMisses} misses, ${performanceStats.llmApiCalls} API calls`);
    
        // Warn if it's taking too long
        if (totalDuration > 10000) {
      console.warn(`[Performance] ⚠️ Report generation took ${seconds}s - this is slower than expected. Consider checking API status.`);
        }

        // EV filter — strip ICE maintenance terms from full-EV reports
        const ftLower = (verdict.keyStats?.fuelType || '').toLowerCase();
        if (ftLower.includes('electric') && !ftLower.includes('hybrid')) {
          const EV_ICE_TERMS = ['oil change','engine oil','oil filter','spark plug','timing belt','cambelt','timing chain','fuel filter','exhaust system','catalytic converter','air filter','fuel injector'];
          // Filter runningCosts text
          if (verdict.recommendation?.runningCosts) {
            let rc = verdict.recommendation.runningCosts;
            for (const term of EV_ICE_TERMS) {
              rc = rc.replace(new RegExp(`[^.!?]*\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b[^.!?]*[.!?]\\s*`, 'gi'), '');
            }
            verdict.recommendation.runningCosts = rc.trim();
          }
          // Filter commonIssues — remove any item mentioning ICE maintenance
          if (verdict.recommendation?.commonIssues) {
            verdict.recommendation.commonIssues = verdict.recommendation.commonIssues.filter(
              (issue: string) => !EV_ICE_TERMS.some(term => issue.toLowerCase().includes(term))
            );
          }
        }

        // Cache both separately and combined. Reg-specific reports must never
        // overwrite model-level cache entries: their year/mileage/MOT context is
        // deliberately narrower than a generic car report.
        const writeCacheKey = isRegSpecific ? cacheKey : normalizedQuery;
        verdictCache.set(writeCacheKey, verdict);
        detailsCache.set(writeCacheKey, details);
        combinedCache.set(writeCacheKey, { verdict, details });

        // Save to localStorage
        saveCacheToStorage();

        return { verdict, details };
      } catch (apiError: any) {
        console.error("❌ Error in OpenRouter API call:", apiError);
        throw apiError;
      }
    } catch (error: any) {
      console.error("❌ Error fetching combined car report:", error);
      console.error("Error details:", {
        name: error?.name,
        message: error?.message,
        status: error?.status,
        code: error?.code,
        stack: error?.stack
      });

      // Provide more specific error messages
      if (/api[_ ]?key/i.test(error?.message || "") || error?.status === 401) {
        throw new Error("Service authentication failed. Please try again later or contact support.");
      }
      if (error?.status === 429) {
        throw new Error("Too many requests. Please wait a moment and try again.");
      }
      if (error?.status === 400) {
        throw new Error("We couldn't process your search. Try a different car model.");
      }
      if (error?.status === 503 || error?.status === 500) {
        throw new Error("Our service is temporarily down. Please try again in a few minutes.");
      }

      const detail = (error?.message || "unknown").slice(0, 120);
      throw new Error(`Something went wrong (${detail}). Please try again or search for a different car.`);
    } finally {
      // Clean up in-flight request
      inFlightRequests.delete(cacheKey);
    }
  })();

  // Store promise before it starts executing
  inFlightRequests.set(cacheKey, requestPromise);

  return requestPromise;
};

// Fallback images if API fails - Using Unsplash URLs (Pexels blocked by CORS on localhost)
const FALLBACK_IMAGES = [
  "https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&q=80&w=800",
  "https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?auto=format&fit=crop&q=80&w=800",
  "https://images.unsplash.com/photo-1503376763036-066120622c74?auto=format&fit=crop&q=80&w=800",
  "https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&q=80&w=800",
];

const getRandomFallbackImage = () => {
  const index = Math.floor(Math.random() * FALLBACK_IMAGES.length);
  return FALLBACK_IMAGES[index];
};

// Curated search terms for popular car models (most accurate)
// These use highly specific search terms that return accurate results
const CURATED_CAR_SEARCH_TERMS: Record<string, string[]> = {
  'suzuki swift': ['suzuki swift hatchback', 'suzuki swift car', 'suzuki swift 2020'],
  'toyota yaris': ['toyota yaris hatchback', 'toyota yaris car', 'toyota yaris hybrid', 'toyota yaris 2024'],
  'toyota camry': ['toyota camry sedan', 'toyota camry 2024', 'toyota camry hybrid', 'toyota camry car'],
  'toyota corolla': ['toyota corolla sedan', 'toyota corolla 2024', 'toyota corolla hybrid', 'toyota corolla hatchback'],
  'toyota rav4': ['toyota rav4 suv', 'toyota rav4 2024', 'toyota rav4 hybrid', 'toyota rav4 adventure'],
  'toyota highlander': ['toyota highlander suv', 'toyota highlander 2024', 'toyota highlander hybrid'],
  'toyota 4runner': ['toyota 4runner suv', 'toyota 4runner 2024', 'toyota 4runner off road'],
  'toyota tacoma': ['toyota tacoma truck', 'toyota tacoma 2024', 'toyota tacoma pickup'],
  'toyota tundra': ['toyota tundra truck', 'toyota tundra 2024', 'toyota tundra pickup'],
  'toyota prius': ['toyota prius hybrid', 'toyota prius 2024', 'toyota prius car'],
  'toyota c-hr': ['toyota c-hr suv', 'toyota c-hr crossover', 'toyota chr'],
  'toyota bz4x': ['toyota bz4x electric', 'toyota bz4x suv', 'toyota bz4x ev'],
  'toyota land cruiser': ['toyota land cruiser suv', 'toyota land cruiser 2024'],
  'toyota supra': ['toyota supra sports car', 'toyota supra 2024', 'toyota gr supra'],
  'toyota gr86': ['toyota gr86', 'toyota gr86 sports car', 'toyota gr86 2024'],
  'tesla model 3': ['tesla model 3 sedan', 'tesla model 3 electric car', 'tesla model 3'],
  'honda civic': ['honda civic sedan', 'honda civic car', 'honda civic hatchback'],
  'ford puma': ['ford puma suv', 'ford puma crossover', 'ford puma car'],
  'bmw 3 series': ['bmw 3 series sedan', 'bmw 3 series car', 'bmw 330i'],
};

// Helper to normalize car name for matching
const normalizeCarName = (name: string): string => {
  return name.toLowerCase().trim();
};

// Helper to build highly specific search queries
const buildSpecificQueries = (make: string, model: string, fullName: string): string[] => {
  const queries: string[] = [];
  
  // Most specific first - exact model match
  if (model) {
    queries.push(`${make} ${model} car`); // e.g., "BMW 3 Series car"
    queries.push(`${make} ${model} sedan`); // e.g., "BMW 3 Series sedan"
    queries.push(`${make} ${model} vehicle`); // e.g., "BMW 3 Series vehicle"
    queries.push(`${fullName} car`); // e.g., "BMW 3 Series car" (full)
  }
  
  // Model-specific variations
  if (model.includes('series')) {
    const seriesNum = model.match(/\d+/)?.[0];
    if (seriesNum) {
      queries.push(`${make} ${seriesNum} series car`); // e.g., "BMW 3 series car"
    }
  }
  
  // Less specific fallbacks
  queries.push(`${make} ${model}`); // e.g., "BMW 3 Series"
  queries.push(`${fullName}`); // e.g., "BMW 3 Series"
  
  return queries;
};

// Score image relevance based on title/description
const scoreImageRelevance = (image: any, make: string, model: string, fullName: string): number => {
  const text = `${image.alt || ''} ${image.photographer || ''}`.toLowerCase();
  const makeLower = make.toLowerCase();
  const modelLower = model.toLowerCase();
  const fullNameLower = fullName.toLowerCase();
  
  let score = 0;
  
  // Exact matches get highest score
  if (text.includes(fullNameLower)) score += 10;
  if (text.includes(makeLower) && text.includes(modelLower)) score += 8;
  if (text.includes(makeLower)) score += 5;
  if (text.includes(modelLower)) score += 3;
  
  // Penalize generic terms
  if (text.includes('generic') || text.includes('stock')) score -= 2;
  
  return score;
};

// Function to fetch image from multiple sources with improved accuracy
export const fetchCarImage = async (query: string): Promise<string | null> => {
  // Check cache first - but always bypass cache to get fresh scraped images
  const normalizedQuery = normalizeCarName(query);
  // Skip cache check to always fetch fresh scraped images
  // if (imageCache.has(normalizedQuery)) {
  //   return imageCache.get(normalizedQuery)!;
  // }

  // Strategy 0: Try local scraped images first (HIGHEST PRIORITY)
  try {
    const backendUrl = envTrim(import.meta.env?.VITE_BACKEND_URL) || envTrim(typeof process !== 'undefined' ? process.env.VITE_BACKEND_URL : '') || 'http://localhost:3001/api';
    const imageLookupName = query.split('(')[0].trim() || query;
    const dbImageUrl = `${backendUrl}/car-image/${encodeURIComponent(imageLookupName)}`;

    const dbResponse = await fetch(dbImageUrl, {
      method: 'GET',
      headers: { 'Accept': 'image/*' },
      cache: 'no-cache' // Force fresh fetch, bypass browser cache
    });

    if (dbResponse.ok) {
      const imageSource = dbResponse.headers.get('X-Image-Source');

      // Create a blob URL from the response
      const blob = await dbResponse.blob();
      const blobUrl = URL.createObjectURL(blob);

      // Cache the blob URL
      imageCache.set(normalizedQuery, blobUrl);

      console.log(`[Image] ✅ Found scraped image for "${query}" from ${imageSource}`);
      return blobUrl;
    }
  } catch (error) {
    // Scraped image not available, continue to Unsplash fallback
    console.log(`[Image] ⚠️ Scraped image not available for "${query}", using Unsplash fallback`);
  }

  // If scraped image not found, skip Pexels/other APIs and go straight to Unsplash fallback
  
  try {
    
    // Extract make and model first (needed for scoring)
    const parts = query.trim().split(/\s+/);
    const make = parts[0];
    const model = parts.slice(1).join(' ');
    
    // Strategy 0: Use curated search terms for known models (most accurate)
    const PEXELS_KEY = import.meta.env.VITE_PEXELS_API_KEY;
    const pexelsAttempts = pexelsFailedAttempts.get(normalizedQuery) || 0;
    const shouldTryPexels = pexelsAttempts < MAX_PEXELS_RETRIES;
    const curatedTerms = CURATED_CAR_SEARCH_TERMS[normalizedQuery];
    if (curatedTerms && PEXELS_KEY && shouldTryPexels) {
      // Try curated terms first with Pexels
      for (const term of curatedTerms) {
        try {
          const pexelsResponse = await fetch(
            `https://api.pexels.com/v1/search?query=${encodeURIComponent(term)}&per_page=3&orientation=landscape`,
            {
              headers: { Authorization: PEXELS_KEY }
            }
          );
          if (pexelsResponse.ok) {
            const pexelsData = await pexelsResponse.json();
            if (pexelsData.photos && pexelsData.photos.length > 0) {
              // Score and return best match
              const scored = pexelsData.photos.map((photo: any) => ({
                photo,
                score: scoreImageRelevance(photo, make, model, query)
              }));
              scored.sort((a, b) => b.score - a.score);
              const best = scored[0].photo;
              const imageUrl = best.src.large || best.src.medium || best.src.original;
              // Cache successful Pexels URLs
              imageCache.set(normalizedQuery, imageUrl);
              return imageUrl;
            }
          }
          } catch (err) {
            // Track failed attempts per query instead of global blocking
            if (err?.message?.includes('NetworkError') || err?.message?.includes('Failed to fetch')) {
              pexelsFailedAttempts.set(normalizedQuery, (pexelsFailedAttempts.get(normalizedQuery) || 0) + 1);
            }
            continue;
          }
      }
    }
    
    // Build highly specific search queries
    const searchQueries = buildSpecificQueries(make, model, query);
    
    // Strategy 1: Try Pexels API with multiple queries and scoring
    if (PEXELS_KEY && shouldTryPexels) {
      try {
        // Try each query and collect all results
        const allResults: Array<{ photo: any; score: number; query: string }> = [];
        
        for (const searchQuery of searchQueries.slice(0, 3)) { // Try top 3 most specific
          try {
            const pexelsResponse = await fetch(
              `https://api.pexels.com/v1/search?query=${encodeURIComponent(searchQuery)}&per_page=5&orientation=landscape`,
              {
                headers: { Authorization: PEXELS_KEY }
              }
            );
            
            if (pexelsResponse.ok) {
              const pexelsData = await pexelsResponse.json();
              if (pexelsData.photos && pexelsData.photos.length > 0) {
                // Score each photo for relevance
                pexelsData.photos.forEach((photo: any) => {
                  const score = scoreImageRelevance(photo, make, model, query);
                  allResults.push({ photo, score, query: searchQuery });
                });
              }
            }
          } catch (err) {
            // Track failed attempts per query instead of global blocking
            if (err?.message?.includes('NetworkError') || err?.message?.includes('Failed to fetch')) {
              pexelsFailedAttempts.set(normalizedQuery, (pexelsFailedAttempts.get(normalizedQuery) || 0) + 1);
            }
            continue; // Try next query
          }
        }
        
        // Sort by score and return the best match
        if (allResults.length > 0) {
          allResults.sort((a, b) => b.score - a.score);
          const bestMatch = allResults[0].photo;
          const imageUrl = bestMatch.src.large || bestMatch.src.medium || bestMatch.src.original;
          // Cache successful Pexels URLs
          imageCache.set(normalizedQuery, imageUrl);
          return imageUrl;
        }
      } catch (pexelsError) {
        console.warn("Pexels API failed, trying alternatives");
      }
    }

    // Strategy 2: Try Unsplash API with specific queries
    const UNSPLASH_KEY = import.meta.env.VITE_UNSPLASH_ACCESS_KEY;
    if (UNSPLASH_KEY) {
      try {
        // Try the most specific query first
        const bestQuery = searchQueries[0];
        const unsplashResponse = await fetch(
          `https://api.unsplash.com/search/photos?query=${encodeURIComponent(bestQuery)}&per_page=5&orientation=landscape`,
          {
        headers: {
              'Authorization': `Client-ID ${UNSPLASH_KEY}`
            }
          }
        );
        
        if (unsplashResponse.ok) {
          const unsplashData = await unsplashResponse.json();
          if (unsplashData.results && unsplashData.results.length > 0) {
            // Score and pick best match
            const scored = unsplashData.results.map((result: any) => ({
              result,
              score: scoreImageRelevance(result, make, model, query)
            }));
            scored.sort((a, b) => b.score - a.score);
            const imageUrl = scored[0].result.urls.regular || scored[0].result.urls.small;
            // Cache successful Unsplash URLs
            imageCache.set(normalizedQuery, imageUrl);
            return imageUrl;
          }
        }
      } catch (unsplashError) {
        console.warn("Unsplash API failed, using fallback");
      }
    }

    // No real image found — return null so CarImage shows gray skeleton instead of a random generic car
    console.log(`No real image found for ${query}, returning null`);
    return null;

  } catch (error) {
    console.error("Image fetch failed", error);
    return null;
  }
};


// OPTIMIZED: Keep old functions but add optimized versions
// 1. Fetch Verdict (Left Column) - OPTIMIZED with shorter prompt
export const fetchCarVerdict = async (query: string): Promise<VerdictData> => {
  const client = ensureAI();
  if (!client) {
    throw new Error("Service temporarily unavailable. Please try again later.");
  }

  const normalizedQuery = query.toLowerCase().trim();

  if (verdictCache.has(normalizedQuery)) {
    return verdictCache.get(normalizedQuery)!;
  }

  try {
    const startTime = Date.now();
  const response = await client.models.generateContent({
    model: model,
      contents: `You're helping someone buy a used car in the UK. Car: "${query}".

Write like you're texting a mate who's asking for car advice - keep it simple and friendly. No corporate speak or jargon.

Give me JSON with:
- What they should realistically pay (aim for 5-10% below the asking price if possible)
- Best year to go for
- Which version/trim is the best deal
- Mileage sweet spot (narrow range like "40k-50k miles", not vague like "30k-60k")
- Max previous owners that's sensible
- Why this car's decent (plain English - "it's reliable and won't cost a fortune")
- Why this particular version/trim
- Real running costs (mpg, tax band, insurance group — do NOT quote a specific fuel price per litre, the app calculates this live)
- 3 other cars worth looking at
- Things to check when you see it

IMPORTANT:
- Mileage: Be specific, 10k-15k mile range max (e.g., "40,000-50,000 miles")
- For reliable makes (Toyota, Honda, Lexus, Mazda, Subaru): Mention they handle high mileage well, often 100k+ with proper care
- Talk like a human: "This one's great because..." not "This vehicle demonstrates superior..."

JSON only.`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          makeModel: { type: Type.STRING },
          year: { type: Type.INTEGER },
          keyStats: {
            type: Type.OBJECT,
            properties: {
              mpg: { type: Type.STRING },
              horsepower: { type: Type.STRING },
              safetyRating: { type: Type.STRING },
              reliabilityScore: { type: Type.STRING }
            }
          },
          recommendation: {
            type: Type.OBJECT,
            properties: {
              bestValueYear: { type: Type.STRING },
              idealTrim: { type: Type.STRING },
              idealMileage: { type: Type.STRING },
              maxOwners: { type: Type.NUMBER },
              targetPrice: { type: Type.NUMBER },
              buyWhere: { type: Type.ARRAY, items: { type: Type.STRING } },
              modelReasoning: { type: Type.STRING },
              trimReasoning: { type: Type.STRING },
              priceAnalysis: { type: Type.STRING },
              runningCosts: { type: Type.STRING },
              commonIssues: { type: Type.ARRAY, items: { type: Type.STRING } },
              alternatives: { type: Type.ARRAY, items: { type: Type.STRING } },
              references: { type: Type.ARRAY, items: { type: Type.STRING } }
            }
          }
        },
        required: ["makeModel", "year", "keyStats", "recommendation"]
      }
    }
  });

  if (!response.text) throw new Error("No verdict data received");
    
    let data: VerdictData;
    try {
      data = JSON.parse(response.text) as VerdictData;
    } catch (parseError) {
      console.error("Failed to parse verdict JSON:", response.text);
      throw new Error("Invalid JSON response from API");
    }

    // Validate required fields
    if (!data.recommendation || typeof data.recommendation.targetPrice !== 'number') {
      console.warn("Missing targetPrice in verdict data:", data);
      if (!data.recommendation) {
        data.recommendation = {} as any;
      }
      if (typeof data.recommendation.targetPrice !== 'number') {
        data.recommendation.targetPrice = 0;
      }
    }

    // Grounded call — fetch real source URLs for known faults (best-effort, parallel to caching)
    try {
      const groundedResponse = await client.models.generateContent({
        model: model,
        contents: `Known faults, common problems and reliability issues for the ${query} in the UK.`,
        config: {
          tools: [{ googleSearch: {} }],
        }
      });
      const chunks = (groundedResponse.candidates?.[0]?.groundingMetadata as any)?.groundingChunks ?? [];
      const sourceUrls: string[] = chunks
        .map((chunk: any) => chunk.web?.uri as string | undefined)
        .filter((uri): uri is string => typeof uri === 'string' && (uri.startsWith('http://') || uri.startsWith('https://')));
      if (sourceUrls.length > 0) {
        data.recommendation.references = [...new Set(sourceUrls)].slice(0, 5);
      }
    } catch (groundingError) {
      console.warn('[Grounding] Failed to fetch sources, skipping:', groundingError);
    }

    const endTime = Date.now();
    console.log(`[Performance] Verdict fetched in ${endTime - startTime}ms`);

  verdictCache.set(normalizedQuery, data);
  return data;
  } catch (error: any) {
    console.error("Error fetching car verdict:", error);
    if (error.message?.includes("API key") || error.message?.includes("Service temporarily unavailable")) {
      throw error; // Pass through user-friendly message
    }
    throw new Error("We couldn't analyze this car. Please try a different model.");
  }
};

// 2. Fetch Details (Right Column)
export const fetchCarDetails = async (query: string): Promise<DetailsData> => {
  const client = ensureAI();
  if (!client) {
    throw new Error("Service temporarily unavailable. Please try again later.");
  }

  const normalizedQuery = query.toLowerCase().trim();

  if (detailsCache.has(normalizedQuery)) {
    return detailsCache.get(normalizedQuery)!;
  }

  try {
    const startTime = Date.now();
  const response = await client.models.generateContent({
    model: model,
      contents: `You're helping someone figure out if this is a good deal on a used car in the UK. Car: "${query}".

Keep it simple and friendly - explain things in plain English.

Give me JSON with:
- Future depreciation curve: Show what this car will be worth from 2026 through 2030. Start "2026" at the current market value (what buyers pay today), then project "2027", "2028", "2029", "2030". Buyers want to see future resale value, not historical depreciation from when the car was new.
- How much value it's already lost since new (for context)
- Roughly how much it'll lose per year going forward from 2026
- Why now's a decent time to buy (or not)
- Top 3 versions/trims with ACCURATE January 2026 UK market prices (check real AutoTrader listings for this car - don't overestimate!)
- For each trim, show: trim name (e.g., "Icon Tech"), typical used price for 2019-2020 models, and key features
- 3 realistic listings you might actually find (use sites like Cinch, Motorway, AutoTrader, CarGurus)

PRICING ACCURACY (January 2026):
⚠️ CRITICAL: AI consistently overestimates used car prices by 20-30%. You MUST use LOWER values than your initial estimate.

**EV PRICING REALITY CHECK:**
- 2020 Tesla Model 3 Long Range: £18,000-£22,000 (NOT £25,000-£30,000)
- 2019 Renault Zoe: £8,000-£11,000 (NOT £13,000-£15,000)
- 2021 VW ID.3: £16,000-£20,000 (NOT £22,000-£26,000)

Why prices are lower:
- Tesla 30% price cuts in 2023-2024 crashed used EV market
- Battery degradation concerns (5+ year old EVs)
- Rapid tech advancement (new EVs have 800km range vs 250km old)
- Economic pressures forcing lower dealer prices

**VERIFICATION STEPS:**
1. Check real AutoTrader/Motorway listings for this exact car
2. Reduce your estimate by 20% if it's an EV aged 4+ years
3. Use SPECIFIC trim names (e.g., "Long Range", "Standard Range Plus")
4. Price differences between trims: £1,000-£3,000 max
5. When uncertain, always estimate LOWER

Write naturally - "It's lost about X% already" not "Depreciation analysis indicates..."

JSON only.`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          trims: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                priceNew: { type: Type.NUMBER },
                priceUsed: { type: Type.NUMBER },
                features: { type: Type.ARRAY, items: { type: Type.STRING } }
              }
            }
          },
          depreciationAnalysis: {
            type: Type.OBJECT,
            properties: {
              curve: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    year: { type: Type.STRING },
                    value: { type: Type.NUMBER },
                    percentage: { type: Type.NUMBER }
                  }
                }
              },
              totalValueLostPercent: { type: Type.NUMBER },
              annualProjectedLoss: { type: Type.NUMBER },
              sweetSpotReasoning: { type: Type.STRING }
            }
          },
          listings: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                price: { type: Type.NUMBER },
                mileage: { type: Type.NUMBER },
                location: { type: Type.STRING },
                url: { type: Type.STRING },
                condition: { type: Type.STRING, enum: ["Excellent", "Good", "Fair"] },
                source: { type: Type.STRING, enum: ["AutoTrader", "Cinch", "Motorway", "PistonHeads", "Cazoo", "eBay Motors"] }
              }
            }
          }
        },
        required: ["trims", "depreciationAnalysis", "listings"]
      }
    }
  });

  if (!response.text) throw new Error("No details data received");
  
  let data: DetailsData;
  try {
    data = JSON.parse(response.text) as DetailsData;
  } catch (parseError) {
    console.error("Failed to parse details JSON:", response.text);
    throw new Error("Invalid JSON response from API");
  }

  // Validate and fix listings prices
  if (data.listings) {
    data.listings = data.listings.map(listing => ({
      ...listing,
      price: typeof listing.price === 'number' ? listing.price : 0
    }));
  }

  // Validate and fix trim prices
  if (data.trims) {
    data.trims = data.trims.map(trim => ({
      ...trim,
      priceNew: typeof trim.priceNew === 'number' ? trim.priceNew : 0,
      priceUsed: typeof trim.priceUsed === 'number' ? trim.priceUsed : 0
    }));
  }

    // OPTIMIZED: Don't block on images - return listings immediately, fetch images in background
    if (data.listings) {
      data.listings = data.listings.map((l) => {
        let listingUrl = l.url;
        
        // Validate URL - must be a valid HTTP/HTTPS URL and not generic/placeholder
        const isValidUrl = listingUrl && 
                           listingUrl.length >= 10 && 
                           (listingUrl.startsWith('http://') || listingUrl.startsWith('https://')) &&
                           !isGenericOrInvalidUrl(listingUrl);
        
        if (!isValidUrl) {
          // Generate a proper URL based on source
          listingUrl = getSourceUrl(l.source || 'AutoTrader', query, l.title);
        }
        
        return {
          ...l,
          image: undefined, // Will be fetched by component on demand
          url: listingUrl
        };
      });
    
    // Use cached model image for all listings — instant, no extra network requests
    const modelImageUrl = getCarImageUrl(query);
    if (modelImageUrl) {
      data.listings.forEach((_l, idx) => {
        if (data.listings[idx]) data.listings[idx].image = modelImageUrl;
      });
    }
  }

    const endTime = Date.now();
    console.log(`[Performance] Details fetched in ${endTime - startTime}ms`);

  detailsCache.set(normalizedQuery, data);
  return data;
  } catch (error: any) {
    console.error("Error fetching car details:", error);
    if (error.message?.includes("API key") || error.message?.includes("Service temporarily unavailable")) {
      throw error; // Pass through user-friendly message
    }
    throw new Error("We couldn't load market data for this car. Please try again.");
  }
};
