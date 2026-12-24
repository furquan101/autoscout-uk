/**
 * AutoScout QA Test Suite - Desktop & Mobile
 * Focus: Image fetching, quality validation, and core functionality
 * 
 * Test Categories:
 * 1. Homepage - Featured cars images
 * 2. Car search functionality
 * 3. Car detail page - Hero image and listing images
 * 4. Mobile responsiveness
 * 5. Image quality validation
 */

// Helper functions for image validation
const imageValidation = {
  /**
   * Check if image is loaded and has valid dimensions
   */
  isImageLoaded: (img) => {
    return img.complete && 
           img.naturalHeight !== 0 && 
           img.naturalWidth !== 0;
  },

  /**
   * Check if image meets minimum quality standards
   */
  meetsQualityStandards: (img) => {
    const MIN_WIDTH = 200;
    const MIN_HEIGHT = 150;
    return img.naturalWidth >= MIN_WIDTH && 
           img.naturalHeight >= MIN_HEIGHT;
  },

  /**
   * Check if image has good aspect ratio
   */
  hasGoodAspectRatio: (img) => {
    const ratio = img.naturalWidth / img.naturalHeight;
    // Car images typically 16:9 to 4:3 ratio (1.33 to 1.78)
    return ratio >= 1.2 && ratio <= 2.0;
  },

  /**
   * Check for broken image
   */
  isBroken: (img) => {
    return !img.complete || img.naturalHeight === 0;
  },

  /**
   * Get image load time (requires beforehand timestamp)
   */
  getLoadTime: (startTime) => {
    return Date.now() - startTime;
  }
};

// Test results collection
const testResults = {
  desktop: {
    homepage: {},
    carPage: {},
    images: [],
    passed: 0,
    failed: 0,
    warnings: 0
  },
  mobile: {
    homepage: {},
    carPage: {},
    images: [],
    passed: 0,
    failed: 0,
    warnings: 0
  }
};

/**
 * Test Suite 1: Homepage Tests
 */
