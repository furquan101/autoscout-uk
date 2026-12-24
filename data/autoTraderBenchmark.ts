import benchmarkData from './autoTraderBenchmark.json';

type BracketStats = {
  count: number;
  median: number;
  p25: number;
  p75: number;
  mean: number;
  min: number;
  max: number;
};
type Bracket = { prices: number[]; stats: BracketStats; listingCount: number; url: string };
type BenchmarkEntry = {
  car: string;
  make: string;
  model: string;
  fuel?: string;
  yearFrom?: number;
  yearTo?: number;
  brackets: { low?: Bracket; mid?: Bracket; high?: Bracket };
};

const entries: BenchmarkEntry[] = (benchmarkData as any).results || [];

const normalise = (s: string): string =>
  s.toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ').trim();

const match = (carName: string): BenchmarkEntry | null => {
  const q = normalise(carName);
  // Exact match on "Make Model" first (e.g. "Toyota Yaris")
  const exact = entries.find(e => normalise(e.car) === q);
  if (exact) return exact;
  // Suffix match on model only (e.g. query "Yaris 2020" → "Toyota Yaris")
  const byModel = entries.find(e => q.includes(normalise(e.model)) && q.includes(normalise(e.make)));
  if (byModel) return byModel;
  // Last resort: model-only substring
  return entries.find(e => q.includes(normalise(e.model))) ?? null;
};

export const buildAutoTraderBlock = (carName: string): string => {
  const entry = match(carName);
  if (!entry) return '';

  const lines: string[] = [];
  const { low, mid } = entry.brackets;
  const header = `AutoTrader scraped listings (Feb 2026) for ${entry.car}${entry.yearFrom ? ` ${entry.yearFrom}-${entry.yearTo}` : ''}${entry.fuel ? ` ${entry.fuel}` : ''}:`;
  lines.push(header);

  if (low?.stats) {
    lines.push(`  • 15-35k mi: median £${low.stats.median.toLocaleString()}, 25th-75th pct £${low.stats.p25.toLocaleString()}-£${low.stats.p75.toLocaleString()} (${low.listingCount} listings)`);
  }
  if (mid?.stats) {
    lines.push(`  • 35-60k mi: median £${mid.stats.median.toLocaleString()}, 25th-75th pct £${mid.stats.p25.toLocaleString()}-£${mid.stats.p75.toLocaleString()} (${mid.listingCount} listings)`);
  }
  if (lines.length === 1) return '';
  return lines.join('\n');
};
