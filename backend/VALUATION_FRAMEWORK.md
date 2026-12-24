# UK Vehicle Valuation Framework

## Overview

This document describes the Vehicle Suitability Score (VSS) framework implemented for ranking UK used cars. The system is based on the Multi-Criteria Decision Analysis (MCDA) framework outlined in the UK Vehicle Valuation report.

## Architecture

The ranking system uses three core modules:

1. **Reliability Engine (S_r)** - 40% weight
2. **Financial/Depreciation Engine (S_d)** - 30% weight  
3. **TCO Engine (S_m)** - 30% weight

### Formula

```
VSS = (W_r × S_r + W_d × S_d + W_m × S_m) / (W_r + W_d + W_m)

Where:
- W_r = 0.40 (Reliability weight)
- W_d = 0.30 (Depreciation weight)
- W_m = 0.30 (TCO weight)
- S_r, S_d, S_m are scores in 0-100 scale (normalized to 0-10 for output)
```

## Module 1: Reliability Engine (S_r)

### Components

1. **MOT Scoring (M_score)** - 70% of S_r
   - Age-adjusted pass rates (3-5yr, 6-9yr, 10+yr bins)
   - Pass Rate Deviation (PRD) using Z-score
   - Failure severity weighting:
     - Structural/Engine (1.0): Emissions, Suspension, Brakes, Corrosion
     - Electronics (0.6): Warning lights, ECU errors
     - Consumables (0.2): Tyres, Wipers, Bulbs
   - Formula: `M_score = 100 - (Σ(FailureCount_i × W_sev,i) / TotalTests × ScalingFactor)`

2. **Sentiment Index (I_sent)** - 30% of S_r
   - Integrates Honest John Satisfaction, JD Power VDS, Which?, AutoExpress
   - Min-Max normalized to 0-100 scale
   - Averages conflicting sources

3. **Known Faults Penalty**
   - Manual override for catastrophic failures (e.g., Ford 1.0 EcoBoost wet belt)
   - Penalty coefficient: -15 to S_r
   - Config: `backend/data/knownFaults.json`

### Final Formula

```
S_r = (0.7 × M_score) + (0.3 × I_sent) - Penalty
```

## Module 2: Financial/Depreciation Engine (S_d)

### Components

1. **Depreciation Curve Model**
   - Formula: `Depreciation_pct = (P_new - P_used) / P_new`
   - Non-linear: Year 1-3 sees 15-35% loss

2. **Residual Value Forecasting**
   - High retention: Porsche (75.9%), Mini, Honda
   - High depreciation: DS, Renault Zoe, BMW 7 Series
   - Z-score normalization for segment comparison

3. **EV Volatility Index**
   - Volatility penalty for BEVs
   - Battery degradation proxy (age-based after 8 years)
   - Steepened depreciation curves for EVs

### Scoring

- For "Value for Money": Higher depreciation (30-50%) = better score (cheaper to buy)
- For "Resale Value": Higher retention = better score (holds value)

## Module 3: TCO Engine (S_m)

### Components

1. **Real MPG Adjustment**
   - Source: Honest John Real MPG database
   - Reality gap:
     - Petrol Turbo: Official ~57mpg vs Real ~45mpg (-21%)
     - Hybrids: Official ~60mpg vs Real ~67mpg (+12%)
   - Fuel cost: `Cost_fuel = (AnnualMiles / RealMPG) × Price_fuel`
   - Assumption: Petrol ~134.06p/liter (Jan 2026)

2. **VED Tax Logic**
   - Standard rate: £195/year (most petrol/diesel)
   - EV shift: From April 2025, EVs pay standard rate
   - "Wealth Tax": Cars with original list price >£40k pay +£425/year for 5 years
   - Critical: Checks original MSRP, not current used price
   - Config: `backend/data/vedBands.json`

3. **Insurance Scoring**
   - ABI Group ratings (1-50)
   - Formula: `Score_ins = 50 - GroupNumber`
   - Group 1: ~£425/year, Group 50: ~£3,000+/year

4. **Maintenance Tiers**
   - Tier 1 (Low): Ford, Vauxhall, Toyota (~£170-£300/yr)
   - Tier 2 (Mid): VW, Nissan (~£280-£360/yr)
   - Tier 3 (High): BMW, Mercedes, Audi (~£400-£900/yr)
   - Config: `backend/data/maintenanceTiers.json`

### Final Formula

```
S_m = Norm(Cost_fuel) + Norm(Cost_tax) + Norm(Cost_ins) + Norm(Cost_maint)
```

All costs normalized to 0-100 (inverted: lower cost = higher score)

## Normalization Framework

### Z-Score Standardization
- Formula: `Z = (X - μ) / σ`
- Use for: Price, Mileage, Annual Repair Costs
- Handles outliers and skewed distributions

### Min-Max Normalization
- Formula: `X_norm = (X - X_min) / (X_max - X_min)`
- Use for: MOT Pass Rates (0-100%), Satisfaction Scores (0-10)
- Bounded data with fixed limits

### Hybrid Approach
- Price/Mileage → Z-Score
- Reliability/Satisfaction → Min-Max
- Insurance/Tax → Min-Max (inverted)

## Data Sources

1. **MOT Data**: Gemini AI (approximates DVSA MOT statistics)
2. **Reliability Surveys**: JD Power, WhatCar, Which?, AutoExpress (via Gemini)
3. **Financial Data**: Gemini AI (SMMT patterns, market analysis)
4. **TCO Data**: Gemini AI (Real MPG, Insurance Groups, VED bands)
5. **Known Faults**: Manual database (`knownFaults.json`)
6. **VED Bands**: Hard-coded (`vedBands.json`)
7. **Maintenance Tiers**: Hard-coded (`maintenanceTiers.json`)

## Implementation Files

- `backend/services/reliabilityEngine.js` - S_r calculation
- `backend/services/financialEngine.js` - S_d calculation
- `backend/services/tcoEngine.js` - S_m calculation
- `backend/services/vssCalculator.js` - VSS master calculation
- `backend/services/carRankingService.js` - Main ranking service
- `backend/utils/normalization.js` - Normalization utilities
- `backend/data/knownFaults.json` - Known faults database
- `backend/data/vedBands.json` - VED tax bands
- `backend/data/maintenanceTiers.json` - Maintenance cost tiers

## Score Ranges

- **Excellent (8-10/10)**: Top-tier cars with high reliability, good value retention, low TCO
- **Good (6-8/10)**: Solid choices with balanced scores
- **Average (4-6/10)**: Decent options but with trade-offs
- **Below Average (<4/10)**: Not recommended or niche/specialized cars

## Case Studies

The system has been validated against the report's case studies:

1. **Ford Fiesta 1.0 EcoBoost (2018-2021)**: Known fault penalty applied
2. **Volkswagen Golf Mk8 (2021)**: Balanced scores across all modules
3. **Nissan Qashqai (2021)**: Reliability penalty for low MOT pass rate
4. **Tesla Model 3 (2021)**: EV volatility penalty applied

## Future Enhancements

- User persona system (Commuter, Peace of Mind, Investor, Budget Banger, Performance)
- Direct DVSA MOT API integration (when available)
- Real-time pricing data from AutoTrader API
- Machine learning feedback loops for weight optimization
