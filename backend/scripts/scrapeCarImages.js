import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readFileSync } from 'fs';
import { initDatabase, closeDatabase, getAllCarsWithImages } from '../services/imageDatabaseService.js';
import { scrapeMultipleCarImages } from '../services/imageScraperService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Read car list from the data file
 * Since we're in backend and the file is TypeScript, we'll read it as text and parse
 */
const getCarList = () => {
  try {
    const dataPath = join(__dirname, '..', '..', 'data', 'top100UKCars.ts');
    const fileContent = readFileSync(dataPath, 'utf-8');
    
    // Extract the array from the TypeScript file
    // Try TOP_500_UK_CARS first, then fallback to TOP_100_UK_CARS for backward compatibility
    let arrayMatch = fileContent.match(/export const TOP_500_UK_CARS = \[([\s\S]*?)\];/);
    
    if (!arrayMatch) {
      arrayMatch = fileContent.match(/export const TOP_100_UK_CARS = \[([\s\S]*?)\];/);
      if (!arrayMatch) {
        throw new Error('Could not parse car list from TypeScript file');
      }
    }
    
    const arrayContent = arrayMatch[1];
    // Extract quoted strings
    const carMatches = arrayContent.match(/"([^"]+)"/g);
    
    if (!carMatches) {
      throw new Error('Could not extract car names from file');
    }
    
    const cars = carMatches.map(match => match.replace(/"/g, ''));
    return cars;
  } catch (error) {
    console.error('Error reading car list:', error.message);
    // Fallback: return a sample list for testing
    return [
      'Ford Fiesta',
      'Vauxhall Corsa',
      'Volkswagen Golf',
      'Ford Focus',
      'Nissan Qashqai'
    ];
  }
};

/**
 * Main batch scraping function
 */
const main = async () => {
  console.log('='.repeat(60));
  console.log('Car Image Scraping - Batch Process');
  console.log('='.repeat(60));
  console.log('');

  // Initialize database
  console.log('Initializing database...');
  initDatabase();
  console.log('Database initialized\n');

  // Get list of cars to scrape
  console.log('Loading car list...');
  const carList = getCarList();
  console.log(`Found ${carList.length} cars to process\n`);

  // Check existing images
  const existingImages = getAllCarsWithImages();
  console.log(`${existingImages.length} cars already have images in database\n`);

  // Progress callback
  const progressCallback = (progress) => {
    console.log(`[${progress.percentage}%] Processing ${progress.current}/${progress.total}: ${progress.carName}`);
  };

  // Start scraping
  console.log('Starting batch scrape...');
  console.log('This may take 30-60 minutes depending on rate limits.\n');
  
  const startTime = Date.now();
  const results = await scrapeMultipleCarImages(carList, progressCallback);
  const endTime = Date.now();
  const duration = Math.round((endTime - startTime) / 1000 / 60);

  // Print summary
  console.log('\n' + '='.repeat(60));
  console.log('Scraping Complete!');
  console.log('='.repeat(60));
  console.log(`Total cars: ${results.total}`);
  console.log(`Successful: ${results.successful}`);
  console.log(`Skipped (already exist): ${results.skipped}`);
  console.log(`Failed: ${results.failed}`);
  console.log(`Duration: ${duration} minutes`);
  console.log('');

  if (results.errors.length > 0) {
    console.log('Errors encountered:');
    results.errors.forEach(({ carName, error }) => {
      console.log(`  - ${carName}: ${error}`);
    });
    console.log('');
  }

  // Close database
  closeDatabase();
  console.log('Database closed.');
  console.log('\nDone!');
};

// Run the script
main().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});
