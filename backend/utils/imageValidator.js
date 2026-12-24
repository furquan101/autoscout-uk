import sharp from 'sharp';

/**
 * Minimum image dimensions
 */
const MIN_WIDTH = 800;
const MIN_HEIGHT = 600;
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

/**
 * Validate image buffer and return metadata
 * @param {Buffer} imageBuffer - Image binary data
 * @returns {Promise<Object>} - Validation result with metadata
 */
export const validateImage = async (imageBuffer) => {
  try {
    // Check file size
    if (imageBuffer.length > MAX_FILE_SIZE) {
      return {
        valid: false,
        error: `File size too large: ${(imageBuffer.length / 1024 / 1024).toFixed(2)}MB (max 5MB)`
      };
    }

    // Get image metadata using sharp
    const metadata = await sharp(imageBuffer).metadata();
    
    // Check format
    const validFormats = ['jpeg', 'jpg', 'png', 'webp'];
    if (!validFormats.includes(metadata.format)) {
      return {
        valid: false,
        error: `Invalid format: ${metadata.format} (supported: ${validFormats.join(', ')})`
      };
    }

    // Check dimensions
    if (metadata.width < MIN_WIDTH || metadata.height < MIN_HEIGHT) {
      return {
        valid: false,
        error: `Dimensions too small: ${metadata.width}x${metadata.height} (min ${MIN_WIDTH}x${MIN_HEIGHT})`
      };
    }

    return {
      valid: true,
      width: metadata.width,
      height: metadata.height,
      format: metadata.format === 'jpg' ? 'jpeg' : metadata.format,
      fileSize: imageBuffer.length,
      channels: metadata.channels,
      hasAlpha: metadata.hasAlpha
    };
  } catch (error) {
    return {
      valid: false,
      error: `Invalid image data: ${error.message}`
    };
  }
};

/**
 * Score image quality on a scale of 0-10
 * @param {Buffer} imageBuffer - Image binary data
 * @param {Object} metadata - Image metadata from validateImage
 * @returns {Promise<number>} - Quality score 0-10
 */
export const scoreImageQuality = async (imageBuffer, metadata) => {
  let score = 0;

  try {
    // Resolution score (0-4 points)
    // Higher resolution = better score
    const pixels = metadata.width * metadata.height;
    const minPixels = MIN_WIDTH * MIN_HEIGHT; // 480,000
    const idealPixels = 1920 * 1080; // 2,073,600
    
    if (pixels >= idealPixels) {
      score += 4; // Full points for 1080p or higher
    } else if (pixels >= minPixels * 2) {
      score += 3; // Good resolution
    } else if (pixels >= minPixels * 1.5) {
      score += 2; // Acceptable resolution
    } else {
      score += 1; // Minimum resolution
    }

    // Format score (0-2 points)
    // JPEG and WebP are preferred for web use
    if (metadata.format === 'jpeg' || metadata.format === 'webp') {
      score += 2;
    } else if (metadata.format === 'png') {
      score += 1.5; // PNG is good but larger file sizes
    } else {
      score += 1;
    }

    // File size efficiency (0-2 points)
    // Smaller files are better (within reason)
    const sizeMB = metadata.fileSize / 1024 / 1024;
    if (sizeMB < 0.5) {
      score += 2; // Very efficient
    } else if (sizeMB < 1) {
      score += 1.5; // Good efficiency
    } else if (sizeMB < 2) {
      score += 1; // Acceptable
    } else {
      score += 0.5; // Large but acceptable
    }

    // Aspect ratio score (0-1 point)
    // Landscape images are preferred for car photos
    const aspectRatio = metadata.width / metadata.height;
    if (aspectRatio >= 1.3 && aspectRatio <= 1.8) {
      score += 1; // Good landscape ratio
    } else if (aspectRatio >= 1.0 && aspectRatio < 2.0) {
      score += 0.5; // Acceptable ratio
    }

    // Basic clarity check (0-1 point)
    // Check if image appears to be corrupted or extremely low quality
    try {
      const stats = await sharp(imageBuffer).stats();
      // If we can get stats, image is likely valid
      score += 1;
    } catch (error) {
      // Image might be corrupted
      score += 0;
    }

    // Cap at 10
    return Math.min(10, Math.round(score * 10) / 10);
  } catch (error) {
    console.warn('Error scoring image quality:', error.message);
    // Return minimum score if we can't analyze
    return 3.0;
  }
};

/**
 * Validate and score an image in one call
 * @param {Buffer} imageBuffer - Image binary data
 * @returns {Promise<Object>} - Validation result with quality score
 */
export const validateAndScoreImage = async (imageBuffer) => {
  const validation = await validateImage(imageBuffer);
  
  if (!validation.valid) {
    return validation;
  }

  const qualityScore = await scoreImageQuality(imageBuffer, validation);
  
  return {
    ...validation,
    qualityScore
  };
};
