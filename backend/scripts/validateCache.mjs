#!/usr/bin/env node
/**
 * Batch validator for all cached car reports.
 * Runs rule-based checks across all files in public/cache/reports/.
 * Optionally runs LLM judge on failed files only.
 *
 * Usage:
 *   node backend/scripts/validateCache.mjs              # rule checks only
 *   node backend/scripts/validateCache.mjs --llm        # rule + LLM judge on failures
 *   node backend/scripts/validateCache.mjs --delete     # delete files that fail rules
 *   node backend/scripts/validateCache.mjs --llm --delete
 */

import { readdirSync, readFileSync, unlinkSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { validateReport } from '../utils/reportValidator.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPORTS_DIR = join(__dirname, '..', '..', 'public', 'cache', 'reports');

const useLLM = process.argv.includes('--llm');
const doDelete = process.argv.includes('--delete');
const CONCURRENCY = 5;

const sleep = ms => new Promise(r => setTimeout(r, ms));

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function main() {
  const files = readdirSync(REPORTS_DIR).filter(f => f.endsWith('.json'));
  console.log('='.repeat(64));
  console.log('AutoScout — Cache Validator');
  console.log(`Files:   ${files.length}`);
  console.log(`LLM:     ${useLLM ? 'yes (failures only)' : 'no'}`);
  console.log(`Delete:  ${doDelete ? 'yes (rule failures)' : 'no'}`);
  console.log('='.repeat(64));

  const results = {
    pass: [],
    warnRule: [],
    warnPhev: [],
    failRule: [],
    failLLM: [],
  };

  const batches = chunk(files, CONCURRENCY);

  for (let b = 0; b < batches.length; b++) {
    const batch = batches[b];
    await Promise.all(batch.map(async fname => {
      const fpath = join(REPORTS_DIR, fname);
      let cacheFile;
      try {
        cacheFile = JSON.parse(readFileSync(fpath, 'utf8'));
      } catch {
        results.failRule.push({ fname, flags: ['json_parse_error'], score: 0 });
        return;
      }

      const { pass, score, ruleResult } = await validateReport(cacheFile, { useLLM: false });
      const warnings = ruleResult.warnings ?? [];

      // Separate PHEV MPG warnings from hard failures
      const isPhevWarnOnly = !pass && ruleResult.flags.every(f => f.startsWith('phev_wltp_mpg'));

      if (pass) {
        results.pass.push({ fname, score });
        if (warnings.length > 0) {
          results.warnRule.push({ fname, warnings, score });
        }
      } else if (isPhevWarnOnly) {
        results.warnPhev.push({ fname, flags: ruleResult.flags, score });
      } else {
        results.failRule.push({ fname, flags: ruleResult.flags, score });

        if (doDelete) {
          try {
            unlinkSync(fpath);
            console.log(`  [DEL]  ${fname}`);
          } catch (e) {
            console.error(`  [ERR]  Could not delete ${fname}: ${e.message}`);
          }
        }
      }
    }));

    if (b < batches.length - 1) await sleep(50);
  }

  // LLM judge on rule failures (if requested and not deleting)
  if (useLLM && results.failRule.length > 0 && !doDelete) {
    console.log(`\nRunning LLM judge on ${results.failRule.length} rule failures...`);
    for (const item of results.failRule) {
      const fpath = join(REPORTS_DIR, item.fname);
      if (!readdirSync(REPORTS_DIR).includes(item.fname)) continue; // already deleted
      let cacheFile;
      try { cacheFile = JSON.parse(readFileSync(fpath, 'utf8')); } catch { continue; }

      try {
        const { llmResult } = await validateReport(cacheFile, { useLLM: true });
        item.llmScore = llmResult?.score;
        item.llmFlags = llmResult?.flags ?? [];
        item.llmSummary = llmResult?.summary;
        if (!llmResult?.pass) results.failLLM.push(item);
      } catch (e) {
        item.llmError = e.message;
      }
      await sleep(500); // avoid rate limiting
    }
  }

  // ── Report ────────────────────────────────────────────────────────────────
  console.log('\n' + '='.repeat(64));
  console.log('RESULTS');
  console.log('='.repeat(64));
  console.log(`✅ Pass:              ${results.pass.length}`);
  console.log(`⚠️  Rule warnings:    ${results.warnRule.length}`);
  console.log(`⚠️  PHEV WLTP warns:  ${results.warnPhev.length}`);
  console.log(`❌ Rule failures:     ${results.failRule.length}`);
  if (useLLM) console.log(`🤖 LLM failures:     ${results.failLLM.length}`);

  if (results.warnRule.length > 0) {
    console.log('\n── Rule warnings (non-blocking) ──');
    results.warnRule.forEach(({ fname, warnings }) => {
      console.log(`  ${fname}`);
      warnings.forEach(f => console.log(`    · ${f}`));
    });
  }

  if (results.warnPhev.length > 0) {
    console.log('\n── PHEV WLTP MPG warnings (UI already handles these) ──');
    results.warnPhev.forEach(({ fname, flags }) => {
      console.log(`  ${fname}`);
      flags.forEach(f => console.log(`    · ${f}`));
    });
  }

  if (results.failRule.length > 0) {
    console.log('\n── Rule failures ──');
    results.failRule
      .sort((a, b) => a.score - b.score)
      .forEach(({ fname, flags, score, llmScore, llmFlags, llmSummary }) => {
        console.log(`  [score ${score}${llmScore != null ? `/${llmScore}` : ''}] ${fname}`);
        flags.forEach(f => console.log(`    · ${f}`));
        if (llmFlags?.length) llmFlags.forEach(f => console.log(`    🤖 ${f}`));
        if (llmSummary) console.log(`    → ${llmSummary}`);
      });
  }

  console.log('\n' + '='.repeat(64));
  const totalIssues = results.warnPhev.length + results.failRule.length;
  const pct = ((results.pass.length / files.length) * 100).toFixed(1);
  console.log(`Overall health: ${pct}% clean (${files.length - totalIssues}/${files.length})`);
  console.log('='.repeat(64));
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
