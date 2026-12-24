# Pre-Generated Car Reports System

## Overview

AutoScout now pre-generates car reports for the most and least recommended cars to ensure instant loading without fresh API calls.

## Problem Solved

Previously, clicking on a top or worst recommended car would trigger a fresh Gemini API call taking 5-10 seconds. Now these reports are pre-generated and served instantly from cache.

## Architecture

```
┌─────────────────┐
│   Homepage      │
│  (Top 10 Cars)  │
└────────┬────────┘
         │
         │ User clicks car
         ▼
┌─────────────────┐
│   Car Page      │
└────────┬────────┘
         │
         │ fetchCarReportCombined()
         ▼
┌─────────────────┐      Cache Hit      ┌─────────────────┐
│ Check Frontend  │ ───────────────────>│  Instant Load   │
│   localStorage  │                      │   (0.1s)        │
└────────┬────────┘                      └─────────────────┘
         │ Cache Miss
         ▼
┌─────────────────┐      Found          ┌─────────────────┐
│ Check Backend   │ ───────────────────>│  Instant Load   │
│   Cache API     │                      │   (0.5s)        │
└────────┬────────┘                      └─────────────────┘
         │ Not Found
         ▼
┌─────────────────┐                      ┌─────────────────┐
│  Call Gemini    │ ───────────────────>│  Generate Fresh │
│      API        │                      │   (5-10s)       │
└─────────────────┘                      └─────────────────┘
```

## Components

### 1. Pre-generation Script

**File:** `backend/scripts/pregenerateReports.js`

**Purpose:** Generates reports for all top and worst cars and stores in backend cache

**Usage:**
```bash
cd backend
npm run pregenerate-reports
```

**Schedule:** Run weekly via cron or PM2

### 2. Backend API Endpoint

**Endpoint:** `GET /api/car-report/:carName`

**Purpose:** Serves pre-cached reports instantly

**Response:**
- `200 OK`: Report found in cache
- `404 Not Found`: Report not pre-generated (frontend falls back to Gemini)

### 3. Frontend Integration

**File:** `services/geminiService.ts`

**Function:** `fetchCarReportCombined()`

**Logic:**
1. Check frontend localStorage cache (instant)
2. Check backend cache API (0.5s)
3. Fall back to Gemini API if not cached (5-10s)

### 4. Cache Monitoring

**Endpoint:** `GET /api/cache-status`

**Purpose:** Check which cars have pre-generated reports

**Response:**
```json
{
  "status": "ok",
  "totalCars": 20,
  "cachedReports": 20,
  "missingReports": 0,
  "cacheHitRate": "100%",
  "topCarsCount": 10,
  "worstCarsCount": 10,
  "cachedCars": [
    {
      "name": "Suzuki Swift",
      "generatedAt": "2026-01-18T10:30:00.000Z"
    },
    ...
  ],
  "missingCars": [],
  "timestamp": "2026-01-18T15:45:00.000Z"
}
```

## Setup Instructions

### 1. Initial Setup

Ensure environment variables are configured:

```bash
# .env file
VITE_GEMINI_API_KEY=your_gemini_api_key
VITE_BACKEND_URL=http://localhost:3001
```

### 2. First-Time Generation

Run the script to pre-generate all reports:

```bash
cd backend
npm run pregenerate-reports
```

Expected output:
```
PRE-GENERATING CAR REPORTS FOR TOP & WORST CARS
[Step 1/3] Fetching top recommended cars...
  Found 10 top cars
[Step 2/3] Fetching least recommended cars...
  Found 10 worst cars
[Step 3/3] Pre-generating reports...
  Total unique cars: 20
  Estimated time: 1.7 minutes
...
✅ Success: 20 reports
📊 Total: 20 cars
⏰ Cache expiry: 7 days
```

### 3. Schedule Regular Updates

#### Option A: Cron Job

Add to crontab:

```bash
# Run every Sunday at 2 AM
0 2 * * 0 cd /path/to/AutoScout/backend && npm run pregenerate-reports >> logs/pregenerate.log 2>&1
```

#### Option B: PM2 Scheduler

```bash
pm2 start scripts/pregenerateReports.js --cron "0 2 * * 0" --name "pregenerate-reports" --no-autorestart
```

### 4. Monitor Cache Status

Check cache health:

```bash
curl http://localhost:3001/api/cache-status
```

Or visit in browser:
```
http://localhost:3001/api/cache-status
```

## Performance Metrics

### Before Pre-generation

| Metric | Value |
|--------|-------|
| Top car page load | 5-10 seconds |
| Worst car page load | 5-10 seconds |
| API calls per view | 1 (Gemini) |
| User experience | Poor (long wait) |

### After Pre-generation

| Metric | Value |
|--------|-------|
| Top car page load | 0.5 seconds |
| Worst car page load | 0.5 seconds |
| API calls per view | 0 (cached) |
| User experience | Excellent (instant) |

## Cache Lifecycle

```
Day 0: Pre-generate (Script runs)
├── Reports generated via Gemini API
├── Stored in backend cache (7-day expiry)
└── Ready to serve

Day 1-6: Serve from cache
├── Frontend checks backend cache
├── Reports served instantly
└── No Gemini API calls

Day 7: Cache expires
├── Reports removed from cache
├── Next request generates fresh (if not re-run)
└── Run script again to refresh

Recommended: Run script weekly (Day 0 every week)
```

## Troubleshooting

### Cache Not Working

**Check:** Is the backend server running?

```bash
curl http://localhost:3001/health
```

**Check:** Are reports cached?

```bash
curl http://localhost:3001/api/cache-status
```

**Fix:** Run pre-generation script:

```bash
npm run pregenerate-reports
```

### Reports Still Slow

**Check:** Frontend console logs

Look for:
- `[Performance] Using pre-generated report from backend` ✅ Good
- `[Performance] No pre-generated report found` ❌ Not cached

**Fix:** Ensure backend URL is correct in `.env`:

```bash
VITE_BACKEND_URL=http://localhost:3001
```

### Script Fails with API Error

**Check:** Gemini API key is valid

```bash
echo $VITE_GEMINI_API_KEY
```

**Fix:** Update `.env` with valid key

**Check:** API quota available

Visit: https://aistudio.google.com/app/apikey

## Best Practices

1. **Run Weekly**: Pre-generate reports every week to keep data fresh
2. **Monitor Logs**: Check script output for errors
3. **Track Cache Hit Rate**: Monitor `/api/cache-status` endpoint
4. **Off-Peak Hours**: Schedule during low-traffic times (2-4 AM)
5. **Keep Backups**: Save logs for debugging

## Future Enhancements

- [ ] Incremental updates (only regenerate changed cars)
- [ ] Automated testing of generated reports
- [ ] Slack/email notifications on script completion
- [ ] Dashboard for cache metrics
- [ ] Graceful degradation on cache expiry
- [ ] Parallel generation for faster execution

## Support

For issues or questions, check:
- Script logs: `backend/logs/pregenerate.log`
- Backend logs: `backend/server.log`
- Cache status: `http://localhost:3001/api/cache-status`
