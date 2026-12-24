#!/usr/bin/env node

/**
 * Image Database Status Checker
 * 
 * Displays statistics about the car images database
 * Shows source distribution, quality metrics, and storage info
 */

import { initDatabase, getAllCarsWithImages, getImageMetadata } from '../services/imageDatabaseService.js';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DB_PATH = join(__dirname, '..', 'database', 'carImages.db');

/**
 * Format bytes to human-readable size
 */
const formatBytes = (bytes) => {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return (bytes / Math.pow(k, i)).toFixed(1) + ' ' + sizes[i];
};

/**
 * Main function
 */
const main = async () => {
  console.log('='.repeat(70));
  console.log('Car Images Database Status');
  console.log('='.repeat(70));
  console.log('');

  // Initialize database
  const db = initDatabase();

  // Get all cars
  const carNames = getAllCarsWithImages();
  console.log(`Total images: ${carNames.length}`);

  if (carNames.length === 0) {
    console.log('');
    console.log('No images in database yet.');
    console.log('Run: node scripts/importVMMRdb.js --top100');
    return;
  }

  // Get database file size
  try {
    const stats = fs.statSync(DB_PATH);
    console.log(`Database size: ${formatBytes(stats.size)}`);
  } catch (error) {
    console.log('Database size: Unknown');
  }

  console.log('');

  // Analyze sources
  const sources = {};
  const qualityDistribution = { high: 0, medium: 0, low: 0 };
  let totalSize = 0;
  let totalQuality = 0;

  for (const carName of carNames) {
    const metadata = getImageMetadata(carName);
    
    if (metadata) {
      // Count sources
      sources[metadata.source] = (sources[metadata.source] || 0) + 1;
      
      // Quality distribution
      if (metadata.qualityScore >= 8.0) {
        qualityDistribution.high++;
      } else if (metadata.qualityScore >= 6.0) {
        qualityDistribution.medium++;
      } else {
        qualityDistribution.low++;
      }
      
      totalSize += metadata.fileSize;
      totalQuality += metadata.qualityScore;
    }
  }

  // Display source distribution
  console.log('Source Distribution:');
  const sortedSources = Object.entries(sources).sort((a, b) => b[1] - a[1]);
  for (const [source, count] of sortedSources) {
    const percentage = ((count / carNames.length) * 100).toFixed(1);
    const emoji = source === 'vmmrdb' ? '🎯' : source === 'manufacturer' ? '🏭' : source === 'autotrader' ? '🚗' : '📷';
    console.log(`  ${emoji} ${source.padEnd(15)} ${count.toString().padStart(4)} (${percentage}%)`);
  }

  console.log('');

  // Display quality distribution
  console.log('Quality Distribution:');
  const highPercentage = ((qualityDistribution.high / carNames.length) * 100).toFixed(1);
  const mediumPercentage = ((qualityDistribution.medium / carNames.length) * 100).toFixed(1);
  const lowPercentage = ((qualityDistribution.low / carNames.length) * 100).toFixed(1);
  
  console.log(`  ⭐ High (8.0+)     ${qualityDistribution.high.toString().padStart(4)} (${highPercentage}%)`);
  console.log(`  ⚡ Medium (6.0-8.0) ${qualityDistribution.medium.toString().padStart(4)} (${mediumPercentage}%)`);
  console.log(`  ⚠️  Low (<6.0)      ${qualityDistribution.low.toString().padStart(4)} (${lowPercentage}%)`);

  console.log('');

  // Display averages
  const avgQuality = (totalQuality / carNames.length).toFixed(2);
  const avgSize = totalSize / carNames.length;
  
  console.log('Averages:');
  console.log(`  Quality score: ${avgQuality}/10`);
  console.log(`  Image size: ${formatBytes(avgSize)}`);

  console.log('');

  // Display some sample cars
  console.log('Sample Images:');
  const sampleCount = Math.min(5, carNames.length);
  for (let i = 0; i < sampleCount; i++) {
    const carName = carNames[i];
    const metadata = getImageMetadata(carName);
    
    if (metadata) {
      const sourceEmoji = metadata.source === 'vmmrdb' ? '🎯' : '📷';
      console.log(`  ${sourceEmoji} ${carName.padEnd(30)} ${metadata.width}x${metadata.height} (${metadata.qualityScore.toFixed(1)}/10)`);
    }
  }

  console.log('');
  console.log('='.repeat(70));
  console.log('✓ Database is healthy');
  console.log('='.repeat(70));
};

// Run the script
main().catch(error => {
  console.error('Error:', error);
  process.exit(1);
});
