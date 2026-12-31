// Rule of thumb for how much of its new price a car keeps. The same formula sets
// the saved estimates (scripts/estimatePrices.ts) and moves a price to another
// year. It isn't fitted to market data. backend/services/financialEngine.js has
// its own copy, so change both together.
const HOLDS_VALUE = /\b(toyota|lexus|honda|mazda|suzuki|porsche)\b/;
/** Sought-after or scarce models that are well known for losing little. */
const BARELY_LOSES =
  /\b(suzuki jimny|porsche 911|porsche 718|alpine a110|toyota gr|toyota land cruiser|toyota supra|land rover defender|mercedes g.class|ford mustang|volkswagen amarok|honda civic type r)/;
const LOSES_FASTER = /\b(land rover|range rover|jaguar|alfa romeo|maserati|jeep|ds)\b/;

/**
 * Share of the new price left after `age` years. Petrol, diesel and hybrid
 * lose 20% in year one, then 10% a year. Electric cars lose 25%, then 14%.
 * Brands known for holding value get 5 points more, faster losers 5 fewer,
 * and a few scarce models 20 more.
 */
export function valueLeft(age: number, electric: boolean, car: string): number {
  const [first, later] = electric ? [0.25, 0.14] : [0.2, 0.1];
  const base = (1 - first) * (1 - later) ** Math.max(0, age - 1);
  const brand = BARELY_LOSES.test(car) ? 0.2 : HOLDS_VALUE.test(car) ? 0.05 : LOSES_FASTER.test(car) ? -0.05 : 0;
  return Math.min(1, Math.max(0.08, base + brand));
}

export type PricingFuel = 'electric' | 'non-electric' | 'unknown';

export const normaliseFuel = (raw?: string | null): PricingFuel => {
  const s = (raw ?? '').toLowerCase();
  if (!s) return 'unknown';
  if (/electric|\bev\b/.test(s)) return 'electric';
  if (/diesel|hybrid|petrol|gasoline/.test(s)) return 'non-electric';
  return 'unknown';
};

// Ratio: price at actualAge / price at referenceAge (same car, fuel, brand).
// Re-anchor a known price (the report's targetPrice) to any other age.
export const ageRatio = (
  actualAge: number,
  referenceAge: number,
  fuel: PricingFuel,
  carName: string,
): number => {
  const car = (carName ?? '').toLowerCase();
  const isEV = fuel === 'electric';
  return valueLeft(actualAge, isEV, car) / valueLeft(referenceAge, isEV, car);
};

// Soft multi-keeper hint from DVSA test-location variance.
// Rough proxy — same keeper can change centres, but 3+ is statistically
// unusual for single-keeper cars. Younger cars with 3+ centres are a stronger
// signal than older ones (an 18yr-old at 4 centres is normal; a 4yr-old at 4
// is suspicious). Capped at roughly -5% — not confident enough to go harder.
export const keeperFactor = (
  distinctMotCentres: number | null | undefined,
  age: number,
): { factor: number; note: string } | null => {
  if (!distinctMotCentres || distinctMotCentres < 3) return null;
  const rawPct = -(Math.min(distinctMotCentres - 2, 3) * 1.5);
  const weight = age <= 6 ? 1 : age <= 12 ? 0.6 : 0.3;
  const factor = 1 + (rawPct * weight) / 100;
  return {
    factor,
    note: `Tested at ${distinctMotCentres} different MOT centres — may indicate multiple previous keepers.`,
  };
};

// Mileage factor vs 9,000 miles/yr UK average. Each 10k above avg ≈ -2.5%,
// below ≈ +1.5%. Dampened for older cars (>= 7yr, >= 10yr).
export const mileageFactor = (
  actualMileage: number | null | undefined,
  regYear: number | null | undefined,
  todayYear: number = new Date().getFullYear(),
): { factor: number; note: string } | null => {
  if (!actualMileage || !regYear) return null;
  const age = Math.max(1, todayYear - regYear);
  const avgMileage = age * 9000;
  if (avgMileage <= 0) return null;
  const deltaK = (actualMileage - avgMileage) / 10000;
  const rawPct = deltaK > 0 ? deltaK * -2.5 : deltaK * -1.5;
  const dampen = age >= 10 ? 0.7 : age >= 7 ? 0.85 : 1;
  const factor = Math.max(0.70, Math.min(1.35, 1 + (rawPct * dampen) / 100));
  const diffPct = Math.round(Math.abs(factor - 1) * 100);
  if (diffPct < 2) return { factor: 1, note: '' };
  const dir = actualMileage < avgMileage ? 'below' : 'above';
  const adj = actualMileage < avgMileage ? 'up' : 'down';
  return {
    factor,
    note: `This car has ${actualMileage.toLocaleString()} miles — ${dir} average for a ${regYear} car. Values adjusted ${adj} ~${diffPct}%.`,
  };
};
