# Pre-Generated Reports System Architecture

## System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        USER JOURNEY                              │
└─────────────────────────────────────────────────────────────────┘

User visits homepage → Sees top 10 & worst 10 cars → Clicks a car
                                                            ↓
                              ┌─────────────────────────────────┐
                              │     Car Page Loads              │
                              │ fetchCarReportCombined()        │
                              └─────────────┬───────────────────┘
                                            ↓
                    ┌───────────────────────┴───────────────────────┐
                    │                                               │
                    ↓                                               ↓
        ┌─────────────────────┐                    ┌─────────────────────┐
        │ Check Frontend      │                    │  Fresh Car          │
        │ localStorage        │                    │  (Not top/worst)    │
        └────────┬────────────┘                    └──────────┬──────────┘
                 │                                             │
        Found ───┼─→ Instant Load (0.1s)                      │
                 │                                             │
        Not Found│                                             │
                 ↓                                             │
        ┌─────────────────────┐                               │
        │ Check Backend       │                               │
        │ Cache API           │                               │
        └────────┬────────────┘                               │
                 │                                             │
        Found ───┼─→ Fast Load (0.5s)                         │
                 │   Cache in localStorage                    │
                 │                                             │
        Not Found│                                             │
                 ↓                                             ↓
        ┌─────────────────────────────────────────────────────────┐
        │            Call Gemini API                              │
        │            Generate Fresh Report (5-10s)                │
        │            Cache in localStorage                        │
        └─────────────────────────────────────────────────────────┘
```

## Pre-Generation Process

```
┌─────────────────────────────────────────────────────────────────┐
│                    WEEKLY SCHEDULED TASK                         │
│                  (Cron: Every Sunday 2 AM)                       │
└─────────────────────────────────────────────────────────────────┘
                              ↓
                ┌─────────────────────────────┐
                │  scripts/pregenerateReports.js │
                └─────────────┬───────────────┘
                              ↓
        ┌─────────────────────┴─────────────────────┐
        │                                           │
        ↓                                           ↓
┌─────────────────────┐              ┌─────────────────────┐
│  Fetch Top 10 Cars  │              │ Fetch Worst 10 Cars │
│  via API            │              │ via API             │
└────────┬────────────┘              └──────────┬──────────┘
         │                                      │
         └──────────────┬───────────────────────┘
                        ↓
            ┌───────────────────────┐
            │  Deduplicate Cars     │
            │  (Typically 20 unique)│
            └───────────┬───────────┘
                        ↓
        ┌───────────────────────────────────┐
        │  For each car:                    │
        │  1. Call Gemini API (~5s)         │
        │  2. Generate full report          │
        │  3. Store in backend cache        │
        │  4. Wait 2s (rate limiting)       │
        └───────────────┬───────────────────┘
                        ↓
            ┌───────────────────────┐
            │  Backend Cache        │
            │  (7-day expiry)       │
            │                       │
            │  car_report_suzuki_swift    │
            │  car_report_toyota_yaris    │
            │  car_report_tesla_model_3   │
            │  ... (20 total)              │
            └───────────────────────┘
```

## API Request Flow

```
┌─────────────────────────────────────────────────────────────────┐
│                     USER REQUEST FLOW                            │
└─────────────────────────────────────────────────────────────────┘

User clicks "Suzuki Swift"
        ↓
Frontend: CarPage.tsx
        ↓
fetchCarReportCombined("Suzuki Swift")
        ↓
┌───────────────────────────────────────────┐
│ Step 1: Check localStorage                │
│ Key: "autoscout_cache_combined_suzuki swift" │
└─────────────┬─────────────────────────────┘
              ↓
      ┌───────┴────────┐
      │                │
   Found           Not Found
      │                │
      ↓                ↓
  Return data    Continue to Step 2
  (0.1s)               │
                       ↓
        ┌──────────────────────────────────────┐
        │ Step 2: Check Backend Cache API      │
        │ GET /api/car-report/suzuki%20swift   │
        └─────────────┬────────────────────────┘
                      ↓
              ┌───────┴────────┐
              │                │
           Found           Not Found
              │            (404)
              ↓                │
        Return data            │
        (0.5s)                 │
        Save to localStorage   │
              │                ↓
              │    ┌──────────────────────────┐
              │    │ Step 3: Call Gemini API  │
              │    │ Generate fresh report    │
              │    └─────────────┬────────────┘
              │                  ↓
              │          Return data
              │          (5-10s)
              │          Save to localStorage
              │                  │
              └──────────┬───────┘
                         ↓
                  Display to User
