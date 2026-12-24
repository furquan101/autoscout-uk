/**
 * Security utilities for input validation and sanitization
 */

/**
 * Sanitize a string to prevent injection attacks
 * Removes dangerous characters and limits length
 */
export const sanitizeString = (input, maxLength = 200) => {
  if (typeof input !== 'string') {
    return '';
  }
  
  // Remove null bytes and control characters
  let sanitized = input
    .replace(/\0/g, '')
    .replace(/[\x00-\x1F\x7F]/g, '')
    .trim();
  
  // Limit length
  if (sanitized.length > maxLength) {
    sanitized = sanitized.substring(0, maxLength);
  }
  
  return sanitized;
};

/**
 * Validate and sanitize car name
 * Car names should be alphanumeric with spaces, hyphens, and common car name characters
 */
export const sanitizeCarName = (carName) => {
  if (!carName || typeof carName !== 'string') {
    return null;
  }
  
  // Decode URI component first
  let decoded;
  try {
    decoded = decodeURIComponent(carName);
  } catch (error) {
    // Invalid URI encoding
    return null;
  }
  
  // Sanitize string
  let sanitized = sanitizeString(decoded, 100);
  
  // Validate format: should contain letters, numbers, spaces, hyphens, apostrophes
  // Must start with a letter and contain at least one space (e.g., "Ford Fiesta")
  const carNamePattern = /^[A-Za-z][A-Za-z0-9\s\-'\.]+$/;
  
  if (!carNamePattern.test(sanitized)) {
    return null;
  }
  
  // Check for path traversal attempts
  if (sanitized.includes('..') || sanitized.includes('/') || sanitized.includes('\\')) {
    return null;
  }
  
  // Check for SQL injection patterns (basic)
  const sqlPatterns = [
    /(\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC|EXECUTE|UNION|SCRIPT)\b)/i,
    /('|"|;|--|\/\*|\*\/)/
  ];
  
  for (const pattern of sqlPatterns) {
    if (pattern.test(sanitized)) {
      return null;
    }
  }
  
  return sanitized;
};

/**
 * Validate car name format more strictly
 */
export const isValidCarName = (carName) => {
  if (!carName || typeof carName !== 'string') {
    return false;
  }
  
  // Must be between 3 and 100 characters
  if (carName.length < 3 || carName.length > 100) {
    return false;
  }
  
  // Must contain at least one space (make and model)
  if (!carName.includes(' ')) {
    return false;
  }
  
  // Must start with a letter
  if (!/^[A-Za-z]/.test(carName)) {
    return false;
  }
  
  return true;
};

/**
 * Sanitize error message to prevent information leakage
 */
export const sanitizeError = (error, isDevelopment = false) => {
  if (isDevelopment) {
    // In development, show more details
    return {
      error: error.message || 'An error occurred',
      ...(error.stack && { stack: error.stack })
    };
  }
  
  // In production, only show safe error messages
  const safeMessages = {
    'Failed to fetch top cars': 'Failed to fetch top cars',
    'Failed to fetch worst cars': 'Failed to fetch worst cars',
    'Failed to fetch car image': 'Failed to fetch car image',
    'Image not found': 'Image not found'
  };
  
  const message = error.message || 'An error occurred';
  return {
    error: safeMessages[message] || 'An error occurred. Please try again later.'
  };
};

/**
 * Validate environment variables
 */
export const validateEnvVars = () => {
  const required = [];
  const optional = ['OPENROUTER_API_KEY', 'VITE_OPENROUTER_API_KEY'];
  
  const missing = required.filter(key => !process.env[key]);
  
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
  
  // Warn about missing optional but recommended vars
  const missingOptional = optional.filter(key => !process.env[key]);
  if (missingOptional.length === optional.length) {
    console.warn('No LLM API key found. Some AI features may not work.');
  }
  
  return true;
};

/**
 * Check for path traversal attempts
 */
export const isPathTraversal = (path) => {
  if (!path || typeof path !== 'string') {
    return true;
  }
  
  const dangerous = ['..', '/', '\\', '%2e%2e', '%2f', '%5c'];
  return dangerous.some(pattern => path.includes(pattern));
};

/**
 * Validate port number
 */
export const isValidPort = (port) => {
  const portNum = parseInt(port, 10);
  return !isNaN(portNum) && portNum > 0 && portNum <= 65535;
};
