import axios from 'axios';
import * as cheerio from 'cheerio';
import { randomDelay, getUserAgent, withRetry } from '../utils/rateLimiter.js';

/**
 * UK Car Blogs and Enthusiast Websites Scraper
 * Focuses on UK-oriented car reviews and recommendations
 */

const UK_CAR_BLOGS = [
  {
    name: 'AutoExpress',
    baseUrl: 'https://www.autoexpress.co.uk',
    searchPaths: [
      '/best-cars',
      '/used-cars',
      '/car-reviews'
    ],
    rssFeeds: [
      'https://www.autoexpress.co.uk/rss.xml'
    ]
  },
  {
    name: 'WhatCar',
    baseUrl: 'https://www.whatcar.com',
    searchPaths: [
      '/news/best-cars',
      '/used-car-reviews',
      '/advice/buying'
    ]
  },
  {
    name: 'Parkers',
    baseUrl: 'https://www.parkers.co.uk',
    searchPaths: [
      '/car-reviews/best-cars',
      '/used-cars/best-used-cars'
    ]
  },
  {
    name: 'HonestJohn',
    baseUrl: 'https://www.honestjohn.co.uk',
    searchPaths: [
      '/reviews',
      '/best-cars'
    ]
  },
  {
    name: 'Carwow',
    baseUrl: 'https://www.carwow.co.uk',
    searchPaths: [
      '/best-cars',
      '/used-cars'
    ]
  },
  {
    name: 'TopGear',
    baseUrl: 'https://www.topgear.com',
    searchPaths: [
      '/car-reviews',
      '/best-cars'
    ]
  }
];

/**
 * Extract car mentions from text (UK-focused)
 */
const extractCarMentions = (text) => {
  if (!text) return [];
  
  const cars = [];
  const textLower = text.toLowerCase();
  
  // UK-specific car patterns with common UK models
  const carPatterns = [
    // Popular UK cars with specific models
    /\b(toyota|honda|ford|bmw|mercedes|audi|volkswagen|vw|nissan|mazda|hyundai|kia|skoda|seat|vauxhall|peugeot|citroen|renault|fiat|suzuki|mini|lexus|jaguar|land rover|range rover|tesla|porsche|volvo|subaru|mg|dacia)\s+([a-z0-9\s\-]+?)(?:\s|$|,|\.|!|\?|:)/gi,
  ];
  
  const matches = [...text.matchAll(carPatterns[0])];
  matches.forEach(match => {
    const make = match[1];
    let model = match[2]?.trim();
    
    // Filter out common false positives
    if (model && 
        model.length > 1 && 
        model.length < 30 &&
        !model.match(/^(is|are|was|were|has|have|had|the|a|an|and|or|but|if|of|to|for|with|on|at|from|by)$/i)) {
      cars.push(`${make} ${model}`);
    }
  });
  
  return cars;
};

/**
 * Analyze text for UK car buying keywords
 */
const analyzeText = (text) => {
  if (!text) return { reliability: 0, value: 0, isRecommendation: false };
  
  const textLower = text.toLowerCase();
  
  // Reliability keywords (UK context)
  const reliabilityKeywords = [
    'reliable', 'dependable', 'won\'t break', 'durable', 'solid', 
    'trustworthy', 'proven', 'bulletproof', 'long-lasting', 'well-built',
    'quality', 'reputation', 'reliable car', 'dependable car'
  ];
  const reliabilityScore = reliabilityKeywords.reduce((score, keyword) => {
    return score + (textLower.includes(keyword) ? 1 : 0);
  }, 0);
  
  // Value keywords (UK context - mentions of price, value, etc.)
  const valueKeywords = [
    'cheap', 'affordable', 'value', 'budget', 'bang for buck', 
    'worth it', 'good deal', 'inexpensive', 'great value', 'value for money',
    'pound', '£', 'price', 'cost', 'economical', 'low cost'
  ];
  const valueScore = valueKeywords.reduce((score, keyword) => {
    return score + (textLower.includes(keyword) ? 1 : 0);
  }, 0);
  
  // Recommendation indicators
  const recommendationKeywords = [
    'recommend', 'suggest', 'best', 'great', 'excellent', 
    'should buy', 'go with', 'top pick', 'winner', 'award',
    'best used car', 'best buy', 'our pick', 'editor\'s choice'
  ];
  const isRecommendation = recommendationKeywords.some(keyword => textLower.includes(keyword));
  
  return {
    reliability: reliabilityScore,
    value: valueScore,
    isRecommendation
  };
};

