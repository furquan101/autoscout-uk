import { test, expect } from '@playwright/test';

test('long-tail car streams verdict before details', async ({ page }) => {
  // Use a deliberately obscure car name with a cachebust suffix so the
  // backend cache misses and the on-demand generation path runs.
  const car = `Noble M600 stream-${Date.now()}`;
  const slug = car
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

  const verdict = {
    makeModel: car,
    year: 2018,
    keyStats: {
      fuelType: 'Petrol',
      horsepower: '650 bhp',
      mpg: '18-24 mpg',
      reliabilityScore: 'Average',
      safetyRating: '5 stars',
    },
    recommendation: {
      bestValueYear: '2018',
      idealTrim: 'Standard',
      idealMileage: '55,000-70,000 miles',
      maxOwners: 3,
      targetPrice: 142500,
      modelReasoning: 'Mocked streamed verdict.',
      trimReasoning: 'The mock keeps a single trim path for streaming coverage.',
      commonIssues: ['Specialist servicing', 'Limited parts availability'],
      runningCosts: 'Specialist supercar running costs.',
      alternatives: ['Porsche 911 Turbo', 'Audi R8', 'McLaren 570S'],
    },
  };

  const details = {
    trims: [
      { name: 'Standard', priceNew: 200000, priceUsed: 142500, features: ['Manual gearbox'] },
      { name: 'Carbon Sport', priceNew: 230000, priceUsed: 158000, features: ['Carbon trim'] },
    ],
    depreciationAnalysis: {
      curve: [
        { year: '2026', value: 142500, percentage: 38 },
        { year: '2027', value: 131000, percentage: 35 },
      ],
      totalValueLostPercent: 62,
      annualProjectedLoss: 11500,
      sweetSpotReasoning: 'The mock keeps the curve simple for streaming coverage.',
    },
    listings: [],
  };

  await page.route('**/api/car-report/**', async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === 'POST' && url.pathname.endsWith('/generate')) {
      const body = [
        JSON.stringify({ type: 'progress', data: { verdict } }),
        JSON.stringify({ type: 'final', data: { verdict, details } }),
      ].join('\n') + '\n';
      await route.fulfill({ status: 200, contentType: 'application/x-ndjson', body });
      return;
    }

    await route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ success: false, error: 'Not pre-generated in streaming test' }),
    });
  });

  await page.goto(`/cars/${slug}`);

  // Verdict appears within 8s — well before the 20s full-blob baseline.
  await expect(page.locator('[data-testid="verdict-card"]').first())
    .toBeVisible({ timeout: 8_000 });

  // Details appears within 30s after verdict.
  await expect(page.locator('[data-testid="details-trims-grid"]').first())
    .toBeVisible({ timeout: 30_000 });
});
