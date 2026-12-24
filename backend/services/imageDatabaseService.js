import Database from 'better-sqlite3';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { mkdirSync } from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Database path
const DB_PATH = join(__dirname, '..', 'database', 'carImages.db');

let db = null;

/**
 * Initialize the database and create tables if they don't exist
 */
export const initDatabase = () => {
  if (db) {
    return db;
  }

  mkdirSync(dirname(DB_PATH), { recursive: true });
  db = new Database(DB_PATH);
  
  // Enable foreign keys
  db.pragma('foreign_keys = ON');

  // Create car_images table
  db.exec(`
    CREATE TABLE IF NOT EXISTS car_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      car_name TEXT UNIQUE NOT NULL,
      image_blob BLOB NOT NULL,
      image_format TEXT NOT NULL,
      source TEXT NOT NULL,
      source_url TEXT,
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      file_size INTEGER NOT NULL,
      scraped_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      quality_score REAL NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_car_name ON car_images(car_name);
  `);

  console.log('Database initialized at:', DB_PATH);
  return db;
};

/**
 * Normalize car name for consistent storage
 */
const normalizeCarName = (carName) => {
  return carName.trim().toLowerCase();
};

/**
 * Save an image to the database
 * @param {string} carName - The car name (e.g., "Ford Fiesta")
 * @param {Buffer} imageBuffer - The image binary data
 * @param {Object} metadata - Image metadata
 * @param {string} metadata.format - Image format ('jpeg', 'png', 'webp')
 * @param {string} metadata.source - Source name ('autotrader', 'manufacturer', etc.)
 * @param {string} metadata.sourceUrl - Original image URL
 * @param {number} metadata.width - Image width in pixels
 * @param {number} metadata.height - Image height in pixels
 * @param {number} metadata.fileSize - File size in bytes
 * @param {number} metadata.qualityScore - Quality score 0-10
 */
export const saveImage = (carName, imageBuffer, metadata) => {
  const database = initDatabase();
  const normalizedName = normalizeCarName(carName);

  const stmt = database.prepare(`
    INSERT OR REPLACE INTO car_images 
    (car_name, image_blob, image_format, source, source_url, width, height, file_size, quality_score, scraped_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
  `);

  stmt.run(
    normalizedName,
    imageBuffer,
    metadata.format,
    metadata.source,
    metadata.sourceUrl || null,
    metadata.width,
    metadata.height,
    metadata.fileSize,
    metadata.qualityScore
  );

  console.log(`Saved image for ${carName} from ${metadata.source}`);
};

/**
 * Get image from database by car name
 * @param {string} carName - The car name
 * @returns {Object|null} - Image data with buffer and metadata, or null if not found
 */
export const getImage = (carName) => {
  const database = initDatabase();
  const normalizedName = normalizeCarName(carName);

  const stmt = database.prepare(`
    SELECT image_blob, image_format, source, source_url, width, height, file_size, quality_score, scraped_at
    FROM car_images
    WHERE car_name = ?
  `);

  const row = stmt.get(normalizedName);
  
  if (!row) {
    return null;
  }

  return {
    buffer: row.image_blob,
    format: row.image_format,
    source: row.source,
    sourceUrl: row.source_url,
    width: row.width,
    height: row.height,
    fileSize: row.file_size,
    qualityScore: row.quality_score,
    scrapedAt: row.scraped_at
  };
};

/**
 * Check if an image exists for a car
 * @param {string} carName - The car name
 * @returns {boolean} - True if image exists
 */
export const imageExists = (carName) => {
  const database = initDatabase();
  const normalizedName = normalizeCarName(carName);

  const stmt = database.prepare(`
    SELECT 1 FROM car_images WHERE car_name = ? LIMIT 1
  `);

  return !!stmt.get(normalizedName);
};

/**
 * Get image metadata without the BLOB (for performance)
 * @param {string} carName - The car name
 * @returns {Object|null} - Image metadata or null if not found
 */
export const getImageMetadata = (carName) => {
  const database = initDatabase();
  const normalizedName = normalizeCarName(carName);

  const stmt = database.prepare(`
    SELECT car_name, image_format, source, source_url, width, height, file_size, quality_score, scraped_at
    FROM car_images
    WHERE car_name = ?
  `);

  const row = stmt.get(normalizedName);
  
  if (!row) {
    return null;
  }

  return {
    carName: row.car_name,
    format: row.image_format,
    source: row.source,
    sourceUrl: row.source_url,
    width: row.width,
    height: row.height,
    fileSize: row.file_size,
    qualityScore: row.quality_score,
    scrapedAt: row.scraped_at
  };
};

/**
 * Get all car names that have images
 * @returns {string[]} - Array of car names
 */
export const getAllCarsWithImages = () => {
  const database = initDatabase();

  const stmt = database.prepare(`
    SELECT car_name FROM car_images ORDER BY car_name
  `);

  return stmt.all().map(row => row.car_name);
};

/**
 * Close the database connection
 */
export const closeDatabase = () => {
  if (db) {
    db.close();
    db = null;
  }
};
