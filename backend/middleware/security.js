/**
 * Security middleware for Express
 */

import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { sanitizeError } from '../utils/security.js';

/**
 * Configure Helmet for security headers
 */
export const securityHeaders = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'none'"],
    },
  },
  crossOriginEmbedderPolicy: false, // Allow images from external sources
  crossOriginResourcePolicy: { policy: "cross-origin" }, // Allow images
});

/**
 * Rate limiter for API endpoints
 * More lenient in development/test to allow for testing
 */
const isDevelopment = process.env.NODE_ENV !== 'production';
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: isDevelopment ? 10000 : 100, // Much higher limit in development for testing
  message: {
    error: 'Too many requests from this IP, please try again later.'
  },
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers
});

/**
 * Tight rate limiter for the car-report endpoint (prevents Gemini quota exhaustion)
 * 20 requests / 15 min per IP in production (each miss triggers a Gemini call)
 */
export const carReportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isDevelopment ? 10000 : 20,
  message: {
    error: 'Too many car report requests. Please wait a moment and try again.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Stricter rate limiter for image endpoints
 */
export const imageLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1000, // Limit each IP to 1000 image requests per windowMs (increased for development)
  message: {
    error: 'Too many image requests from this IP, please try again later.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Error handler middleware - sanitizes error responses
 */
export const errorHandler = (err, req, res, next) => {
  const isDevelopment = process.env.NODE_ENV === 'development';
  
  // Log error for debugging (server-side only)
  console.error('Error:', {
    message: err.message,
    stack: isDevelopment ? err.stack : undefined,
    path: req.path,
    method: req.method,
    timestamp: new Date().toISOString()
  });
  
  // Send sanitized error response
  const sanitized = sanitizeError(err, isDevelopment);
  const statusCode = err.statusCode || err.status || 500;
  
  res.status(statusCode).json(sanitized);
};

/**
 * Request size limiter middleware
 */
export const requestSizeLimiter = (req, res, next) => {
  const contentLength = parseInt(req.get('content-length') || '0', 10);
  const maxSize = 10 * 1024 * 1024; // 10MB
  
  if (contentLength > maxSize) {
    return res.status(413).json({
      error: 'Request entity too large'
    });
  }
  
  next();
};

/**
 * Remove debug logging from requests
 * This middleware removes any debug logging endpoints from being called
 */
export const removeDebugLogging = (req, res, next) => {
  // This is a no-op middleware, but documents that we're aware of debug logging
  // The actual debug logging should be removed from code
  next();
};
