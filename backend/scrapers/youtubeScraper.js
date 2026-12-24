import { google } from 'googleapis';
import { randomDelay, withRetry } from '../utils/rateLimiter.js';

/**
 * YouTube scraper to extract car recommendations from videos and comments
 * Uses YouTube Data API v3
 */

// UK-focused YouTube search queries
const YOUTUBE_SEARCH_QUERIES = [
  'best used cars UK 2024',
  'reliable used cars UK',
  'cheap used cars UK',
  'best value used cars UK',
  'recommended used cars UK',
  'what used car to buy UK',
  'UK car reviews',
  'best cars to buy UK',
  'top used cars UK',
  'UK car buying guide'
];

/**
 * Extract car mentions from text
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
  
  const reliabilityKeywords = ['reliable', 'dependable', 'won\'t break', 'durable', 'solid', 'trustworthy'];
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
 * Initialize YouTube API client
 */
const getYouTubeClient = () => {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    console.log('YouTube API key not found');
    return null;
  }
  
  return google.youtube({
    version: 'v3',
    auth: apiKey
  });
};

/**
 * Search YouTube videos
 */
const searchVideos = async (youtube, query, maxResults = 20) => {
  try {
    await randomDelay(1000, 2000);
    
    const response = await youtube.search.list({
      part: ['snippet', 'statistics'],
      q: query,
      maxResults: maxResults,
      type: 'video',
      order: 'relevance',
      regionCode: 'GB' // UK region
    });
    
    return response.data.items || [];
  } catch (error) {
    console.error(`Error searching YouTube for "${query}":`, error.message);
    return [];
  }
};

/**
 * Get video comments
 */
const getVideoComments = async (youtube, videoId, maxResults = 20) => {
  try {
    await randomDelay(500, 1000);
    
    const response = await youtube.commentThreads.list({
      part: ['snippet'],
      videoId: videoId,
      maxResults: maxResults,
      order: 'relevance'
    });
    
    return response.data.items || [];
  } catch (error) {
    // Comments might be disabled, that's okay
    if (error.message && !error.message.includes('disabled')) {
      console.error(`Error fetching comments for video ${videoId}:`, error.message);
    }
    return [];
  }
};

/**
 * Extract recommendations from video data
 */
const extractVideoRecommendations = (videos) => {
  const recommendations = [];
  
  videos.forEach(video => {
    const snippet = video.snippet;
    const stats = video.statistics;
    
    if (!snippet) return;
    
    // Extract from title and description
    const text = `${snippet.title || ''} ${snippet.description || ''}`;
    const cars = extractCarMentions(text);
    const analysis = analyzeText(text);
    
    cars.forEach(car => {
      recommendations.push({
        car: car.trim(),
        source: 'youtube',
        reliabilityScore: analysis.reliability,
        valueScore: analysis.value,
        isRecommendation: analysis.isRecommendation,
        text: snippet.title?.substring(0, 200) || '',
        url: `https://www.youtube.com/watch?v=${video.id.videoId}`,
        timestamp: snippet.publishedAt || new Date().toISOString(),
        views: parseInt(stats?.viewCount || 0),
        likes: parseInt(stats?.likeCount || 0),
        engagement: parseInt(stats?.viewCount || 0) + parseInt(stats?.likeCount || 0)
      });
    });
  });
  
  return recommendations;
};

/**
 * Extract recommendations from comments
 */
const extractCommentRecommendations = (comments, videoId) => {
  const recommendations = [];
  
  comments.forEach(commentThread => {
    const comment = commentThread.snippet?.topLevelComment?.snippet;
    if (!comment) return;
    
    const text = comment.textDisplay || comment.textOriginal || '';
    const cars = extractCarMentions(text);
    const analysis = analyzeText(text);
    
    cars.forEach(car => {
      recommendations.push({
        car: car.trim(),
        source: 'youtube-comments',
        reliabilityScore: analysis.reliability,
        valueScore: analysis.value,
        isRecommendation: analysis.isRecommendation,
        text: text.substring(0, 200),
        url: `https://www.youtube.com/watch?v=${videoId}`,
        timestamp: comment.publishedAt || new Date().toISOString(),
        likes: parseInt(comment.likeCount || 0)
      });
    });
  });
  
  return recommendations;
};

/**
 * Main function to scrape YouTube
 */
export const scrapeYouTube = async () => {
  console.log('Starting YouTube scraping...');
  const recommendations = [];
  
  const youtube = getYouTubeClient();
  if (!youtube) {
    console.log('YouTube API client not available, skipping YouTube scraping');
    return recommendations;
  }
  
  // Search for videos using queries
  for (const query of YOUTUBE_SEARCH_QUERIES.slice(0, 4)) { // Limit to 4 queries
    try {
      const videos = await withRetry(() => searchVideos(youtube, query, 15), 2, 2000);
      
      // Extract recommendations from video titles/descriptions
      const videoRecs = extractVideoRecommendations(videos);
      recommendations.push(...videoRecs);
      
      // For top videos, also get comments
      const topVideos = videos.slice(0, 3);
      for (const video of topVideos) {
        if (video.id?.videoId) {
          try {
            const comments = await getVideoComments(youtube, video.id.videoId, 10);
            const commentRecs = extractCommentRecommendations(comments, video.id.videoId);
            recommendations.push(...commentRecs);
          } catch (commentError) {
            // Comments might be disabled, continue
            console.log(`Skipping comments for video ${video.id.videoId}`);
          }
        }
      }
      
      console.log(`Found ${videoRecs.length} recommendations from YouTube for query: ${query}`);
    } catch (error) {
      console.error(`Error processing YouTube query "${query}":`, error.message);
    }
  }
  
  console.log(`YouTube scraping complete. Total recommendations: ${recommendations.length}`);
  return recommendations;
};
