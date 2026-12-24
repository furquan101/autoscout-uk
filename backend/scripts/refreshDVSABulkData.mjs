#!/usr/bin/env node
/**
 * Download fresh DVSA MOT bulk/delta data via the trade API.
 * Saves files to DVSA_DATA_DIR (default: ~/Downloads/dvsa-mot-data/).
 *
 * Usage:
 *   node scripts/refreshDVSABulkData.mjs             # bulk + all pending deltas
 *   node scripts/refreshDVSABulkData.mjs --delta-only # delta files only
 *   node scripts/refreshDVSABulkData.mjs --bulk-only  # bulk snapshot only
 *
 * After downloading, run processDVSADataV2.py to regenerate motPassRates.json.
 */

import axios from 'axios';
import { createWriteStream, mkdirSync, existsSync, unlinkSync } from 'fs';
import { pipeline } from 'stream/promises';
import { join, dirname } from 'path';
import { homedir } from 'os';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

import { getBulkDownloadURLs } from '../services/motHistoryAPI.js';

const DATA_DIR = process.env.DVSA_DATA_DIR || join(homedir(), 'Downloads', 'dvsa-mot-data');
const args = process.argv.slice(2);
const deltaOnly = args.includes('--delta-only');
const bulkOnly  = args.includes('--bulk-only');

if (deltaOnly && bulkOnly) {
  console.error('Error: --delta-only and --bulk-only are mutually exclusive.');
  process.exit(1);
}

const downloadFile = async (url, destDir) => {
  const filename = decodeURIComponent(url.split('/').pop().split('?')[0]);
  if (!filename || filename.length < 4 || !filename.includes('.')) {
    throw new Error(`Cannot derive a safe filename from URL: ${url}`);
  }
  const dest = join(destDir, filename);

  if (existsSync(dest)) {
    console.log(`  ✓ Already exists: ${filename}`);
    return dest;
  }

  console.log(`  ↓ Downloading: ${filename}`);
  const response = await axios.get(url, { responseType: 'stream' });
  const writer = createWriteStream(dest);
  try {
    await pipeline(response.data, writer);
  } catch (err) {
    unlinkSync(dest);   // remove partial file so next run retries
    throw err;
  }
  console.log(`  ✓ Saved: ${dest}`);
  return dest;
};

const main = async () => {
  mkdirSync(DATA_DIR, { recursive: true });
  console.log(`Data directory: ${DATA_DIR}`);

  console.log('Fetching bulk download URLs from DVSA trade API...');
  const urls = await getBulkDownloadURLs();
  if (!urls) {
    console.error('Failed to get download URLs. Check DVSA credentials in backend/.env');
    process.exit(1);
  }

  console.log(`Bulk files available  : ${(urls.bulk || []).length}`);
  console.log(`Delta files available : ${(urls.delta || []).length}`);

  const toDownload = [
    ...(!deltaOnly ? (urls.bulk || []) : []),
    ...(!bulkOnly  ? (urls.delta || []) : []),
  ];

  if (toDownload.length === 0) {
    console.log('No files to download.');
    return;
  }

  console.log(`\nDownloading ${toDownload.length} file(s)...`);
  const downloaded = [];
  for (const item of toDownload) {
    const url = item.downloadUrl ?? item;  // support both object and plain-string forms
    const sizeMB = item.fileSize ? (item.fileSize / 1024 / 1024).toFixed(0) : '?';
    console.log(`  size: ${sizeMB} MB  (${item.fileCreatedOn ?? ''})`);
    try {
      const path = await downloadFile(url, DATA_DIR);
      downloaded.push(path);
    } catch (err) {
      console.error(`  ✗ Failed: ${url} — ${err.message}`);
    }
  }

  console.log(`\n✅ Downloaded ${downloaded.length}/${toDownload.length} files to ${DATA_DIR}`);
  console.log('\nNext step — regenerate motPassRates.json:');
  console.log(`  python3 scripts/processDVSADataV2.py --data-dir "${DATA_DIR}" --output data/motPassRates.json`);
};

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
