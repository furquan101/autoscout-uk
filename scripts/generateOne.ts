/**
 * Generate a single car report on demand. Spawned by the backend's
 * /api/car-report/:carName/generate endpoint when a visitor lands on a car
 * we don't have a pre-generated report for.
 *
 * Reuses fetchCarReportCombined directly so on-demand reports get the same
 * prompt quality (price anchors, EV blocks, fault data, etc.) as the
 * pregenerated static-cache reports — no duplicate prompt logic to maintain.
 *
 * Usage: npx tsx scripts/generateOne.ts "BMW 330e" [variantHint]
 *
 * Outputs `{ verdict, details }` JSON to stdout on success, exits 1 on error.
 */

import { config } from 'dotenv';
// quiet: true silences dotenv@17's "[dotenv] injecting env" tip lines that
// otherwise land on stdout and break the parent's JSON.parse.
config({ quiet: true });
config({ path: 'backend/.env', quiet: true });

// Route every console method to stderr so stdout stays a clean JSON payload
// for the parent process to JSON.parse. fetchCarReportCombined logs heavily
// (cache hits/misses, performance metrics) — those are diagnostics, not data.
const stderr = (...args: unknown[]) =>
  process.stderr.write(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ') + '\n');
console.log = stderr as typeof console.log;
console.warn = stderr as typeof console.warn;
console.info = stderr as typeof console.info;
console.debug = stderr as typeof console.debug;
// console.error already goes to stderr

import { fetchCarReportCombined } from '../services/geminiService';

// Server-side runs (no `window`) take the live-LLM path inside
// liveLlmFallbackEnabled() automatically — see services/geminiService.ts.

const main = async () => {
  const carName = process.argv[2];
  if (!carName) {
    console.error('Usage: tsx scripts/generateOne.ts "<carName>"');
    process.exit(1);
  }

  const streamMode = process.env.STREAM_OUTPUT === '1';

  try {
    if (streamMode) {
      const result = await fetchCarReportCombined(carName, {
        onProgress: (update) => {
          process.stdout.write(JSON.stringify({ type: 'progress', data: update }) + '\n');
        },
      });
      if (!result || !result.verdict || !result.details) {
        throw new Error('fetchCarReportCombined returned no data');
      }
      process.stdout.write(JSON.stringify({ type: 'final', data: result }) + '\n');
    } else {
      const result = await fetchCarReportCombined(carName);
      if (!result || !result.verdict || !result.details) {
        throw new Error('fetchCarReportCombined returned no data');
      }
      // stdout = the report; logs go to stderr so the parent can JSON.parse stdout cleanly.
      process.stdout.write(JSON.stringify(result));
    }
    process.exit(0);
  } catch (err: any) {
    if (streamMode) {
      process.stdout.write(JSON.stringify({ type: 'error', data: { message: (err as any)?.message || String(err) } }) + '\n');
    } else {
      console.error(`[generateOne] ${err?.message || err}`);
    }
    process.exit(1);
  }
};

main();
