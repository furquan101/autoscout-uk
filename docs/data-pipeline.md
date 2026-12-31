# AutoScout Data Pipeline

How scraped data flows through the monthly pipeline into Gemini car reports.

> AutoScout doesn't ship any collected prices: it uses its own estimates from `scripts/estimatePrices.ts`. The price steps below only run if you switch the scrapers on yourself, so check the terms of the sites they visit first.

```mermaid
flowchart TD
    subgraph SCRAPE["Monthly Scrape Pipeline"]
        direction TB
        P1["📅 25th — 10:00\nscrapeParkers.mjs\n772 models, ~20 min"]
        P2["📅 26th — 10:00\nscrapeParkersFaults.mjs\n772 models, ~6h"]
        AT["📅 28th — 23:00\nscrapeAllPrices.mjs\n~521 cars, ~25 min"]
    end

    subgraph REDIS["Upstash Redis"]
        R1["parkers:{make}-{model}\ninsurance group · road tax\nMPG · expert rating"]
        R2["parkers-faults:{make}-{model}\nknown faults · weaknesses"]
        R3["price:{car-name}\nAT scraped median\n35-day TTL"]
        R4["price-scrape:last-run\ntimestamp"]
    end

    subgraph STATIC["Static / In-Memory"]
        S1["priceAnchors.ts\n237 ICE/hybrid anchors"]
        S2["evData.ts\n80+ EV models"]
        S3["wltpAnchors.ts\nofficial MPG figures"]
        S4["autotrader-prices-YYYY-MM-DD.json\nfull scrape results"]
    end

    subgraph GEMINI_JOB["📅 1st — 03:00  pregenerateReports.ts"]
        direction LR
        FETCH["fetchCarReportCombined()\n~500 cars × generations"]
        PROMPT["Build Gemini Prompt\n───────────────────\n• Price anchor (AT median / static)\n• Insurance group · road tax\n• MPG (Parkers + WLTP)\n• Known faults · weaknesses\n• Manufacturer context"]
        GEM["Gemini 2.5 Flash\nthinking budget: 8000"]
        PJ["priceJudge.js\noverride targetPrice if\n>30% off AT median\nstrip ICE terms from EVs\nfix MPG vs WLTP"]
        OUT["public/cache/reports/\n{slug}.json\nper generation + fallback"]
    end

    subgraph OTHER["Other Monthly Jobs  (1st)"]
        J1["02:00 — Gemini recs\ntop/worst car lists\n→ weekly-recommendations.json"]
        J2["05:00 — Depreciation\nscrape → compute\n→ depreciationData.json"]
    end

    subgraph WEEKLY["Weekly"]
        W1["Mon 09:00 — Fuel prices\nGOV.UK DESNZ\n→ Redis 24h cache"]
    end

    subgraph FRONTEND["Frontend  /cars/{slug}"]
        F1["Load from\npublic/cache/reports/"]
        F2["Live Gemini call\nif cache miss"]
        F3["CarPage.tsx\nOverview · Look-out · Specs"]
    end

    P1 --> R1
    P2 --> R2
    AT --> R3
    AT --> R4
    AT --> S4
    AT -->|"reloadPriceData()"| PJ

    R1 --> FETCH
    R2 --> FETCH
    R3 --> FETCH
    S1 --> FETCH
    S2 --> FETCH
    S3 --> FETCH

    FETCH --> PROMPT
    PROMPT --> GEM
    GEM --> PJ
    S4 --> PJ
    PJ --> OUT

    OUT --> F1
    F1 --> F3
    F2 --> F3

    style SCRAPE fill:#f0f4ff,stroke:#94a3b8
    style REDIS fill:#fef9ee,stroke:#d97706
    style STATIC fill:#f0fdf4,stroke:#16a34a
    style GEMINI_JOB fill:#faf5ff,stroke:#7c3aed
    style OTHER fill:#fff1f2,stroke:#e11d48
    style WEEKLY fill:#f0f9ff,stroke:#0284c7
    style FRONTEND fill:#f8fafc,stroke:#64748b
```

## Schedule summary

| Date/Day     | Time  | Job                        | Output                                      |
|--------------|-------|----------------------------|---------------------------------------------|
| 25th         | 10:00 | Parkers stats scrape       | Redis `parkers:*` (insurance, tax, MPG)     |
| 26th         | 10:00 | Parkers faults scrape      | Redis `parkers-faults:*` (faults, cons)     |
| 28th         | 23:00 | AutoTrader price scrape    | Redis `price:*` + JSON file                 |
| 1st          | 02:00 | Gemini recommendations     | `weekly-recommendations.json`               |
| 1st          | 03:00 | Gemini full reports        | `public/cache/reports/{slug}.json`          |
| 1st          | 05:00 | Depreciation refresh       | `data/depreciationData.json`                |
| Every Monday | 09:00 | Fuel price refresh         | Redis (24h TTL)                             |

## Key files

| File | Role |
|------|------|
| `backend/utils/scheduler.js` | All cron job definitions |
| `scripts/pregenerateReports.ts` | Monthly batch report generation |
| `services/geminiService.ts` | Gemini prompt builder (injects all data blocks) |
| `backend/services/parkersCache.js` | Reads Parkers data from Redis |
| `backend/services/priceJudge.js` | Post-processes Gemini output, overrides bad prices |
| `backend/benchmark/scrapeAllPrices.mjs` | AT price scraper (~521 cars → Redis + JSON) |
| `backend/scripts/scrapeParkers.mjs` | Parkers stats scraper |
| `backend/scripts/scrapeParkersFaults.mjs` | Parkers faults scraper |
