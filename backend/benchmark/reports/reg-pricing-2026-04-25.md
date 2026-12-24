# MOT-Flow Pricing Benchmark — 2026-04-25

Comparing **Grok base** and **reg-adjusted** price estimates against real AutoTrader listing asking prices.

- **Source**: listings-2026-04-25.json
- **Listings scored**: 172
- **Cars covered**: 23
- **Fallback rate**: 0/172 (0%) listings hit the scrape-history / calibrated-curve fallback instead of using Grok directly

## Headline metrics

| Path | MAPE | Within ±10% | Within ±20% | Bias | n |
| --- | --- | --- | --- | --- | --- |
| Grok base only | 35.5% | 26% | 45% | +26.8% | 172 |
| Reg-adjusted | 32.4% | 27% | 48% | +24.5% | 172 |

MAPE = mean absolute percentage error vs listing asking price. Bias > 0 means we overestimate.

## Per-tier breakdown

| Tier | n | Grok MAPE | Grok bias | Reg-adj MAPE | Reg-adj bias |
| --- | --- | --- | --- | --- | --- |
| A | 28 | 24.6% | +19.5% | 22.4% | +17.6% |
| B | 40 | 22.9% | +10.5% | 20.3% | +8.7% |
| C | 40 | 48.0% | +41.8% | 46.3% | +40.3% |
| D | 40 | 22.2% | +15.5% | 16.6% | +10.4% |
| FAULT_TEST | 24 | 70.4% | +56.5% | 67.6% | +56.0% |

Tiers: A=high reliability, B=average, C=fault-prone, D=EVs, FAULT_TEST=year-pair fault calibration.

## Per-car breakdown

| Car | n | Grok MAPE | Grok bias | Reg-adj MAPE | Reg-adj bias |
| --- | --- | --- | --- | --- | --- |
| Alfa Romeo Giulia | 8 | 18.5% | -12.5% | 18.2% | -11.8% |
| BMW 3 Series | 8 | 12.6% | -8.7% | 10.9% | -10.9% |
| Ford Focus | 8 | 22.5% | +11.5% | 20.2% | +11.3% |
| Ford Focus 2015 | 6 | 195.9% | +195.9% | 192.1% | +192.1% |
| Ford Focus 2020 | 6 | 29.5% | +14.1% | 26.4% | +13.2% |
| Honda Jazz | 8 | 10.9% | +4.8% | 11.4% | +7.4% |
| Hyundai IONIQ 5 | 8 | 16.8% | +10.9% | 13.6% | +7.0% |
| Hyundai Tucson | 8 | 15.4% | +7.1% | 13.4% | +5.1% |
| Jeep Renegade | 8 | 42.1% | +42.1% | 38.4% | +38.4% |
| Kia EV6 | 8 | 19.1% | +8.5% | 15.1% | +4.6% |
| Kia Sportage | 8 | 25.4% | +18.7% | 20.6% | +13.4% |
| Land Rover Discovery Sport | 8 | 45.8% | +45.8% | 44.3% | +44.3% |
| Nissan Leaf | 8 | 28.6% | +21.8% | 22.7% | +17.4% |
| Range Rover Evoque | 8 | 76.0% | +76.0% | 72.5% | +72.5% |
| Renault Captur | 8 | 57.5% | +57.5% | 58.1% | +58.1% |
| Skoda Octavia | 8 | 36.7% | +35.9% | 27.7% | +24.8% |
| Tesla Model 3 | 8 | 34.4% | +31.8% | 20.9% | +17.7% |
| Toyota Corolla | 4 | 27.3% | +27.3% | 30.6% | +30.6% |
| Toyota Yaris | 8 | 25.0% | +13.9% | 24.1% | +14.1% |
| Volkswagen Golf | 8 | 38.3% | +23.7% | 36.6% | +24.4% |
| Volkswagen Golf 2017 | 6 | 39.6% | +23.2% | 37.3% | +25.5% |
| Volkswagen Golf 2021 | 6 | 16.6% | -7.2% | 14.6% | -6.7% |
| Volkswagen ID.3 | 8 | 12.1% | +4.5% | 10.8% | +5.2% |

## Attribution: Grok vs reg adjustment

How much of the error sits in Grok vs the mileage/keeper adjustments. `grok→listing` is what Grok itself contributes; `reg→listing` is the final delta after mileage adjustment.

