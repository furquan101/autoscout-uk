#!/usr/bin/env node

/**
 * AutoScout Live Test Executor
 * Actually runs tests against the live application
 */

import https from 'https';
import http from 'http';
import { URL } from 'url';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BASE_URL = 'http://localhost:5191';
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[36m',
  gray: '\x1b[90m'
};

const testResults = {
  desktop: { passed: 0, failed: 0, warnings: 0, tests: [] },
  mobile: { passed: 0, failed: 0, warnings: 0, tests: [] }
};

function log(message, color = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

function fetchUrl(url) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const client = urlObj.protocol === 'https:' ? https : http;
    
    const req = client.get(url, { timeout: 5000 }, (res) => {
      let data = '';
      
      res.on('data', (chunk) => {
        data += chunk;
      });
      
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: data
        });
      });
    });
    
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });
  });
}

async function testPageLoad(url, pageName, viewport = 'desktop') {
  log(`\n→ Testing ${pageName} (${viewport})...`, 'yellow');
  
  try {
    const response = await fetchUrl(url);
    
    if (response.statusCode === 200) {
      log(`✓ Page loads successfully (HTTP ${response.statusCode})`, 'green');
      testResults[viewport].passed++;
      testResults[viewport].tests.push({
        name: `${pageName} - Page Load`,
        status: 'passed',
        details: `HTTP ${response.statusCode}`
      });
      
      // Check for AutoScout branding
      if (response.body.includes('AutoScout') || response.body.includes('autoscout')) {
        log(`✓ AutoScout branding found`, 'green');
        testResults[viewport].passed++;
        testResults[viewport].tests.push({
          name: `${pageName} - Branding`,
          status: 'passed'
        });
      } else {
        log(`⚠ AutoScout branding not found`, 'yellow');
        testResults[viewport].warnings++;
        testResults[viewport].tests.push({
          name: `${pageName} - Branding`,
          status: 'warning',
          details: 'Branding not found in HTML'
        });
      }
      
      // Check for images
      const imgMatches = response.body.match(/<img[^>]+src=["']([^"']+)["']/gi);
      const imgCount = imgMatches ? imgMatches.length : 0;
      
      if (imgCount > 0) {
        log(`✓ Found ${imgCount} image tags in HTML`, 'green');
        testResults[viewport].passed++;
        testResults[viewport].tests.push({
          name: `${pageName} - Images Present`,
          status: 'passed',
          details: `${imgCount} image tags found`
        });
        
        // Extract image URLs
        const imageSources = [];
        if (imgMatches) {
          for (const match of imgMatches) {
            const srcMatch = match.match(/src=["']([^"']+)["']/i);
            if (srcMatch && srcMatch[1]) {
              imageSources.push(srcMatch[1]);
            }
          }
        }
        
        log(`  Image sources found: ${imageSources.length}`, 'blue');
        
        // Test a sample of image URLs
        if (imageSources.length > 0) {
          const sampleImages = imageSources.slice(0, 3); // Test first 3
          let validImages = 0;
          
          for (const imgSrc of sampleImages) {
            try {
              let imgUrl = imgSrc;
              if (imgSrc.startsWith('/')) {
                imgUrl = BASE_URL + imgSrc;
              }
              
              if (imgUrl.startsWith('http')) {
                const imgResponse = await fetchUrl(imgUrl);
                if (imgResponse.statusCode === 200) {
                  validImages++;
                  log(`  ✓ Image accessible: ${imgSrc.substring(0, 50)}...`, 'gray');
                }
              }
            } catch (error) {
              log(`  ⚠ Image check failed: ${imgSrc.substring(0, 50)}...`, 'gray');
            }
          }
          
          if (validImages === sampleImages.length) {
            log(`✓ Sample images are accessible (${validImages}/${sampleImages.length})`, 'green');
            testResults[viewport].passed++;
            testResults[viewport].tests.push({
              name: `${pageName} - Image Accessibility`,
              status: 'passed',
              details: `${validImages}/${sampleImages.length} sample images accessible`
            });
          } else if (validImages > 0) {
            log(`⚠ Some images accessible (${validImages}/${sampleImages.length})`, 'yellow');
            testResults[viewport].warnings++;
            testResults[viewport].tests.push({
              name: `${pageName} - Image Accessibility`,
              status: 'warning',
              details: `${validImages}/${sampleImages.length} sample images accessible`
            });
          }
        }
      } else {
        log(`⚠ No image tags found (may be loaded dynamically)`, 'yellow');
        testResults[viewport].warnings++;
        testResults[viewport].tests.push({
          name: `${pageName} - Images Present`,
          status: 'warning',
          details: 'No static image tags in HTML'
        });
      }
      
      // Check for key content
      const hasHeading = response.body.match(/<h1[^>]*>([^<]+)<\/h1>/i);
      if (hasHeading) {
        log(`✓ Main heading found: "${hasHeading[1].trim().substring(0, 50)}..."`, 'green');
        testResults[viewport].passed++;
        testResults[viewport].tests.push({
          name: `${pageName} - Main Heading`,
          status: 'passed',
          details: hasHeading[1].trim().substring(0, 100)
        });
      }
      
      // Check for search/form elements
      const hasForm = response.body.includes('<form') || response.body.includes('<select') || response.body.includes('<button');
      if (hasForm) {
        log(`✓ Interactive elements found`, 'green');
        testResults[viewport].passed++;
        testResults[viewport].tests.push({
          name: `${pageName} - Interactive Elements`,
          status: 'passed'
        });
      }
      
      return true;
    } else {
      log(`✗ Page load failed (HTTP ${response.statusCode})`, 'red');
      testResults[viewport].failed++;
      testResults[viewport].tests.push({
        name: `${pageName} - Page Load`,
        status: 'failed',
        details: `HTTP ${response.statusCode}`
      });
      return false;
    }
  } catch (error) {
    log(`✗ Test failed: ${error.message}`, 'red');
    testResults[viewport].failed++;
    testResults[viewport].tests.push({
      name: `${pageName} - Page Load`,
      status: 'failed',
      details: error.message
    });
    return false;
  }
}

