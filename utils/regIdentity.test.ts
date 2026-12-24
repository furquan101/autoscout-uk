import test from 'node:test';
import assert from 'node:assert/strict';
import { areCompatibleCarSlugs } from './regIdentity';

test('treats generation-specific slugs as compatible with their base model', () => {
  assert.equal(areCompatibleCarSlugs('nissan-juke', 'nissan-juke-f15'), true);
  assert.equal(areCompatibleCarSlugs('honda-jazz-gen3', 'honda-jazz'), true);
});

test('flags genuinely different model identities', () => {
  assert.equal(areCompatibleCarSlugs('audi-a3-8v', 'audi-rs3'), false);
  assert.equal(areCompatibleCarSlugs('citroen-c4-gen2', 'honda-jazz-gen3'), false);
});
