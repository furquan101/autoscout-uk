#!/usr/bin/env node
// Run rule-based validator across every cached report and emit a
// structured JSON record per file. This is the input the labelling
// CLI and (later) the autonomous DQ agent both consume.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { runRuleChecks } from '../utils/reportValidator.mjs';
import { parseFlag } from './parseFlag.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPORTS_DIR = join(__dirname, '..', '..', 'public', 'cache', 'reports');
const DEFAULT_OUT = join(__dirname, 'data', 'validator-run.json');

export function loadReports(dir = REPORTS_DIR) {
  return readdirSync(dir)
    .filter(f => f.endsWith('.json'))
    .map(fname => {
      const slug = fname.replace(/\.json$/, '');
      try {
        const content = JSON.parse(readFileSync(join(dir, fname), 'utf8'));
        return { fname, slug, content };
      } catch (e) {
        return { fname, slug, parseError: e.message };
      }
    });
}

export function runOnReports(reports) {
  return reports.map(r => {
    if (r.parseError) {
      return {
        slug: r.slug,
        carName: null,
        generatedAt: null,
        ruleHits: [{ rule: 'json_parse_error', message: r.parseError, rawRule: 'json_parse_error' }],
        pass: false,
        score: 0,
        parseError: r.parseError,
      };
    }
    const result = runRuleChecks(r.content);
    return {
      slug: r.slug,
      carName: r.content?.carName ?? null,
      generatedAt: r.content?.generatedAt ?? null,
      ruleHits: result.flags.map(parseFlag),
      pass: result.pass,
      score: result.score,
    };
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = process.argv[2] ?? DEFAULT_OUT;
  const reports = loadReports();
  const records = runOnReports(reports);
  const flagged = records.filter(r => !r.pass).length;

  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(
    out,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        validatorVersion: 'rules-v1',
        reportsScanned: records.length,
        flagged,
        records,
      },
      null,
      2,
    ),
  );
  console.log(`Scanned ${records.length} reports, flagged ${flagged}. Wrote ${out}`);
}
