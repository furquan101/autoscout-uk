// Deterministic per-cluster sampling. Same seed + same inputs → same samples.

export function sampleFromClusters(clusters, perCluster = 5, seed = 42) {
  const rng = mulberry32(seed);
  const out = [];
  for (const c of clusters) {
    const pool = [...c.examples];
    shuffleInPlace(pool, rng);
    const picked = pool.slice(0, Math.min(perCluster, pool.length));
    for (const ex of picked) {
      out.push({ rule: c.rule, slug: ex.slug, carName: ex.carName, message: ex.message });
    }
  }
  return out;
}

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

function mulberry32(a) {
  let s = a >>> 0;
  return function rng() {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
