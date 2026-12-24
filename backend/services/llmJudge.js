import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { createOpenRouterCompatibleClient, getOpenRouterModel } from '../utils/openRouterCompat.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
dotenv.config({ path: join(__dirname, '..', '..', '.env') });
dotenv.config({ path: join(__dirname, '..', '.env') });

const apiKey = process.env.OPENROUTER_API_KEY
            || process.env.VITE_OPENROUTER_API_KEY;

let ai = null;
if (apiKey) {
  try { ai = createOpenRouterCompatibleClient(apiKey); }
  catch (err) { console.error('llmJudge: failed to init OpenRouter:', err.message); }
}

const MODEL = process.env.OPENROUTER_JUDGE_MODEL || getOpenRouterModel();
const CACHE_FILE = join(__dirname, '..', 'data', 'precomputed', 'llm-judge-cache.json');
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const loadCache = () => {
  try {
    if (!existsSync(CACHE_FILE)) return {};
    return JSON.parse(readFileSync(CACHE_FILE, 'utf8'));
  } catch {
    return {};
  }
};

const saveCache = (cache) => {
  try {
    if (!existsSync(dirname(CACHE_FILE))) mkdirSync(dirname(CACHE_FILE), { recursive: true });
    writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2), 'utf8');
  } catch (err) {
    console.warn('llmJudge: cache write failed:', err.message);
  }
};

const cacheKey = (car) => {
  const gen = car.generation?.code || car.reliabilityBreakdown?.generation?.code || 'unknown';
  return `${car.name}::${gen}`;
};

/**
 * LLM judge — last-mile sanity check on carousel picks.
 *
 * Uses Gemini 2.5 with Google Search grounding to independently assess whether
 * a proposed "best used car" recommendation holds up against real UK source
 * material (Parkers, What Car?, AutoExpress, Honest John, owner forums).
 *
 * Returns a per-car verdict with cited evidence. Callers should ONLY drop cars
 * with `verdict = "avoid"` when `citationsCount > 0` — a verdict without
 * citations is just another hallucination, and dropping on it would undo the
 * whole point of having a grounded judge.
 *
 * Input:  array of scored cars (post-eligibility-gate)
 * Output: array of { name, genCode, verdict, knownIssues, cautionFlags, citations, confidence, reasoning }
 */
export const judgeTopCars = async (cars) => {
  if (!ai || !cars || cars.length === 0) return [];

  const cache = loadCache();
  const now = Date.now();
  const verdicts = [];
  const toFetch = [];

  for (const car of cars) {
    const key = cacheKey(car);
    const cached = cache[key];
    if (cached && (now - cached.timestamp) < CACHE_TTL_MS) {
      verdicts.push(cached.verdict);
    } else {
      toFetch.push(car);
    }
  }

  if (toFetch.length === 0) {
    console.log(`🧑‍⚖️ LLM judge: all ${cars.length} cars served from cache`);
    return verdicts;
  }

  console.log(`🧑‍⚖️ LLM judge: evaluating ${toFetch.length} cars (${verdicts.length} from cache)...`);

  // Build a batched prompt. Grounding works better on focused queries, so we
  // scope the request to one car at a time within a batch loop rather than
  // asking Gemini to search 12 cars simultaneously.
  for (const car of toFetch) {
    try {
      const fresh = await judgeSingleCar(car);
      verdicts.push(fresh);
      cache[cacheKey(car)] = { timestamp: now, verdict: fresh };
    } catch (err) {
      console.warn(`🧑‍⚖️ LLM judge failed for ${car.name}: ${err.message}`);
      // No verdict — caller should treat missing as "not judged", not "avoid"
    }
  }

  saveCache(cache);
  return verdicts;
};

// Bracket-counting JSON extractor that handles fenced markdown, trailing
// grounding citation metadata, and strings containing escaped quotes. Returns
// the parsed object, or null if no valid JSON object is found.
const extractJson = (text) => {
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (escape) { escape = false; continue; }
    if (ch === '\\' && inString) { escape = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(text.slice(start, i + 1)); }
        catch { return null; }
      }
    }
  }
  return null;
};

