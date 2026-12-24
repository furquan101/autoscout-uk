# MOT-Flow Pricing Benchmark — 2026-04-27

Comparing **Grok base** and **reg-adjusted** price estimates against real AutoTrader listing asking prices.

- **Source**: listings-2026-04-25.json
- **Listings scored**: 172
- **Cars covered**: 23
- **Fallback rate**: 15/172 (9%) listings hit the scrape-history / calibrated-curve fallback instead of using Grok directly

## Headline metrics

| Path | MAPE | Within ±10% | Within ±20% | Bias | n |
| --- | --- | --- | --- | --- | --- |
| Grok base only | 21.2% | 26% | 57% | +1.5% | 172 |
| Reg-adjusted | 21.2% | 26% | 57% | +1.5% | 172 |

MAPE = mean absolute percentage error vs listing asking price. Bias > 0 means we overestimate.

## Per-tier breakdown

| Tier | n | Grok MAPE | Grok bias | Reg-adj MAPE | Reg-adj bias |
| --- | --- | --- | --- | --- | --- |
| A | 28 | 21.0% | +15.5% | 21.0% | +15.5% |
| B | 40 | 20.3% | +10.5% | 20.3% | +10.5% |
| C | 40 | 24.5% | -22.4% | 24.5% | -22.4% |
| D | 40 | 17.1% | +12.1% | 17.1% | +12.1% |
| FAULT_TEST | 24 | 24.5% | -7.6% | 24.5% | -7.6% |

Tiers: A=high reliability, B=average, C=fault-prone, D=EVs, FAULT_TEST=year-pair fault calibration.

## Per-car breakdown

| Car | n | Grok MAPE | Grok bias | Reg-adj MAPE | Reg-adj bias |
| --- | --- | --- | --- | --- | --- |
| Alfa Romeo Giulia | 8 | 27.7% | -27.7% | 27.7% | -27.7% |
| BMW 3 Series | 8 | 12.5% | -12.5% | 12.5% | -12.5% |
| Ford Focus | 8 | 13.6% | +5.2% | 13.6% | +5.2% |
| Ford Focus 2015 | 6 | 39.2% | +6.9% | 39.2% | +6.9% |
| Ford Focus 2020 | 6 | 18.6% | -2.9% | 18.6% | -2.9% |
| Honda Jazz | 8 | 10.5% | +6.1% | 10.5% | +6.1% |
| Hyundai IONIQ 5 | 8 | 16.3% | +16.3% | 16.3% | +16.3% |
| Hyundai Tucson | 8 | 19.8% | +19.8% | 19.8% | +19.8% |
| Jeep Renegade | 8 | 32.3% | -32.3% | 32.3% | -32.3% |
| Kia EV6 | 8 | 18.7% | +13.7% | 18.7% | +13.7% |
| Kia Sportage | 8 | 20.1% | +13.1% | 20.1% | +13.1% |
| Land Rover Discovery Sport | 8 | 23.1% | -22.0% | 23.1% | -22.0% |
| Nissan Leaf | 8 | 25.6% | +20.5% | 25.6% | +20.5% |
| Range Rover Evoque | 8 | 14.1% | -4.7% | 14.1% | -4.7% |
| Renault Captur | 8 | 25.3% | -25.3% | 25.3% | -25.3% |
| Skoda Octavia | 8 | 26.4% | +21.4% | 26.4% | +21.4% |
| Tesla Model 3 | 8 | 10.5% | -0.6% | 10.5% | -0.6% |
| Toyota Corolla | 4 | 26.2% | +26.2% | 26.2% | +26.2% |
| Toyota Yaris | 8 | 23.5% | +13.5% | 23.5% | +13.5% |
| Volkswagen Golf | 8 | 35.4% | +27.1% | 35.4% | +27.1% |
| Volkswagen Golf 2017 | 6 | 24.7% | -19.0% | 24.7% | -19.0% |
| Volkswagen Golf 2021 | 6 | 15.6% | -15.6% | 15.6% | -15.6% |
| Volkswagen ID.3 | 8 | 14.7% | +10.8% | 14.7% | +10.8% |

## Attribution: Grok vs reg adjustment

How much of the error sits in Grok vs the mileage/keeper adjustments. `grok→listing` is what Grok itself contributes; `reg→listing` is the final delta after mileage adjustment.

