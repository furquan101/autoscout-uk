import { test, expect } from '@playwright/test';

test.describe('Pricing consistency', () => {
  test('keeps Peugeot 308 target price, selected trim price, and year label aligned', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'Desktop Chrome', 'Desktop coverage is sufficient for this pricing regression.');

    await page.route('**/openrouter.ai/**', route => route.abort());
    await page.goto('/cars/peugeot-308');

    const priceHeading = page.getByRole('heading', { name: "What you'd expect to pay" });
    await expect(priceHeading).toBeVisible({ timeout: 15000 });

    const priceCard = priceHeading.locator('xpath=ancestor::div[contains(@class, "bg-white")][1]');
    await expect(priceCard.getByText('TODAY')).toBeVisible();
    await expect(priceCard.getByText('£14,250').first()).toBeVisible();
    await expect(priceCard.getByText(/GT Line 2021/)).toBeVisible();
    await expect(priceCard.getByText(/GT Line 2025/)).toHaveCount(0);
    await expect(priceCard.getByText(/£12,11[23]\s+–\s+£17,81[23]/)).toBeVisible();

    const trimsHeading = page.getByRole('heading', { name: 'Different trims' });
    const trimsCard = trimsHeading.locator('xpath=ancestor::div[contains(@class, "bg-white")][1]');
    await expect(trimsCard.getByText('£14,250')).toBeVisible();
    await expect(trimsCard.getByText('£12,750')).toHaveCount(0);
  });

  test('keeps BMW 2 Series recommended M Sport price aligned with the price card', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'Desktop Chrome', 'Desktop coverage is sufficient for this pricing regression.');

    await page.route('**/openrouter.ai/**', route => route.abort());
    await page.goto('/cars/bmw-2-series');

    const priceHeading = page.getByRole('heading', { name: "What you'd expect to pay" });
    await expect(priceHeading).toBeVisible({ timeout: 15000 });

    const priceCard = priceHeading.locator('xpath=ancestor::div[contains(@class, "bg-white")][1]');
    await expect(priceCard.getByText('TODAY')).toBeVisible();
    await expect(priceCard.getByText('£16,500').first()).toBeVisible();

    const trimsHeading = page.getByRole('heading', { name: 'Different trims' });
    const trimsCard = trimsHeading.locator('xpath=ancestor::div[contains(@class, "bg-white")][1]');
    const recommendedRow = trimsCard.locator('div').filter({ hasText: '218i M Sport' }).filter({ hasText: '£16,500' }).first();

    await expect(recommendedRow).toBeVisible();
    await expect(trimsCard.getByText('£18,200')).toHaveCount(0);
  });

  test('canonicalizes selected trim price even when stale cache mismatch is under ten percent', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'Desktop Chrome', 'Desktop coverage is sufficient for this pricing regression.');

    await page.route('**/openrouter.ai/**', route => route.abort());
    await page.route('**/cache/reports/synthetic-price-test.json', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        carName: 'Synthetic Price Test',
        slug: 'synthetic-price-test',
        generatedAt: '2026-04-27T00:00:00.000Z',
        expiresAt: '2026-12-31T00:00:00.000Z',
        data: {
          verdict: {
            makeModel: 'Synthetic Price Test',
            year: 2021,
            keyStats: {
              fuelType: 'Petrol',
              horsepower: '150 hp',
              mpg: '45 mpg',
              reliabilityScore: 'Good',
              safetyRating: '5 stars',
            },
            recommendation: {
              alternatives: [],
              bestValueYear: '2021',
              commonIssues: [],
              idealMileage: '30,000-50,000 miles',
              idealTrim: 'Trust Trim',
              maxOwners: 2,
              modelReasoning: 'Synthetic model fixture.',
              priceAnalysis: 'Synthetic price fixture.',
              runningCosts: 'Synthetic running costs.',
              targetPrice: 20000,
              trimReasoning: 'Synthetic trim fixture.',
            },
          },
          details: {
            trims: [
              { name: 'Base Trim', priceNew: 25000, priceUsed: 18000, features: ['Base feature'] },
              { name: 'Trust Trim', priceNew: 28000, priceUsed: 21000, features: ['Trust feature'] },
            ],
            depreciationAnalysis: {
              annualProjectedLoss: 1500,
              curve: [
                { year: '2026', value: 20000, percentage: 100 },
                { year: '2027', value: 18500, percentage: 92 },
              ],
              sweetSpotReasoning: 'Synthetic depreciation fixture.',
              totalValueLostPercent: 40,
            },
          },
        },
      }),
    }));

    await page.goto('/cars/synthetic-price-test');

    const priceHeading = page.getByRole('heading', { name: "What you'd expect to pay" });
    await expect(priceHeading).toBeVisible({ timeout: 15000 });

    const priceCard = priceHeading.locator('xpath=ancestor::div[contains(@class, "bg-white")][1]');
    await expect(priceCard.getByText('£20,000').first()).toBeVisible();

    const trimsHeading = page.getByRole('heading', { name: 'Different trims' });
    const trimsCard = trimsHeading.locator('xpath=ancestor::div[contains(@class, "bg-white")][1]');
    const recommendedRow = trimsCard.locator('div').filter({ hasText: 'Trust Trim' }).filter({ hasText: '£20,000' }).first();

    await expect(recommendedRow).toBeVisible();
    await expect(trimsCard.getByText('£21,000')).toHaveCount(0);
  });
});
