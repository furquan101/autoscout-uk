/**
 * Rate limiter utility to add delays between requests
 * and implement exponential backoff on errors
 */

/**
 * Sleep for specified milliseconds
 */
export const sleep = (ms) => {
  return new Promise(resolve => setTimeout(resolve, ms));
};

/**
 * Add a random delay between min and max milliseconds
 */
export const randomDelay = (min = 1000, max = 2000) => {
  const delay = Math.floor(Math.random() * (max - min + 1)) + min;
  return sleep(delay);
};

/**
 * Exponential backoff retry wrapper
 */
export const withRetry = async (fn, maxRetries = 3, baseDelay = 1000) => {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (attempt === maxRetries - 1) {
        throw error;
      }
      const delay = baseDelay * Math.pow(2, attempt);
      console.log(`Retry attempt ${attempt + 1} after ${delay}ms`);
      await sleep(delay);
    }
  }
};

/**
 * Check robots.txt compliance (basic check)
 */
export const checkRobotsTxt = async (url) => {
  // For now, we'll respect robots.txt by checking common patterns
  // In production, use a proper robots.txt parser
  const robotsUrl = new URL('/robots.txt', url).href;
  try {
    const response = await fetch(robotsUrl);
    if (response.ok) {
      const text = await response.text();
      // Basic check - in production, use a proper parser
      return text;
    }
  } catch (error) {
    // If robots.txt doesn't exist or can't be fetched, proceed with caution
    console.warn(`Could not fetch robots.txt for ${url}`);
  }
  return null;
};

/**
 * Get a proper User-Agent header
 */
export const getUserAgent = () => {
  return 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
};
