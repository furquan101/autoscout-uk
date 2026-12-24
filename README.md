# AutoScout UK

The full code and data behind [AutoScout](https://autoscout.fyi), a used car guide for UK buyers. It covers prices, MOT results, recalls, known faults, running costs and which years to buy.

It runs on the data in this repo, so you don't need any API keys.

## Run it

You need Node 22 or later.

```bash
npm ci
npm ci --prefix backend
cp .env.example .env
```

Start the backend, then the site in a second terminal:

```bash
npm --prefix backend start
```

```bash
npm run dev
```

Open http://localhost:5191.

## Get the data

It's all plain JSON, TypeScript or Markdown, so you can use it without running the app.

| Data | Where |
| --- | --- |
| Buying reports, 1,577 files | `public/cache/reports/`, listed in `public/cache/manifest.json` |
| The same guides as Markdown | `public/cars/` |
| MOT pass rates by model and year | `backend/data/motPassRates.json` |
| Reasons cars fail their MOT | `backend/data/motFailureReasons.json` |
| UK recalls by model and year | `backend/data/ukRecallData.json` |
| US complaints and recalls | `backend/data/nhtsaComplaintData.json` |
| Known faults | `backend/data/knownFaults.json` |
| Typical prices by model | `data/priceAnchors.ts`, `data/priceAnchorsPerGeneration.json` |
| Price history | `data/priceHistory.json` |
| Prices collected from Auto Trader | `backend/benchmark/*prices*.json`, `backend/benchmark/listings-2026-04-25.json` |
| Depreciation and new prices | `data/depreciationData.json`, `data/msrpPerGeneration.json` |
| Parkers ratings and specs | `data/parkersPerGeneration.json`, `backend/data/parkersModels.json` |
| Servicing schedules | `data/serviceSchedules.ts` |
| Fuel economy, road tax and insurance groups | `backend/data/wltpData.json`, `vedBands.json`, `insuranceGroups.json` |

With the backend running, you can also fetch it over HTTP:

```bash
curl "http://localhost:3001/api/car-report/Ford%20Fiesta"
curl "http://localhost:3001/api/dvsa-mot/Ford%20Fiesta"
curl "http://localhost:3001/api/uk-recalls/Ford%20Fiesta/2018"
curl "http://localhost:3001/api/cars-by-budget?budget=under-10000"
```

## Before you rely on it

- **The data is a snapshot.** Most of it was collected between February and December 2026.
- **The reports were written with AI.** The example adverts inside them (`details.listings`) are often made up, and many of their links don't work. Don't treat them as real cars for sale.
- **Some MOT test counts look too high**, probably because tests were counted more than once. Pass rates are safer to use than counts.
- **Car photos aren't in this repo.** The app loads them from AutoScout's image store, which may change. Set `VITE_IMAGE_BASE_URL` to use your own.

## Optional keys

`.env.example` lists every setting. Keys turn on new AI reports, number plate lookups, live prices and feedback emails.

The scheduled scrapers are off. Before you turn them on with `ENABLE_INTERNAL_SCHEDULER=true`, check the terms of the sites they visit.

## Checks

```bash
npm run test:depreciation
npm run build:vercel
npx playwright test --project="Desktop Chrome"
```

Ten browser tests and one unit test currently fail. They cover number plate pricing, the poor performers row and some mobile layouts. Fixes are welcome.

## Licence

The code is [MIT](LICENSE). The data, logos and photos aren't covered by it:

- **DVSA MOT and recall data:** [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/)
- **Auto Trader, Parkers and other collected data:** belongs to its owners. Check their terms before you publish or sell anything built on it.
- **Logos and photos:** belong to their owners.
