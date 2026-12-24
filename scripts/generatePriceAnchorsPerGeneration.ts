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
const OUTPUT_PATH = join(process.cwd(), 'data', 'priceAnchorsPerGeneration.json');

type Gen = { code: string; displayName: string; startYear: number; endYear: number | null };
type AnchorEntry = {
  carName: string;
  generationCode: string;
  typicalUsedPrice2026: number;
  referenceTrimYear: number;
  notes: string;
  source: 'gemini-synthesised';
  fetchedAt: string;
};

const gens: Record<string, Gen[]> = JSON.parse(readFileSync(GEN_PATH, 'utf8'));
const existing: Record<string, AnchorEntry> = existsSync(OUTPUT_PATH)
  ? JSON.parse(readFileSync(OUTPUT_PATH, 'utf8'))
  : {};

const output: Record<string, AnchorEntry> = { ...existing };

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

  // Pick the reference year for pricing: midpoint of the gen, capped at 2024
  // (cars ≤1yr old on used market are rare).
  const endYear = gen.endYear ?? 2025;
  const midpoint = Math.floor((gen.startYear + endYear) / 2);
  const refYear = Math.min(midpoint, 2024);

  console.log(`[${i + 1}/${entries.length}] ${carName} ${gen.displayName} (ref ${refYear})`);

  const prompt = `What is the typical 2026 UK used-market price for a ${carName} ${gen.displayName} first registered in ${refYear}?

Provide:
- typicalUsedPrice2026: median mid-trim advertised price on AutoTrader in £, as of Q1 2026. Return a single number (no commas).
- referenceTrimYear: ${refYear}
- notes: 1 short sentence (trim, engine, uncertainty).

Use current ONS used-car index context (D7E9 at ~112 in Q4 2025, down ~6% from Oct 2022 peak). Be conservative if uncertain. Return JSON only.`;

  try {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            typicalUsedPrice2026: { type: Type.NUMBER },
            referenceTrimYear: { type: Type.NUMBER },
            notes: { type: Type.STRING },
          },
          required: ['typicalUsedPrice2026', 'referenceTrimYear', 'notes'],
        },
        thinkingConfig: { thinkingBudget: 0 },
      } as any,
    });

    const text = response.text || '';
    const parsed = JSON.parse(text);

    output[key] = {
      carName,
      generationCode: gen.code,
      typicalUsedPrice2026: Math.round(parsed.typicalUsedPrice2026),
      referenceTrimYear: parsed.referenceTrimYear,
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
