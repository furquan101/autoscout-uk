import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import {
  emptyStore, loadLabels, saveLabels, setLabel, rowKey, summarise, VALID_LABELS,
} from '../labelStore.mjs';

const tmp = () => mkdtempSync(join(tmpdir(), 'dq-labels-'));

test('rowKey requires both slug and rule', () => {
  assert.throws(() => rowKey({ slug: 'x' }), /requires both slug and rule/);
  assert.throws(() => rowKey({ rule: 'y' }), /requires both slug and rule/);
});

test('rowKey is stable for the same inputs', () => {
  assert.equal(rowKey({ slug: 'bmw-3', rule: 'mpg_hallucinated' }), 'bmw-3::mpg_hallucinated');
});

test('setLabel rejects unknown labels', () => {
  const s = emptyStore();
  assert.throws(() => setLabel(s, { slug: 'a', rule: 'b' }, 'banana'), /Invalid label/);
  for (const l of VALID_LABELS) {
    setLabel(s, { slug: 'a', rule: 'b' }, l);
  }
});

test('setLabel records reviewedAt and source', () => {
  const s = emptyStore();
  setLabel(s, { slug: 'a', rule: 'b', carName: 'A', message: 'x' }, 'tp', { notes: 'looks bad' });
  const row = s.rows['a::b'];
  assert.equal(row.label, 'tp');
  assert.equal(row.notes, 'looks bad');
  assert.equal(row.labelSource, 'human');
  assert.match(row.reviewedAt, /^\d{4}-\d{2}-\d{2}T/);
});

test('save then load round-trips the store', () => {
  const dir = tmp();
  const path = join(dir, 'labels.json');
  const s = emptyStore();
  setLabel(s, { slug: 'a', rule: 'b', carName: 'A' }, 'tp');
  saveLabels(path, s);
  assert.ok(existsSync(path));
  const reloaded = loadLabels(path);
  assert.equal(reloaded.rows['a::b'].label, 'tp');
  rmSync(dir, { recursive: true });
});

test('loadLabels returns an empty store when file is missing', () => {
  const path = join(tmp(), 'does-not-exist.json');
  const s = loadLabels(path);
  assert.equal(s.version, 1);
  assert.deepEqual(s.rows, {});
});

test('summarise computes per-rule precision', () => {
  const s = emptyStore();
  setLabel(s, { slug: 'a', rule: 'mpg' }, 'tp');
  setLabel(s, { slug: 'b', rule: 'mpg' }, 'tp');
  setLabel(s, { slug: 'c', rule: 'mpg' }, 'fp');
  setLabel(s, { slug: 'd', rule: 'price' }, 'fp');
  const summary = summarise(s);
  assert.equal(summary.total, 4);
  assert.equal(summary.byLabel.tp, 2);
  assert.equal(summary.byLabel.fp, 2);
  const mpg = summary.byRule.find(r => r.rule === 'mpg');
  const price = summary.byRule.find(r => r.rule === 'price');
  assert.equal(mpg.precision.toFixed(2), '0.67');
  assert.equal(price.precision, 0);
});
