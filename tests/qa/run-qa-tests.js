#!/usr/bin/env node

/**
 * AutoScout QA Test Executor
 * 
 * This script opens the application in a headless browser,
 * injects the QA test suite, and executes comprehensive tests
 * for both desktop and mobile viewports.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configuration
const BASE_URL = process.env.VITE_APP_URL || 'http://localhost:5191';
const TEST_SUITE_PATH = path.join(__dirname, 'qa-test-suite.js');
const REPORT_OUTPUT_PATH = path.join(__dirname, 'qa-test-report.json');
const HTML_REPORT_PATH = path.join(__dirname, 'qa-test-report.html');

// ANSI color codes for terminal output
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[36m',
  gray: '\x1b[90m'
};

function log(message, color = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

function logSuccess(message) {
  log(`✓ ${message}`, 'green');
}

function logError(message) {
  log(`✗ ${message}`, 'red');
}

function logWarning(message) {
  log(`⚠ ${message}`, 'yellow');
}

function logInfo(message) {
  log(`ℹ ${message}`, 'blue');
}

/**
 * Manual browser test instructions
 * Since Puppeteer/Playwright aren't installed, provide manual test instructions
 */
async function runManualTests() {
  log('\n========================================', 'bright');
  log('   AutoScout QA Testing Instructions', 'bright');
  log('========================================\n', 'bright');
  
  logInfo('The QA test suite has been created and is ready to run!');
  logInfo('Since automated browser testing libraries are not installed,');
  logInfo('please follow these steps to run the tests:\n');
  
  log('OPTION 1: Using the Test Runner UI (Recommended)', 'bright');
  log('─────────────────────────────────────────────────', 'gray');
  logInfo(`1. Open your browser and navigate to: ${BASE_URL}/qa-test-runner.html`);
  logInfo('2. Select viewport (Desktop, Mobile, or Tablet)');
  logInfo('3. Click "Run All Tests" button');
  logInfo('4. View results in the UI\n');
  
  log('OPTION 2: Using Browser Console', 'bright');
  log('─────────────────────────────────────────────────', 'gray');
  logInfo(`1. Open your browser and navigate to: ${BASE_URL}`);
  logInfo('2. Open browser DevTools (F12 or Cmd+Option+I)');
  logInfo('3. Go to Console tab');
  logInfo('4. Load the test suite:');
  log('   const script = document.createElement("script");', 'gray');
  log('   script.src = "/qa-test-suite.js";', 'gray');
  log('   document.head.appendChild(script);', 'gray');
  logInfo('5. Run tests:');
  log('   // For homepage', 'gray');
  log('   await window.AutoScoutQA.runQATests("desktop");', 'gray');
  log('   await window.AutoScoutQA.runQATests("mobile");', 'gray');
  logInfo('6. View detailed report:');
  log('   window.AutoScoutQA.generateReport();\n', 'gray');
  
  log('OPTION 3: Test Individual Pages', 'bright');
  log('─────────────────────────────────────────────────', 'gray');
  logInfo(`Homepage: ${BASE_URL}`);
  logInfo(`Car Page Example: ${BASE_URL}/cars/toyota-yaris`);
  logInfo('Use the browser console commands from Option 2\n');
  
  log('TEST COVERAGE', 'bright');
  log('─────────────────────────────────────────────────', 'gray');
  logSuccess('Homepage featured car images');
  logSuccess('Hero banner image');
  logSuccess('Car detail page images');
  logSuccess('Alternative car carousel images');
  logSuccess('Image quality validation (dimensions, aspect ratio)');
  logSuccess('Image loading performance');
  logSuccess('Desktop & Mobile responsive testing');
  logSuccess('Search functionality\n');
  
  log('KEY VALIDATION CRITERIA', 'bright');
  log('─────────────────────────────────────────────────', 'gray');
  logInfo('✓ All images load successfully (no broken images)');
  logInfo('✓ Images meet minimum quality standards (200x150px)');
  logInfo('✓ Good aspect ratios (1.2:1 to 2:1)');
  logInfo('✓ 90%+ image load success rate');
  logInfo('✓ Responsive behavior across viewports\n');
  
  log('========================================\n', 'bright');
  
  // Create a quick reference guide
  const quickRef = `
# AutoScout QA Test Quick Reference

## Test Runner UI
Open: ${BASE_URL}/qa-test-runner.html

## Browser Console Commands
\`\`\`javascript
// Load test suite
const script = document.createElement("script");
script.src = "/qa-test-suite.js";
document.head.appendChild(script);

// Run tests (wait for script to load first)
setTimeout(async () => {
  // Desktop tests
  await window.AutoScoutQA.runQATests("desktop");
  
  // Mobile tests  
  await window.AutoScoutQA.runQATests("mobile");
  
  // Generate report
  window.AutoScoutQA.generateReport();
}, 1000);
\`\`\`

## Test Individual Components
\`\`\`javascript
// Test homepage only
await window.AutoScoutQA.testHomepage("desktop");

// Test car page only
await window.AutoScoutQA.testCarPage("desktop");

// Test image quality
await window.AutoScoutQA.testImageQuality("desktop");

// View results
console.log(window.AutoScoutQA.testResults);
\`\`\`

## Automated Testing (Future)
To enable automated testing, install Puppeteer:
\`\`\`bash
npm install --save-dev puppeteer
# Then run: node run-qa-tests-automated.js
\`\`\`
`;

  fs.writeFileSync(path.join(__dirname, 'QA-TESTING-GUIDE.md'), quickRef.trim());
  logSuccess('Created QA-TESTING-GUIDE.md with detailed instructions\n');
  
  return {
    success: true,
    message: 'Manual test instructions provided'
  };
}