| Car | n | Grok→listing (mean err) | Reg→listing (mean err) | Mean adj factor |
| --- | --- | --- | --- | --- |
| Alfa Romeo Giulia | 8 | -27.7% | -27.7% | 1.000 |
| BMW 3 Series | 8 | -12.5% | -12.5% | 1.000 |
| Ford Focus | 8 | +5.2% | +5.2% | 1.000 |
| Ford Focus 2015 | 6 | +6.9% | +6.9% | 1.000 |
| Ford Focus 2020 | 6 | -2.9% | -2.9% | 1.000 |
| Honda Jazz | 8 | +6.1% | +6.1% | 1.000 |
| Hyundai IONIQ 5 | 8 | +16.3% | +16.3% | 1.000 |
| Hyundai Tucson | 8 | +19.8% | +19.8% | 1.000 |
| Jeep Renegade | 8 | -32.3% | -32.3% | 1.000 |
| Kia EV6 | 8 | +13.7% | +13.7% | 1.000 |
| Kia Sportage | 8 | +13.1% | +13.1% | 1.000 |
| Land Rover Discovery Sport | 8 | -22.0% | -22.0% | 1.000 |
| Nissan Leaf | 8 | +20.5% | +20.5% | 1.000 |
| Range Rover Evoque | 8 | -4.7% | -4.7% | 1.000 |
| Renault Captur | 8 | -25.3% | -25.3% | 1.000 |
| Skoda Octavia | 8 | +21.4% | +21.4% | 1.000 |
| Tesla Model 3 | 8 | -0.6% | -0.6% | 1.000 |
| Toyota Corolla | 4 | +26.2% | +26.2% | 1.000 |
| Toyota Yaris | 8 | +13.5% | +13.5% | 1.000 |
| Volkswagen Golf | 8 | +27.1% | +27.1% | 1.000 |
| Volkswagen Golf 2017 | 6 | -19.0% | -19.0% | 1.000 |
| Volkswagen Golf 2021 | 6 | -15.6% | -15.6% | 1.000 |
| Volkswagen ID.3 | 8 | +10.8% | +10.8% | 1.000 |

## Worst 10 offenders (by reg-adjusted error)

| Car | Year | Mileage | Listing £ | Grok £ | Reg-adj £ | Grok err | Reg err | Adj factor | Fallback? | URL |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Volkswagen Golf | 2022 | 36,000 | £4,378 | £14,800 | £14,800 | +238.1% | +238.1% | 1.000 | no | [link](https://www.autotrader.co.uk/car-details/202604231821956) |
| Ford Focus 2015 | 2014 | 139,000 | £1,490 | £2,800 | £2,800 | +87.9% | +87.9% | 1.000 | no | [link](https://www.autotrader.co.uk/car-details/202604211753977) |
| Nissan Leaf | 2022 | 10,517 | £10,766 | £18,500 | £18,500 | +71.8% | +71.8% | 1.000 | no | [link](https://www.autotrader.co.uk/car-details/202602109803736) |
| Skoda Octavia | 2021 | 93,600 | £7,999 | £12,800 | £12,800 | +60.0% | +60.0% | 1.000 | no | [link](https://www.autotrader.co.uk/car-details/202603220904999) |
| Ford Focus 2015 | 2016 | 53,933 | £7,390 | £3,200 | £3,200 | -56.7% | -56.7% | 1.000 | no | [link](https://www.autotrader.co.uk/car-details/202604241848168) |
| Volkswagen Golf 2017 | 2017 | 41,498 | £20,430 | £10,350 | £10,350 | -49.3% | -49.3% | 1.000 | yes | [link](https://www.autotrader.co.uk/car-details/202604241856022) |
| Jeep Renegade | 2020 | 25,000 | £12,490 | £7,200 | £7,200 | -42.4% | -42.4% | 1.000 | no | [link](https://www.autotrader.co.uk/car-details/202604081369021) |
| Alfa Romeo Giulia | 2019 | 35,000 | £27,940 | £16,200 | £16,200 | -42.0% | -42.0% | 1.000 | no | [link](https://www.autotrader.co.uk/car-details/202604201693586) |
| Hyundai Tucson | 2021 | 80,162 | £11,490 | £16,200 | £16,200 | +41.0% | +41.0% | 1.000 | no | [link](https://www.autotrader.co.uk/car-details/202604211732930) |
| Toyota Yaris | 2021 | 6,100 | £21,999 | £13,200 | £13,200 | -40.0% | -40.0% | 1.000 | no | [link](https://www.autotrader.co.uk/car-details/202503109958122) |

## Notes

- **Grok base** = `calculateFinancialScore(car).breakdown.currentPrice`. Grok is prompted with the make+model only (not the listing year), so the same number is returned for all listings of the same model.
- **Reg-adjusted** = `grokBase × mileageFactor × keeperFactor`. `keeperFactor` is left at 1.0 because AutoTrader doesn't expose distinct MOT-centre count — the listing scrape captures `previousOwners` (where present) but it isn't fed into the formula.
- **`ageRatio` is not applied** in this benchmark: it normally re-anchors Grok's sweet-spot-year price to the listing's actual year, but `calculateFinancialScore` already returns an age-aware `currentPrice`, so re-applying it would double-count age.
- **Fallback rate** above 0% means Grok output was rejected (parse error, unrealistic depreciation, etc.) and the engine fell back to scrape-median or calibrated curves.
- AutoTrader doesn't differentiate trims in its search — sport/luxury trims (e.g., Yaris GR) inflate listing prices in the dataset and show up as worst offenders.
