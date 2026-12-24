# Backend Security & Sanitization

This document outlines the security measures implemented in the AutoScout backend.

## Security Features

### 1. Input Validation & Sanitization

- **Car Name Validation**: All car name inputs are sanitized and validated
  - Removes dangerous characters (null bytes, control characters)
  - Validates format (alphanumeric with spaces, hyphens, apostrophes)
  - Prevents path traversal attacks (`..`, `/`, `\`)
  - Blocks SQL injection patterns
  - Length limits (max 100 characters)

- **Location**: `backend/utils/security.js`
  - `sanitizeCarName()` - Sanitizes and validates car names
  - `isValidCarName()` - Validates car name format
  - `sanitizeString()` - General string sanitization

### 2. Security Headers (Helmet.js)

- **Content Security Policy**: Restricts resource loading
- **XSS Protection**: Prevents cross-site scripting attacks
- **Frame Options**: Prevents clickjacking
- **Strict Transport Security**: Enforces HTTPS in production

- **Location**: `backend/middleware/security.js`
  - `securityHeaders` middleware

### 3. Rate Limiting

- **API Endpoints**: 100 requests per 15 minutes per IP
- **Image Endpoints**: 50 requests per 15 minutes per IP
- Prevents abuse and DDoS attacks

- **Location**: `backend/middleware/security.js`
  - `apiLimiter` - For general API endpoints
  - `imageLimiter` - For image endpoints

### 4. CORS Configuration

- **Development**: Allows all origins (for local development)
- **Production**: Restricted to configured origins via `ALLOWED_ORIGINS` env var
- Prevents unauthorized cross-origin requests

### 5. Error Handling

- **Sanitized Error Messages**: Prevents information leakage
  - Development: Shows detailed errors
  - Production: Shows safe, generic error messages
  - Stack traces only in development mode

- **Location**: `backend/utils/security.js`
  - `sanitizeError()` - Sanitizes error responses

### 6. Request Size Limits

- **Body Parser**: 10MB limit on request bodies
- **Request Size Middleware**: Validates content-length header
- Prevents memory exhaustion attacks

### 7. SQL Injection Protection

- **Parameterized Queries**: All database queries use prepared statements
- **Input Sanitization**: Car names are sanitized before database operations
- **Location**: `backend/services/imageDatabaseService.js` uses `better-sqlite3` prepared statements

### 8. Path Traversal Protection

- **File Path Validation**: Prevents `..`, `/`, `\` in paths
- **Car Name Validation**: Ensures car names don't contain path separators
- **Location**: `backend/utils/security.js`
  - `isPathTraversal()` - Checks for path traversal attempts

### 9. Environment Variable Validation

- **Required Variables**: Validated on startup
- **Optional Variables**: Warns if missing but continues
- **Location**: `backend/utils/security.js`
  - `validateEnvVars()` - Validates environment configuration

### 10. Debug Logging Removal

- **Removed**: All hardcoded debug logging endpoints
- **Security**: Prevents external logging endpoint exposure
- **Clean Code**: Removed all `#region agent log` blocks

## Security Best Practices

### Database Security

✅ **Parameterized Queries**: All SQL queries use prepared statements
```javascript
const stmt = database.prepare('SELECT * FROM car_images WHERE car_name = ?');
stmt.get(normalizedName); // Safe - parameterized
```

✅ **Input Normalization**: Car names are normalized before database operations
```javascript
const normalizedName = normalizeCarName(carName);
```

### API Security

✅ **Input Validation**: All route parameters are validated
```javascript
const sanitizedCarName = sanitizeCarName(req.params.carName);
if (!sanitizedCarName || !isValidCarName(sanitizedCarName)) {
  return res.status(400).json({ error: 'Invalid car name format' });
}
```

✅ **Error Sanitization**: Errors don't leak internal information
```javascript
const sanitized = sanitizeError(err, isDevelopment);
res.status(statusCode).json(sanitized);
```

### Environment Configuration

✅ **Port Validation**: Port numbers are validated (1-65535)
✅ **Environment Variables**: Required vars are validated on startup
✅ **Production Mode**: Different behavior in production vs development

## Installation

Install security dependencies:

```bash
npm install helmet express-rate-limit express-validator
```

## Configuration

### Environment Variables

```env
# Required
BACKEND_PORT=3001

# Optional (for CORS in production)
ALLOWED_ORIGINS=http://localhost:5173,https://yourdomain.com

# Optional (for OpenRouter-backed LLM features)
OPENROUTER_API_KEY=your_key_here
OPENROUTER_MODEL=google/gemini-3.1-flash-lite-preview

# Environment
NODE_ENV=production  # or development
```

### CORS Configuration

In production, set `ALLOWED_ORIGINS` to restrict CORS:

```env
ALLOWED_ORIGINS=https://autoscout.com,https://www.autoscout.com
```

## Security Checklist

- [x] Input validation and sanitization
- [x] SQL injection protection (parameterized queries)
- [x] XSS protection (Helmet.js)
- [x] CSRF protection (CORS configuration)
- [x] Rate limiting
- [x] Error message sanitization
- [x] Path traversal protection
- [x] Request size limits
- [x] Security headers
- [x] Environment variable validation
- [x] Debug logging removal

## Reporting Security Issues

If you discover a security vulnerability, please report it responsibly:
1. Do not open a public issue
2. Contact the maintainers directly
3. Provide detailed information about the vulnerability

## Updates

- **2024-01-XX**: Initial security audit and sanitization
  - Added Helmet.js for security headers
  - Added rate limiting
  - Added input validation and sanitization
  - Removed debug logging
  - Sanitized error messages
  - Added CORS configuration
