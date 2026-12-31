import { test, expect, type Page } from '@playwright/test';

const staticReport = {
  carName: 'Audi A3',
  slug: 'audi-a3',
  expiresAt: '2026-08-24T00:00:00.000Z',
  data: {
    verdict: {
      makeModel: 'Audi A3',
      year: 2021,
      keyStats: {
        fuelType: 'Petrol',
        horsepower: '148 bhp',
        mpg: '44-49 mpg',
        reliabilityScore: 'Good',
        safetyRating: '5 stars',
      },
      recommendation: {
        bestValueYear: '2021',
        idealTrim: 'S Line',
        idealMileage: '40,000-50,000 miles',
        maxOwners: 2,
        targetPrice: 14750,
        modelReasoning: 'A cached Audi A3 model report.',
        trimReasoning: 'S Line has the strongest used-market balance.',
        commonIssues: ['MMI glitches', 'Water pump failures'],
        runningCosts: 'Premium hatchback running costs.',
        alternatives: ['BMW 1 Series', 'Mercedes A-Class', 'Volkswagen Golf'],
      },
    },
    details: {
      trims: [
        { name: 'Sport', priceNew: 28500, priceUsed: 14500, features: ['Virtual Cockpit'] },
        { name: 'S Line', priceNew: 31000, priceUsed: 14750, features: ['Sport seats'] },
        { name: 'Black Edition', priceNew: 33500, priceUsed: 17250, features: ['Black styling pack'] },
      ],
      depreciationAnalysis: {
        curve: [
          { year: '2026', value: 14750, percentage: 50 },
          { year: '2027', value: 14400, percentage: 46 },
          { year: '2028', value: 13200, percentage: 43 },
          { year: '2029', value: 12100, percentage: 39 },
          { year: '2030', value: 11150, percentage: 36 },
        ],
        totalValueLostPercent: 50,
        annualProjectedLoss: 1123,
        sweetSpotReasoning: 'The cached model report has already absorbed the steepest depreciation.',
      },
      listings: [],
    },
  },
};

const listedPopularSlugs = [
  'vauxhall-astra',
  'toyota-corolla',
  'bmw-1-series',
  'toyota-yaris-cross',
  'skoda-octavia',
  'porsche-cayenne',
  'porsche-911',
  'mercedes-gls',
  'range-rover',
  'audi-a3',
  'ford-fiesta',
  'honda-jazz',
  'skoda-enyaq',
];

const desktopOnly = (_page: Page, projectName: string) => {
  test.skip(projectName !== 'Desktop Chrome', 'Cache fallback smoke tests run once on desktop.');
};

test('budget report miss falls back to generic static model report', async ({ page }, testInfo) => {
  desktopOnly(page, testInfo.project.name);

  let budgetApiCalls = 0;
  let generateCalls = 0;

  await page.route('**/car-report/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('budgetMin')) {
      budgetApiCalls++;
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({
          success: false,
          viable: null,
          message: 'Budget-specific report not yet pre-generated for this car.',
        }),
      });
      return;
    }
    if (url.pathname.endsWith('/generate')) {
      generateCalls++;
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Should not generate' }) });
      return;
    }
    await route.fallback();
  });

  await page.route('**/cache/reports/audi-a3.json', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(staticReport),
    })
  );

  await page.goto(`/cars/audi-a3?budget=${encodeURIComponent('£10,000 - £12,500')}`);

  await expect(page.locator('[data-testid="verdict-card"]').first()).toBeVisible({ timeout: 10000 });
  await expect(page.locator('text="Could not load this car"')).toHaveCount(0);
  expect(budgetApiCalls).toBeGreaterThan(0);
  expect(generateCalls).toBe(0);
});

test('listed popular cars have usable static reports', async ({ request, page }, testInfo) => {
  desktopOnly(page, testInfo.project.name);

  for (const slug of listedPopularSlugs) {
    const response = await request.get(`/cache/reports/${slug}.json`);
    expect(response.ok(), `${slug} static report should be served`).toBe(true);
    const body = await response.json();
    expect(body?.data?.verdict, `${slug} should include verdict data`).toBeTruthy();
    expect(body?.data?.details, `${slug} should include details data`).toBeTruthy();
  }
});

test('Express car-report API resolves spaced, slug, and compact variants', async ({ request, page }, testInfo) => {
  desktopOnly(page, testInfo.project.name);

  for (const lookup of ['audi%20a3', 'audi-a3', 'audia3', 'audi-a3-2021']) {
    const response = await request.get(`http://127.0.0.1:3001/api/car-report/${lookup}`);
    expect(response.ok(), `${lookup} should resolve to a report`).toBe(true);
    expect(response.headers()['x-cache-hit']).toBe('true');
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.data?.verdict?.makeModel).toMatch(/Audi A3/i);
  }
});

test('Express car-report API resolves PostHog cache-miss aliases', async ({ request, page }, testInfo) => {
  desktopOnly(page, testInfo.project.name);

  const lookups = [
    { lookup: 'skoda-enyaq-iv', expectedName: /Skoda Enyaq/i },
    { lookup: 'honda-jazz-hybrid', expectedName: /Honda Jazz/i },
    { lookup: 'honda-jazz-gen4-hybrid', expectedName: /Honda Jazz/i, expectedMatch: /honda-jazz-gen4/ },
    { lookup: 'audi-sq5', expectedName: /Audi (?:S)?Q5/i },
    { lookup: 'audi-sq5-plus-pack', expectedName: /Audi Q5/i },
    { lookup: 'audi-a3-s-line-30-tfsi', expectedName: /Audi A3/i },
    { lookup: 'bmw-330e-sport-pro-auto', expectedName: /BMW 3 Series/i },
    { lookup: 'bmw-x3-xdrive30e-m-sport-auto', expectedName: /BMW X3/i },
    { lookup: 'ford-fiesta-titanium-x-turbo-mhev', expectedName: /Ford Fiesta/i },
    { lookup: 'bmw-420', expectedName: /BMW (?:420|4 Series)/i },
    { lookup: 'bmw-420-m-sport-plus-pack', expectedName: /BMW 4 Series/i },
    { lookup: 'mercedes-benz-gle', expectedName: /Mercedes GLE/i },
    { lookup: 'smart-mcc-fortwo', expectedName: /Smart Fortwo/i },
    { lookup: 'volkswagen-up', expectedName: /Volkswagen Up/i },
  ] as const;

  for (const { lookup, expectedName, expectedMatch } of lookups) {
    const response = await request.get(`http://127.0.0.1:3001/api/car-report/${lookup}`);
    expect(response.ok(), `${lookup} should resolve to a report`).toBe(true);
    expect(response.headers()['x-cache-hit']).toBe('true');
    if (expectedMatch) {
      expect(response.headers()['x-matched-variation']).toMatch(expectedMatch);
    }
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.data?.verdict?.makeModel).toMatch(expectedName);
  }
});
