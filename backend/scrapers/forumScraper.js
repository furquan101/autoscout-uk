import axios from 'axios';
import * as cheerio from 'cheerio';
import { randomDelay, getUserAgent, withRetry } from '../utils/rateLimiter.js';

/**
 * Forum scraper for UK car forums (PistonHeads, AutoTrader forums)
 * Uses cheerio for HTML parsing
 */

// UK-focused forum sources
const FORUM_SOURCES = [
  {
    name: 'PistonHeads',
    baseUrl: 'https://www.pistonheads.com',
    searchPaths: [
      '/gassing/topic.asp?h=0&f=23&t=',  // General car discussions
      '/gassing/topic.asp?h=0&f=47&t=',  // Buying & selling
      '/gassing/topic.asp?h=0&f=23&t='   // UK car discussions
    ]
  },
  {
    name: 'AutoTrader',
    baseUrl: 'https://forums.autotrader.co.uk',
    searchPaths: [
      '/forums/used-cars',
      '/forums/car-buying-advice'
    ]
  },
  {
    name: 'HonestJohn',
    baseUrl: 'https://www.honestjohn.co.uk',
    searchPaths: [
      '/forum',
      '/askhj'
    ]
  }
];

/**
 * Extract car mentions from forum text (similar to Reddit)
 */
const extractCarMentions = (text) => {
  if (!text) return [];
  
  const cars = [];
  const textLower = text.toLowerCase();
  
  // Common car patterns
  const carPatterns = [
    /\b(toyota|honda|ford|bmw|mercedes|audi|volkswagen|vw|nissan|mazda|hyundai|kia|skoda|seat|vauxhall|peugeot|citroen|renault|fiat|suzuki|mini|lexus|jaguar|land rover|range rover|tesla|porsche|volvo|subaru)\s+([a-z0-9\s\-]+?)(?:\s|$|,|\.|!|\?)/gi,
  ];
  
  const matches = [...text.matchAll(carPatterns[0])];
  matches.forEach(match => {
    const make = match[1];
    const model = match[2]?.trim();
    if (model && model.length < 30) {
      cars.push(`${make} ${model}`);
    }
  });
  
  return cars;
};

/**
 * Analyze text for reliability, value keywords
 */
const analyzeText = (text) => {
  if (!text) return { reliability: 0, value: 0, isRecommendation: false };
  
  const textLower = text.toLowerCase();
  
  const reliabilityKeywords = ['reliable', 'dependable', 'won\'t break', 'durable', 'solid', 'trustworthy', 'proven'];
  const reliabilityScore = reliabilityKeywords.reduce((score, keyword) => {
    return score + (textLower.includes(keyword) ? 1 : 0);
  }, 0);
  
  const valueKeywords = ['cheap', 'affordable', 'value', 'budget', 'bang for buck', 'worth it', 'good deal'];
  const valueScore = valueKeywords.reduce((score, keyword) => {
    return score + (textLower.includes(keyword) ? 1 : 0);
  }, 0);
  
  const recommendationKeywords = ['recommend', 'suggest', 'best', 'great', 'excellent', 'should buy'];
  const isRecommendation = recommendationKeywords.some(keyword => textLower.includes(keyword));
  
  return {
    reliability: reliabilityScore,
    value: valueScore,
    isRecommendation
  };
};

/**
 * Scrape PistonHeads forum
 */
