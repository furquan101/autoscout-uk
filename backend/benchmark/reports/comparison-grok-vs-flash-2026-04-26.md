# Pricing benchmark — Grok vs Flash — 2026-04-26

Comparing two LLM pricing runs against the same set of real AutoTrader listings.

- **Grok** source: `reg-pricing-results-2026-04-26-15car-grok.json` (45 listings)
- **Flash** source: `reg-pricing-results-2026-04-26-15car-flash.json` (45 listings)

## Headline metrics

| Run | Base MAPE | Base bias | Base ±10% | Base ±20% | Reg MAPE | Reg bias | Reg ±20% | Fallback rate | n |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Grok | 24.2% | +1.4% | 18% | 56% | 22.0% | +0.8% | 58% | 9/45 | 45 |
| Flash | 24.6% | +2.1% | 29% | 53% | 22.6% | +1.6% | 58% | 9/45 | 45 |

## Per-tier comparison

| Tier | n | Grok base MAPE | Grok base bias | Flash base MAPE | Flash base bias | Δ MAPE |
| --- | --- | --- | --- | --- | --- | --- |
| A | 9 | 18.9% | +2.2% | 20.3% | -0.9% | 1.4pp |
| B | 9 | 13.9% | -6.9% | 13.7% | -6.8% | -0.3pp |
| C | 9 | 30.0% | -11.8% | 22.3% | -18.2% | -7.7pp |
| D | 9 | 19.8% | +8.9% | 16.9% | +10.6% | -2.9pp |
| FAULT_TEST | 9 | 38.3% | +14.4% | 49.8% | +25.9% | 11.5pp |

## Per-car comparison (base prices)

| Car | n | Grok MAPE | Grok bias | Flash MAPE | Flash bias | Winner |
| --- | --- | --- | --- | --- | --- | --- |
| Alfa Romeo Giulia | 3 | 32.3% | -32.3% | 29.2% | -29.2% | Flash |
| BMW 3 Series | 3 | 13.5% | -7.8% | 13.5% | -7.8% | tie |
| Ford Focus | 3 | 10.7% | +2.1% | 10.1% | +4.8% | tie |
| Ford Focus 2015 | 3 | 73.4% | +73.4% | 107.9% | +107.9% | Grok |
| Ford Focus 2020 | 3 | 25.2% | -25.2% | 25.2% | -25.2% | tie |
| Honda Jazz | 3 | 11.6% | -2.0% | 13.5% | -10.5% | Grok |
| Kia EV6 | 3 | 16.5% | +3.3% | 15.2% | +8.1% | Flash |
| Land Rover Discovery Sport | 3 | 25.9% | -16.8% | 24.4% | -18.3% | Flash |
| Range Rover Evoque | 3 | 31.8% | +13.7% | 13.2% | -7.1% | Flash |
| Tesla Model 3 | 3 | 26.9% | +26.9% | 23.3% | +23.3% | Flash |
| Toyota Corolla | 3 | 15.2% | +15.2% | 15.2% | +15.2% | tie |
| Toyota Yaris | 3 | 29.9% | -6.5% | 32.3% | -7.2% | Grok |
| Volkswagen Golf | 3 | 17.6% | -15.0% | 17.3% | -17.3% | tie |
| Volkswagen Golf 2017 | 3 | 16.4% | -5.1% | 16.4% | -5.1% | tie |
| Volkswagen ID.3 | 3 | 15.8% | -3.4% | 12.1% | +0.3% | Flash |

## Listing-level: where models diverge most

Top 10 listings where the two models disagree the most on base price.

| Car | Year | Mileage | Listing £ | Grok £ | Flash £ | Grok err | Flash err | Δ £ | URL |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Range Rover Evoque | 2019 | 78,000 | £10,990 | £17,100 | £12,000 | +55.6% | +9.2% | £5,100 | [link](https://www.autotrader.co.uk/car-details/202604061322981) |
| Range Rover Evoque | 2019 | 57,200 | £15,190 | £17,100 | £12,000 | +12.6% | -21.0% | £5,100 | [link](https://www.autotrader.co.uk/car-details/202603261047343) |
| Range Rover Evoque | 2021 | 56,087 | £19,900 | £14,500 | £18,000 | -27.1% | -9.5% | £-3,500 | [link](https://www.autotrader.co.uk/car-details/202604231817941) |
| Ford Focus 2015 | 2016 | 100,000 | £2,799 | £3,500 | £6,400 | +25.0% | +128.7% | £-2,900 | [link](https://www.autotrader.co.uk/car-details/202604121485911) |
| Volkswagen Golf | 2022 | 15,491 | £20,353 | £14,000 | £16,800 | -31.2% | -17.5% | £-2,800 | [link](https://www.autotrader.co.uk/car-details/202602099790291) |
| Volkswagen ID.3 | 2021 | 12,572 | £17,997 | £14,000 | £16,000 | -22.2% | -11.1% | £-2,000 | [link](https://www.autotrader.co.uk/car-details/202602109802358) |
| Tesla Model 3 | 2022 | 22,769 | £17,889 | £19,800 | £18,000 | +10.7% | +0.6% | £1,800 | [link](https://www.autotrader.co.uk/car-details/202604161593307) |
| Alfa Romeo Giulia | 2019 | 42,109 | £19,995 | £12,950 | £14,700 | -35.2% | -26.5% | £-1,750 | [link](https://www.autotrader.co.uk/car-details/202604211746602) |
| Volkswagen Golf | 2020 | 40,900 | £16,400 | £13,500 | £12,000 | -17.7% | -26.8% | £1,500 | [link](https://www.autotrader.co.uk/car-details/202603251006820) |
| Volkswagen Golf | 2020 | 62,808 | £12,990 | £13,500 | £12,000 | +3.9% | -7.6% | £1,500 | [link](https://www.autotrader.co.uk/car-details/202604091415430) |

## Notes

- **MAPE** = mean absolute percentage error vs listing asking price. Lower is better.
- **Bias** > 0 means we overestimate.
- **Base** = LLM's currentUsedPrice (no reg adjustments). **Reg-adjusted** = base × mileageFactor.
- Both runs use the same listings file and the same financial-engine path; only the OpenRouter model differs.
