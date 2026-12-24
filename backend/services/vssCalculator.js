/**
 * Vehicle Suitability Score (VSS) Calculator
 * Master algorithm that combines S_r (Reliability), S_d (Depreciation), S_m (TCO)
 * Based on UK Vehicle Valuation Framework report
 */

/**
 * Default weights for single default profile
 * Based on report recommendations for balanced evaluation
 */
const DEFAULT_WEIGHTS = {
  reliability: 0.50,  // S_r - Primary signal. Used-car buyers' #1 concern.
  depreciation: 0.25, // S_d - Will the value hold while you own it.
  tco: 0.25           // S_m - Running costs. Fuel sub-score dominates the blend.
};

/**
 * Calculate Vehicle Suitability Score (VSS)
 * Formula: VSS = (W_r × S_r + W_d × S_d + W_m × S_m) / (W_r + W_d + W_m)
 * 
 * @param {number} sR - Reliability score (0-100)
 * @param {number} sD - Financial/Depreciation score (0-100)
 * @param {number} sM - TCO score (0-100)
 * @param {object} weights - Weight configuration (defaults to DEFAULT_WEIGHTS)
 * @returns {object} VSS score and breakdown
 */
export const calculateVSS = (sR, sD, sM, weights = DEFAULT_WEIGHTS) => {
  // Ensure scores are in 0-100 range
  const reliabilityScore = Math.max(0, Math.min(100, sR || 0));
  const depreciationScore = Math.max(0, Math.min(100, sD || 0));
  const tcoScore = Math.max(0, Math.min(100, sM || 0));

  // Get weights
  const wR = weights.reliability || DEFAULT_WEIGHTS.reliability;
  const wD = weights.depreciation || DEFAULT_WEIGHTS.depreciation;
  const wM = weights.tco || DEFAULT_WEIGHTS.tco;

  // Calculate weighted sum
  const weightedSum = (wR * reliabilityScore) + (wD * depreciationScore) + (wM * tcoScore);
  const totalWeight = wR + wD + wM;

  // VSS calculation
  const vss = totalWeight > 0 ? weightedSum / totalWeight : 0;

  // Normalize to 0-10 scale for compatibility with existing system
  const vssNormalized = vss / 10;

  return {
    vss: Math.max(0, Math.min(100, vss)), // 0-100 scale
    vssNormalized: Math.max(0, Math.min(10, vssNormalized)), // 0-10 scale
    breakdown: {
      reliability: {
        score: reliabilityScore,
        weight: wR,
        contribution: (wR * reliabilityScore) / totalWeight
      },
      depreciation: {
        score: depreciationScore,
        weight: wD,
        contribution: (wD * depreciationScore) / totalWeight
      },
      tco: {
        score: tcoScore,
        weight: wM,
        contribution: (wM * tcoScore) / totalWeight
      }
    },
    weights: {
      reliability: wR,
      depreciation: wD,
      tco: wM
    }
  };
};

/**
 * Calculate VSS from car object with all scores
 * 
 * @param {object} car - Car object with S_r, S_d, S_m scores
 * @param {object} weights - Weight configuration
 * @returns {object} VSS score and breakdown
 */
export const calculateVSSFromCar = (car, weights = DEFAULT_WEIGHTS) => {
  // Extract scores from car object
  // Support both 0-100 and 0-10 scales
  let sR = car.sR || car.reliabilityScore || 0;
  let sD = car.sD || car.depreciationScore || car.financialScore || 0;
  let sM = car.sM || car.tcoScore || car.maintenanceScore || 0;

  // If scores are in 0-10 scale, convert to 0-100
  if (sR <= 10) sR = sR * 10;
  if (sD <= 10) sD = sD * 10;
  if (sM <= 10) sM = sM * 10;

  return calculateVSS(sR, sD, sM, weights);
};

/**
 * Get default weights
 * 
 * @returns {object} Default weight configuration
 */
export const getDefaultWeights = () => {
  return { ...DEFAULT_WEIGHTS };
};