| Car | n | Grok→listing (mean err) | Reg→listing (mean err) | Mean adj factor |
| --- | --- | --- | --- | --- |
| Alfa Romeo Giulia | 8 | -12.5% | -11.8% | 1.011 |
| BMW 3 Series | 8 | -8.7% | -10.9% | 0.983 |
| Ford Focus | 8 | +11.5% | +11.3% | 1.004 |
| Ford Focus 2015 | 6 | +195.9% | +192.1% | 0.998 |
| Ford Focus 2020 | 6 | +14.1% | +13.2% | 1.000 |
| Honda Jazz | 8 | +4.8% | +7.4% | 1.026 |
| Hyundai IONIQ 5 | 8 | +10.9% | +7.0% | 0.967 |
| Hyundai Tucson | 8 | +7.1% | +5.1% | 0.985 |
| Jeep Renegade | 8 | +42.1% | +38.4% | 0.988 |
| Kia EV6 | 8 | +8.5% | +4.6% | 0.968 |
| Kia Sportage | 8 | +18.7% | +13.4% | 0.964 |
| Land Rover Discovery Sport | 8 | +45.8% | +44.3% | 0.995 |
| Nissan Leaf | 8 | +21.8% | +17.4% | 0.974 |
| Range Rover Evoque | 8 | +76.0% | +72.5% | 0.981 |
| Renault Captur | 8 | +57.5% | +58.1% | 1.003 |
| Skoda Octavia | 8 | +35.9% | +24.8% | 0.929 |
| Tesla Model 3 | 8 | +31.8% | +17.7% | 0.908 |
| Toyota Corolla | 4 | +27.3% | +30.6% | 1.027 |
| Toyota Yaris | 8 | +13.9% | +14.1% | 1.008 |
| Volkswagen Golf | 8 | +23.7% | +24.4% | 1.010 |
| Volkswagen Golf 2017 | 6 | +23.2% | +25.5% | 1.028 |
| Volkswagen Golf 2021 | 6 | -7.2% | -6.7% | 1.010 |
| Volkswagen ID.3 | 8 | +4.5% | +5.2% | 1.010 |

## Worst 10 offenders (by reg-adjusted error)

| Car | Year | Mileage | Listing £ | Grok £ | Reg-adj £ | Grok err | Reg err | Adj factor | Fallback? | URL |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Ford Focus 2015 | 2014 | 139,000 | £1,490 | £8,500 | £8,039 | +470.5% | +439.5% | 0.946 | no | [link](https://www.autotrader.co.uk/car-details/202604211753977) |
| Ford Focus 2015 | 2014 | 85,123 | £2,350 | £8,500 | £8,704 | +261.7% | +270.4% | 1.024 | no | [link](https://www.autotrader.co.uk/car-details/202604191679909) |
| Volkswagen Golf | 2022 | 36,000 | £4,378 | £14,000 | £14,000 | +219.8% | +219.8% | 1.000 | no | [link](https://www.autotrader.co.uk/car-details/202604231821956) |
| Ford Focus 2015 | 2016 | 100,000 | £2,799 | £8,500 | £8,351 | +203.7% | +198.4% | 0.983 | no | [link](https://www.autotrader.co.uk/car-details/202604121485911) |
| Ford Focus 2015 | 2015 | 90,446 | £3,750 | £8,500 | £8,500 | +126.7% | +126.7% | 1.000 | no | [link](https://www.autotrader.co.uk/car-details/202604061315616) |
| Jeep Renegade | 2019 | 119,460 | £5,990 | £14,800 | £13,024 | +147.1% | +117.4% | 0.880 | no | [link](https://www.autotrader.co.uk/car-details/202604041301483) |
| Range Rover Evoque | 2019 | 78,000 | £10,990 | £24,000 | £23,235 | +118.4% | +111.4% | 0.968 | no | [link](https://www.autotrader.co.uk/car-details/202604061322981) |
| Ford Focus 2015 | 2015 | 85,000 | £4,290 | £8,500 | £8,500 | +98.1% | +98.1% | 1.000 | no | [link](https://www.autotrader.co.uk/car-details/202604091422936) |
| Volkswagen Golf 2017 | 2016 | 83,000 | £6,990 | £13,500 | £13,500 | +93.1% | +93.1% | 1.000 | no | [link](https://www.autotrader.co.uk/car-details/202603180817987) |
| Land Rover Discovery Sport | 2019 | 96,000 | £10,995 | £22,500 | £20,922 | +104.6% | +90.3% | 0.930 | no | [link](https://www.autotrader.co.uk/car-details/202603190831593) |

## Notes

- **Grok base** = `calculateFinancialScore(car).breakdown.currentPrice`. Grok is prompted with the make+model only (not the listing year), so the same number is returned for all listings of the same model.
- **Reg-adjusted** = `grokBase × mileageFactor × keeperFactor`. `keeperFactor` is left at 1.0 because AutoTrader doesn't expose distinct MOT-centre count — the listing scrape captures `previousOwners` (where present) but it isn't fed into the formula.
- **`ageRatio` is not applied** in this benchmark: it normally re-anchors Grok's sweet-spot-year price to the listing's actual year, but `calculateFinancialScore` already returns an age-aware `currentPrice`, so re-applying it would double-count age.
- **Fallback rate** above 0% means Grok output was rejected (parse error, unrealistic depreciation, etc.) and the engine fell back to scrape-median or calibrated curves.
- AutoTrader doesn't differentiate trims in its search — sport/luxury trims (e.g., Yaris GR) inflate listing prices in the dataset and show up as worst offenders.