const scrapePistonHeads = async () => {
  const recommendations = [];
  
  try {
    // PistonHeads has a complex structure, so we'll use a search approach
    // For now, we'll scrape general discussion threads
    const searchUrl = 'https://www.pistonheads.com/gassing/topic.asp?h=0&f=23&t=';
    
    await randomDelay(2000, 3000);
    
    const response = await axios.get(searchUrl, {
      headers: {
        'User-Agent': getUserAgent()
      },
      timeout: 10000
    });
    
    const $ = cheerio.load(response.data);
    
    // Extract thread titles and links
    $('.topic-title a, .thread-title a').each((i, elem) => {
      const title = $(elem).text().trim();
      const link = $(elem).attr('href');
      const fullUrl = link?.startsWith('http') ? link : `https://www.pistonheads.com${link}`;
      
      const cars = extractCarMentions(title);
      const analysis = analyzeText(title);
      
      cars.forEach(car => {
        recommendations.push({
          car: car.trim(),
          source: 'pistonheads',
          forum: 'PistonHeads',
          reliabilityScore: analysis.reliability,
          valueScore: analysis.value,
          isRecommendation: analysis.isRecommendation,
          text: title.substring(0, 200),
          url: fullUrl,
          timestamp: new Date().toISOString()
        });
      });
    });
    
    console.log(`Found ${recommendations.length} recommendations from PistonHeads`);
  } catch (error) {
    console.error('Error scraping PistonHeads:', error.message);
  }
  
  return recommendations;
};

/**
 * Scrape AutoTrader forums
 */
const scrapeAutoTraderForums = async () => {
  const recommendations = [];
  
  try {
    // AutoTrader forums - try to access discussion threads
    const forumUrl = 'https://forums.autotrader.co.uk/forums/used-cars';
    
    await randomDelay(2000, 3000);
    
    const response = await axios.get(forumUrl, {
      headers: {
        'User-Agent': getUserAgent()
      },
      timeout: 10000
    });
    
    const $ = cheerio.load(response.data);
    
    // Extract thread titles
    $('.thread-title a, .topic-title a, a[href*="/threads/"]').each((i, elem) => {
      const title = $(elem).text().trim();
      const link = $(elem).attr('href');
      const fullUrl = link?.startsWith('http') ? link : `https://forums.autotrader.co.uk${link}`;
      
      if (title && title.length > 10) {
        const cars = extractCarMentions(title);
        const analysis = analyzeText(title);
        
        cars.forEach(car => {
          recommendations.push({
            car: car.trim(),
            source: 'autotrader-forums',
            forum: 'AutoTrader Forums',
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
    
    console.log(`Found ${recommendations.length} recommendations from AutoTrader Forums`);
  } catch (error) {
    console.error('Error scraping AutoTrader Forums:', error.message);
  }
  
  return recommendations;
};

/**
 * Generic forum scraper using web search approach
 * Since many forums require authentication or have anti-bot measures,
 * we'll use a simplified approach that searches for car-related discussions
 */
const scrapeGenericForums = async () => {
  const recommendations = [];
  
  // For now, we'll use a mock approach since actual forum scraping
  // can be complex due to authentication and anti-bot measures
  // In production, you might want to use forum APIs or RSS feeds if available
  
  // Common UK car forum patterns we can try:
  const forumPatterns = [
    { name: 'HonestJohn', baseUrl: 'https://www.honestjohn.co.uk' },
    { name: 'CarGurus', baseUrl: 'https://www.cargurus.co.uk' }
  ];
  
  // Note: Actual implementation would require more sophisticated scraping
  // or API access. For now, we'll return empty and let other sources fill in.
  
  return recommendations;
};

/**
 * Main function to scrape forums
 */
export const scrapeForums = async () => {
  console.log('Starting forum scraping...');
  const allRecommendations = [];
  
  // Scrape PistonHeads
  try {
    const pistonHeadsRecs = await withRetry(() => scrapePistonHeads(), 2, 2000);
    allRecommendations.push(...pistonHeadsRecs);
  } catch (error) {
    console.error('Failed to scrape PistonHeads after retries:', error.message);
  }
  
  // Scrape AutoTrader Forums
  try {
    const autoTraderRecs = await withRetry(() => scrapeAutoTraderForums(), 2, 2000);
    allRecommendations.push(...autoTraderRecs);
  } catch (error) {
    console.error('Failed to scrape AutoTrader Forums after retries:', error.message);
  }
  
  // Generic forums (placeholder for future expansion)
  try {
    const genericRecs = await scrapeGenericForums();
    allRecommendations.push(...genericRecs);
  } catch (error) {
    console.error('Error scraping generic forums:', error.message);
  }
  
  console.log(`Forum scraping complete. Total recommendations: ${allRecommendations.length}`);
  return allRecommendations;
};