/**
 * Scrape AutoExpress
 */
const scrapeAutoExpress = async () => {
  const recommendations = [];
  
  try {
    const searchUrl = 'https://www.autoexpress.co.uk/best-cars';
    
    await randomDelay(2000, 3000);
    
    const response = await axios.get(searchUrl, {
      headers: {
        'User-Agent': getUserAgent()
      },
      timeout: 10000
    });
    
    const $ = cheerio.load(response.data);
    
    // Extract article titles and links
    $('article h2 a, .article-title a, h3 a').each((i, elem) => {
      const title = $(elem).text().trim();
      const link = $(elem).attr('href');
      const fullUrl = link?.startsWith('http') ? link : `https://www.autoexpress.co.uk${link}`;
      
      if (title && title.length > 10) {
        const cars = extractCarMentions(title);
        const analysis = analyzeText(title);
        
        cars.forEach(car => {
          recommendations.push({
            car: car.trim(),
            source: 'autoexpress',
            reliabilityScore: analysis.reliability,
            valueScore: analysis.value,
            isRecommendation: analysis.isRecommendation,
            text: title.substring(0, 200),
            url: fullUrl,
            timestamp: new Date().toISOString()
          });
        });
      }
    });
    
    console.log(`Found ${recommendations.length} recommendations from AutoExpress`);
  } catch (error) {
    console.error('Error scraping AutoExpress:', error.message);
  }
  
  return recommendations;
};

/**
 * Scrape WhatCar
 */
const scrapeWhatCar = async () => {
  const recommendations = [];
  
  try {
    const searchUrl = 'https://www.whatcar.com/news/best-cars';
    
    await randomDelay(2000, 3000);
    
    const response = await axios.get(searchUrl, {
      headers: {
        'User-Agent': getUserAgent()
      },
      timeout: 10000
    });
    
    const $ = cheerio.load(response.data);
    
    // Extract article titles
    $('h2 a, h3 a, .article-title, .headline a').each((i, elem) => {
      const title = $(elem).text().trim();
      const link = $(elem).attr('href');
      const fullUrl = link?.startsWith('http') ? link : `https://www.whatcar.com${link}`;
      
      if (title && title.length > 10) {
        const cars = extractCarMentions(title);
        const analysis = analyzeText(title);
        
        cars.forEach(car => {
          recommendations.push({
            car: car.trim(),
            source: 'whatcar',
            reliabilityScore: analysis.reliability,
            valueScore: analysis.value,
            isRecommendation: analysis.isRecommendation,
            text: title.substring(0, 200),
            url: fullUrl,
            timestamp: new Date().toISOString()
          });
        });
      }
    });
    
    console.log(`Found ${recommendations.length} recommendations from WhatCar`);
  } catch (error) {
    console.error('Error scraping WhatCar:', error.message);
  }
  
  return recommendations;
};

/**
 * Scrape Parkers
 */
const scrapeParkers = async () => {
  const recommendations = [];
  
  try {
    const searchUrl = 'https://www.parkers.co.uk/car-reviews/best-cars';
    
    await randomDelay(2000, 3000);
    
    const response = await axios.get(searchUrl, {
      headers: {
        'User-Agent': getUserAgent()
      },
      timeout: 10000
    });
    
    const $ = cheerio.load(response.data);
    
    // Extract car review titles
    $('h2 a, h3 a, .review-title a, article h2').each((i, elem) => {
      const title = $(elem).text().trim();
      const link = $(elem).attr('href');
      const fullUrl = link?.startsWith('http') ? link : `https://www.parkers.co.uk${link}`;
      
      if (title && title.length > 10) {
        const cars = extractCarMentions(title);
        const analysis = analyzeText(title);
        
        cars.forEach(car => {
          recommendations.push({
            car: car.trim(),
            source: 'parkers',
            reliabilityScore: analysis.reliability,
            valueScore: analysis.value,
            isRecommendation: analysis.isRecommendation,
            text: title.substring(0, 200),
            url: fullUrl,
            timestamp: new Date().toISOString()
          });
        });
      }
    });
    
    console.log(`Found ${recommendations.length} recommendations from Parkers`);
  } catch (error) {
    console.error('Error scraping Parkers:', error.message);
  }
  
  return recommendations;
};

