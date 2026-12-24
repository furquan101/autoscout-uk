# 500 Cars Quick Reference Card

**Version:** 2.0.0  
**Date:** January 19, 2026

## Quick Commands

```bash
# Generate all 500 car pages (~21 mins)
npm run generate:pages

# Generate sitemap
npm run generate:sitemap

# Build (does both automatically)
npm run build

# Preview production build
npm run preview
```

## Key Constants

```typescript
// New (500 cars)
import { TOP_500_UK_CARS } from './data/top100UKCars';
const cars = TOP_500_UK_CARS; // 500 cars

// Old (100 cars) - still works!
import { TOP_100_UK_CARS } from './data/top100UKCars';
const cars = TOP_100_UK_CARS; // First 100 cars
```

## Helper Functions

```typescript
// Check if car is in top 500
import { isTop500Car } from './data/top100UKCars';
isTop500Car('Ford Fiesta'); // true

// Get first N cars
import { getTopNCars } from './data/top100UKCars';
const top200 = getTopNCars(200); // Returns first 200 cars
const all = getTopNCars(); // Returns all 500 (default)
```

## Backend Usage

```javascript
// Extract cars from data file
const getTop500UKCars = () => {
  const dataPath = join(__dirname, '..', 'data', 'top100UKCars.ts');
  const fileContent = readFileSync(dataPath, 'utf-8');
  
  // Try TOP_500_UK_CARS first
  let arrayMatch = fileContent.match(/export const TOP_500_UK_CARS = \[([\s\S]*?)\];/);
  
  // Fallback to TOP_100_UK_CARS
  if (!arrayMatch) {
    arrayMatch = fileContent.match(/export const TOP_100_UK_CARS = \[([\s\S]*?)\];/);
  }
  
  // Extract car names
  const arrayContent = arrayMatch[1];
  const carMatches = arrayContent.match(/"([^"]+)"/g);
  return carMatches.map(match => match.replace(/"/g, ''));
};
```

## Verification

```bash
# Count cars in data file
grep -c '"' data/top100UKCars.ts
# Output: ~500

# Check sitemap URLs
grep -c '<url>' public/sitemap.xml
# Output: 501 (500 cars + homepage)

# Check cache status
curl http://localhost:3001/api/cache-status
```

## Performance

| Metric | Value |
|--------|-------|
| Total cars | 500 |
| Generation time | ~21 minutes |
| Rate limit | 2.5s per request |
| Cache size | ~10MB |
| API calls | 500 |
| Estimated cost | ~$0.50 initial |

## File Locations

```
data/
  └── top100UKCars.ts              # 500 car definitions

scripts/
  ├── generateStaticPages.ts       # Generate all pages
  └── generateSitemap.ts           # Generate sitemap.xml

backend/
  ├── server.js                    # API server
  └── scripts/
      ├── pregenerateReports.js    # Pre-generate reports
      └── scrapeCarImages.js       # Scrape car images

public/
  └── sitemap.xml                  # Generated sitemap
```

## Backward Compatibility

✅ All old code still works  
✅ `TOP_100_UK_CARS` available  
✅ `isTop100Car()` available  
✅ No breaking changes

## Common Issues

**Issue:** Generation fails  
**Fix:** Check API key: `echo $VITE_GEMINI_API_KEY`

**Issue:** Missing cars  
**Fix:** Re-run: `npm run generate:pages`

**Issue:** Empty sitemap  
**Fix:** Re-run: `npm run generate:sitemap`

## Documentation

- **[TOP_500_EXPANSION.md](TOP_500_EXPANSION.md)** - Full documentation
- **[QUICK_START_500_CARS.md](QUICK_START_500_CARS.md)** - Getting started
- **[CHANGELOG_500_EXPANSION.md](CHANGELOG_500_EXPANSION.md)** - Changes made
- **[README.md](README.md)** - Main documentation

## API Endpoints

```bash
# Get top 10 recommended cars
GET http://localhost:3001/api/top-cars

# Get worst 10 cars
GET http://localhost:3001/api/worst-cars

# Get specific car report
GET http://localhost:3001/api/car-report/:carName

# Check cache status
GET http://localhost:3001/api/cache-status
```

## Support

Questions? Check:
1. This reference card
2. [TOP_500_EXPANSION.md](TOP_500_EXPANSION.md)
3. [QUICK_START_500_CARS.md](QUICK_START_500_CARS.md)
4. GitHub issues

---

**Status:** ✅ Ready for Production  
**Version:** 2.0.0  
**Cars:** 500  
**Backward Compatible:** Yes