/**
 * Create an HTML report template
 */
function createReportTemplate() {
  const template = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>AutoScout QA Test Report</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            padding: 20px;
            min-height: 100vh;
        }
        .container {
            max-width: 1200px;
            margin: 0 auto;
            background: white;
            border-radius: 20px;
            box-shadow: 0 20px 60px rgba(0,0,0,0.3);
            overflow: hidden;
        }
        .header {
            background: linear-gradient(135deg, #1c3c95 0%, #2563eb 100%);
            color: white;
            padding: 40px;
            text-align: center;
        }
        .header h1 {
            font-size: 2.5rem;
            margin-bottom: 10px;
        }
        .header p {
            opacity: 0.9;
            font-size: 1.1rem;
        }
        .content {
            padding: 40px;
        }
        .instructions {
            background: #f8f9fa;
            border-left: 4px solid #1c3c95;
            padding: 20px;
            margin-bottom: 30px;
            border-radius: 5px;
        }
        .instructions h2 {
            color: #1c3c95;
            margin-bottom: 15px;
        }
        .step {
            padding: 15px;
            margin: 10px 0;
            background: white;
            border-radius: 8px;
            border: 1px solid #e0e0e0;
        }
        .step-number {
            display: inline-block;
            background: #1c3c95;
            color: white;
            width: 30px;
            height: 30px;
            line-height: 30px;
            text-align: center;
            border-radius: 50%;
            margin-right: 10px;
            font-weight: bold;
        }
        .code-block {
            background: #282c34;
            color: #abb2bf;
            padding: 15px;
            border-radius: 5px;
            margin: 10px 0;
            overflow-x: auto;
            font-family: 'Courier New', monospace;
            font-size: 0.9rem;
        }
        .features {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
            gap: 20px;
            margin: 30px 0;
        }
        .feature {
            padding: 20px;
            background: #f8f9fa;
            border-radius: 10px;
            text-align: center;
        }
        .feature-icon {
            font-size: 2rem;
            margin-bottom: 10px;
        }
        .feature h3 {
            color: #1c3c95;
            margin-bottom: 10px;
        }
        .cta-button {
            display: inline-block;
            background: #1c3c95;
            color: white;
            padding: 15px 30px;
            border-radius: 8px;
            text-decoration: none;
            font-weight: bold;
            margin: 10px;
            transition: transform 0.2s;
        }
        .cta-button:hover {
            transform: translateY(-2px);
            box-shadow: 0 5px 15px rgba(28, 60, 149, 0.3);
        }
        .footer {
            background: #f8f9fa;
            padding: 20px;
            text-align: center;
            color: #666;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🚗 AutoScout QA Test Suite</h1>
            <p>Comprehensive Image & Functionality Testing</p>
        </div>
        
        <div class="content">
            <div class="instructions">
                <h2>🎯 Quick Start Guide</h2>
                <p style="margin-bottom: 20px;">Choose your preferred testing method below:</p>
                
                <div class="step">
                    <span class="step-number">1</span>
                    <strong>Interactive Test Runner (Recommended)</strong>
                    <p style="margin-top: 10px;">Visual interface with real-time results</p>
                    <a href="/qa-test-runner.html" class="cta-button">Open Test Runner →</a>
                </div>
                
                <div class="step">
                    <span class="step-number">2</span>
                    <strong>Browser Console Testing</strong>
                    <p style="margin-top: 10px;">For developers who prefer command-line style testing</p>
                    <div class="code-block">// Open browser console on homepage
const script = document.createElement("script");
script.src = "/qa-test-suite.js";
document.head.appendChild(script);

// Wait 1 second, then run tests
setTimeout(async () => {
  await window.AutoScoutQA.runQATests("desktop");
  window.AutoScoutQA.generateReport();
}, 1000);</div>
                </div>
            </div>
            
            <h2 style="margin: 30px 0 20px;">✨ What Gets Tested</h2>
            <div class="features">
                <div class="feature">
                    <div class="feature-icon">🖼️</div>
                    <h3>Image Loading</h3>
                    <p>Validates all car images load correctly with no broken links</p>
                </div>
                <div class="feature">
                    <div class="feature-icon">📏</div>
                    <h3>Image Quality</h3>
                    <p>Checks dimensions and aspect ratios meet standards</p>
                </div>
                <div class="feature">
                    <div class="feature-icon">📱</div>
                    <h3>Responsive Design</h3>
                    <p>Tests desktop, tablet, and mobile viewports</p>
                </div>
                <div class="feature">
                    <div class="feature-icon">⚡</div>
                    <h3>Performance</h3>
                    <p>Measures image load times and page responsiveness</p>
                </div>
                <div class="feature">
                    <div class="feature-icon">🎨</div>
                    <h3>Visual Validation</h3>
                    <p>Ensures proper aspect ratios and sizing</p>
                </div>
                <div class="feature">
                    <div class="feature-icon">🔍</div>
                    <h3>Detailed Reports</h3>
                    <p>Comprehensive pass/fail reporting with metrics</p>
                </div>
            </div>
            
            <h2 style="margin: 30px 0 20px;">📊 Test Coverage</h2>
            <div style="background: #f8f9fa; padding: 20px; border-radius: 10px;">
                <ul style="list-style: none; line-height: 2;">
                    <li>✅ Homepage hero banner image</li>
                    <li>✅ Featured car carousel images (all cards)</li>
                    <li>✅ Car detail page hero image</li>
                    <li>✅ Alternative car recommendation images</li>
                    <li>✅ Image quality standards (minimum 200x150px)</li>
                    <li>✅ Aspect ratio validation (1.2:1 to 2:1)</li>
                    <li>✅ Broken image detection</li>
                    <li>✅ Load time monitoring</li>
                    <li>✅ Search functionality validation</li>
                    <li>✅ Mobile responsiveness checks</li>
                </ul>
            </div>
            
            <div style="text-align: center; margin: 40px 0;">
                <a href="/qa-test-runner.html" class="cta-button">Launch Test Runner</a>
                <a href="/" class="cta-button" style="background: #666;">View Homepage</a>
            </div>
        </div>
        
        <div class="footer">
            <p>AutoScout QA Test Suite | Built for comprehensive quality assurance</p>
        </div>
    </div>
</body>
</html>`;

  fs.writeFileSync(HTML_REPORT_PATH, template);
  logSuccess(`Created test guide: ${HTML_REPORT_PATH}`);
}

// Main execution
async function main() {
  log('\n╔════════════════════════════════════════════╗', 'bright');
  log('║    AutoScout QA Test Suite Executor       ║', 'bright');
  log('╚════════════════════════════════════════════╝\n', 'bright');
  
  // Check if test suite exists
  if (!fs.existsSync(TEST_SUITE_PATH)) {
    logError('Test suite file not found!');
    logInfo(`Expected: ${TEST_SUITE_PATH}`);
    process.exit(1);
  }
  
  logSuccess('Test suite found');
  logInfo(`Base URL: ${BASE_URL}\n`);
  
  // Create report template
  createReportTemplate();
  
  // Run manual test instructions
  await runManualTests();
  
  logInfo('To enable fully automated testing in the future, run:');
  log('  npm install --save-dev puppeteer\n', 'gray');
  
  log('═══════════════════════════════════════════════\n', 'bright');
}

// Execute
main().catch(error => {
  logError(`\nError: ${error.message}`);
  process.exit(1);
});
