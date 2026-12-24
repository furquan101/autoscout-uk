// Group flagged records by rule and return ranked clusters.
// Pure function — operates on the output of runValidator.mjs.

export function clusterByRule(records) {
  const clusters = new Map();
  for (const rec of records) {
    if (rec.pass || !rec.ruleHits?.length) continue;
    for (const hit of rec.ruleHits) {
      const key = hit.rule;
      if (!clusters.has(key)) {
        clusters.set(key, { rule: key, count: 0, examples: [] });
      }
      const c = clusters.get(key);
      c.count++;
      c.examples.push({
        slug: rec.slug,
        carName: rec.carName,
        message: hit.message,
      });
    }
  }
  return [...clusters.values()].sort((a, b) => b.count - a.count);
}
