import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clusterByRule } from '../clusterFlags.mjs';

const rec = (slug, pass, hits) => ({
  slug, carName: slug, pass, ruleHits: hits.map(h => ({ rule: h, message: '' })),
});

test('clusterByRule groups by rule and ranks by count', () => {
  const records = [
    rec('a', false, ['mpg_hallucinated']),
    rec('b', false, ['mpg_hallucinated', 'price_too_low']),
    rec('c', false, ['mpg_hallucinated']),
    rec('d', false, ['price_too_low']),
  ];
  const clusters = clusterByRule(records);
  assert.equal(clusters[0].rule, 'mpg_hallucinated');
  assert.equal(clusters[0].count, 3);
  assert.equal(clusters[1].rule, 'price_too_low');
  assert.equal(clusters[1].count, 2);
});

test('clusterByRule ignores passing records', () => {
  const records = [
    rec('a', true, []),
    rec('b', true, []),
    rec('c', false, ['year_too_old']),
  ];
  const clusters = clusterByRule(records);
  assert.equal(clusters.length, 1);
  assert.equal(clusters[0].rule, 'year_too_old');
});

test('clusterByRule attaches example slugs to each cluster', () => {
  const records = [rec('alfa-romeo-giulia', false, ['mpg_hallucinated'])];
  const clusters = clusterByRule(records);
  assert.equal(clusters[0].examples.length, 1);
  assert.equal(clusters[0].examples[0].slug, 'alfa-romeo-giulia');
});

test('clusterByRule returns empty array for no flagged records', () => {
  assert.deepEqual(clusterByRule([rec('a', true, [])]), []);
  assert.deepEqual(clusterByRule([]), []);
});
