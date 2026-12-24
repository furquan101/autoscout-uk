/**
 * Normalization Framework
 * Implements Z-Score Standardization and Min-Max Normalization
 * Based on the UK Vehicle Valuation Framework report
 */

/**
 * Calculate mean (μ) of an array
 */
const calculateMean = (values) => {
  if (!values || values.length === 0) return 0;
  const sum = values.reduce((a, b) => a + b, 0);
  return sum / values.length;
};

/**
 * Calculate standard deviation (σ) of an array
 */
const calculateStdDev = (values, mean) => {
  if (!values || values.length === 0) return 1;
  const variance = values.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / values.length;
  return Math.sqrt(variance) || 1; // Avoid division by zero
};

/**
 * Z-Score Standardization
 * Formula: Z = (X - μ) / σ
 * Use for: Price, Mileage, Annual Repair Costs (unbounded/skewed data)
 * 
 * @param {number} value - The value to normalize
 * @param {number[]} dataset - Array of all values in the dataset
 * @returns {number} Z-score normalized value
 */
export const zScoreNormalize = (value, dataset) => {
  if (!dataset || dataset.length === 0) return 0;
  
  const mean = calculateMean(dataset);
  const stdDev = calculateStdDev(dataset, mean);
  
  if (stdDev === 0) return 0;
  
  const zScore = (value - mean) / stdDev;
  
  // Convert Z-score to 0-100 scale for readability
  // Z-scores typically range from -3 to +3, so we map to 0-100
  // Formula: normalized = 50 + (zScore * 16.67) clamped to 0-100
  const normalized = Math.max(0, Math.min(100, 50 + (zScore * 16.67)));
  
  return normalized;
};

/**
 * Min-Max Normalization
 * Formula: X_norm = (X - X_min) / (X_max - X_min)
 * Use for: MOT Pass Rates (0-100%), Satisfaction Scores (0-10) (bounded data)
 * 
 * @param {number} value - The value to normalize
 * @param {number} min - Minimum value in dataset
 * @param {number} max - Maximum value in dataset
 * @param {boolean} invert - If true, invert the scale (lower = better)
 * @returns {number} Normalized value (0-100 scale)
 */
export const minMaxNormalize = (value, min, max, invert = false) => {
  if (max === min) return 50; // All values are the same

  const normalized = ((value - min) / (max - min)) * 100;
  const out = invert ? 100 - normalized : normalized;

  // Always clamp. Previously the invert branch skipped this, so any value
  // above `max` (e.g. annual fuel cost > £2000 for a real-world SUV) produced
  // a negative score like -2.55, quietly wrecking the TCO aggregate.
  return Math.max(0, Math.min(100, out));
};

/**
 * Hybrid Normalization
 * Applies appropriate method based on data type
 * 
 * @param {string} dataType - Type of data: 'price', 'mileage', 'reliability', 'satisfaction', 'insurance', 'tax'
 * @param {number} value - The value to normalize
 * @param {number[]|object} dataset - Dataset or {min, max} object
 * @returns {number} Normalized value (0-100 scale)
 */
export const hybridNormalize = (dataType, value, dataset) => {
  // Unbounded/skewed data → Z-Score
  if (dataType === 'price' || dataType === 'mileage' || dataType === 'repairCost') {
    if (Array.isArray(dataset)) {
      return zScoreNormalize(value, dataset);
    }
    return 50; // Default if dataset invalid
  }
  
  // Bounded data → Min-Max
  if (dataType === 'reliability' || dataType === 'satisfaction' || dataType === 'passRate') {
    if (Array.isArray(dataset)) {
      const min = Math.min(...dataset);
      const max = Math.max(...dataset);
      return minMaxNormalize(value, min, max, false);
    }
    if (dataset && typeof dataset === 'object' && 'min' in dataset && 'max' in dataset) {
      return minMaxNormalize(value, dataset.min, dataset.max, false);
    }
    return 50;
  }
  
  // Cost data (inverted: lower = better) → Min-Max inverted
  if (dataType === 'insurance' || dataType === 'tax' || dataType === 'maintenance' || dataType === 'fuel') {
    if (Array.isArray(dataset)) {
      const min = Math.min(...dataset);
      const max = Math.max(...dataset);
      return minMaxNormalize(value, min, max, true);
    }
    if (dataset && typeof dataset === 'object' && 'min' in dataset && 'max' in dataset) {
      return minMaxNormalize(value, dataset.min, dataset.max, true);
    }
    return 50;
  }
  
  // Default: return as-is (assume already normalized)
  return value;
};

/**
 * Normalize array of values to 0-10 scale (for compatibility with existing system)
 * 
 * @param {number} value - Value in 0-100 scale
 * @returns {number} Value in 0-10 scale
 */
export const scaleToTen = (value) => {
  return Math.max(0, Math.min(10, value / 10));
};

/**
 * Normalize array of values to 0-100 scale
 * 
 * @param {number} value - Value in 0-10 scale
 * @returns {number} Value in 0-100 scale
 */
export const scaleToHundred = (value) => {
  return Math.max(0, Math.min(100, value * 10));
};