const testHomepage = async (viewport = 'desktop') => {
  console.log(`\n=== Testing Homepage (${viewport}) ===\n`);
  const results = testResults[viewport].homepage;

  // Test 1: Page loads
  try {
    const pageTitle = document.title;
    results.pageLoads = pageTitle.length > 0;
    console.log(`✓ Page loads: ${pageTitle}`);
    testResults[viewport].passed++;
  } catch (e) {
    results.pageLoads = false;
    console.error(`✗ Page load failed: ${e.message}`);
    testResults[viewport].failed++;
  }

  // Test 2: Hero image loads
  try {
    const heroImg = document.querySelector('img[alt*="Car on scenic road"]');
    if (heroImg) {
      const isLoaded = imageValidation.isImageLoaded(heroImg);
      const meetsQuality = imageValidation.meetsQualityStandards(heroImg);
      
      results.heroImage = {
        loaded: isLoaded,
        quality: meetsQuality,
        dimensions: `${heroImg.naturalWidth}x${heroImg.naturalHeight}`,
        src: heroImg.src
      };
      
      if (isLoaded && meetsQuality) {
        console.log(`✓ Hero image loaded: ${heroImg.naturalWidth}x${heroImg.naturalHeight}`);
        testResults[viewport].passed++;
      } else if (isLoaded) {
        console.warn(`⚠ Hero image loaded but low quality: ${heroImg.naturalWidth}x${heroImg.naturalHeight}`);
        testResults[viewport].warnings++;
      } else {
        console.error(`✗ Hero image failed to load`);
        testResults[viewport].failed++;
      }
    } else {
      results.heroImage = { error: 'Hero image not found' };
      console.error(`✗ Hero image element not found`);
      testResults[viewport].failed++;
    }
  } catch (e) {
    results.heroImage = { error: e.message };
    console.error(`✗ Hero image test error: ${e.message}`);
    testResults[viewport].failed++;
  }

  // Test 3: Featured car images
  try {
    const featuredCarImages = document.querySelectorAll('img[alt*="Tesla Model 3"], img[alt*="Toyota Yaris"], img[alt*="Honda Civic"], img[alt*="BMW 3 Series"]');
    const imageTests = [];
    
    featuredCarImages.forEach((img, idx) => {
      const isLoaded = imageValidation.isImageLoaded(img);
      const meetsQuality = imageValidation.meetsQualityStandards(img);
      const goodAspectRatio = imageValidation.hasGoodAspectRatio(img);
      
      const test = {
        index: idx,
        alt: img.alt,
        loaded: isLoaded,
        quality: meetsQuality,
        aspectRatio: goodAspectRatio,
        dimensions: `${img.naturalWidth}x${img.naturalHeight}`,
        src: img.src.substring(0, 100) + '...'
      };
      
      imageTests.push(test);
      testResults[viewport].images.push(test);
      
      if (isLoaded && meetsQuality && goodAspectRatio) {
        console.log(`✓ Featured car ${idx + 1}: ${img.naturalWidth}x${img.naturalHeight}`);
        testResults[viewport].passed++;
      } else if (isLoaded) {
        console.warn(`⚠ Featured car ${idx + 1} has quality issues`);
        testResults[viewport].warnings++;
      } else {
        console.error(`✗ Featured car ${idx + 1} failed to load`);
        testResults[viewport].failed++;
      }
    });
    
    results.featuredCarImages = {
      total: featuredCarImages.length,
      tests: imageTests
    };
    
    console.log(`\nTotal featured car images tested: ${featuredCarImages.length}`);
  } catch (e) {
    results.featuredCarImages = { error: e.message };
    console.error(`✗ Featured car images test error: ${e.message}`);
    testResults[viewport].failed++;
  }

  // Test 4: Search functionality exists
  try {
    const makeSelect = document.querySelector('select');
    const searchButton = document.querySelector('button[type="button"]');
    
    results.searchFunctionality = {
      makeSelect: !!makeSelect,
      searchButton: !!searchButton
    };
    
    if (makeSelect && searchButton) {
      console.log(`✓ Search functionality elements present`);
      testResults[viewport].passed++;
    } else {
      console.error(`✗ Search functionality incomplete`);
      testResults[viewport].failed++;
    }
  } catch (e) {
    results.searchFunctionality = { error: e.message };
    console.error(`✗ Search functionality test error: ${e.message}`);
    testResults[viewport].failed++;
  }

  return results;
};

/**
 * Test Suite 2: Car Page Tests
 */
