import axios from 'axios';
import { randomDelay, getUserAgent } from '../utils/rateLimiter.js';

/**
 * Reddit scraper to extract car recommendations from various subreddits
 * Uses Reddit's public JSON API (no authentication required)
 */

// UK-focused subreddits
const REDDIT_SUBREDDITS = [
  'CarTalkUK',           // UK-specific car discussions
  'whatcarshouldibuy',   // General but filter for UK
  'cars',                // General car discussions
  'UsedCars',            // Used car discussions
  'askcarsales'          // Car sales advice
];

const REDDIT_BASE_URL = 'https://www.reddit.com/r';

/**
 * Extract car mentions and recommendations from Reddit post/comment text
 */
const extractCarMentions = (text) => {
  if (!text) return [];
  
  const cars = [];
  const textLower = text.toLowerCase();
  
  // Common car patterns (make + model)
  const carPatterns = [
    // Popular UK cars
    /\b(toyota|honda|ford|bmw|mercedes|audi|volkswagen|vw|nissan|mazda|hyundai|kia|skoda|seat|vauxhall|peugeot|citroen|renault|fiat|suzuki|mini|lexus|jaguar|land rover|range rover|tesla|porsche|volvo|subaru)\s+([a-z0-9\s\-]+?)(?:\s|$|,|\.|!|\?)/gi,
  ];
  
  // Extract matches
  carPatterns.forEach(pattern => {
    const matches = [...text.matchAll(pattern)];
    matches.forEach(match => {
      const make = match[1];
      const model = match[2]?.trim();
      if (model && model.length < 30) { // Filter out very long matches
        cars.push(`${make} ${model}`);
      }
    });
  });
  
  return cars;
};

/**
 * Analyze text for reliability, value, and recommendation keywords
 */
const analyzeText = (text) => {
  if (!text) return { reliability: 0, value: 0, isRecommendation: false };
  
  const textLower = text.toLowerCase();
  
  // Reliability keywords
  const reliabilityKeywords = ['reliable', 'dependable', 'won\'t break', 'durable', 'solid', 'trustworthy', 'proven', 'bulletproof'];
  const reliabilityScore = reliabilityKeywords.reduce((score, keyword) => {
    return score + (textLower.includes(keyword) ? 1 : 0);
  }, 0);
  
  // Value keywords
  const valueKeywords = ['cheap', 'affordable', 'value', 'budget', 'bang for buck', 'worth it', 'good deal', 'inexpensive'];
  const valueScore = valueKeywords.reduce((score, keyword) => {
    return score + (textLower.includes(keyword) ? 1 : 0);
  }, 0);
  
  // Recommendation indicators
  const recommendationKeywords = ['recommend', 'suggest', 'best', 'great', 'excellent', 'should buy', 'go with'];
  const isRecommendation = recommendationKeywords.some(keyword => textLower.includes(keyword));
  
  return {
    reliability: reliabilityScore,
    value: valueScore,
    isRecommendation
  };
};

/**
 * Fetch posts from a subreddit
 */
const fetchSubredditPosts = async (subreddit, limit = 25) => {
  try {
    await randomDelay(1000, 2000); // Rate limiting
    
    const url = `${REDDIT_BASE_URL}/${subreddit}/hot.json?limit=${limit}`;
    const response = await axios.get(url, {
      headers: {
        'User-Agent': getUserAgent()
      }
    });
    
    return response.data?.data?.children || [];
  } catch (error) {
    console.error(`Error fetching Reddit subreddit ${subreddit}:`, error.message);
    return [];
  }
};

/**
 * Fetch comments from a post
 */
const fetchPostComments = async (permalink) => {
  try {
    await randomDelay(500, 1000);
    
    const url = `https://www.reddit.com${permalink}.json`;
    const response = await axios.get(url, {
      headers: {
        'User-Agent': getUserAgent()
      }
    });
    
    // Reddit returns array: [post, comments]
    const commentsData = response.data[1]?.data?.children || [];
    return commentsData;
  } catch (error) {
    console.error(`Error fetching Reddit comments for ${permalink}:`, error.message);
    return [];
  }
};

/**
 * Extract car recommendations from Reddit data
 */
const extractRecommendations = (posts) => {
  const recommendations = [];
  
  posts.forEach(post => {
    const postData = post.data;
    if (!postData) return;
    
    // Analyze post title and selftext
    const postText = `${postData.title || ''} ${postData.selftext || ''}`;
    const cars = extractCarMentions(postText);
    const analysis = analyzeText(postText);
    
    cars.forEach(car => {
      recommendations.push({
        car: car.trim(),
        source: 'reddit',
        subreddit: postData.subreddit,
        upvotes: postData.ups || 0,
        score: postData.score || 0,
        reliabilityScore: analysis.reliability,
        valueScore: analysis.value,
        isRecommendation: analysis.isRecommendation,
        text: postText.substring(0, 200), // First 200 chars
        url: `https://reddit.com${postData.permalink}`,
        timestamp: new Date(postData.created_utc * 1000).toISOString()
      });
    });
    
    // Also check comments if available
    if (postData.comments) {
      const comments = Array.isArray(postData.comments) ? postData.comments : [];
      comments.forEach(comment => {
        if (comment.data && comment.data.body) {
          const commentCars = extractCarMentions(comment.data.body);
          const commentAnalysis = analyzeText(comment.data.body);
          
          commentCars.forEach(car => {
            recommendations.push({
              car: car.trim(),
              source: 'reddit',
              subreddit: postData.subreddit,
              upvotes: comment.data.ups || 0,
              score: comment.data.score || 0,
              reliabilityScore: commentAnalysis.reliability,
              valueScore: commentAnalysis.value,
              isRecommendation: commentAnalysis.isRecommendation,
              text: comment.data.body.substring(0, 200),
              url: `https://reddit.com${postData.permalink}`,
              timestamp: new Date(comment.data.created_utc * 1000).toISOString(),
              isComment: true
            });
          });
        }
      });
    }
  });
  
  return recommendations;
};

/**
 * Main function to scrape Reddit for car recommendations
 */
export const scrapeReddit = async () => {
  console.log('Starting Reddit scraping...');
  const allRecommendations = [];
  
  for (const subreddit of REDDIT_SUBREDDITS) {
    try {
      console.log(`Scraping r/${subreddit}...`);
      const posts = await fetchSubredditPosts(subreddit, 25);
      
      // For top posts, try to get comments
      const topPosts = posts.slice(0, 5);
      for (const post of topPosts) {
        if (post.data?.permalink) {
          const comments = await fetchPostComments(post.data.permalink);
          post.data.comments = comments;
        }
      }
      
      const recommendations = extractRecommendations(posts);
      allRecommendations.push(...recommendations);
      
      console.log(`Found ${recommendations.length} recommendations from r/${subreddit}`);
    } catch (error) {
      console.error(`Error scraping r/${subreddit}:`, error.message);
    }
  }
  
  console.log(`Reddit scraping complete. Total recommendations: ${allRecommendations.length}`);
  return allRecommendations;
};
