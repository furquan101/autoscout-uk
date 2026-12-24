import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFlag, normaliseRule } from '../parseFlag.mjs';

test('parseFlag splits rule from message at first colon', () => {
  const r = parseFlag('mpg_hallucinated: 95 mpg for "petrol" (threshold: 70 mpg)');
  assert.equal(r.rule, 'mpg_hallucinated');
  assert.equal(r.message, '95 mpg for "petrol" (threshold: 70 mpg)');
});

test('parseFlag handles flags with no message', () => {
  const r = parseFlag('json_parse_error');
  assert.equal(r.rule, 'json_parse_error');
  assert.equal(r.message, '');
});

test('parseFlag normalises listing_N_* into listing_*', () => {
  assert.equal(parseFlag('listing_3_price_mismatch: £100 vs £20,000').rule, 'listing_price_mismatch');
  assert.equal(parseFlag('listing_0_fake_url: http://...').rule, 'listing_fake_url');
});

test('parseFlag preserves rawRule', () => {
  const r = parseFlag('listing_7_fake_url: x');
  assert.equal(r.rule, 'listing_fake_url');
  assert.equal(r.rawRule, 'listing_7_fake_url');
});

test('normaliseRule leaves non-listing rules unchanged', () => {
  assert.equal(normaliseRule('mpg_hallucinated'), 'mpg_hallucinated');
  assert.equal(normaliseRule('depreciation_increases'), 'depreciation_increases');
});
