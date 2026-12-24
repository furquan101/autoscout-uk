# Gemini usage in AutoScout

A complete audit of where and how Gemini is called across the codebase.
Written 2026-04-23 after the GCP project `gen-lang-client-0504671216`
suspension, to make the impact surface explicit and to inform any
migration (to a new Gemini key, Claude, or OpenAI).

---

## TL;DR

- **Two separate Gemini surfaces**:
  1. **Frontend** (`services/geminiService.ts`) — actually **routed through OpenRouter** via a Gemini-compatible adapter. Uses `OPENROUTER_API_KEY`, not the suspended Google key. **Unaffected by the suspension.**
  2. **Backend** (`backend/services/*`, `backend/scripts/*`, `scripts/*`) — calls Google's `@google/genai` SDK directly with `GEMINI_API_KEY`. **All broken while the key is suspended / unset.**
- **Default model everywhere**: `gemini-2.5-flash` (backend direct) / `google/gemini-2.5-flash-lite` (frontend via OpenRouter, overridable with `OPENROUTER_MODEL`).
- **Structured output pattern**: every backend call uses `responseMimeType: 'application/json'` with `temperature: 0.2` and `maxOutputTokens: 2000–4000`.
- **Environment variables** in use:
  - `GEMINI_API_KEY` — backend direct calls (suspended).
  - `VITE_GEMINI_API_KEY` — legacy/unused in the current frontend path (frontend goes through OpenRouter). ⚠️ **Security hazard** — any `VITE_`-prefixed secret is shipped in the browser bundle and should be removed.
  - `OPENROUTER_API_KEY` — frontend (alive).
  - `OPENROUTER_MODEL` — optional override for frontend model.

---

## Frontend — via OpenRouter (alive)

### `services/geminiService.ts`

Uses `createOpenRouterCompatibleClient()` from `services/openRouterCompat.ts`. The OpenRouter adapter exposes a `models.generateContent` interface identical to `@google/genai` so the rest of the code reads as if it were calling Gemini directly.

Default model: **`google/gemini-2.5-flash-lite`** (set in `services/openRouterCompat.ts:15`).

**User-facing functions (all exported):**

| Function | Purpose | Call pattern |
|---|---|---|
| `testGeminiAPI()` | Health check ("say OK") | Single call, tiny response |
| `fetchCarReportCombined(query, …)` | Per-car analysis / "Get the verdict" — the main product feature | Large prompt (~5-10k tokens), streaming response |
| `fetchCarImage(query)` | Image URL fallback | Single call |
| `fetchCarVerdict(query)` | Per-car quick verdict | Single call, ~2k output |
| `fetchCarDetails(query)` | Per-car details | Single call, ~2k output |

Plus utility: `callWithRetry()` wraps calls with a 45s timeout and one automatic retry.

**Pages that consume these:**
- `pages/CarPage.tsx` — uses `fetchCarReportCombined`, `fetchCarVerdict`, `fetchCarDetails` when a user clicks "Get the verdict" on a specific car.
- `pages/HomePage.tsx` — does **not** call Gemini. Top-12 carousel reads `data/weekly-recommendations.json` statically at build time.
- Budget pages — same, JSON-static, no live calls.

### `services/openRouterCompat.ts`

The Gemini-shaped adapter. Translates `{ model, contents, config }` into an OpenRouter Chat Completions request.

Key configuration:
```ts
const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_OPENROUTER_MODEL = "google/gemini-2.5-flash-lite";
const OPENROUTER_API_KEY = readEnv("OPENROUTER_API_KEY") || readEnv("VITE_OPENROUTER_API_KEY");
```

Swapping the frontend to Claude/GPT requires only changing `OPENROUTER_MODEL` (OpenRouter supports both) — no code change.

---

## Backend — direct Google SDK (suspended)

All of these use `new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })` and call `ai.models.generateContent({ model: 'gemini-2.5-flash', … })`. All currently broken.

### `backend/services/reliabilityDataService.js` — **2 call sites**

Used by: `carRankingService.js` during weekly regeneration.

- **`getReliabilityRatings(carNames)`** (line 39): Batched call asking Gemini for 0-10 reliability scores across 20–150 cars at a time. Prompt references JD Power, WhatCar, Which?, Warranty Direct. Expected JSON: `[{carName, reliabilityScore, reliabilityRating, commonIssues, reputation, dataSource}]`.
- **`getEnhancedReliabilityScores(carNames)`** (line 177): Similar but richer — includes defect rates and confidence scores.

Config: `responseMimeType: 'application/json'`, `temperature: 0.2`, `maxOutputTokens: 3000`.

### `backend/services/ukSalesDataService.js` — **2 call sites**

Used by: `carRankingService.js` to augment popularity scoring.

- **`getUKSalesData(carNames)`** (line 84): Asks Gemini for UK sales volume and popularity ranking per car.
- **`getEnhancedUKPopularityScores(carNames)`** (line 163): Adds market share and ranking-by-segment.

