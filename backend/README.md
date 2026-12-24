# AutoScout Backend

Backend service for scraping and ranking top used cars from multiple sources with OpenRouter-backed LLM validation.

## 🚗 NEW: VMMRdb Integration

AutoScout now includes high-quality car images from the **VMMRdb dataset** (291,752 images, 9,170 vehicle classes)!

**Quick Start:**
```bash
# Import images for top 100 UK cars
npm run import-vmmrdb-top100

# Check database status
npm run check-image-db
```

📖 **Full documentation**: See [VMMRDB_INTEGRATION.md](./VMMRDB_INTEGRATION.md)

## Setup

1. Install dependencies:
```bash
npm install
```

2. Create a `.env` file in the backend directory:
```env
BACKEND_PORT=3001

# OpenRouter (REQUIRED for validation)
OPENROUTER_API_KEY=your_openrouter_api_key_here
OPENROUTER_MODEL=google/gemini-3.1-flash-lite-preview

# Optional API Keys (for additional sources)
REDDIT_CLIENT_ID=your_reddit_client_id
REDDIT_CLIENT_SECRET=your_reddit_client_secret
TWITTER_BEARER_TOKEN=your_twitter_bearer_token
YOUTUBE_API_KEY=your_youtube_api_key

# Cache Configuration
CACHE_DURATION_DAYS=7
```

**Important**: The `OPENROUTER_API_KEY` is required for car name validation. Without it, invalid car names (like "Ford Location", "Nissan Seems") won't be filtered out.

3. Run the server:
```bash
npm start
```

Or for development with auto-reload:
```bash
npm run dev
```

## API Endpoints

### GET /health
Health check endpoint.

### GET /api/top-cars
Returns the top 10 recommended used cars based on aggregated data from:
- UK car blogs (AutoExpress, WhatCar, Parkers, HonestJohn, Carwow)
- Reddit (CarTalkUK, whatcarshouldibuy, etc.)
- UK forums (PistonHeads, AutoTrader)
- Twitter (UK-focused searches)
- YouTube (UK car reviews)

All cars are validated with OpenRouter-backed LLM calls to ensure they're real UK car models.

Response format:
```json
{
  "cars": [
    {
      "name": "Toyota Yaris",
      "rank": 1,
      "score": 8.5,
      "reliabilityScore": 9.2,
      "valueScore": 8.0,
      "popularityScore": 8.5,
      "reasons": ["Most reliable in class", "Great fuel economy"],
      "tags": ["Super reliable", "Budget friendly"],
      "sourceCount": 45,
      "priceRange": "£12,000 - £18,000",
      "ukPopularityReason": "Excellent reliability and fuel economy",
      "bestYear": "2019-2021"
    }
  ],
  "lastUpdated": "2024-01-15T10:00:00Z",
  "updateFrequency": "weekly",
  "geminiValidated": true,
  "geminiEnhanced": true
}
```

## Architecture

- **Scrapers**: Extract car recommendations from UK-focused sources
- **LLM Validator**: Validates car names and filters out parsing errors
- **LLM Enhancer**: Adds UK market context (prices, popularity reasons)
- **Data Aggregator**: Normalizes and combines data from all sources
- **Ranking Algorithm**: Calculates weighted scores (reliability 40%, value 30%, popularity 20%, recency 10%)
- **Cache**: Stores results for 7 days to avoid repeated scraping

## LLM Validation

The system uses OpenRouter-backed LLM calls to:
1. **Validate car names**: Filters out parsing errors like "Ford Location", "Nissan Seems"
2. **Normalize names**: Corrects typos (e.g., "Kia Selto" → "Kia Seltos")
3. **Enhance data**: Adds UK market context, price ranges, and popularity reasons

Without an OpenRouter API key, validation is skipped and invalid car names may appear in results.

## Rate Limiting

The scrapers implement ethical scraping practices:
- Random delays between requests (1-3 seconds)
- Respect for robots.txt (basic implementation)
- Proper User-Agent headers
- Exponential backoff on errors

## Notes

- Results are cached for 7 days to reduce API usage and improve performance
- Clear cache by restarting the server or using the cache utility
- Some scrapers require API keys (Twitter, YouTube) - these are optional but recommended
- Reddit scraping uses the public JSON API (no auth required)
- Forum scraping may be limited by anti-bot measures
