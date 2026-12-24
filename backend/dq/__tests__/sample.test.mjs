import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sampleFromClusters } from '../sample.mjs';

const cluster = (rule, n) => ({
  rule, count: n,
  examples: Array.from({ length: n }, (_, i) => ({
    slug: `${rule}-${i}`, carName: `${rule} ${i}`, message: '',
  })),
});

test('sampleFromClusters caps at perCluster per rule', () => {
  const out = sampleFromClusters([cluster('a', 10), cluster('b', 3)], 5);
  const aCount = out.filter(s => s.rule === 'a').length;
  const bCount = out.filter(s => s.rule === 'b').length;
  assert.equal(aCount, 5);
  assert.equal(bCount, 3); // smaller pool — takes all
});

test('sampleFromClusters is deterministic for the same seed', () => {
  const c = [cluster('a', 20)];
  const out1 = sampleFromClusters(c, 5, 42);
  const out2 = sampleFromClusters(c, 5, 42);
  assert.deepEqual(out1, out2);
});

test('sampleFromClusters varies output with different seeds', () => {
  const c = [cluster('a', 20)];
  const out1 = sampleFromClusters(c, 5, 42);
  const out2 = sampleFromClusters(c, 5, 99);
  assert.notDeepEqual(out1, out2);
});

test('sampleFromClusters tags every sample with its rule', () => {
  const out = sampleFromClusters([cluster('mpg_hallucinated', 3)], 3);
  assert.ok(out.every(s => s.rule === 'mpg_hallucinated'));
});

test('sampleFromClusters returns empty for empty clusters', () => {
  assert.deepEqual(sampleFromClusters([], 5), []);
});