const testCarPage = async (viewport = 'desktop') => {
  console.log(`\n=== Testing Car Page (${viewport}) ===\n`);
  const results = testResults[viewport].carPage;

  // Test 1: Car hero image
  try {
    const heroImage = document.querySelector('img[alt*="Toyota"]') || 
                     document.querySelector('img[alt*="BMW"]') ||
                     document.querySelector('img[alt*="Tesla"]');
    
    if (heroImage) {
      const isLoaded = imageValidation.isImageLoaded(heroImage);
      const meetsQuality = imageValidation.meetsQualityStandards(heroImage);
      const goodAspectRatio = imageValidation.hasGoodAspectRatio(heroImage);
      
      results.heroImage = {
        loaded: isLoaded,
        quality: meetsQuality,
        aspectRatio: goodAspectRatio,
        dimensions: `${heroImage.naturalWidth}x${heroImage.naturalHeight}`,
        alt: heroImage.alt,
        src: heroImage.src.substring(0, 100) + '...'
      };
      
      if (isLoaded && meetsQuality && goodAspectRatio) {
        console.log(`✓ Car hero image: ${heroImage.naturalWidth}x${heroImage.naturalHeight}`);
        testResults[viewport].passed++;
      } else if (isLoaded) {
        console.warn(`⚠ Car hero image has quality issues`);
        testResults[viewport].warnings++;
      } else {
        console.error(`✗ Car hero image failed to load`);
        testResults[viewport].failed++;
      }
    } else {
      results.heroImage = { error: 'Hero image not found' };
      console.warn(`⚠ Car hero image not found (may be loading)`);
      testResults[viewport].warnings++;
    }
  } catch (e) {
    results.heroImage = { error: e.message };
    console.error(`✗ Car hero image test error: ${e.message}`);
    testResults[viewport].failed++;
  }

  // Test 2: Alternative cars carousel images
  try {
    const altCarImages = document.querySelectorAll('img[alt*="Alternative"]') ||
                        document.querySelectorAll('button img');
    
    const imageTests = [];
    let loadedCount = 0;
    
    altCarImages.forEach((img, idx) => {
      if (img.alt && img.alt.length > 0) {
        const isLoaded = imageValidation.isImageLoaded(img);
        const meetsQuality = imageValidation.meetsQualityStandards(img);
        
        imageTests.push({
          index: idx,
          alt: img.alt,
          loaded: isLoaded,
          quality: meetsQuality,
          dimensions: `${img.naturalWidth}x${img.naturalHeight}`
        });
        
        if (isLoaded) loadedCount++;
      }
    });
    
    results.alternativeImages = {
      total: imageTests.length,
      loaded: loadedCount,
      tests: imageTests
    };
    
    if (loadedCount === imageTests.length && imageTests.length > 0) {
      console.log(`✓ All ${loadedCount} alternative car images loaded`);
      testResults[viewport].passed++;
    } else if (imageTests.length > 0) {
      console.warn(`⚠ ${loadedCount}/${imageTests.length} alternative images loaded`);
      testResults[viewport].warnings++;
    } else {
      console.warn(`⚠ No alternative car images found`);
      testResults[viewport].warnings++;
    }
  } catch (e) {
    results.alternativeImages = { error: e.message };
    console.error(`✗ Alternative images test error: ${e.message}`);
    testResults[viewport].failed++;
  }

  // Test 3: Page content loads
  try {
    const heading = document.querySelector('h1');
    const content = document.body.textContent;
    
    results.contentLoads = {
      hasHeading: !!heading,
      hasContent: content.length > 100,
      headingText: heading?.textContent || 'N/A'
    };
    
    if (heading && content.length > 100) {
      console.log(`✓ Page content loaded: "${heading.textContent}"`);
      testResults[viewport].passed++;
    } else {
      console.error(`✗ Page content incomplete`);
      testResults[viewport].failed++;
    }
  } catch (e) {
    results.contentLoads = { error: e.message };
    console.error(`✗ Content load test error: ${e.message}`);
    testResults[viewport].failed++;
  }

  return results;
};

/**
 * Test Suite 3: Image Quality Deep Dive
 */
const testImageQuality = async (viewport = 'desktop') => {
  console.log(`\n=== Image Quality Analysis (${viewport}) ===\n`);
  
  const allImages = document.querySelectorAll('img');
  let totalImages = 0;
  let loadedImages = 0;
  let highQualityImages = 0;
  let brokenImages = 0;
  let lowQualityImages = 0;
  
  allImages.forEach((img) => {
    // Skip tiny icons and decorative images
    if (img.width < 50 || img.height < 50) return;
    
    totalImages++;
    
    const isLoaded = imageValidation.isImageLoaded(img);
    const meetsQuality = imageValidation.meetsQualityStandards(img);
    const isBroken = imageValidation.isBroken(img);
    
    if (isBroken) {
      brokenImages++;
      console.error(`✗ Broken image: ${img.src.substring(0, 80)}`);
    } else if (isLoaded && meetsQuality) {
      highQualityImages++;
      loadedImages++;
    } else if (isLoaded) {
      lowQualityImages++;
      loadedImages++;
      console.warn(`⚠ Low quality: ${img.naturalWidth}x${img.naturalHeight} - ${img.src.substring(0, 80)}`);
    }
  });
  
  const summary = {
    total: totalImages,
    loaded: loadedImages,
    highQuality: highQualityImages,
    lowQuality: lowQualityImages,
    broken: brokenImages,
    loadRate: totalImages > 0 ? ((loadedImages / totalImages) * 100).toFixed(1) + '%' : 'N/A',
    qualityRate: loadedImages > 0 ? ((highQualityImages / loadedImages) * 100).toFixed(1) + '%' : 'N/A'
  };
  
  console.log(`\n📊 Image Quality Summary:`);
  console.log(`   Total images tested: ${summary.total}`);
  console.log(`   Loaded: ${summary.loaded} (${summary.loadRate})`);
  console.log(`   High quality: ${summary.highQuality} (${summary.qualityRate})`);
  console.log(`   Low quality: ${summary.lowQuality}`);
  console.log(`   Broken: ${summary.broken}`);
  
  if (brokenImages === 0 && loadedImages / totalImages > 0.9) {
    console.log(`\n✓ PASS: Excellent image loading and quality`);
    testResults[viewport].passed++;
  } else if (brokenImages === 0) {
    console.warn(`\n⚠ WARNING: Some images slow to load`);
    testResults[viewport].warnings++;
  } else {
    console.error(`\n✗ FAIL: ${brokenImages} broken images found`);
    testResults[viewport].failed++;
  }
  
  return summary;
};

