import { test, expect } from '@playwright/test';

// Opens the mobile bottom sheet on small viewports
async function openMobileSheet(page: any) {
  const btn = page.locator('button:has-text("Search Cars")');
  if (await btn.isVisible()) {
    await btn.click();
    await page.waitForTimeout(300);
  }
}

test.describe('Reg Plate Search', () => {
  test.use({ viewport: { width: 390, height: 844 } }); // iPhone 14 Pro

  test('bottom sheet shows two tabs', async ({ page }) => {
    await page.goto('/');
    await openMobileSheet(page);
    await expect(page.locator('button:has-text("Model"):visible').first()).toBeVisible();
    await expect(page.locator('button:has-text("Reg Plate"):visible').first()).toBeVisible();
  });

  test('switching to Reg Plate tab shows reg input and lookup button', async ({ page }) => {
    await page.goto('/');
    await openMobileSheet(page);
    await page.locator('button:has-text("Reg Plate"):visible').click();
    await expect(page.locator('input[placeholder*="AB12"]').first()).toBeVisible();
    await expect(page.locator('button:has-text("Look up reg plate"):visible').first()).toBeVisible();
  });

  test('switching back to Search by model shows Make dropdown', async ({ page }) => {
    await page.goto('/');
    await openMobileSheet(page);
    await page.locator('button:has-text("Reg Plate"):visible').click();
    await page.locator('button:has-text("Model"):visible').first().click();
    await expect(page.locator('select:visible').first()).toBeVisible();
  });

  test('lookup button is disabled when input is empty', async ({ page }) => {
    await page.goto('/');
    await openMobileSheet(page);
    await page.locator('button:has-text("Reg Plate"):visible').click();
    const btn = page.locator('button:has-text("Look up reg plate"):visible').first();
    await expect(btn).toBeDisabled();
  });

  test('typing in reg input enables the lookup button', async ({ page }) => {
    await page.goto('/');
    await openMobileSheet(page);
    await page.locator('button:has-text("Reg Plate"):visible').click();
    await page.locator('input[placeholder*="AB12"]:visible').fill('AB12CDE');
    const btn = page.locator('button:has-text("Look up reg plate"):visible').first();
    await expect(btn).toBeEnabled();
  });

  test('CarPage shows MOT tab when ?reg param is present', async ({ page }) => {
    await page.route('**/mot-history/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          registration: 'AB12CDE',
          make: 'VOLKSWAGEN',
          model: 'GOLF',
          firstUsedDate: '2016-03-31',
          fuelType: 'Petrol',
          colour: 'BLUE',
          taxStatus: 'Taxed',
          motStatus: 'Valid',
          distinctMotCentres: 1,
          passRate: 100,
          firstTimePassRate: 100,
          totalTests: 1,
          failureTypes: { structural: 0, engine: 0, electronics: 0, consumables: 0 },
          commonIssues: [],
          mileageHistory: [{ date: '2026-02-14', mileage: 60000, result: 'PASSED', failureReasons: [], advisories: [], retestPassedAfterDays: null }],
          vesDetails: null,
          carSlug: 'volkswagen-golf',
        }),
      })
    );
    await page.route('**/openrouter.ai/api/v1/chat/completions', async (route) => {
      const carReport = {
        makeModel: 'Volkswagen Golf',
        year: 2016,
        keyStats: { mpg: '45', horsepower: '120 hp', safetyRating: '5/5', reliabilityScore: 'Good', fuelType: 'Petrol' },
        trims: [{ name: 'Exact vehicle', priceNew: 22000, priceUsed: 9000, features: ['MOT checked'] }],
        depreciationAnalysis: {
          curve: [{ year: '2026', value: 9000, percentage: 45 }, { year: '2027', value: 8200, percentage: 41 }],
          totalValueLostPercent: 55,
          annualProjectedLoss: 800,
          sweetSpotReasoning: 'Mocked curve.',
        },
        recommendation: {
          bestValueYear: '2016',
          idealTrim: 'Exact vehicle',
          idealMileage: '60,000 miles',
          maxOwners: 3,
          targetPrice: 9000,
          priceComparison: { askingPrice: null, fairPrice: 9000, fairLow: 8300, fairHigh: 9700, verdict: 'Fair', confidence: 'Medium', source: 'Grok exact-reg valuation' },
          modelReasoning: 'Mocked exact-reg report.',
          trimReasoning: 'Condition matters most.',
          commonIssues: [],
          runningCosts: 'Typical petrol running costs.',
          alternatives: ['Ford Focus', 'Kia Ceed', 'Toyota Corolla'],
        },
      };
      const content = JSON.stringify(carReport);
      const body = route.request().postDataJSON() as { stream?: boolean };
      if (body?.stream) {
        const sse = `data: ${JSON.stringify({ choices: [{ delta: { role: 'assistant', content } }] })}\n\ndata: [DONE]\n\n`;
        await route.fulfill({ status: 200, contentType: 'text/event-stream', body: sse });
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }] }),
        });
      }
    });
    await page.goto('/cars/volkswagen-golf?reg=AB12CDE');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('button:has-text("MOT")').first()).toBeVisible({ timeout: 15000 });
  });

  test('CarPage does not show MOT tab without ?reg param', async ({ page }) => {
    await page.goto('/cars/volkswagen-golf');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);
    const motTab = page.locator('button:has-text("MOT")');
    await expect(motTab).toHaveCount(0);
  });

  test('successful lookup navigates to car page and MOT tab renders data (not "not available")', async ({ page }) => {
    // Covers regression: CarPage's [carSlug] useEffect used to wipe motHistory on first mount,
    // then the refetch useEffect skipped because prefetchedMot was still truthy in scope —
    // leaving the MOT tab stuck on the empty state despite valid nav-state data.
    await page.route('**/mot-history/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          registration: 'QQ22QQF',
          make: 'VAUXHALL',
          model: 'GRANDLAND',
          firstUsedDate: '2022-06-28',
          fuelType: 'Petrol',
          colour: 'WHITE',
          taxStatus: 'Taxed',
          motStatus: 'Valid',
          distinctMotCentres: 0,
          passRate: 100,
          firstTimePassRate: 100,
          totalTests: 1,
          failureTypes: { structural: 0, engine: 0, electronics: 0, consumables: 0 },
          commonIssues: [],
          mileageHistory: [{
            date: '2025-06-05T09:43:46.000Z',
            mileage: 14867,
            result: 'PASSED',
            failureReasons: [],
            advisories: ['Nearside Front Tyre worn close to legal limit'],
            retestPassedAfterDays: null,
          }],
          vesDetails: null,
          carSlug: 'vauxhall-grandland',
        }),
      })
    );

    // Mock the OpenRouter call so this test exercises the MOT-tab rendering
    // flow without depending on real LLM latency or test-env flakiness.
    // Returns SSE (stream=true path) or non-streaming based on request body.
    await page.route('**/openrouter.ai/api/v1/chat/completions', async (route) => {
      const carReport = {
        makeModel: 'Vauxhall Grandland',
        year: 2022,
        keyStats: { mpg: '45', horsepower: '130 hp', safetyRating: '4/5', reliabilityScore: 'Good', fuelType: 'Petrol' },
        trims: [
          { name: 'Design', priceNew: 24000, priceUsed: 15500, features: ['17-inch alloys', 'Parking sensors', 'Apple CarPlay'] },
          { name: 'GS Line', priceNew: 27000, priceUsed: 17000, features: ['Tinted windows', 'Heated seats', 'Sat-nav'] },
          { name: 'Ultimate', priceNew: 32000, priceUsed: 20500, features: ['Panoramic roof', 'Leather', 'Adaptive cruise'] },
        ],
        depreciationAnalysis: {
          curve: [
            { year: '2026', value: 15500, percentage: 65 },
            { year: '2027', value: 13500, percentage: 56 },
            { year: '2028', value: 12000, percentage: 50 },
            { year: '2029', value: 10500, percentage: 44 },
            { year: '2030', value: 9000, percentage: 38 },
          ],
          totalValueLostPercent: 62,
          annualProjectedLoss: 1500,
          sweetSpotReasoning: 'After the first 3 years the drop slows.',
        },
        recommendation: {
          bestValueYear: '2022',
          idealTrim: 'GS Line',
          idealMileage: '20,000–35,000 miles',
          maxOwners: 2,
          targetPrice: 17000,
          modelReasoning: 'Practical family SUV with solid running costs.',
          trimReasoning: 'GS Line hits the sweet spot on features vs price.',
          commonIssues: ['Timing chain wear on 1.2 turbo', 'Infotainment glitches'],
          runningCosts: 'Expect ~45 mpg combined. Insurance group 17. £190/yr road tax.',
          alternatives: ['Nissan Qashqai', 'Peugeot 3008', 'Kia Sportage'],
        },
      };
      const content = JSON.stringify(carReport);
      const body = route.request().postDataJSON() as { stream?: boolean };
      if (body?.stream) {
        // SSE: one content-bearing delta frame plus [DONE]. Adapter accumulates
        // fullText and exits when the stream closes.
        const sse = `data: ${JSON.stringify({
          model: 'x-ai/grok-4-fast',
          choices: [{ delta: { role: 'assistant', content } }],
        })}\n\ndata: [DONE]\n\n`;
        await route.fulfill({ status: 200, contentType: 'text/event-stream', body: sse });
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            model: 'x-ai/grok-4-fast',
            choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 500, completion_tokens: 800 },
          }),
        });
      }
    });

    await page.goto('/');
    await openMobileSheet(page);
    await page.locator('button:has-text("Reg Plate"):visible').click();
    await page.locator('input[placeholder*="AB12"]:visible').fill('QQ22QQF');
    await page.locator('button:has-text("Look up reg plate"):visible').click();

    await page.waitForURL(/\/cars\/vauxhall-grandland\?reg=QQ22QQF/, { timeout: 10000 });

    // MOT tab must show the data, not the empty state. Wait long enough for
    // the LLM stream to reach the threshold where verdictData is set —
    // tabs (including MOT) are gated on that. Typical stream first-render is
    // 6-7s; 20s gives headroom for slower test-env networks.
    await expect(page.locator('text="MOT history not available"')).toHaveCount(0);
    await expect(page.locator('text=/14,?867/').first()).toBeVisible({ timeout: 20000 });
  });

  test('QQ67 QQG falls back to cached Ford Fiesta report without live analysis', async ({ page }) => {
    let openRouterCalls = 0;

    await page.route('**/mot-history/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          registration: 'QQ67QQG',
          make: 'FORD',
          model: 'FIESTA',
          firstUsedDate: '2017-09-15',
          fuelType: 'Petrol',
          colour: 'RED',
          taxStatus: 'Taxed',
          motStatus: 'Valid',
          distinctMotCentres: 1,
          passRate: 86,
          firstTimePassRate: 80,
          totalTests: 6,
          failureTypes: { structural: 0, engine: 0, electronics: 0, consumables: 2 },
          commonIssues: [{ issue: 'Tyre worn close to legal limit', count: 1, pct: 17 }],
          mileageHistory: [{
            date: '2026-03-11T10:30:00.000Z',
            mileage: 60000,
            result: 'PASSED',
            failureReasons: [],
            advisories: ['Tyre worn close to legal limit'],
            retestPassedAfterDays: null,
          }],
          vesDetails: null,
          carSlug: 'ford-fiesta',
        }),
      })
    );

    await page.route('**/cache/reports/ford-fiesta.json', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          carName: 'Ford Fiesta',
          slug: 'ford-fiesta',
          expiresAt: '2026-08-31T00:00:00.000Z',
          data: {
            verdict: {
              makeModel: 'Ford Fiesta',
              year: 2021,
              keyStats: {
                fuelType: 'Petrol',
                horsepower: '99-123 bhp',
                mpg: '37-42 mpg',
                reliabilityScore: 'Good',
                safetyRating: '5 stars',
              },
              recommendation: {
                bestValueYear: '2021',
                idealTrim: 'Titanium',
                idealMileage: '30,000-50,000 miles',
                maxOwners: 2,
                targetPrice: 10625,
                modelReasoning: 'A cached Fiesta report.',
                trimReasoning: 'Titanium is the value trim.',
                commonIssues: ['Wet belt service history'],
                runningCosts: 'Cheap petrol supermini running costs.',
                alternatives: ['Volkswagen Polo', 'Vauxhall Corsa', 'Renault Clio'],
              },
            },
            details: {
              trims: [
                { name: 'Zetec', priceNew: 17000, priceUsed: 9000, features: ['Air conditioning'] },
                { name: 'Titanium', priceNew: 19000, priceUsed: 10625, features: ['Cruise control'] },
                { name: 'ST-Line', priceNew: 20000, priceUsed: 11250, features: ['Sport styling'] },
              ],
              depreciationAnalysis: {
                curve: [
                  { year: '2026', value: 10625, percentage: 56 },
                  { year: '2027', value: 9600, percentage: 51 },
                  { year: '2028', value: 8800, percentage: 46 },
                  { year: '2029', value: 8100, percentage: 43 },
                  { year: '2030', value: 7500, percentage: 39 },
                ],
                totalValueLostPercent: 44,
                annualProjectedLoss: 780,
                sweetSpotReasoning: 'Cached generic Fiesta depreciation.',
              },
            },
          },
        }),
      })
    );

    await page.route('**/openrouter.ai/api/v1/chat/completions', (route) => {
      openRouterCalls++;
      route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'OpenRouter should not be called' }) });
    });

    await page.goto('/');
    await openMobileSheet(page);
    await page.locator('button:has-text("Reg Plate"):visible').click();
    await page.locator('input[placeholder*="AB12"]:visible').fill('QQ67QQG');
    await page.locator('button:has-text("Look up reg plate"):visible').click();

    await page.waitForURL(/\/cars\/ford-fiesta\?reg=QQ67QQG/, { timeout: 10000 });
    await expect(page.locator('text="Could not load this car"')).toHaveCount(0);
    await expect(page.locator('text="Fair value for this car"')).toBeVisible({ timeout: 20000 });
    await expect(page.locator('[data-testid="fair-value-price"]').first()).toContainText(/£8,/);
    await expect(page.locator('text=/60,?000 miles/').first()).toBeVisible();

    await page.getByRole('button', { name: 'MOT' }).click();
    await expect(page.locator('text=/QQ67 QQG/').first()).toBeVisible({ timeout: 5000 });
    await expect(page.locator('text=/Tyre worn close to legal limit/').first()).toBeVisible();
    expect(openRouterCalls).toBe(0);
  });

  test('VRM with trim-laden DVSA model resolves to series cached report (QQ69 QQH bug)', async ({ page }) => {
    // Regression: backend used to build carSlug directly from DVSA make+model,
    // so "BMW 330E SPORT PRO AUTO" produced bmw-330e-sport-pro-auto — which
    // matched no static cache, was skipped by the backend cache for reg-plate
    // flow, and threw "No cached report found" because live LLM was off.
    //
    // Fix has two layers: backend normalizes to series-level "bmw-3-series"
    // for an immediate page load, and the frontend can now adjust an existing
    // model-level cached report for the exact registration without needing a
    // live LLM call.
    await page.route('**/mot-history/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          registration: 'QQ69QQH',
          make: 'BMW',
          model: '330E SPORT PRO AUTO',
          firstUsedDate: '2020-01-13',
          fuelType: 'Hybrid Electric (Clean)',
          colour: null,
          taxStatus: null,
          motStatus: null,
          distinctMotCentres: 0,
          passRate: 80,
          totalTests: 5,
          failureTypes: { structural: 0, engine: 0, electronics: 0, consumables: 0 },
          commonIssues: [],
          mileageHistory: [{ date: '2025-07-31T11:07:39.000Z', mileage: 60155, result: 'PASSED' }],
          vesDetails: null,
          carSlug: 'bmw-3-series',
          variantName: 'BMW 330e',
        }),
      })
    );

    await page.route('**/cache/reports/bmw-3-series.json', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          carName: 'BMW 3 Series',
          slug: 'bmw-3-series',
          expiresAt: '2026-08-31T00:00:00.000Z',
          data: {
            verdict: {
              makeModel: 'BMW 3 Series',
              year: 2020,
              keyStats: { mpg: '40', horsepower: '180 hp', safetyRating: '5/5', reliabilityScore: 'Good', fuelType: 'Petrol' },
              recommendation: {
                bestValueYear: '2020',
                idealTrim: 'M Sport',
                idealMileage: '40,000-50,000 miles',
                maxOwners: 2,
                targetPrice: 22000,
                modelReasoning: 'A cached executive saloon report.',
                trimReasoning: 'M Sport adds value.',
                commonIssues: ['EGR issues on diesels'],
                runningCosts: '~40 mpg, group 30, £180 tax.',
                alternatives: ['Audi A4', 'Mercedes C-Class', 'Lexus IS'],
              },
            },
            details: {
              trims: [{ name: 'M Sport', priceNew: 38000, priceUsed: 22000, features: ['Cruise', 'Auto'] }],
              depreciationAnalysis: {
                curve: [
                  { year: '2026', value: 22000, percentage: 58 },
                  { year: '2027', value: 20500, percentage: 54 },
                ],
                totalValueLostPercent: 42,
                annualProjectedLoss: 1500,
                sweetSpotReasoning: 'Cached premium saloon curve.',
              },
            },
          },
        }),
      })
    );

    let openRouterCalls = 0;
    await page.route('**/openrouter.ai/api/v1/chat/completions', (route) => {
      openRouterCalls++;
      route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'OpenRouter should not be called' }) });
    });

    await page.goto('/');
    await openMobileSheet(page);
    await page.locator('button:has-text("Reg Plate"):visible').click();
    await page.locator('input[placeholder*="AB12"]:visible').fill('QQ69QQH');
    await page.locator('button:has-text("Look up reg plate"):visible').click();

    // Must navigate to the series-level URL, not the trim slug
    await page.waitForURL(/\/cars\/bmw-3-series\?reg=QQ69QQH/, { timeout: 10000 });

    // Page must load without the "Could not load this car" error
    await expect(page.locator('text="Could not load this car"')).toHaveCount(0);

    // Banner appears with the more-specific identity
    await expect(page.locator('text=/Your specific vehicle is a/').first()).toBeVisible({ timeout: 30000 });

    await expect(page.locator('text="Fair value for this car"')).toBeVisible({ timeout: 20000 });
    await expect(
      page.locator('text=/Running costs, faults, and target price for this exact variant may differ|Showing BMW 3 Series analysis/').first(),
    ).toBeVisible({ timeout: 5000 });
    expect(openRouterCalls).toBe(0);
  });

  test('failed lookup shows a visible error above the keyboard band', async ({ page }) => {
    await page.route('**/mot-history/**', (route) =>
      route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Vehicle not found' }),
      })
    );
    await page.goto('/');
    await openMobileSheet(page);
    await page.locator('button:has-text("Reg Plate"):visible').click();
    await page.locator('input[placeholder*="AB12"]:visible').fill('QQ24QQJ');
    await page.locator('button:has-text("Look up reg plate"):visible').click();

    const err = page.locator("text=/hasn't had its first MOT/i");
    await expect(err).toBeVisible();
    await expect(err).toBeInViewport();
    // counter should be hidden while error is shown — avoids contradictory ✓
    await expect(page.locator('p:has-text("7/7")')).toHaveCount(0);
  });
});
