// Read/write the labelled dataset at backend/dq/data/labels.json.
// One record per (slug, rule) pair so the same car can have multiple
// independent labels if it triggers multiple rules.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { dirname } from 'path';

export const SCHEMA_VERSION = 1;
export const VALID_LABELS = new Set(['tp', 'fp', 'fn', 'unsure']);

export function emptyStore() {
  return {
    version: SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    rows: {},
  };
}

export function loadLabels(path) {
  if (!existsSync(path)) return emptyStore();
  const parsed = JSON.parse(readFileSync(path, 'utf8'));
  if (parsed.version !== SCHEMA_VERSION) {
    throw new Error(`Unsupported labels schema version: ${parsed.version}`);
  }
  return parsed;
}

export function saveLabels(path, store) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(store, null, 2));
}

export function rowKey({ slug, rule }) {
  if (!slug || !rule) throw new Error('rowKey requires both slug and rule');
  return `${slug}::${rule}`;
}

export function setLabel(store, row, label, opts = {}) {
  if (!VALID_LABELS.has(label)) {
    throw new Error(`Invalid label "${label}". Must be one of: ${[...VALID_LABELS].join(', ')}`);
  }
  const key = rowKey(row);
  store.rows[key] = {
    slug: row.slug,
    rule: row.rule,
    carName: row.carName ?? null,
    message: row.message ?? '',
    label,
    labelSource: opts.labelSource ?? 'human',
    notes: opts.notes ?? '',
    reviewedAt: new Date().toISOString(),
  };
  return store;
}

export function summarise(store) {
  const byLabel = { tp: 0, fp: 0, fn: 0, unsure: 0 };
  const byRule = new Map();
  for (const row of Object.values(store.rows)) {
    byLabel[row.label]++;
    if (!byRule.has(row.rule)) byRule.set(row.rule, { tp: 0, fp: 0, fn: 0, unsure: 0 });
    byRule.get(row.rule)[row.label]++;
  }
  const rules = [...byRule.entries()].map(([rule, counts]) => {
    const labelled = counts.tp + counts.fp;
    const precision = labelled > 0 ? counts.tp / labelled : null;
    return { rule, ...counts, precision };
  }).sort((a, b) => (b.tp + b.fp) - (a.tp + a.fp));
  return {
    total: Object.keys(store.rows).length,
    byLabel,
    byRule: rules,
  };
}
