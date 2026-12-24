#!/usr/bin/env node

import { spawn } from 'child_process';
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join, basename } from 'path';
import { homedir } from 'os';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const BACKEND_DIR = join(__dirname, '..');

function runCommand(command, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: BACKEND_DIR,
      env: process.env,
      stdio: 'inherit',
    });
    child.on('error', reject);
    child.on('close', code => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`${command} exited with code ${code}`));
    });
  });
}

async function main() {
  const dataDir = process.env.DVSA_DATA_DIR || join(homedir(), 'Downloads', 'dvsa-mot-data');
  const manifestPath = join(BACKEND_DIR, 'data', 'dvsa-processed.json');
  const outputPath = join(BACKEND_DIR, 'data', 'motPassRates.json');

  console.log('[dvsa] Starting weekly DVSA delta refresh');
  console.log(`[dvsa] Data directory: ${dataDir}`);

  await runCommand(process.execPath, [join(__dirname, 'refreshDVSABulkData.mjs'), '--delta-only']);

  const processed = existsSync(manifestPath)
    ? JSON.parse(readFileSync(manifestPath, 'utf8'))
    : { files: [] };
  const processedSet = new Set(processed.files || []);

  const allZips = readdirSync(dataDir)
    .filter(file => file.endsWith('.zip') && !file.startsWith('bulk-'))
    .map(file => join(dataDir, file));
  const newZips = allZips.filter(zipPath => !processedSet.has(basename(zipPath)));

  if (newZips.length === 0) {
    console.log('[dvsa] No new delta zips to process.');
    return;
  }

  console.log(`[dvsa] Processing ${newZips.length} new delta zip(s)...`);
  await runCommand('python3', [
    join(__dirname, 'processDVSADataV2.py'),
    '--zips',
    ...newZips,
    '--merge-into',
    outputPath,
    '--output',
    outputPath,
  ]);

  for (const zipPath of newZips) {
    processedSet.add(basename(zipPath));
  }

  writeFileSync(
    manifestPath,
    JSON.stringify({ files: [...processedSet].sort() }, null, 2)
  );

  console.log('[dvsa] Weekly DVSA delta refresh complete.');
}

main().catch(error => {
  console.error('[dvsa] Weekly DVSA delta refresh failed:', error.message);
  process.exit(1);
});