const judgeSingleCar = async (car) => {
  const gen = car.generation || car.reliabilityBreakdown?.generation || {};
  const genLabel = gen.displayName
    ? `${gen.displayName} (${gen.startYear}-${gen.endYear ?? 'current'})`
    : `${gen.startYear ?? '?'}-${gen.endYear ?? 'current'}`;
  const br = car.reliabilityBreakdown || {};
  const cataloguedEvidence = {
    motTests: br.totalTests ?? 0,
    parkersRating: br.parkersRating,
    parkersSource: br.parkersSource,
    knownFaultPenalty: br.knownFaultPenaltyRaw ?? 0,
    ukRecallPenalty: br.ukRecallPenaltyRaw ?? 0,
    nhtsaPenalty: br.nhtsaPenaltyRaw ?? 0,
  };

  const prompt = `You are a conservative safety gate for a UK used-car "Best Buys" list.

  ${car.name} — ${genLabel}

Your ONLY job: decide whether this specific generation should be BLOCKED
because of a documented, authoritative, UK-specific major issue.

DEFAULT IS "recommend". Every popular car has forum complaints; that is NOT a
reason to block. Nearly every modern car has had some recall; that is NOT a
reason to block unless the recall is OPEN and dangerous. Only block on
unambiguous, authoritative evidence.

Return ONLY a JSON object (no markdown):
{
  "verdict": "recommend" | "avoid",
  "confidence": 0.0-1.0,
  "blockingIssues": [{ "issue": "short", "source": "publication name", "url": "URL to the authoritative source" }],
  "reasoning": "one sentence"
}

You may ONLY return "avoid" if ALL of the following are true:
1. You can cite AT LEAST ONE of these authoritative sources with a URL:
   - A currently OPEN DVSA recall (gov.uk/check-vehicle-recall) for this gen.
   - A Which? "Don't Buy" ruling for this specific gen.
   - An explicit "do not buy" / "avoid" verdict from Parkers, What Car,
     Honest John, or AutoExpress for this gen (not just "has issues").
   - A confirmed UK lemon-law buyback or class-action settlement.
2. The issue is genuinely disqualifying (ongoing safety risk, catastrophic
   powertrain failure rate >5% of fleet, fire risk, structural recall).
3. The issue is NOT limited to one model-year that has been fixed under
   warranty or a prior recall.

Do NOT return "avoid" based on:
- Owner-forum anecdotes, YouTube videos, blog posts, or aggregator sites.
- Common wear items (DPF clogs on diesels, hybrid 12V drain, CVT noise, oil
  consumption under 1L/1000mi, infotainment lag, brake/suspension wear).
- Historical recalls that manufacturers have already rectified.
- Generic "reliability concerns" without a specific cited source.
- A single publication's complaint if Parkers/What Car/Honest John rate the
  car average-or-better overall.

If you cannot satisfy ALL of the above: return verdict:"recommend".
If blockingIssues is empty: you MUST return verdict:"recommend".
If every citation source is a forum/blog/aggregator (not an authoritative
publication or DVSA): you MUST return verdict:"recommend".

Keep "reasoning" to one sentence. At most 3 blockingIssues. Under 1200 tokens.`;

  const response = await ai.models.generateContent({
    model: MODEL,
    contents: prompt,
    config: {
      tools: [{ googleSearch: {} }],
      temperature: 0.2,
      maxOutputTokens: 8000,
    }
  });

  const text = response.text?.trim();
  if (!text) throw new Error('empty response');

  // Extract the outer JSON object. Gemini with grounding wraps in fenced
  // markdown and can trail citation metadata after the JSON block. Find the
  // first '{' and the matching '}' by bracket counting so we tolerate both
  // fenced and raw responses.
  const parsed = extractJson(text);
  if (!parsed) throw new Error(`non-JSON response: ${text.slice(0, 160)}`);

  // Filter to citations that LOOK authoritative. A source is considered
  // authoritative if it's DVSA/gov.uk, Which?, Parkers, What Car, Honest John,
  // or AutoExpress — or has a URL on one of those domains. Anything else
  // (forums, blogs, YouTube, aggregators like Copilot/AutoDoc/FixMyCar/Bumper/
  // ClickMechanic/CoPilot/MotorBiscuit/Carly/EnginePatrol/AutoNation) does NOT
  // count as a blocker, regardless of what the model claimed.
  const AUTHORITATIVE = /(gov\.uk|dvsa|which\?|whatcar|what car|autocar\b|auto express|autoexpress|parkers|honest john|honestjohn)/i;
  const rawCitations = Array.isArray(parsed.blockingIssues) ? parsed.blockingIssues : [];
  const citations = rawCitations.filter(i => {
    if (!i || typeof i !== 'object') return false;
    const src = `${i.source ?? ''} ${i.url ?? ''}`;
    return AUTHORITATIVE.test(src);
  });

  // Binary gate. Even if the model says "avoid", downgrade to "recommend"
  // unless we have at least one authoritative blocker. This is the key
  // defence against the LLM over-interpreting forum posts as systemic issues.
  let verdict = parsed.verdict === 'avoid' ? 'avoid' : 'recommend';
  if (verdict === 'avoid' && citations.length === 0) verdict = 'recommend';

  return {
    name: car.name,
    genCode: gen.code ?? null,
    verdict,
    confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.5,
    blockingIssues: citations,
    reasoning: typeof parsed.reasoning === 'string' ? parsed.reasoning : '',
    citationsCount: citations.length,
  };
};

/**
 * Apply judge verdicts to a ranked list. Drops cars where the judge says
 * "avoid" with at least one cited issue and confidence >= 0.7.
 *
 * Key design rule: we require CITED evidence before dropping. Uncited "avoid"
 * verdicts are just the judge hallucinating, which is the exact failure mode
 * we're trying to catch in the scoring — don't replicate it here.
 */
export const applyJudgeVerdicts = (cars, verdicts) => {
  if (!Array.isArray(verdicts) || verdicts.length === 0) return cars;
  const byKey = new Map();
  for (const v of verdicts) {
    const key = `${v.name}::${v.genCode ?? 'unknown'}`;
    byKey.set(key, v);
  }

  const kept = [];
  const dropped = [];
  for (const car of cars) {
    const gen = car.generation || car.reliabilityBreakdown?.generation || {};
    const key = `${car.name}::${gen.code ?? 'unknown'}`;
    const v = byKey.get(key);

    if (v && v.verdict === 'avoid' && v.confidence >= 0.7 && v.citationsCount > 0) {
      console.warn(`🧑‍⚖️ JUDGE DROPS: ${car.name} — ${v.reasoning} [${v.knownIssues.map(i => i.source).join(', ')}]`);
      dropped.push({ car, verdict: v });
    } else {
      // Attach verdict metadata for display/debug
      kept.push({ ...car, judgeVerdict: v || null });
    }
  }

  if (dropped.length > 0) {
    console.log(`\n🧑‍⚖️ LLM Judge Summary:\n   ✅ ${kept.length} cars kept\n   ❌ ${dropped.length} cars dropped (cited high-severity issues)\n`);
  } else {
    console.log(`🧑‍⚖️ LLM Judge: all ${kept.length} cars passed`);
  }
  return kept;
};
