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
const OUTPUT_PATH = join(process.cwd(), 'data', 'parkersPerGeneration.json');

type Gen = { code: string; displayName: string; startYear: number; endYear: number | null };
type PerGenEntry = {
  carName: string;
  generationCode: string;
  ownerRating: number;
  reliabilityRating: number;
  summary: string;
  mostCommonComplaint: string;
  source: 'parkers-scraped' | 'gemini-synthesised';
  confidence: 'high' | 'neutral' | 'low';
  fetchedAt: string;
};

const gens: Record<string, Gen[]> = JSON.parse(readFileSync(GEN_PATH, 'utf8'));
const existing: Record<string, PerGenEntry> = existsSync(OUTPUT_PATH)
  ? JSON.parse(readFileSync(OUTPUT_PATH, 'utf8'))
  : {};

const output: Record<string, PerGenEntry> = { ...existing };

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

  const yearRange = `${gen.startYear}–${gen.endYear ?? 'present'}`;
  console.log(`[${i + 1}/${entries.length}] ${carName} ${gen.displayName} (${yearRange})`);

  const prompt = `Rate the ${carName} ${gen.displayName} (${yearRange}) as Parkers would for UK used-car buyers.

Provide:
- ownerRating (0-5): owner satisfaction based on Parkers/Honest John/What Car data. If real-world reliability evidence is thin for this generation, return 3.0 (neutral) — do NOT invent owner complaints.
- reliabilityRating (0-5): reliability score specifically. Same rule: neutral 3.0 if evidence is thin.
- summary (1-2 sentences): what this generation is known for in the UK market.
- mostCommonComplaint (1 short phrase): the single most-cited issue. If genuinely unknown, write "no widely reported issues".
- confidence: "high" (lots of Parkers/HJ data), "neutral" (some data, average), or "low" (thin data — defaulted to neutral ratings).

Return a JSON object with these fields only. Be conservative: if in doubt, return a 3.0 rating with confidence "low" rather than inventing data.`;

  try {
    const response = await ai.models.generateContent({
      model: MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            ownerRating: { type: Type.NUMBER },
            reliabilityRating: { type: Type.NUMBER },
            summary: { type: Type.STRING },
            mostCommonComplaint: { type: Type.STRING },
            confidence: { type: Type.STRING, enum: ['high', 'neutral', 'low'] },
          },
          required: ['ownerRating', 'reliabilityRating', 'summary', 'mostCommonComplaint', 'confidence'],
        },
        thinkingConfig: { thinkingBudget: 0 },
      } as any,
    });

    const text = response.text || '';
    const parsed = JSON.parse(text);

    output[key] = {
      carName,
      generationCode: gen.code,
      ownerRating: Math.max(0, Math.min(5, parsed.ownerRating)),
      reliabilityRating: Math.max(0, Math.min(5, parsed.reliabilityRating)),
      summary: String(parsed.summary || '').slice(0, 300),
      mostCommonComplaint: String(parsed.mostCommonComplaint || '').slice(0, 120),
      confidence: parsed.confidence,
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
