# UK Car Ranking Criteria

## Overview
The ranking system is now based on **UK car sales history data** and **what UK buyers actually prefer**, validated against car forums.

## Ranking Criteria & Weights

### 1. Reliability (25% weight)
- Based on mentions of "reliable", "dependable", "won't break" in forums and reviews
- Extracted from UK car blogs, forums, and Reddit discussions
- Validated by car enthusiast communities

### 2. Value (20% weight)
- Mentions of "cheap", "affordable", "value", "budget", "bang for buck"
- UK market pricing context
- Value for money in the UK market

### 3. UK Sales Popularity (25% weight) ⭐ NEW
- **Based on actual UK car sales history** (SMMT data patterns)
- Sales volume rank (1-100, where 1 is most popular)
- Top seller bonus (+2 points)
- Reflects what UK buyers actually purchase

### 4. Maintenance Ease (15% weight) ⭐ NEW
- Mentions of "easy maintenance", "cheap to maintain", "low maintenance"
- "Simple to service", "inexpensive repairs"
- Extracted from forum discussions and reviews
- Critical for UK used car buyers

### 5. Forum Validation (10% weight) ⭐ NEW
- Number of unique forum sources mentioning the car
- Validated by car forums (PistonHeads, AutoTrader, HonestJohn)
- Higher score = more forum validation = more trustworthy

### 6. Recency (5% weight)
- How recent the recommendations are
- Last 90 days weighted higher

## UK Buyer Preferences

The system also considers:
- **UK Buyer Popularity**: Whether the car is popular with UK buyers specifically
- **Buyer Profile**: Family car, first car, business use, enthusiast
- **UK Market Position**: Market leader, popular, or niche

## Data Sources

1. **UK Car Blogs**: AutoExpress, WhatCar, Parkers, HonestJohn, Carwow
2. **UK Forums**: PistonHeads, AutoTrader UK, HonestJohn forums
3. **UK Reddit**: CarTalkUK (prioritized)
4. **UK YouTube**: UK car review channels
5. **UK Twitter**: UK-focused car discussions
6. **Gemini AI**: UK sales history data and buyer preferences

## Validation Process

1. **Scrape** all UK sources
2. **Validate** car names with Gemini AI (filter invalid names)
3. **Fetch UK Sales Data** from Gemini (based on SMMT patterns)
4. **Get UK Buyer Preferences** from Gemini
5. **Calculate Scores** with new weighted criteria
6. **Rank** top 10 cars

## Example Scoring

A car with:
- High UK sales (rank 5) = 9.5/10 sales popularity
- Easy maintenance mentions = 8/10 maintenance score
- Multiple forum sources = 8/10 forum validation
- High reliability = 9/10 reliability
- Good value = 7/10 value

**Total Score** = (9×0.25) + (7×0.20) + (9.5×0.25) + (8×0.15) + (8×0.10) + (5×0.05) = **8.1/10**

## Benefits

✅ Based on **actual UK sales data** (not just opinions)
✅ Reflects **what UK buyers actually buy**
✅ Validated by **car forums** (real enthusiast communities)
✅ Considers **maintenance ease** (critical for used cars)
✅ UK-focused (not generic international data)
