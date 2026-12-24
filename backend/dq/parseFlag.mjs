// Parse a validator flag string into { rule, message }.
// Validator flags are formatted as `rule_name: human readable message`.
// Listing flags include an index (e.g. `listing_3_price_mismatch`); we
// normalise those to `listing_price_mismatch` so they cluster together.

export function parseFlag(flag) {
  const idx = flag.indexOf(':');
  const rawRule = idx === -1 ? flag : flag.slice(0, idx);
  const message = idx === -1 ? '' : flag.slice(idx + 1).trim();
  return { rule: normaliseRule(rawRule), rawRule, message };
}

export function normaliseRule(rule) {
  return rule.replace(/^listing_\d+_/, 'listing_');
}
