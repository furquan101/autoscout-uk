/**
 * Data aggregator service that combines and normalizes data from all scrapers
 * UK-focused: Prioritizes UK car models and UK market recommendations
 */

/**
 * Normalize car names to handle variations
 * e.g., "BMW 3 Series" vs "BMW 3-Series" vs "bmw 3 series"
 */
export const normalizeCarName = (carName) => {
  if (!carName) return '';
  
  // Convert to lowercase and trim
  let normalized = carName.toLowerCase().trim();
  
  // Remove extra spaces
  normalized = normalized.replace(/\s+/g, ' ');
  
  // Handle common variations (UK-specific)
  const variations = {
    'vw': 'volkswagen',
    'mercedes benz': 'mercedes',
    'mercedes-benz': 'mercedes',
    'landrover': 'land rover',
    'rangerover': 'range rover',
    'mg': 'mg',
    'vauxhall': 'vauxhall',
    'opel': 'vauxhall' // Opel is Vauxhall in UK
  };
  
  Object.keys(variations).forEach(variant => {
    if (normalized.includes(variant)) {
      normalized = normalized.replace(variant, variations[variant]);
    }
  });
  
  // Normalize plurals (Fiestas -> Fiesta, Civics -> Civic)
  // Only if the word ends with 's' and is not a known plural exception
  const words = normalized.split(' ');
  if (words.length >= 2) {
    const lastWord = words[words.length - 1];
    // Common car model names that end in 's' (keep as-is)
    const pluralExceptions = ['focus', 'corsa', 'polo', 'golf', 'passat', 'octavia', 'superb'];
    if (lastWord.endsWith('s') && lastWord.length > 4 && !pluralExceptions.includes(lastWord)) {
      // Remove trailing 's' for plurals
      words[words.length - 1] = lastWord.slice(0, -1);
      normalized = words.join(' ');
    }
  }
  
  // Capitalize first letter of each word
  normalized = normalized.split(' ').map(word => {
    if (word.length > 0) {
      return word[0].toUpperCase() + word.slice(1);
    }
    return word;
  }).join(' ');
  
  return normalized;
};

/**
 * Extract key reasons from aggregated text data
 */
export const extractKeyReasons = (texts, maxReasons = 3) => {
  if (!texts || texts.length === 0) return [];
  
  // Common reason patterns (UK-focused)
  const reasonPatterns = [
    { pattern: /(most reliable|very reliable|extremely reliable|super reliable|bulletproof)/i, reason: 'Most reliable in class' },
    { pattern: /(great fuel economy|excellent mpg|good mpg|fuel efficient|economical)/i, reason: 'Great fuel economy' },
    { pattern: /(low maintenance|cheap to maintain|affordable maintenance|low running costs)/i, reason: 'Low maintenance costs' },
    { pattern: /(good value|great value|excellent value|bang for buck|value for money)/i, reason: 'Excellent value for money' },
    { pattern: /(cheap|affordable|budget friendly|inexpensive|great price)/i, reason: 'Budget friendly' },
    { pattern: /(slow depreciation|holds value|good resale|strong residuals)/i, reason: 'Slow depreciation' },
    { pattern: /(comfortable|smooth ride|nice interior|well equipped)/i, reason: 'Comfortable and well-equipped' },
    { pattern: /(safe|safety|secure|crash test|ncap)/i, reason: 'High safety ratings' },
    { pattern: /(uk|british|great britain|england|scotland|wales)/i, reason: 'UK market favorite' }
  ];
  
  const reasonCounts = {};
  
  texts.forEach(text => {
    reasonPatterns.forEach(({ pattern, reason }) => {
      if (pattern.test(text)) {
        reasonCounts[reason] = (reasonCounts[reason] || 0) + 1;
      }
    });
  });
  
  // Sort by frequency and return top reasons
  const sortedReasons = Object.entries(reasonCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxReasons)
    .map(([reason]) => reason);
  
  return sortedReasons.length > 0 ? sortedReasons : ['Highly recommended by multiple sources'];
};

/**
 * Generate tags based on scores and keywords
 */
export const generateTags = (reliabilityScore, valueScore, popularityScore) => {
  const tags = [];
  
  if (reliabilityScore > 5) {
    tags.push('Super reliable');
  } else if (reliabilityScore > 2) {
    tags.push('Reliable');
  }
  
  if (valueScore > 5) {
    tags.push('Budget friendly');
  } else if (valueScore > 2) {
    tags.push('Good value');
  }
  
  if (popularityScore > 10) {
    tags.push('Popular choice');
  }
  
  if (tags.length === 0) {
    tags.push('Recommended');
  }
  
  return tags;
};

