#!/usr/bin/env node
/**
 * downloadUKRecallsCSV.mjs — Download the DVSA vehicle recalls bulk CSV
 *
 * Uses stealth puppeteer to bypass Incapsula protection on
 * check-vehicle-recalls.service.gov.uk and download RecallsFile.csv.
 *
 * Usage:
 *   node scripts/downloadUKRecallsCSV.mjs
 *   node scripts/downloadUKRecallsCSV.mjs --output /tmp/RecallsFile.csv
 *
 * After downloading, run:
 *   python3 scripts/processUKRecallsCSV.py --input /tmp/RecallsFile.csv --output data/ukRecallData.json
 */

import puppeteer from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';
import { mkdirSync, readdirSync, renameSync, statSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

puppeteer.use(StealthPlugin());

const __dirname = dirname(fileURLToPath(import.meta.url));

const args = process.argv.slice(2);
const outputArg = args.find(a => a.startsWith('--output='))?.split('=')[1]
  || args[args.indexOf('--output') + 1];
const OUTPUT_PATH = outputArg || join(__dirname, '..', 'data', 'RecallsFile.csv');

const DOWNLOAD_DIR = join(dirname(OUTPUT_PATH));
const CSV_URL = 'https://www.check-vehicle-recalls.service.gov.uk/documents/RecallsFile.csv';
const START_URL = 'https://www.check-vehicle-recalls.service.gov.uk/recall-type/vehicle/make';

async function main() {
  mkdirSync(DOWNLOAD_DIR, { recursive: true });

  console.log(`Downloading UK DVSA recalls CSV...`);
  console.log(`Output: ${OUTPUT_PATH}`);

  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setUserAgent(
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  );

  // Set up CDP download to capture the file
  const client = await page.target().createCDPSession();
  await client.send('Page.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: DOWNLOAD_DIR,
  });

  // Navigate to a page on the domain first (establishes stealth session)
  console.log('Establishing session on DVSA recalls site...');
  await page.goto(START_URL, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await new Promise(r => setTimeout(r, 2_000));

  // Initiate CSV download
  console.log('Initiating CSV download...');
  await page.goto(CSV_URL, { waitUntil: 'domcontentloaded', timeout: 10_000 }).catch(() => {
    // ERR_ABORTED is expected for file downloads
  });

  // Wait for file to appear in download dir
  const TIMEOUT = 60_000;
  const start = Date.now();
  let csvFile = null;

  while (Date.now() - start < TIMEOUT) {
    await new Promise(r => setTimeout(r, 1_000));
    const files = existsSync(DOWNLOAD_DIR) ? readdirSync(DOWNLOAD_DIR) : [];
    const completed = files.filter(f => f.toLowerCase().includes('recall') && !f.endsWith('.crdownload'));
    const inProgress = files.filter(f => f.endsWith('.crdownload'));

    if (inProgress.length > 0) {
      const sizeKB = Math.round(statSync(join(DOWNLOAD_DIR, inProgress[0])).size / 1024);
      process.stdout.write(`\r  Downloading... ${sizeKB} KB`);
    }

    if (completed.length > 0) {
      csvFile = join(DOWNLOAD_DIR, completed[0]);
      console.log(`\n  ✓ Downloaded: ${completed[0]} (${Math.round(statSync(csvFile).size / 1024)} KB)`);
      break;
    }
  }

  await browser.close();

  if (!csvFile) {
    console.error('Error: CSV download timed out');
    process.exit(1);
  }

  // Rename to target output path if different
  if (csvFile !== OUTPUT_PATH) {
    renameSync(csvFile, OUTPUT_PATH);
    console.log(`  Moved to: ${OUTPUT_PATH}`);
  }

  console.log('\nNext step — regenerate ukRecallData.json:');
  console.log(`  python3 scripts/processUKRecallsCSV.py --input "${OUTPUT_PATH}" --output data/ukRecallData.json`);
}

main().catch(err => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