/**
 * Scrape HonestJohn
 */
const scrapeHonestJohn = async () => {
  const recommendations = [];
  
  try {
    const searchUrl = 'https://www.honestjohn.co.uk/reviews';
    
    await randomDelay(2000, 3000);
    
    const response = await axios.get(searchUrl, {
      headers: {
        'User-Agent': getUserAgent()
      },
      timeout: 10000
    });
    
    const $ = cheerio.load(response.data);
    
    // Extract review titles
    $('h2 a, h3 a, .review-title, article h2').each((i, elem) => {
      const title = $(elem).text().trim();
      const link = $(elem).attr('href');
      const fullUrl = link?.startsWith('http') ? link : `https://www.honestjohn.co.uk${link}`;
      
      if (title && title.length > 10) {
        const cars = extractCarMentions(title);
        const analysis = analyzeText(title);
        
        cars.forEach(car => {
          recommendations.push({
            car: car.trim(),
            source: 'honestjohn',
            reliabilityScore: analysis.reliability,
            valueScore: analysis.value,
            isRecommendation: analysis.isRecommendation,
            text: title.substring(0, 200),
            url: fullUrl,
            timestamp: new Date().toISOString()
          });
        });
      }
    });
    
    console.log(`Found ${recommendations.length} recommendations from HonestJohn`);
  } catch (error) {
    console.error('Error scraping HonestJohn:', error.message);
  }
  
  return recommendations;
};

/**
 * Scrape Carwow UK
 */
const scrapeCarwow = async () => {
  const recommendations = [];
  
  try {
    const searchUrl = 'https://www.carwow.co.uk/best-cars';
    
    await randomDelay(2000, 3000);
    
    const response = await axios.get(searchUrl, {
      headers: {
        'User-Agent': getUserAgent()
      },
      timeout: 10000
    });
    
    const $ = cheerio.load(response.data);
    
    // Extract car listings and reviews
    $('h2 a, h3 a, .car-title, article h2').each((i, elem) => {
      const title = $(elem).text().trim();
      const link = $(elem).attr('href');
      const fullUrl = link?.startsWith('http') ? link : `https://www.carwow.co.uk${link}`;
      
      if (title && title.length > 10) {
        const cars = extractCarMentions(title);
        const analysis = analyzeText(title);
        
        cars.forEach(car => {
          recommendations.push({
            car: car.trim(),
            source: 'carwow',
            reliabilityScore: analysis.reliability,
            valueScore: analysis.value,
            isRecommendation: analysis.isRecommendation,
            text: title.substring(0, 200),
            url: fullUrl,
            timestamp: new Date().toISOString()
          });
        });
      }
    });
    
    console.log(`Found ${recommendations.length} recommendations from Carwow`);
  } catch (error) {
    console.error('Error scraping Carwow:', error.message);
  }
  
  return recommendations;
};

/**
 * Main function to scrape UK car blogs
 */
export const scrapeUKBlogs = async () => {
  console.log('Starting UK car blogs scraping...');
  const allRecommendations = [];
  
  // Scrape all UK car blogs in parallel with retries
  const scrapers = [
    () => withRetry(() => scrapeAutoExpress(), 2, 2000),
    () => withRetry(() => scrapeWhatCar(), 2, 2000),
    () => withRetry(() => scrapeParkers(), 2, 2000),
    () => withRetry(() => scrapeHonestJohn(), 2, 2000),
    () => withRetry(() => scrapeCarwow(), 2, 2000)
  ];
  
  const results = await Promise.allSettled(scrapers.map(scraper => scraper()));
  
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      allRecommendations.push(...result.value);
    } else {
      console.error(`Scraper ${index} failed:`, result.reason?.message);
    }
  });
  
  console.log(`UK blogs scraping complete. Total recommendations: ${allRecommendations.length}`);
  return allRecommendations;
};