/**
 * Aggregate recommendations from all sources
 */
export const aggregateRecommendations = (allRecommendations) => {
  const aggregated = {};
  
  // Group by normalized car name
  allRecommendations.forEach(rec => {
    const normalizedName = normalizeCarName(rec.car);
    
    if (!normalizedName || normalizedName.length < 3) {
      return; // Skip invalid car names
    }
    
    if (!aggregated[normalizedName]) {
      aggregated[normalizedName] = {
        car: normalizedName,
        sources: [],
        reliabilityScores: [],
        valueScores: [],
        texts: [],
        urls: [],
        timestamps: [],
        engagement: [],
        sourceCount: 0,
        uniqueSources: new Set(),
        maintenanceMentions: 0
      };
    }
    
    const carData = aggregated[normalizedName];
    
    // Add source
    if (rec.source) {
      carData.uniqueSources.add(rec.source);
    }
    
    // Aggregate scores
    if (rec.reliabilityScore !== undefined) {
      carData.reliabilityScores.push(rec.reliabilityScore);
    }
    if (rec.valueScore !== undefined) {
      carData.valueScores.push(rec.valueScore);
    }
    
    // Collect texts for reason extraction
    if (rec.text) {
      carData.texts.push(rec.text);
    }
    
    // Collect URLs
    if (rec.url) {
      carData.urls.push(rec.url);
    }
    
    // Collect timestamps for recency calculation
    if (rec.timestamp) {
      carData.timestamps.push(new Date(rec.timestamp));
    }
    
    // Collect engagement metrics
    if (rec.engagement !== undefined) {
      carData.engagement.push(rec.engagement);
    } else if (rec.upvotes !== undefined) {
      carData.engagement.push(rec.upvotes);
    } else if (rec.likes !== undefined) {
      carData.engagement.push(rec.likes);
    } else if (rec.views !== undefined) {
      carData.engagement.push(rec.views / 1000); // Normalize views
    }
    
    // Collect maintenance-related keywords
    if (rec.text) {
      const textLower = rec.text.toLowerCase();
      if (textLower.includes('easy maintenance') || textLower.includes('cheap to maintain') || 
          textLower.includes('low maintenance') || textLower.includes('affordable maintenance') ||
          textLower.includes('simple to service') || textLower.includes('inexpensive repairs')) {
        if (!carData.maintenanceMentions) carData.maintenanceMentions = 0;
        carData.maintenanceMentions += 1;
      }
    }
  });
  
  // Calculate aggregated metrics for each car
  const aggregatedCars = Object.values(aggregated).map(carData => {
    // Calculate average scores
    const avgReliability = carData.reliabilityScores.length > 0
      ? carData.reliabilityScores.reduce((a, b) => a + b, 0) / carData.reliabilityScores.length
      : 0;
    
    const avgValue = carData.valueScores.length > 0
      ? carData.valueScores.reduce((a, b) => a + b, 0) / carData.valueScores.length
      : 0;
    
    // Calculate popularity (number of mentions + engagement)
    const totalEngagement = carData.engagement.reduce((a, b) => a + b, 0);
    const popularityScore = carData.reliabilityScores.length + (totalEngagement / 100); // Normalize engagement
    
    // Calculate recency (how recent are the mentions)
    const now = new Date();
    const recentMentions = carData.timestamps.filter(ts => {
      const daysAgo = (now - ts) / (1000 * 60 * 60 * 24);
      return daysAgo <= 90; // Last 90 days
    }).length;
    const recencyScore = (recentMentions / Math.max(carData.timestamps.length, 1)) * 10; // 0-10 scale
    
    // Calculate maintenance ease score (based on mentions)
    const maintenanceScore = Math.min(10, (carData.maintenanceMentions || 0) * 2); // 0-10 scale
    
    // Extract key reasons
    const reasons = extractKeyReasons(carData.texts, 3);
    
    // Generate tags
    const tags = generateTags(avgReliability, avgValue, popularityScore);
    
    return {
      car: carData.car,
      reliabilityScore: avgReliability,
      valueScore: avgValue,
      popularityScore: popularityScore,
      recencyScore: recencyScore,
      maintenanceScore: maintenanceScore,
      sourceCount: carData.reliabilityScores.length,
      uniqueSourceCount: carData.uniqueSources.size,
      reasons: reasons.length > 0 ? reasons : ['Highly recommended'],
      tags: tags,
      sampleUrls: carData.urls.slice(0, 3), // Top 3 URLs as samples
      totalMentions: carData.reliabilityScores.length
    };
  });
  
  return aggregatedCars;
};
