#!/usr/bin/env node
/**
 * Generates public/og-default.jpg — the social share preview image
 * for autoscout.fyi links on iPhone, Twitter, WhatsApp etc.
 *
 * Uses the hero image as background with a branded text overlay.
 * Run: node scripts/generateOGImage.mjs
 */

import sharp from 'sharp';
import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

const INPUT  = join(ROOT, 'public', 'hero-image.png');
const OUTPUT = join(ROOT, 'public', 'og-default.jpg');

const W = 1200;
const H = 630;

// SVG overlay: dark gradient left → transparent right, brand + tagline
const overlay = `
<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="fadeL" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%"   stop-color="#000000" stop-opacity="0.82" />
      <stop offset="55%"  stop-color="#000000" stop-opacity="0.50" />
      <stop offset="100%" stop-color="#000000" stop-opacity="0.05" />
    </linearGradient>
    <linearGradient id="fadeB" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%"   stop-color="#000000" stop-opacity="0" />
      <stop offset="100%" stop-color="#000000" stop-opacity="0.35" />
    </linearGradient>
  </defs>

  <!-- Dark gradient overlays -->
  <rect width="${W}" height="${H}" fill="url(#fadeL)" />
  <rect width="${W}" height="${H}" fill="url(#fadeB)" />

  <!-- AutoScout wordmark -->
  <rect x="52" y="52" width="136" height="36" rx="5" fill="#1c3c95" />
  <text x="68" y="77" font-family="Arial Black, Arial, sans-serif" font-size="22" font-weight="900" font-style="italic" fill="white" letter-spacing="-0.5">Auto</text>
  <text x="130" y="77" font-family="Arial Black, Arial, sans-serif" font-size="22" font-weight="900" font-style="italic" fill="#1c3c95">Scout</text>
  <rect x="167" y="52" width="60" height="36" rx="0 5 5 0" fill="white" />
  <text x="197" y="77" font-family="Arial Black, Arial, sans-serif" font-size="22" font-weight="900" font-style="italic" fill="#1c3c95" text-anchor="middle">Scout</text>

  <!-- Main headline -->
  <text x="52" y="200" font-family="Arial Black, Arial, sans-serif" font-size="58" font-weight="900" fill="white" letter-spacing="-1">Right model.</text>
  <text x="52" y="272" font-family="Arial Black, Arial, sans-serif" font-size="58" font-weight="900" fill="white" letter-spacing="-1">Right year.</text>
  <text x="52" y="344" font-family="Arial Black, Arial, sans-serif" font-size="58" font-weight="900" fill="#6b9eff" letter-spacing="-1">Right price.</text>

  <!-- Subline -->
  <text x="52" y="415" font-family="Arial, sans-serif" font-size="22" fill="rgba(255,255,255,0.80)">UK used car guide backed by 33 million MOT tests.</text>

  <!-- URL badge -->
  <rect x="52" y="556" width="188" height="38" rx="19" fill="rgba(255,255,255,0.12)" />
  <text x="146" y="580" font-family="Arial, sans-serif" font-size="17" fill="rgba(255,255,255,0.85)" text-anchor="middle" font-weight="600">autoscout.fyi</text>
</svg>
`.trim();

async function main() {
  console.log('Generating OG image...');

  await sharp(INPUT)
    .resize(W, H, { fit: 'cover', position: 'centre' })
    .composite([{ input: Buffer.from(overlay), blend: 'over' }])
    .jpeg({ quality: 90, mozjpeg: true })
    .toFile(OUTPUT);

  const { size } = await sharp(OUTPUT).metadata().then(() => require('fs').statSync(OUTPUT));
  console.log(`✅ Written ${OUTPUT} (${Math.round(readFileSync(OUTPUT).length / 1024)}KB)`);
}

main().catch(e => { console.error(e); process.exit(1); });
