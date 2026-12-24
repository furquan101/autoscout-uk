// Cumulative retention-from-new (% of MSRP) at a given age, per fuel type.
// Derived by compounding the calibrated annual depreciation table in
// backend/services/financialEngine.js:235-261 (Feb 2026 AutoTrader benchmark,
// 23-car sample, MAPE 11.6%). Keep in sync if that file is recalibrated.
const ICE_RETENTION: Record<number, number> = {
  0: 1.00, 1: 0.86, 2: 0.77, 3: 0.70, 4: 0.64, 5: 0.60,
  6: 0.54, 7: 0.50, 8: 0.45, 9: 0.45, 10: 0.40, 15: 0.25,
};
const ICE_KEYS = Object.keys(ICE_RETENTION).map(Number).sort((a, b) => a - b);

const EV_RETENTION: Record<number, number> = {
  0: 1.00, 1: 0.87, 2: 0.78, 3: 0.69, 4: 0.62, 5: 0.57,
  6: 0.52, 7: 0.52, 8: 0.46, 10: 0.38, 15: 0.22,
};
const EV_KEYS = Object.keys(EV_RETENTION).map(Number).sort((a, b) => a - b);

export type PricingFuel = 'electric' | 'non-electric' | 'unknown';

export const normaliseFuel = (raw?: string | null): PricingFuel => {
  const s = (raw ?? '').toLowerCase();
  if (!s) return 'unknown';
  if (/electric|\bev\b/.test(s)) return 'electric';
  if (/diesel|hybrid|petrol|gasoline/.test(s)) return 'non-electric';
  return 'unknown';
};

export const retentionAtAge = (age: number, fuel: PricingFuel): number => {
  const isEV = fuel === 'electric';
  const table = isEV ? EV_RETENTION : ICE_RETENTION;
  const keys = isEV ? EV_KEYS : ICE_KEYS;
  const clamped = Math.max(0, Math.min(15, age));
  let lo = keys[0];
  let hi = keys[keys.length - 1];
  for (const k of keys) {
    if (k <= clamped) lo = k;
    if (k >= clamped) { hi = k; break; }
  }
  if (lo === hi) return table[lo];
  const t = (clamped - lo) / (hi - lo);
  return table[lo] + (table[hi] - table[lo]) * t;
};

// Brand adjustment in percentage points. Mirrors financialEngine.js:271-283.
// Negative = retains better than market; positive = depreciates faster.
export const brandDepAdjustment = (carName: string): number => {
  const n = (carName ?? '').toLowerCase();
  if (n.includes('toyota') || n.includes('lexus')) return -5;
  if (n.includes('honda') || n.includes('mazda')) return -4;
  if (n.includes('skoda') || n.includes('kia') || n.includes('hyundai')) return -2;
  if (n.includes('land rover') || n.includes('range rover') || n.includes('jaguar')) return 3;
  if (n.includes('alfa romeo') || n.includes('jeep')) return 3;
  return 0;
};

// Ratio: price at actualAge / price at referenceAge (same car, fuel, brand).
// Re-anchor a known price (Gemini's sweet-spot targetPrice) to any other age.
export const ageRatio = (
  actualAge: number,
  referenceAge: number,
  fuel: PricingFuel,
  carName: string,
): number => {
  if (actualAge === referenceAge) return 1;
  const brandPp = brandDepAdjustment(carName) / 100;
  const rActual = Math.max(0.10, retentionAtAge(actualAge, fuel) - brandPp);
  const rRef = Math.max(0.10, retentionAtAge(referenceAge, fuel) - brandPp);
  return rActual / rRef;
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
