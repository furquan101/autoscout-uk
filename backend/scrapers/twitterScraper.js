import axios from 'axios';
import { TwitterApi } from 'twitter-api-v2';
import { randomDelay, getUserAgent, withRetry } from '../utils/rateLimiter.js';

/**
 * Twitter scraper to extract car recommendations from Twitter/X
 * Uses Twitter API v2 if available, otherwise falls back to web scraping
 */

// UK-focused Twitter search queries
const TWITTER_SEARCH_QUERIES = [
  'best used car UK',
  'reliable used car UK',
  'cheap used car UK',
  'best value used car UK',
  'recommended used car UK',
  'what used car to buy UK',
  'UK car recommendation',
  'best cars UK',
  'car buying UK'
];

/**
 * Extract car mentions from tweet text
 */
const extractCarMentions = (text) => {
  if (!text) return [];
  
  const cars = [];
  const textLower = text.toLowerCase();
  
  // Common car patterns
  const carPatterns = [
    /\b(toyota|honda|ford|bmw|mercedes|audi|volkswagen|vw|nissan|mazda|hyundai|kia|skoda|seat|vauxhall|peugeot|citroen|renault|fiat|suzuki|mini|lexus|jaguar|land rover|range rover|tesla|porsche|volvo|subaru)\s+([a-z0-9\s\-]+?)(?:\s|$|,|\.|!|\?|@)/gi,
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
  
  const reliabilityKeywords = ['reliable', 'dependable', 'won\'t break', 'durable', 'solid', 'trustworthy'];
  const reliabilityScore = reliabilityKeywords.reduce((score, keyword) => {
    return score + (textLower.includes(keyword) ? 1 : 0);
  }, 0);
  
  const valueKeywords = ['cheap', 'affordable', 'value', 'budget', 'bang for buck', 'worth it', 'good deal'];
  const valueScore = valueKeywords.reduce((score, keyword) => {
    return score + (textLower.includes(keyword) ? 1 : 0);
  }, 0);
  
  const recommendationKeywords = ['recommend', 'suggest', 'best', 'great', 'excellent', 'should buy', 'go with'];
  const isRecommendation = recommendationKeywords.some(keyword => textLower.includes(keyword));
  
  return {
    reliability: reliabilityScore,
    value: valueScore,
    isRecommendation
  };
};

/**
 * Scrape Twitter using API v2 (if credentials available)
 */
const scrapeTwitterAPI = async () => {
  const recommendations = [];
  
  const bearerToken = process.env.TWITTER_BEARER_TOKEN;
  if (!bearerToken) {
    console.log('Twitter Bearer Token not found, skipping API scraping');
    return recommendations;
  }
  
  try {
    const client = new TwitterApi(bearerToken);
    const readOnlyClient = client.readOnly;
    
    for (const query of TWITTER_SEARCH_QUERIES.slice(0, 3)) { // Limit to 3 queries to avoid rate limits
      try {
        await randomDelay(2000, 3000);
        
        const tweets = await readOnlyClient.v2.search(query, {
          max_results: 20,
          'tweet.fields': ['created_at', 'public_metrics', 'text'],
          'user.fields': ['username']
        });
        
        if (tweets.data?.data) {
          tweets.data.data.forEach(tweet => {
            const text = tweet.text;
            const cars = extractCarMentions(text);
            const analysis = analyzeText(text);
            const metrics = tweet.public_metrics || {};
            
            cars.forEach(car => {
              recommendations.push({
                car: car.trim(),
                source: 'twitter',
                reliabilityScore: analysis.reliability,
                valueScore: analysis.value,
                isRecommendation: analysis.isRecommendation,
                text: text.substring(0, 200),
                url: `https://twitter.com/i/web/status/${tweet.id}`,
                timestamp: tweet.created_at || new Date().toISOString(),
                likes: metrics.like_count || 0,
                retweets: metrics.retweet_count || 0,
                engagement: (metrics.like_count || 0) + (metrics.retweet_count || 0)
              });
            });
          });
        }
        
        console.log(`Found ${recommendations.length} recommendations from Twitter API for query: ${query}`);
      } catch (error) {
        console.error(`Error searching Twitter for "${query}":`, error.message);
      }
    }
  } catch (error) {
    console.error('Error initializing Twitter API client:', error.message);
  }
  
  return recommendations;
};

/**
 * Fallback: Scrape Twitter using web scraping (limited functionality)
 * Note: Twitter has strong anti-scraping measures, so this is a fallback only
 */
const scrapeTwitterWeb = async () => {
  const recommendations = [];
  
  // Twitter web scraping is very difficult due to anti-bot measures
  // For now, we'll return empty and rely on API if available
  // In production, you might want to use a service like Apify or similar
  
  console.log('Twitter web scraping not implemented (requires API access)');
  return recommendations;
};

/**
 * Main function to scrape Twitter
 */
export const scrapeTwitter = async () => {
  console.log('Starting Twitter scraping...');
  
  let recommendations = [];
  
  // Try API first
  try {
    recommendations = await withRetry(() => scrapeTwitterAPI(), 2, 2000);
  } catch (error) {
    console.error('Twitter API scraping failed:', error.message);
    
    // Fallback to web scraping (limited)
    try {
      recommendations = await scrapeTwitterWeb();
    } catch (fallbackError) {
      console.error('Twitter web scraping also failed:', fallbackError.message);
    }
  }
  
  console.log(`Twitter scraping complete. Total recommendations: ${recommendations.length}`);
  return recommendations;
};
