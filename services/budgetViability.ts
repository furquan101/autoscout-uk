/**
 * Frontend budget viability checker.
 *
 * Determines which BUDGET_OPTIONS are realistically achievable for a given
 * car model, using the same floor-price logic as backend/utils/budgetViability.js.
 *
 * Filters out tiers where no version of the car can be bought — so the budget
 * dropdown never shows options that would return a "not available" result.
 */

import { getICEPriceAnchor } from '../data/priceAnchors';
import { getEVSpecs } from '../data/evData';
import { BUDGET_OPTIONS } from '../data/popularCars';

interface BudgetRange {
  min: number;
  max: number;
}

/**
 * Parse a BUDGET_OPTIONS string into { min, max }.
 * Returns null for "All budgets" (always shown).
 */
const parseBudgetOption = (option: string): BudgetRange | null => {
  if (option === 'All budgets') return null;
  if (option.startsWith('Under ')) {
    const max = parseInt(option.replace(/[^\d]/g, ''), 10);
    return { min: 0, max };
  }
  if (option.startsWith('Over ')) {
    const min = parseInt(option.replace(/[^\d]/g, ''), 10);
    return { min, max: Infinity };
  }
  // "£X,XXX - £Y,YYY"
  const nums = option.match(/[\d,]+/g);
  if (!nums || nums.length < 2) return null;
  return {
    min: parseInt(nums[0].replace(/,/g, ''), 10),
    max: parseInt(nums[1].replace(/,/g, ''), 10),
  };
};

/**
 * Calculate the realistic floor price for a car — the minimum any used
 * example can sell for in the UK market.
 *
 * Returns null if the car is not in our price data (treat as always viable).
 */
export const getFloorPrice = (carName: string): number | null => {
  if (!carName) return null;

  // Check EV data first
  const evSpecs = getEVSpecs(carName);
  if (evSpecs?.typicalUsedPrice2026 != null) {
    // EVs have a value floor due to battery — rarely fall below 40% of typical
    return Math.round(evSpecs.typicalUsedPrice2026 * 0.40);
  }

  // Check ICE/hybrid anchors
  const iceAnchor = getICEPriceAnchor(carName);
  if (!iceAnchor?.typicalUsedPrice2026) return null;

  const typical = iceAnchor.typicalUsedPrice2026;
  // Calibrated from real AutoTrader UK trade listings (Apr 2026), sorted price-asc.
  // Floor = ~p5 (5th cheapest listing), filtering out non-runners/salvage outliers.
  // AT data points: BMW 7 (p5 £3,995 = 14% of £29k), BMW 5 (p5 £1,790 = 8%),
  // Golf (p5 £895 = 6%), Porsche 911 (p5 £15,100 = 17% of £90k), XC60 (p5 £2,295 = 10%)
  if (typical >= 50000) return Math.round(typical * 0.12); // luxury: Porsche 911 → ~£10,800
  if (typical >= 25000) return Math.round(typical * 0.09); // upper-mid: BMW 7 → £2,654 (excludes "Under £2,500")
  if (typical >= 15000) return Math.round(typical * 0.08); // lower-mid: BMW 5 → £1,859, Golf → £1,239
  return Math.round(typical * 0.06);                        // budget: Fiesta → £510
};

/**
 * Returns the subset of BUDGET_OPTIONS that are viable for the given car.
 * "All budgets" is always included.
 * Tiers where budgetMax ≤ floor are excluded.
 *
 * If the car is unknown (no price data), returns the full BUDGET_OPTIONS list.
 */
export const getViableBudgetOptions = (carName: string): string[] => {
  if (!carName) return BUDGET_OPTIONS;

  const floor = getFloorPrice(carName);
  if (floor === null) return BUDGET_OPTIONS; // Unknown car — show everything

  return BUDGET_OPTIONS.filter((option) => {
    if (option === 'All budgets') return true;
    const range = parseBudgetOption(option);
    if (!range) return true; // Unparseable — include it
    // Include this tier if its upper bound is above the floor price
    return range.max > floor;
  });
};