Config: `responseMimeType: 'application/json'`, `temperature: 0.2–0.3`, `maxOutputTokens: 2000–3000`.

### `backend/services/tcoEngine.js` — **1 call site**

Used by: `carRankingService.js` per car during TCO scoring.

- Line 575: TCO data fallback. When Honest John MPG scraping fails (see two-phase lookup in `calculateTCOScore()`), the code falls through to Gemini for a real-MPG estimate. Affects cars not in the EEA WLTP dataset or missing from Honest John.

Config: `responseMimeType: 'application/json'`, `temperature: 0.2`, `maxOutputTokens: 3000`.

### `backend/services/reliabilityEngine.js` — **1 call site**

- Line 833: `fetchMOTData(carNames)`. Fallback when real DVSA MOT data (via `motPassRates.json` and `motFailureReasons.json`) has no entry for a model. Asks Gemini for an estimated MOT pass rate with failure breakdown.

Config: same as above.

### `backend/services/financialEngine.js` — **1 call site**

- Line 1389: Used inside `calculateFinancialScore()` for cars without a Parkers-scraped depreciation profile. Asks Gemini for a percentage depreciation and current market value for a given car/year.

Config: same as above. Has a **fallback** — if Gemini returns a percentage outside the sanity-checked 20-80% range, the code silently substitutes a deterministic calibrated estimate (`comparePrices.cjs` benchmark), so this isn't a hard failure.

### `backend/services/geminiValidator.js` — **6 call sites**

Used by: `carRankingService.js` at the end of `getTopCars()` pipeline (now conditionally skipped when database candidates are pre-validated).

- **`validateCarsWithGemini(cars)`** (line 81) — validates whether scraped car names are real UK market cars.
- **`validateDisplayCarsWithGemini(cars)`** (line 366) — final sanity pass before persisting to `weekly-recommendations.json`.
- **`enhanceCarsWithGemini(topCars)`** (line 536) — generates the `reasons[]` narrative bullet points per car shown on the homepage card.
- **`getWorstCarsFromGemini()`** (line 652) — seeds the worst-cars list from Gemini when DB candidates insufficient.
- **`enhanceWorstCarsWithGemini(worstCars)`** (line 792) — generates `whyNotRecommended[]` and `specificProblems[]` narrative.
- **`validateWeeklyRecommendations(topCars, worstCars)`** (line 936) — final combined sanity check.

Config: `responseMimeType: 'application/json'`, `maxOutputTokens: 4000+`. These are the largest Gemini calls in the pipeline.

### `backend/services/llmJudge.js` — **1 call site (dormant)**

- Line 197: Built during the safety-gate experiment. Uses `gemini-2.5-flash` with `tools: [{ googleSearch: {} }]` — the **only place grounding is used** in the codebase. Currently **not called** from the pipeline (superseded by deterministic `recallVerdict.js`).

Config: `maxOutputTokens: 8000`, no `responseMimeType` (because grounding + JSON mode are incompatible in this SDK version — module parses JSON from text response using a bracket-counting extractor).

### `backend/services/carRankingService.js`

No direct Gemini calls, but **orchestrates** all of the services above in its weekly-regen pipeline. Its `rankCars()` function kicks off:

```
candidates
  → Pre-filter (remove supercars)
  → Parallel fetch:
      reliabilityDataService.getReliabilityRatings
      financialEngine.calculateFinancialScore
      tcoEngine.calculateTCOScore
  → filterCarsWithCriticalFaults (no Gemini, uses knownFaults.json)
  → filterCarsWithCriticalRecalls (no Gemini, uses ukRecallData.json)
  → filterCarsWithInsufficientData (no Gemini)
  → filterCarsWithLowQualitySignals (no Gemini)
  → geminiValidator.enhanceCarsWithGemini (narrative bullets)
  → geminiValidator.validateDisplayCarsWithGemini (sanity)
```

Every item under "Parallel fetch" may call Gemini once per batch of cars. Net: for 150 candidates, expect **~5–8 Gemini calls per weekly regen** (most are batched across all cars, not per-car).

### Scripts (ad-hoc, not runtime)

These are one-off / scheduled generators, not on the hot path:

| Script | Purpose |
|---|---|
| `backend/scripts/pregenerateReports.js` | Pre-generates per-car report JSON for popular cars |
| `backend/scripts/pregenerateBudgetReports.js` | Same for budget pages |
| `backend/scripts/generateTopCarCache.mjs` | Populates top-cars NodeCache |
| `backend/scripts/auditGeminiFaults.js` | Debug tool — audits what faults Gemini reports vs our DB |
| `backend/scripts/quickGenerateRecommendations.js` | Cheat-path regen bypassing scrapers |
| `backend/utils/reportValidator.mjs` | Validates report shape |
| `scripts/generateCarGenerations.ts` | Builds `data/carGenerations.json` — run rarely |
| `scripts/generateMSRPPerGeneration.ts` | Builds MSRP lookup — run rarely |
| `scripts/generatePriceAnchorsPerGeneration.ts` | Builds price anchors — run rarely |
| `scripts/generateParkersPerGeneration.ts` | Builds `parkersPerGenCache.json` — run rarely |
| `scripts/generateTestCache.ts` | For tests |