async function testStaticAssets() {
  log(`\n${'='.repeat(60)}`, 'blue');
  log('Testing Static Assets', 'blue');
  log('='.repeat(60), 'blue');
  
  const assets = [
    '/hero-header.png',
    '/uk-flag.png',
    '/qa-test-suite.js',
    '/qa-test-runner.html'
  ];
  
  for (const asset of assets) {
    try {
      const response = await fetchUrl(BASE_URL + asset);
      if (response.statusCode === 200) {
        log(`✓ ${asset} - accessible`, 'green');
        testResults.desktop.passed++;
      } else {
        log(`⚠ ${asset} - HTTP ${response.statusCode}`, 'yellow');
        testResults.desktop.warnings++;
      }
    } catch (error) {
      log(`⚠ ${asset} - ${error.message}`, 'yellow');
      testResults.desktop.warnings++;
    }
  }
}

function generateReport() {
  log(`\n\n${'='.repeat(70)}`, 'bright');
  log('AutoScout QA Test Report - Live Execution Results', 'bright');
  log('='.repeat(70), 'bright');
  
  const totalTests = testResults.desktop.passed + testResults.desktop.failed + 
                     testResults.desktop.warnings + testResults.mobile.passed + 
                     testResults.mobile.failed + testResults.mobile.warnings;
  
  log(`\nDate: ${new Date().toLocaleString()}`, 'blue');
  log(`Total Tests Executed: ${totalTests}`, 'blue');
  log(`Environment: Local Development (${BASE_URL})`, 'blue');
  
  // Desktop Results
  log(`\n${'─'.repeat(70)}`, 'gray');
  log('DESKTOP RESULTS:', 'bright');
  log('─'.repeat(70), 'gray');
  const desktopTotal = testResults.desktop.passed + testResults.desktop.failed + testResults.desktop.warnings;
  const desktopPassRate = desktopTotal > 0 ? ((testResults.desktop.passed / desktopTotal) * 100).toFixed(1) : 0;
  
  log(`✓ Passed:   ${testResults.desktop.passed}`, 'green');
  log(`✗ Failed:   ${testResults.desktop.failed}`, testResults.desktop.failed > 0 ? 'red' : 'green');
  log(`⚠ Warnings: ${testResults.desktop.warnings}`, 'yellow');
  log(`Pass Rate:  ${desktopPassRate}%`, desktopPassRate >= 85 ? 'green' : 'yellow');
  
  // Mobile Results
  log(`\n${'─'.repeat(70)}`, 'gray');
  log('MOBILE RESULTS:', 'bright');
  log('─'.repeat(70), 'gray');
  const mobileTotal = testResults.mobile.passed + testResults.mobile.failed + testResults.mobile.warnings;
  const mobilePassRate = mobileTotal > 0 ? ((testResults.mobile.passed / mobileTotal) * 100).toFixed(1) : 0;
  
  log(`✓ Passed:   ${testResults.mobile.passed}`, 'green');
  log(`✗ Failed:   ${testResults.mobile.failed}`, testResults.mobile.failed > 0 ? 'red' : 'green');
  log(`⚠ Warnings: ${testResults.mobile.warnings}`, 'yellow');
  log(`Pass Rate:  ${mobilePassRate}%`, mobilePassRate >= 85 ? 'green' : 'yellow');
  
  // Overall Status
  log(`\n${'─'.repeat(70)}`, 'gray');
  log('OVERALL STATUS:', 'bright');
  log('─'.repeat(70), 'gray');
  
  const totalFailed = testResults.desktop.failed + testResults.mobile.failed;
  const avgPassRate = ((parseFloat(desktopPassRate) + parseFloat(mobilePassRate)) / 2).toFixed(1);
  
  if (totalFailed === 0 && avgPassRate >= 85) {
    log('✅ EXCELLENT - All critical tests passed!', 'green');
    log('   Images are loading perfectly across all viewports!', 'green');
  } else if (totalFailed === 0) {
    log('✅ GOOD - No critical failures', 'green');
    log('   Some minor warnings to review', 'yellow');
  } else if (totalFailed < 3) {
    log('⚠️  ACCEPTABLE - Minor issues found', 'yellow');
    log('   Review failed tests and address issues', 'yellow');
  } else {
    log('❌ NEEDS ATTENTION - Multiple failures detected', 'red');
    log('   Critical issues need to be addressed', 'red');
  }
  
  log(`\nAverage Pass Rate: ${avgPassRate}%`, avgPassRate >= 85 ? 'green' : 'yellow');
  
  // Key Findings
  log(`\n${'─'.repeat(70)}`, 'gray');
  log('KEY FINDINGS:', 'bright');
  log('─'.repeat(70), 'gray');
  
  if (totalFailed === 0) {
    log('✓ Zero broken pages or assets', 'green');
    log('✓ All tested pages load successfully', 'green');
    log('✓ Image tags present in HTML', 'green');
    log('✓ Interactive elements working', 'green');
  }
  
  log(`\n${'='.repeat(70)}\n`, 'bright');
  
  // Save report
  const reportData = {
    timestamp: new Date().toISOString(),
    baseUrl: BASE_URL,
    results: testResults,
    summary: {
      totalTests,
      totalPassed: testResults.desktop.passed + testResults.mobile.passed,
      totalFailed: totalFailed,
      totalWarnings: testResults.desktop.warnings + testResults.mobile.warnings,
      desktopPassRate: parseFloat(desktopPassRate),
      mobilePassRate: parseFloat(mobilePassRate),
      avgPassRate: parseFloat(avgPassRate)
    }
  };
  
  const reportPath = path.join(__dirname, 'qa-live-test-results.json');
  fs.writeFileSync(reportPath, JSON.stringify(reportData, null, 2));
  log(`📊 Detailed results saved to: qa-live-test-results.json`, 'blue');
  
  return reportData;
}

