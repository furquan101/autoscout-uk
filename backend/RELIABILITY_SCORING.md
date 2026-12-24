# Reliability Scoring Documentation

## How Reliability is Measured

### Current System (VSS Framework)

Reliability scores (S_r) are now calculated using the **Vehicle Suitability Score (VSS) framework** combining:

1. **MOT Scoring (M_score)** - 70% of S_r
   - Age-adjusted MOT pass rates (3-5yr, 6-9yr, 10+yr bins)
   - Pass Rate Deviation (PRD) using Z-score
   - Failure severity weighting (Structural 1.0, Electronics 0.6, Consumables 0.2)
   - Data source: Gemini AI (approximates DVSA MOT statistics)

2. **Sentiment Index (I_sent)** - 30% of S_r
   - Honest John Satisfaction, JD Power VDS, Which?, AutoExpress
   - Min-Max normalized to 0-100 scale
   - Averages conflicting sources

3. **Known Faults Penalty**
   - Manual override for catastrophic failures
   - Config: `backend/data/knownFaults.json`

### Formula

```
S_r = (0.7 × M_score) + (0.3 × I_sent) - Penalty
```

Output: 0-100 scale (normalized to 0-10 for compatibility)

## Why Scores Are Low (Not Close to 10)

### Previous Issue
- Scrapers only counted keyword matches (0-8 raw score)
- No actual reliability data from industry sources
- Even with perfect UK sales (10/10), other low components dragged total down

### Example Calculation (Old System)
```
Reliability: 1/10 (weight: 25%) = 0.25 points
Value: 2/10 (weight: 20%) = 0.40 points
UK Sales: 10/10 (weight: 25%) = 2.50 points
Maintenance: 0/10 (weight: 15%) = 0.00 points
Forum: 2/10 (weight: 10%) = 0.20 points
Recency: 5/10 (weight: 5%) = 0.25 points
----------------------------------------
Total: 3.60/10
```

### New System (With Gemini Reliability)
```
Reliability: 8/10 (weight: 25%) = 2.00 points  ← IMPROVED!
Value: 7/10 (weight: 20%) = 1.40 points        ← IMPROVED!
UK Sales: 10/10 (weight: 25%) = 2.50 points
Maintenance: 6/10 (weight: 15%) = 0.90 points
Forum: 4/10 (weight: 10%) = 0.40 points
Recency: 8/10 (weight: 5%) = 0.40 points
----------------------------------------
Total: 7.60/10  ← Much better!
```

## VSS Score Components

| Component | Weight | Source | Scale |
|-----------|--------|--------|-------|
| Reliability (S_r) | 40% | MOT data + Sentiment surveys + Known faults | 0-10 |
| Depreciation (S_d) | 30% | Depreciation curves + Residual value + EV volatility | 0-10 |
| TCO (S_m) | 30% | Real MPG + VED tax + Insurance + Maintenance | 0-10 |

See `VALUATION_FRAMEWORK.md` for detailed breakdown of each module.

## Maximum Possible Score

Theoretical maximum (all components = 10/10):
```
VSS = (10 * 0.40) + (10 * 0.30) + (10 * 0.30)
    = 4.0 + 3.0 + 3.0
    = 10.0/10
```

## Why Cars Can Now Reach Higher Scores

1. **Actual Reliability Data**: Using industry-standard reliability ratings instead of just keyword counting
2. **Better Value Scoring**: Gemini provides UK market-specific value analysis
3. **Blended Approach**: Combines AI expertise with real forum sentiment
4. **Proper Normalization**: All components now properly scaled to 0-10

## Typical Score Ranges

- **Excellent (8-10/10)**: Top-tier cars with high reliability, good value, strong UK sales
- **Good (6-8/10)**: Solid choices with some strengths
- **Average (4-6/10)**: Decent options but with trade-offs
- **Below Average (<4/10)**: Not recommended or niche/specialized cars