All use `gemini-2.5-flash` via `@google/genai`. All broken while key suspended.

### Cron-scheduled regens

From `backend/server.js` scheduler logs:

```
Monthly (1st)   02:00  Gemini recommendations       ← this is the weekly regen
Monthly (1st)   03:00  Gemini full reports
Monthly (25th)  10:00  Parkers stats (no Gemini)
Monthly (26th)  10:00  Parkers faults (no Gemini)
Monthly (28th)  23:00  AT full scrape (no Gemini)
```

Only the 1st-of-month 02:00 and 03:00 jobs use Gemini and will fail until a new key is provided.

---

## What the suspension actually breaks for users

### Unaffected

- Homepage (`pages/HomePage.tsx`) — reads `data/weekly-recommendations.json` statically at build time. **No Gemini call at any point in the render path.**
- `/api/top-cars` endpoint — reads `backend/data/precomputed/weekly-recommendations.json`. **No Gemini call.**
- `/api/cars-by-budget` — same static JSON source.
- Buying guides, FAQs, static routes — all static.
- Frontend "Get the verdict" flow — actually routes via OpenRouter, unaffected by the Google suspension.

### Broken

- Monthly regen cron (1st of month, 02:00) — will fail, silently leaving the precomputed JSON stale.
- Monthly full-reports cron (1st of month, 03:00) — same.
- Any server-side fallback in `tcoEngine.js`, `financialEngine.js`, `reliabilityEngine.js` when real data is missing for a rare model.
- Debug/audit scripts (`auditGeminiFaults.js`, `quickGenerateRecommendations.js`, any `scripts/generate*.ts`).

### Indirect

- Cars that appeared in the carousel via `enhanceCarsWithGemini` narrative (the `reasons[]` bullets) **keep their existing narrative** — it's persisted in the JSON. New cars added later would have empty `reasons[]`.

---

## Call-pattern summary (for migration)

Every backend call follows the same shape:

```js
import { GoogleGenAI } from '@google/genai';
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const response = await ai.models.generateContent({
  model: 'gemini-2.5-flash',
  contents: promptString,
  config: {
    responseMimeType: 'application/json',
    temperature: 0.2,
    maxOutputTokens: 2000-4000,
    // llmJudge.js adds: tools: [{ googleSearch: {} }]
  }
});
const text = response.text.trim();
const parsed = JSON.parse(text);
```

### Migration notes

- **Claude equivalent** — replace with `client.messages.create({ model: 'claude-haiku-4-5-20251001', ... })`. Use tool-use forced JSON schema instead of `responseMimeType: 'application/json'`. See `.claude/skills/claude-api` for the pattern.
- **OpenAI equivalent** — replace with Responses API (or Chat Completions) and use Structured Outputs (`response_format: { type: 'json_schema', ... }`).
- **Google Search grounding (only `llmJudge.js`)** — Claude has a web-search tool (`web_search`), OpenAI has native web search in the Responses API. Either works as a drop-in for the current grounding call.

### Estimated monthly cost if migrating (all backend workloads)

Based on ~6.4M input + 1.6M output tokens/month:

| Provider / model | Standard | With caching | + Batch −50% |
|---|--:|--:|--:|
| GPT-5.4 nano (OpenAI) | $3.28 | $2.47 | **~$1.64** |
| Claude Haiku 3 | $3.60 | ~$2.50 | — |
| Gemini 2.5 Flash | $5.95 | ~$4 | — |
| Claude Haiku 3.5 | $11.52 | ~$8.60 | — |
| Claude Haiku 4.5 | $14.40 | ~$11 | — |
| GPT-5.4 mini | $12 | ~$8.75 | ~$4.40 |
| Claude Sonnet 4.6 | $43.20 | ~$30–35 | — |
| GPT-5.4 flagship | $40 | ~$29 | ~$15 |
| Claude Opus 4.7 | $72 | ~$55–60 | — |

---

## Immediate recovery options

1. **Stay on Gemini** — create a new GCP project, issue a new key, update `backend/.env: GEMINI_API_KEY` and `.env: GEMINI_API_KEY`. Delete `VITE_GEMINI_API_KEY` entirely (it's unused by the active frontend path and leaking it in the browser bundle likely contributed to the abuse-detection suspension). Zero code changes.
2. **Route backend through OpenRouter too** — reuse the existing `services/openRouterCompat.ts` adapter pattern on the backend. Keep `gemini-2.5-flash` as the model. One provider for both surfaces. Avoids SDK migration.
3. **Migrate backend to Claude/OpenAI** — larger change, touches ~8 files. Gives multi-provider resilience and better structured-output guarantees.

The safest short path is **(1) now** to unbreak the monthly cron, and **(2) or (3) as follow-up** for resilience.
