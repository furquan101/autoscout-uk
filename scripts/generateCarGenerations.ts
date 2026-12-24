import { config } from 'dotenv';
config();
import { Type } from '@google/genai';
import { TOP_500_UK_CARS } from '../data/top100UKCars';
import { writeFileSync, existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { createOpenRouterCompatibleClient, getOpenRouterApiKey, getOpenRouterModel } from '../services/openRouterCompat';

const apiKey = getOpenRouterApiKey() || '';
if (!apiKey) throw new Error('OPENROUTER_API_KEY not set');

const ai = createOpenRouterCompatibleClient(apiKey);
const MODEL = getOpenRouterModel();

const OUTPUT_PATH = join(process.cwd(), 'data', 'carGenerations.json');

// Load existing data for resume support (keeps the 4 stub entries and any already-fetched cars)
const existing: Record<string, any[]> = existsSync(OUTPUT_PATH)
  ? JSON.parse(readFileSync(OUTPUT_PATH, 'utf8'))
  : {};

const result: Record<string, any[]> = { ...existing };
let processed = 0;
let skipped = 0;
let failed = 0;

for (let i = 0; i < TOP_500_UK_CARS.length; i++) {
  const carName = TOP_500_UK_CARS[i];

  if (result[carName]) {
    console.log(`[${i + 1}/${TOP_500_UK_CARS.length}] Skipping (exists): ${carName}`);
    skipped++;
    continue;
  }

  console.log(`[${i + 1}/${TOP_500_UK_CARS.length}] Fetching generations: ${carName}`);

  try {
    const prompt = `List all distinct generations of the ${carName} sold in the UK market.
For each generation return:
- code: short internal code in lowercase (e.g. "mk7", "f30", "fk8", "gen1"). Use manufacturer codes where well-known, otherwise "gen1", "gen2" etc.
- displayName: human-readable name (e.g. "Mk7", "3rd Generation", "F30")
- startYear: first year on sale in UK (number)
- endYear: last year on sale in UK (number), or null if still current

Only include generations where used examples exist in the UK market (roughly 2005–2025).
Return a JSON array.`;

    const response = await ai.models.generateContent({
      model: MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              code: { type: Type.STRING },
              displayName: { type: Type.STRING },
              startYear: { type: Type.NUMBER },
              endYear: { type: Type.NUMBER, nullable: true }
            },
            required: ['code', 'displayName', 'startYear']
          }
        },
        thinkingConfig: { thinkingBudget: 0 }
      } as any
    });

    const text = response.text || '';
    const gens = JSON.parse(text);

    if (!Array.isArray(gens) || gens.length === 0) {
      throw new Error('Empty or invalid response');
    }

    // Normalise codes to lowercase
    for (const gen of gens) {
      gen.code = gen.code.toLowerCase();
    }
    result[carName] = gens;
    processed++;
    console.log(`  ✅ ${gens.length} generations found`);

    // Save after each car for resume support
    writeFileSync(OUTPUT_PATH, JSON.stringify(result, null, 2), 'utf-8');

    // Rate limit: 1s between calls
    if (i < TOP_500_UK_CARS.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  } catch (error: any) {
    console.error(`  ❌ Failed: ${error.message}`);
    failed++;
  }
}

console.log(`\n✅ Done: ${processed} processed, ${skipped} skipped, ${failed} failed`);
console.log(`   Output: ${OUTPUT_PATH}`);
