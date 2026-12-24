import { test, expect } from '@playwright/test';

const BACKEND_URL = process.env.VITE_BACKEND_URL || 'http://localhost:3001/api';
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || '';
const API_HEADERS = { Authorization: `Bearer ${SUPABASE_ANON_KEY}`, apikey: SUPABASE_ANON_KEY };

async function openMobileSearchPanel(page: any) {
  const btn = page.locator('button:has-text("Search Cars")');
  if (await btn.isVisible()) {
    await btn.click();
    await page.waitForTimeout(300);
  }
}

test.describe('Budget Filtering - Debug Tests', () => {

  test.beforeEach(async ({ page }) => {
    // Enable console logging
    page.on('console', msg => {
      console.log(`[BROWSER ${msg.type()}]:`, msg.text());
    });

    // Log network errors
    page.on('pageerror', error => {
      console.error('[PAGE ERROR]:', error.message);
    });

    // Log failed requests
    page.on('requestfailed', request => {
      console.error('[REQUEST FAILED]:', request.url(), request.failure()?.errorText);
    });
  });

  test('1. Backend Health Check - Verify API is running', async ({ request }) => {
    console.log('\n=== BACKEND HEALTH CHECK ===');

    try {
      const response = await request.get(`${BACKEND_URL}/top-cars`, { headers: API_HEADERS });
      console.log('Backend status:', response.status());
      console.log('Backend OK:', response.ok());

      if (response.ok()) {
        const data = await response.json();
        console.log('Top cars count:', data.cars?.length);
        console.log('Sample car:', data.cars?.[0]?.name);
      }

      expect(response.ok()).toBeTruthy();
    } catch (error) {
      console.error('Backend connection failed:', error);
      throw error;
    }
  });

  test('2. API Endpoint Test - Direct budget filtering test', async ({ request }) => {
    console.log('\n=== API ENDPOINT TEST ===');

    const budgetRanges = [
      { slug: '10000-12500', label: '£10,000 - £12,500' },
      { slug: '15000-20000', label: '£15,000 - £20,000' },
      { slug: 'under-2500', label: 'Under £2,500' },
      { slug: 'any', label: 'Any' },
    ];

    for (const budget of budgetRanges) {
      console.log(`\n--- Testing budget: ${budget.label} (${budget.slug}) ---`);

      const response = await request.get(`${BACKEND_URL}/cars-by-budget?budget=${budget.slug}`, { headers: API_HEADERS });
      console.log('Response status:', response.status());

      if (!response.ok()) {
        const errorData = await response.json();
        console.error('Error response:', errorData);
        expect(response.ok()).toBeTruthy();
        continue;
      }

      const data = await response.json();
      console.log('Cars found:', data.count);
      console.log('Budget range:', data.budgetRange);

      if (data.cars && data.cars.length > 0) {
        console.log('\nSample cars:');
        data.cars.slice(0, 3).forEach((car: any, idx: number) => {
          console.log(`  ${idx + 1}. ${car.name}`);
          console.log(`     Price range: ${car.priceRange}`);
          console.log(`     Current price: ${car.financialBreakdown?.currentPrice || 'N/A'}`);
          console.log(`     VSS Score: ${car.score}`);
        });
      } else {
        console.warn('⚠️ NO CARS RETURNED for budget:', budget.label);
      }

      expect(response.ok()).toBeTruthy();
    }
  });

  test('3. Frontend Home Page - Check budget selector', async ({ page }) => {
    console.log('\n=== FRONTEND HOME PAGE TEST ===');

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // Take screenshot
    await page.screenshot({ path: 'test-results/homepage.png', fullPage: true });
    console.log('Screenshot saved: homepage.png');

    // Open mobile search panel if on mobile viewport
    await openMobileSearchPanel(page);

    // Check if budget selector exists (use :visible to target only the active form)
    const budgetSelect = page.locator('select:has-text("Budget"):visible');
    const budgetSelectCount = await budgetSelect.count();
    console.log('Budget selector (visible) exists:', budgetSelectCount > 0);

    if (budgetSelectCount === 0) {
      // Try to find any interactive element with budget-related text
      const budgetElements = await page.locator('*:has-text("budget"), *:has-text("price"), *:has-text("£")').all();
      console.log('Budget-related elements found:', budgetElements.length);

      // Log page content for debugging
      const bodyText = await page.locator('body').textContent();
      console.log('Page contains "budget":', bodyText?.toLowerCase().includes('budget'));
    }
  });

  test('4. Frontend Budget Selection Flow - Complete user journey', async ({ page }) => {
    test.setTimeout(60000); // Increase timeout to 60 seconds
    console.log('\n=== BUDGET SELECTION FLOW TEST ===');

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    // Open mobile search panel if on mobile viewport
    await openMobileSearchPanel(page);

    // Find the visible budget select (works on both desktop and mobile)
    const budgetSelector = page.locator('select:has-text("Budget"):visible');
    const selectorCount = await budgetSelector.count();

    if (selectorCount === 0) {
      console.error('❌ Budget selector not found on page');
      await page.screenshot({ path: 'test-results/no-budget-selector.png', fullPage: true });

      // Log all select elements for debugging
      const allSelects = await page.locator('select').all();
      console.log('Total select elements found:', allSelects.length);

      throw new Error('Budget selector not found');
    }

    console.log('Found budget selector');

    // Select a budget range
    console.log('Selecting budget: £10,000 - £12,500');
    await budgetSelector.selectOption('£10,000 - £12,500');

    // Wait for navigation or results
    await page.waitForTimeout(1000);

    // Click Analyze button (visible one works for both mobile and desktop)
    const analyzeBtn = page.locator('button:has-text("Get the verdict"):visible');
    if (await analyzeBtn.count() > 0) {
      await analyzeBtn.click();
    }

    // Wait for navigation
    await page.waitForTimeout(1000);

    // Check current URL
    const currentUrl = page.url();
    console.log('Current URL:', currentUrl);

    // Take screenshot after selection
    await page.screenshot({ path: 'test-results/after-budget-selection.png', fullPage: true });

    // Look for results
    const resultElements = await page.locator('[class*="car"], [class*="Card"]').all();
    console.log('Result elements found:', resultElements.length);

    if (resultElements.length === 0) {
      console.warn('⚠️ No car results displayed');

      // Check for error messages (defensive - catch any errors)
      try {
        const errorText = await page.locator('[class*="error"], [class*="Error"]').textContent().catch(() => null);
        if (errorText) {
          console.error('Error message found:', errorText);
        }
      } catch (e) {
        console.log('Could not check for error messages (page may be closed)');
      }

      // Check for loading indicators (defensive - catch any errors)
      try {
        const loadingIndicator = await page.locator('[class*="loading"], [class*="Loading"], [class*="spin"]').count();
        console.log('Loading indicators:', loadingIndicator);
      } catch (e) {
        console.log('Could not check for loading indicators (page may be closed)');
      }
    }

    // Test passes if we got this far without throwing
    console.log('✓ Budget selection flow test completed');
  });

  test('5. Direct Budget Page Navigation - Test /budget route', async ({ page }) => {
    console.log('\n=== DIRECT BUDGET PAGE NAVIGATION ===');

    const budgetUrls = [
      '/budget/10000-12500',
      '/budget/15000-20000',
      '/budget/under-2500',
    ];

    for (const url of budgetUrls) {
      console.log(`\n--- Testing URL: ${url} ---`);

      const response = await page.goto(url);
      console.log('Navigation status:', response?.status());

      await page.waitForLoadState('networkidle');

      // Take screenshot
      const filename = url.replace(/\//g, '-').substring(1) + '.png';
      await page.screenshot({ path: `test-results/${filename}`, fullPage: true });
      console.log(`Screenshot saved: ${filename}`);

      // Check page title
      const title = await page.title();
      console.log('Page title:', title);

      // Check for car cards
      const carCards = await page.locator('[class*="car"], [class*="Card"], article').count();
      console.log('Car cards found:', carCards);

      // Check for "no results" message
      const noResultsText = await page.locator('text=/no cars|not found/i').count();
      console.log('No results message:', noResultsText > 0);

      // Check for error message
      const errorMessage = await page.locator('[class*="error"], [class*="Error"]').count();
      const errorText = await page.getByText(/error|failed/i).count();
      console.log('Error messages:', errorMessage + errorText);

      // Log visible text content
      const mainContent = await page.locator('main, [role="main"], body').first().textContent();
      console.log('Page contains data:', mainContent && mainContent.length > 100);

      if (carCards === 0 && noResultsText === 0 && errorMessage === 0) {
        console.warn('⚠️ Page loaded but no content detected - possible loading issue');
      }
    }
  });

  test('6. Network Request Analysis - Monitor API calls', async ({ page }) => {
    console.log('\n=== NETWORK REQUEST ANALYSIS ===');

    const apiCalls: any[] = [];

    page.on('request', request => {
      if (request.url().includes('/api/')) {
        console.log('→ API Request:', request.method(), request.url());
        apiCalls.push({ type: 'request', url: request.url(), method: request.method() });
      }
    });

    page.on('response', async response => {
      if (response.url().includes('/api/')) {
        console.log('← API Response:', response.status(), response.url());
        apiCalls.push({
          type: 'response',
          url: response.url(),
          status: response.status(),
          ok: response.ok()
        });

        if (!response.ok()) {
          const text = await response.text().catch(() => 'Could not read response');
          console.error('API Error Response:', text);
        }
      }
    });

    // Navigate to budget page
    await page.goto('/budget/10000-12500');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(2000);

    console.log('\n--- API Calls Summary ---');
    console.log('Total API interactions:', apiCalls.length);

    const requests = apiCalls.filter(c => c.type === 'request');
    const responses = apiCalls.filter(c => c.type === 'response');
    const failedResponses = responses.filter(r => !r.ok);

    console.log('Requests made:', requests.length);
    console.log('Responses received:', responses.length);
    console.log('Failed responses:', failedResponses.length);

    if (failedResponses.length > 0) {
      console.error('Failed API calls:');
      failedResponses.forEach(r => {
        console.error(`  - ${r.status} ${r.url}`);
      });
    }

    // Allow 429 (rate limiting), health endpoint 404s, and car-image 404s (image not found is expected).
    const realFailures = failedResponses.filter((r: any) =>
      r.status !== 429 && !r.url.includes('/health') && !(r.status === 404 && r.url.includes('/car-image/'))
    );
    expect(realFailures.length).toBe(0);
  });

  test('7. Data Integrity Check - Verify precomputed data exists', async ({ request }) => {
    console.log('\n=== DATA INTEGRITY CHECK ===');

    // Check top cars endpoint
    const topCarsResponse = await request.get(`${BACKEND_URL}/top-cars`, { headers: API_HEADERS });
    expect(topCarsResponse.ok()).toBeTruthy();

    const topCarsData = await topCarsResponse.json();
    console.log('Top cars available:', topCarsData.cars?.length || 0);
    console.log('Last updated:', topCarsData.lastUpdated);
    console.log('Precomputed:', topCarsData.precomputed);

    if (topCarsData.cars && topCarsData.cars.length > 0) {
      const sampleCar = topCarsData.cars[0];
      console.log('\nSample car data structure:');
      console.log('  Name:', sampleCar.name);
      console.log('  Price Range:', sampleCar.priceRange);
      console.log('  Financial Breakdown:', sampleCar.financialBreakdown ? 'Present' : 'Missing');
      console.log('  Current Price:', sampleCar.financialBreakdown?.currentPrice);
      console.log('  Score:', sampleCar.score);

      // Check if ALL cars have price data
      const carsWithoutPrice = topCarsData.cars.filter((car: any) => {
        const hasCurrentPrice = car.financialBreakdown?.currentPrice > 0;
        const hasPriceRange = car.priceRange && car.priceRange.length > 0;
        return !hasCurrentPrice && !hasPriceRange;
      });

      console.log('\nCars without ANY price data:', carsWithoutPrice.length);
      if (carsWithoutPrice.length > 0) {
        console.warn('⚠️ Some cars are missing price data:');
        carsWithoutPrice.slice(0, 3).forEach((car: any) => {
          console.warn(`  - ${car.name}`);
        });
      }
    } else {
      console.error('❌ No cars data available from API');
      throw new Error('No cars data available');
    }
  });
});
