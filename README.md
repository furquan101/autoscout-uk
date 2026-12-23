# AutoScout

A small web app for comparing used cars in the UK. Search 279 models, filter by budget, and see typical asking prices, MOT pass rates and recalls.

This is the bare-bones version of AutoScout. It runs entirely on the sample data in this repository, so you don't need any API keys.

## Run it

You need Node.js 22.18 or newer.

```bash
npm install
npm run dev
```

`npm test` runs the tests and `npm run build` makes a production build. You can deploy the result to Vercel or any static host.

## The data

Everything is in [`data/cars.json`](data/cars.json), one car per line. The fields are described in [`src/cars.ts`](src/cars.ts).

| Data | Source | Date |
| --- | --- | --- |
| Prices | Dealer asking prices from public Auto Trader UK search results, for cars with 20,000 to 60,000 miles | March 2026 |
| MOT pass rates | DVSA | December 2026 |
| Recalls | DVSA | April 2026 |

Things to know before you build on it:

- **It's a snapshot.** Nothing here updates, so don't use the prices to value a car today.
- **Prices are summaries.** Each one is a median and a middle range from 14 to 52 adverts. There are no individual adverts, sellers, photos or reviews.
- **Asking prices aren't sale prices.** They also mix trims, engines and fuel types.
- **There are gaps.** 94 models have no MOT data and 45 have no recall data, usually because the names didn't match.

To use your own data, replace `data/cars.json` with a file in the same shape.

## Licence

The code is under the [MIT licence](LICENSE).

The data isn't covered by it. MOT and recall figures contain public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). The price summaries come from Auto Trader search results, so check its terms before using them commercially. This project isn't connected to or endorsed by Auto Trader or DVSA.