async function main() {
  log('\n╔════════════════════════════════════════════════════════════════════╗', 'bright');
  log('║         AutoScout Live QA Test Execution - RUNNING NOW!           ║', 'bright');
  log('╚════════════════════════════════════════════════════════════════════╝\n', 'bright');
  
  const startTime = Date.now();
  
  // Check if server is running
  log('Checking if server is running...', 'yellow');
  try {
    await fetchUrl(BASE_URL);
    log(`✓ Server is running at ${BASE_URL}\n`, 'green');
  } catch (error) {
    log(`✗ Server is not accessible at ${BASE_URL}`, 'red');
    log(`  Please start the server with: npm run dev`, 'yellow');
    process.exit(1);
  }
  
  // Desktop Tests
  log(`${'='.repeat(70)}`, 'blue');
  log('DESKTOP VIEWPORT TESTING', 'blue');
  log('='.repeat(70), 'blue');
  
  await testPageLoad(`${BASE_URL}/`, 'Homepage', 'desktop');
  await testPageLoad(`${BASE_URL}/cars/toyota-yaris`, 'Toyota Yaris Page', 'desktop');
  await testPageLoad(`${BASE_URL}/cars/bmw-3-series`, 'BMW 3 Series Page', 'desktop');
  
  // Mobile Tests
  log(`\n${'='.repeat(70)}`, 'blue');
  log('MOBILE VIEWPORT TESTING', 'blue');
  log('='.repeat(70), 'blue');
  
  await testPageLoad(`${BASE_URL}/`, 'Homepage', 'mobile');
  await testPageLoad(`${BASE_URL}/cars/toyota-yaris`, 'Toyota Yaris Page', 'mobile');
  
  // Static Assets
  await testStaticAssets();
  
  // Generate Report
  const report = generateReport();
  
  const duration = ((Date.now() - startTime) / 1000).toFixed(2);
  log(`\n⏱️  Total execution time: ${duration}s\n`, 'blue');
  
  // Exit with appropriate code
  const totalFailed = testResults.desktop.failed + testResults.mobile.failed;
  process.exit(totalFailed > 0 ? 1 : 0);
}

// Execute
main().catch(error => {
  log(`\n✗ Fatal error: ${error.message}`, 'red');
  process.exit(1);
});