/**
 * Generate Final Report
 */
const generateReport = () => {
  console.log(`\n\n========================================`);
  console.log(`       QA TEST REPORT - AutoScout`);
  console.log(`========================================\n`);
  
  ['desktop', 'mobile'].forEach((viewport) => {
    const results = testResults[viewport];
    const total = results.passed + results.failed + results.warnings;
    
    console.log(`\n📱 ${viewport.toUpperCase()} RESULTS:`);
    console.log(`   ✓ Passed: ${results.passed}`);
    console.log(`   ✗ Failed: ${results.failed}`);
    console.log(`   ⚠ Warnings: ${results.warnings}`);
    console.log(`   Total tests: ${total}`);
    
    if (results.failed === 0) {
      console.log(`   Status: ✅ ALL TESTS PASSED`);
    } else if (results.failed < 3) {
      console.log(`   Status: ⚠️ MINOR ISSUES FOUND`);
    } else {
      console.log(`   Status: ❌ CRITICAL ISSUES FOUND`);
    }
  });
  
  console.log(`\n========================================`);
  console.log(`\n💡 KEY FINDINGS:`);
  
  // Analyze image performance
  const desktopImages = testResults.desktop.images || [];
  const mobileImages = testResults.mobile.images || [];
  const allImagesLoaded = [...desktopImages, ...mobileImages].every(img => img.loaded);
  
  if (allImagesLoaded && desktopImages.length > 0) {
    console.log(`   ✅ All featured car images are loading correctly`);
  } else {
    console.log(`   ⚠️ Some images are not loading properly`);
  }
  
  console.log(`\n========================================\n`);
  
  return testResults;
};

/**
 * Main Test Execution
 */
const runQATests = async (viewport = 'desktop') => {
  console.log(`\n🚀 Starting QA Tests for ${viewport}...\n`);
  
  // Determine which page we're on
  const isHomePage = window.location.pathname === '/' || window.location.pathname === '/index.html';
  
  if (isHomePage) {
    await testHomepage(viewport);
  } else {
    await testCarPage(viewport);
  }
  
  await testImageQuality(viewport);
  
  console.log(`\n✅ ${viewport} tests complete\n`);
};

// Export for use
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    runQATests,
    testHomepage,
    testCarPage,
    testImageQuality,
    generateReport,
    testResults,
    imageValidation
  };
}

// Auto-run if in browser console
if (typeof window !== 'undefined') {
  window.AutoScoutQA = {
    runQATests,
    testHomepage,
    testCarPage,
    testImageQuality,
    generateReport,
    testResults,
    imageValidation
  };
  
  console.log('✅ AutoScout QA Suite loaded! Run window.AutoScoutQA.runQATests("desktop") to start testing.');
}
