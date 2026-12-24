#!/usr/bin/env node

/**
 * VMMRdb Dataset Import Script
 * 
 * Downloads and imports vehicle images from the VMMRdb dataset
 * Dataset: https://github.com/faezetta/VMMRdb
 * 
 * VMMRdb contains 291,752 images across 9,170 vehicle classes (1950-2016)
 * Each image is labeled with make, model, and production year
 * 
 * Usage:
 *   node scripts/importVMMRdb.js [--cars="Ford Fiesta,BMW 3 Series"]
 *   node scripts/importVMMRdb.js --top100  (import top 100 UK cars)
 *   node scripts/importVMMRdb.js --all     (import all available)
 */

import { scrapeCarImage } from '../services/imageScraperService.js';
import { getTopCars } from '../services/carRankingService.js';
import { isVMMRdbCompatible } from '../scrapers/vmmrdbImageScraper.js';

const args = process.argv.slice(2);

/**
 * Parse command line arguments
 */
const parseArgs = () => {
  const options = {
    cars: [],
    mode: 'manual'  // 'manual', 'top100', 'all'
  };

  for (const arg of args) {
    if (arg.startsWith('--cars=')) {
      const carList = arg.substring(7);
      options.cars = carList.split(',').map(c => c.trim()).filter(Boolean);
      options.mode = 'manual';
    } else if (arg === '--top100') {
      options.mode = 'top100';
    } else if (arg === '--all') {
      options.mode = 'all';
    } else if (arg === '--help' || arg === '-h') {
      console.log(`
VMMRdb Dataset Import Script

Usage:
  node scripts/importVMMRdb.js [options]

Options:
  --cars="Car1,Car2"   Import specific cars (comma-separated)
  --top100             Import images for top 100 UK cars
  --all                Import all available VMMRdb images (may take hours)
  --help, -h           Show this help message

Examples:
  node scripts/importVMMRdb.js --cars="Ford Fiesta,BMW 3 Series"
  node scripts/importVMMRdb.js --top100
      `);
      process.exit(0);
    }
  }

  return options;
};

/**
 * Get list of cars to import based on mode
 */
const getCarList = async (options) => {
  switch (options.mode) {
    case 'manual':
      return options.cars;
    
    case 'top100':
      console.log('Fetching top 100 UK cars...');
      const topCarsResponse = await getTopCars();
      const topCars = topCarsResponse.cars || [];
      
      // Filter for VMMRdb-compatible years (1950-2016)
      const compatibleCars = topCars
        .map(car => car.name)
        .filter(name => isVMMRdbCompatible(name));
      
      console.log(`Found ${compatibleCars.length} VMMRdb-compatible cars from top 100`);
      return compatibleCars.slice(0, 100);
    
    case 'all':
      // This would require downloading the full VMMRdb metadata
      console.warn('--all mode not yet implemented (requires full VMMRdb metadata download)');
      console.warn('Using --top100 instead...');
      return getCarList({ ...options, mode: 'top100' });
    
    default:
      return [];
  }
};

/**
 * Main import function
 */
const main = async () => {
  console.log('='.repeat(70));
  console.log('VMMRdb Dataset Import Tool');
  console.log('Dataset: https://github.com/faezetta/VMMRdb');
  console.log('291,752 images | 9,170 vehicle classes | 1950-2016');
  console.log('='.repeat(70));
  console.log('');

  const options = parseArgs();
  const carList = await getCarList(options);

  if (carList.length === 0) {
    console.error('No cars specified. Use --help for usage information.');
    process.exit(1);
  }

  console.log(`Starting import for ${carList.length} vehicles...`);
  console.log('');

  const results = {
    total: carList.length,
    successful: 0,
    failed: 0,
    skipped: 0,
    errors: []
  };

  const startTime = Date.now();

  for (let i = 0; i < carList.length; i++) {
    const carName = carList[i];
    const progress = `[${i + 1}/${carList.length}]`;
    
    console.log(`${progress} Processing: ${carName}`);

    try {
      // This will try VMMRdb first (highest priority) then fall back to other sources
      const result = await scrapeCarImage(carName, true); // Skip if exists
      
      if (result && result.skipped) {
        results.skipped++;
        console.log(`  ✓ Already exists, skipped`);
      } else if (result && result.saved) {
        results.successful++;
        const sourceEmoji = result.source === 'vmmrdb' ? '🎯' : '📷';
        console.log(`  ${sourceEmoji} Saved from ${result.source} (quality: ${result.qualityScore.toFixed(1)}/10)`);
      } else {
        results.failed++;
        results.errors.push({ carName, error: 'No valid image found' });
        console.log(`  ✗ Failed: No valid image found`);
      }
    } catch (error) {
      results.failed++;
      results.errors.push({ carName, error: error.message });
      console.error(`  ✗ Error: ${error.message}`);
    }

    // Progress summary every 10 cars
    if ((i + 1) % 10 === 0) {
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
      const rate = ((i + 1) / (Date.now() - startTime) * 1000).toFixed(1);
      console.log('');
      console.log(`--- Progress: ${i + 1}/${carList.length} (${elapsed}s elapsed, ${rate} cars/sec) ---`);
      console.log(`    Successful: ${results.successful} | Skipped: ${results.skipped} | Failed: ${results.failed}`);
      console.log('');
    }
  }

  // Final summary
  const totalTime = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log('');
  console.log('='.repeat(70));
  console.log('Import Complete');
  console.log('='.repeat(70));
  console.log(`Total time: ${totalTime}s`);
  console.log(`Successful: ${results.successful}`);
  console.log(`Skipped: ${results.skipped}`);
  console.log(`Failed: ${results.failed}`);
  
  if (results.errors.length > 0) {
    console.log('');
    console.log('Failed cars:');
    results.errors.forEach(({ carName, error }) => {
      console.log(`  - ${carName}: ${error}`);
    });
  }

  console.log('');
  console.log('Database now contains high-quality VMMRdb images for your car listings!');
};

// Run the script
main().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});