```

## Cache Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        CACHE LAYERS                              │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│  Layer 1: Frontend localStorage (Client-side)                   │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │ Key: "autoscout_cache_combined"                           │  │
│  │ Storage: User's browser localStorage                      │  │
│  │ Expiry: 7 days                                            │  │
│  │ Scope: All cars the user has viewed                       │  │
│  │ Speed: Instant (0.1s)                                     │  │
│  └───────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                              ↓ Cache Miss
┌─────────────────────────────────────────────────────────────────┐
│  Layer 2: Backend Cache (Server-side)                           │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │ Key: "car_report_{normalized_name}"                       │  │
│  │ Storage: Node.js memory (node-cache)                      │  │
│  │ Expiry: 7 days                                            │  │
│  │ Scope: Top 10 + Worst 10 (pre-generated)                  │  │
│  │ Speed: Fast (0.5s network + retrieval)                    │  │
│  │ Endpoint: GET /api/car-report/:carName                    │  │
│  └───────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                              ↓ Cache Miss
┌─────────────────────────────────────────────────────────────────┐
│  Layer 3: Gemini API (Source of Truth)                          │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │ API: Google Gemini 2.5 Flash                              │  │
│  │ Process: Generate complete car report                     │  │
│  │ Expiry: None (always fresh)                               │  │
│  │ Scope: Any car on demand                                  │  │
│  │ Speed: Slow (5-10s generation)                            │  │
│  │ Cost: API calls charged per request                       │  │
│  └───────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
```

## Data Flow Timeline

```
Day 0: Sunday 2 AM (Cron Job Runs)
├── Script: pregenerateReports.js
├── Fetches: Top 10 + Worst 10 cars
├── Generates: 20 car reports via Gemini
├── Stores: Backend cache (7-day expiry)
└── Duration: ~2-3 minutes

Day 1-6: User Visits (Reports Served)
├── User clicks top car (e.g., "Suzuki Swift")
├── Frontend checks localStorage → Cache Miss
├── Frontend checks backend API → Cache Hit ✅
├── Report served instantly (0.5s)
├── Cached in localStorage for next visit
└── No Gemini API call needed (cost saved)

Day 7: Cache Expires
├── Backend cache cleared automatically
├── Next user visit falls back to Gemini API
├── Report generated fresh (5-10s)
└── Cached again in localStorage

Day 7: Sunday 2 AM (Next Cron Run)
├── Script runs again
├── Regenerates all 20 reports
├── Updates backend cache
└── Ready for next week
```

## Performance Comparison

```
┌────────────────────────────────────────────────────────────────┐
│                    BEFORE PRE-GENERATION                        │
└────────────────────────────────────────────────────────────────┘

User clicks car → Gemini API call → Wait 5-10s → Display
                  (Every time)       (Slow)

Cost per view: 1 Gemini API call
UX: Poor (long wait)


┌────────────────────────────────────────────────────────────────┐
│                    AFTER PRE-GENERATION                         │
└────────────────────────────────────────────────────────────────┘

Top/Worst Cars:
User clicks car → Backend cache → Wait 0.5s → Display
                  (Pre-generated)  (Fast)

Cost per view: 0 API calls (already cached)
UX: Excellent (instant)

Other Cars:
User clicks car → Gemini API call → Wait 5-10s → Display
                  (First time)       (Normal)

Cost per view: 1 Gemini API call (only first time)
UX: Normal (expected for uncommon cars)
```

## System Components

```
┌─────────────────────────────────────────────────────────────────┐
│                       COMPONENT MAP                              │
└─────────────────────────────────────────────────────────────────┘

Frontend (React + TypeScript)
├── pages/HomePage.tsx
│   └── Displays top 10 and worst 10 cars
├── pages/CarPage.tsx
│   └── Shows detailed car report
├── services/geminiService.ts
│   └── fetchCarReportCombined() - Main data fetcher
│       ├── Checks localStorage
│       ├── Checks backend cache API
│       └── Falls back to Gemini API
└── services/topCarsService.ts
    └── Fetches top/worst cars list

Backend (Node.js + Express)
├── server.js
│   ├── GET /api/top-cars - Top 10 cars
│   ├── GET /api/worst-cars - Worst 10 cars
│   ├── GET /api/car-report/:carName - Pre-cached report
│   └── GET /api/cache-status - Monitoring
├── scripts/pregenerateReports.js
│   └── Generates reports for top/worst cars
├── services/carRankingService.js
│   └── Ranks cars by VSS score
└── utils/cache.js
    └── Cache management utilities

External APIs
├── Google Gemini API
│   └── Generates car reports
└── Pexels/Unsplash APIs
    └── Car images (optional)
```

## Monitoring Dashboard

```
┌─────────────────────────────────────────────────────────────────┐
│              CACHE STATUS DASHBOARD                              │
│              GET /api/cache-status                               │
└─────────────────────────────────────────────────────────────────┘

{
  "status": "ok",
  "totalCars": 20,
  "cachedReports": 20,
  "missingReports": 0,
  "cacheHitRate": "100%",  ← Target: >95%
  
  "topCarsCount": 10,
  "worstCarsCount": 10,
  
  "cachedCars": [
    {
      "name": "Suzuki Swift",
      "generatedAt": "2026-01-18T02:00:00Z"
    },
    ...
  ],
  
  "missingCars": [],  ← Should be empty
  
  "timestamp": "2026-01-18T15:30:00Z"
}
```

---

**Legend:**
- ✅ = Success path (fast)
- ⏱️ = Slow path (Gemini API)
- 💰 = Cost savings
- ⚡ = Performance gain
