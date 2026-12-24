# Quick Start: 500 Car Pages

**Date:** January 19, 2026  
**Status:** ✅ Ready to Use

## Overview

AutoScout now supports **500 top UK cars** with pre-generated AI analysis pages. This guide shows you how to generate and deploy all 500 car pages.

## Quick Commands

### Generate All 500 Car Pages

```bash
# From project root
npm run generate:pages
```

This will:
- Fetch AI analysis for all 500 cars
- Rate limit to 2.5 seconds between requests
- Take approximately 21 minutes
- Cache all results for instant access

### Generate Sitemap

```bash
# From project root
npm run generate:sitemap
```

This creates `public/sitemap.xml` with all 501 URLs (500 cars + homepage).

### Build for Production

```bash
# This automatically runs both commands above
npm run build
```

## Step-by-Step Guide

### 1. **Verify Environment Setup**

Ensure you have a Gemini API key configured:

```bash
# Check .env file
cat .env | grep VITE_GEMINI_API_KEY
```

Should show:
```
VITE_GEMINI_API_KEY=your_api_key_here
```

### 2. **Generate Pages (One-Time)**

```bash
# Generate all 500 car analysis pages
npm run generate:pages
```

**What to expect:**
```
🚀 Starting static page generation...
📊 Total cars to generate: 500+
   - Most/Least Recommended: 20
   - Top 500 UK Cars: 500
   - Unique cars: 520
⏱️  Estimated time: ~22 minutes

[1/520] Fetching analysis for: Toyota Yaris...
✅ [1/520] Toyota Yaris - Completed in 3.2s
⏳ Waiting 2.5s before next request...

[2/520] Fetching analysis for: Lexus CT 200h...
✅ [2/520] Lexus CT 200h - Completed in 2.8s
...
```

**Progress tracking:**
- ✅ = Success
- ❌ = Failed (will continue with next car)
- ⭐ = Recommended car (from weekly rankings)

### 3. **Generate Sitemap**

```bash
npm run generate:sitemap
```

**Output:**
```
✅ Generated sitemap.xml with 501 URLs at /path/to/public/sitemap.xml
```

### 4. **Build Application**

```bash
npm run build
```

This automatically runs steps 2 and 3, then builds the production app.

### 5. **Preview**

```bash
npm run preview
```

Visit http://localhost:4173 to test the production build.

## Verification

### Check Car Count

```bash
# Count cars in data file
grep -c '"' data/top100UKCars.ts
# Should show ~500
```

### Check Generated Pages

```bash
# Check if pages were generated (cache exists)
curl http://localhost:3001/api/cache-status
```

Expected response:
```json
{
  "status": "ok",
  "totalCars": 520,
  "cachedReports": 520,
  "cacheHitRate": "100%"
}
```

### Check Sitemap

```bash
# Count URLs in sitemap
grep -c '<url>' public/sitemap.xml
# Should show 501 (500 cars + 1 homepage)
```

## Performance Tips

### Incremental Generation

If generation fails partway through, just re-run it:

```bash
npm run generate:pages
```

Already cached cars will be skipped, and only missing cars will be generated.

### Rate Limiting

The script includes automatic rate limiting (2.5s between requests) to respect API limits. Don't modify this without checking Gemini API quotas.

### Parallel Generation (Advanced)

For faster generation, you can run multiple instances in parallel:

```bash
# Terminal 1: Cars 1-200
npm run generate:pages -- --start 0 --end 200

# Terminal 2: Cars 201-400
npm run generate:pages -- --start 200 --end 400

# Terminal 3: Cars 401-500
npm run generate:pages -- --start 400 --end 500
```

*Note: This requires modifying the script to accept CLI arguments.*

## Troubleshooting

### Generation Fails

**Problem:** Script fails with API errors

**Solution:**
1. Check API key is valid: `echo $VITE_GEMINI_API_KEY`
2. Check API quota: Visit [Google AI Studio](https://aistudio.google.com/)
3. Increase rate limit delay if hitting quota

### Missing Cars

**Problem:** Some cars don't have pages

**Solution:**
```bash
# Check which cars failed
npm run generate:pages 2>&1 | grep "❌"

# Re-run generation (will retry failed cars)
npm run generate:pages
```

### Sitemap Empty

**Problem:** Sitemap has no URLs

**Solution:**
```bash
# Regenerate sitemap
npm run generate:sitemap

# Check file exists
ls -la public/sitemap.xml
```

## Production Deployment

### Before Deployment

1. ✅ Generate all 500 car pages
2. ✅ Generate sitemap
3. ✅ Build production app
4. ✅ Test preview locally
5. ✅ Verify cache status

### Deployment Checklist

```bash
# 1. Clean install
npm ci

# 2. Generate pages
npm run generate:pages

# 3. Build
npm run build

# 4. Deploy dist/ folder
# (Upload to your hosting provider)
```

### Ongoing Maintenance

**Weekly:** Regenerate pages to get fresh data

```bash
# Set up cron job (Linux/Mac)
crontab -e

# Add line:
0 2 * * 0 cd /path/to/AutoScout && npm run generate:pages
```

**Or use backend pregeneration:**

```bash
cd backend
npm run pregenerate-reports
```

## API Usage Estimation

### Costs

**Initial generation (500 cars):**
- API calls: 500
- Time: ~21 minutes
- Cost: ~$0.50 (at $0.001/request)

**Ongoing (weekly updates):**
- API calls: 500/week
- Cost: ~$2/month

### Optimization

To reduce costs:
1. Cache aggressively (7-day cache)
2. Only regenerate changed cars
3. Use backend pregeneration for top/worst cars only

## Summary

You now have **500 pre-generated car analysis pages** ready for your users!

**Key Points:**
- ✅ 500 cars covered
- ✅ Instant page loads
- ✅ SEO optimized
- ✅ Backward compatible
- ✅ Easy to maintain

**Next Steps:**
1. Deploy to production
2. Submit sitemap to search engines
3. Monitor cache hit rates
4. Schedule weekly regeneration

For more details, see [TOP_500_EXPANSION.md](TOP_500_EXPANSION.md).
