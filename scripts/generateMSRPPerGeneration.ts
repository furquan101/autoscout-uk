import { config } from 'dotenv';
config();
import { Type } from '@google/genai';
import { writeFileSync, existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { createOpenRouterCompatibleClient, getOpenRouterApiKey, getOpenRouterModel } from '../services/openRouterCompat';

const apiKey = getOpenRouterApiKey() || '';
if (!apiKey) throw new Error('OPENROUTER_API_KEY not set');

const ai = createOpenRouterCompatibleClient(apiKey);
const MODEL = getOpenRouterModel();

const GEN_PATH = join(process.cwd(), 'data', 'carGenerations.json');
const OUTPUT_PATH = join(process.cwd(), 'data', 'msrpPerGeneration.json');

type Gen = { code: string; displayName: string; startYear: number; endYear: number | null };
type MSRPEntry = {
  carName: string;
  generationCode: string;
  msrp: number;
  msrpYear: number;
  fuelType: 'petrol' | 'diesel' | 'hybrid' | 'phev' | 'ev' | 'mixed';
  notes: string;
  source: 'gemini-synthesised';
  fetchedAt: string;
};

const gens: Record<string, Gen[]> = JSON.parse(readFileSync(GEN_PATH, 'utf8'));
const existing: Record<string, MSRPEntry> = existsSync(OUTPUT_PATH)
  ? JSON.parse(readFileSync(OUTPUT_PATH, 'utf8'))
  : {};

const output: Record<string, MSRPEntry> = { ...existing };

const entries: Array<{ carName: string; gen: Gen }> = [];
for (const [carName, carGens] of Object.entries(gens)) {
  for (const gen of carGens) entries.push({ carName, gen });
}

console.log(`Starting: ${entries.length} (carName, gen) pairs — ${Object.keys(existing).length} already cached`);

let processed = 0;
let skipped = 0;
let failed = 0;

for (let i = 0; i < entries.length; i++) {
  const { carName, gen } = entries[i];
  const key = `${carName}__${gen.code}`;

  if (output[key]) {
    skipped++;
    continue;
  }

  const launchYear = gen.startYear;
  console.log(`[${i + 1}/${entries.length}] ${carName} ${gen.displayName} (launch ${launchYear})`);

  const prompt = `What was the UK-market new-car RRP of the ${carName} ${gen.displayName} (${launchYear}) on launch?

Provide:
- msrp: typical mid-trim UK RRP in £ at ${launchYear} launch. For EVs, post-grant price (Plug-in Car Grant where applicable). Return a single number (no commas).
- msrpYear: ${launchYear}
- fuelType: one of "petrol", "diesel", "hybrid", "phev", "ev", or "mixed" (if the gen spans multiple powertrains).
- notes: 1 short sentence justifying the figure or flagging uncertainty.

Be conservative — if uncertain, pick a mid-range trim. Return JSON only.`;

  try {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            msrp: { type: Type.NUMBER },
            msrpYear: { type: Type.NUMBER },
            fuelType: { type: Type.STRING, enum: ['petrol', 'diesel', 'hybrid', 'phev', 'ev', 'mixed'] },
            notes: { type: Type.STRING },
          },
          required: ['msrp', 'msrpYear', 'fuelType', 'notes'],
        },
        thinkingConfig: { thinkingBudget: 0 },
      } as any,
    });

    const text = response.text || '';
    const parsed = JSON.parse(text);

    output[key] = {
      carName,
      generationCode: gen.code,
      msrp: Math.round(parsed.msrp),
      msrpYear: parsed.msrpYear,
      fuelType: parsed.fuelType,
      notes: String(parsed.notes || '').slice(0, 200),
      source: 'gemini-synthesised',
      fetchedAt: new Date().toISOString(),
    };

    processed++;
    writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2));
    await new Promise((r) => setTimeout(r, 1000));
  } catch (error: any) {
    console.error(`  ❌ ${error.message}`);
    failed++;
  }
}

console.log(`\n✅ ${processed} processed, ${skipped} skipped, ${failed} failed`);
console.log(`   Output: ${OUTPUT_PATH}`);
