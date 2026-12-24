#!/usr/bin/env node

import {
  FUEL_PRICES_FILE,
  fetchLiveFuelPrices,
  writeFuelPricesSnapshot,
} from '../services/fuelPriceService.js';

const dryRun = process.argv.includes('--dry-run');

async function main() {
  const prices = await fetchLiveFuelPrices();

  if (dryRun) {
    console.log(JSON.stringify(prices, null, 2));
    return;
  }

  const snapshot = writeFuelPricesSnapshot(prices, FUEL_PRICES_FILE);
  console.log(
    `[fuel-prices] Snapshot written to ${FUEL_PRICES_FILE}: ` +
    `petrol ${snapshot.petrolPencePerLitre}p/L, ` +
    `diesel ${snapshot.dieselPencePerLitre}p/L (${snapshot.date || 'latest'})`
  );
}

main().catch(error => {
  console.error(`[fuel-prices] Refresh failed: ${error.message}`);
  process.exit(1);
});
