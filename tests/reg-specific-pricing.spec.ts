import { test, expect } from '@playwright/test';

type RegPricingFixture = {
  slug: string;
  reg: string;
  askingPrice: number;
  make: string;
  model: string;
  firstUsedDate: string;
  fuelType: string;
  colour: string;
  engineCapacity: number;
  mileage: number;
  fairPrice: number;
  cachedFairPrice?: number;
  cachedVerdict?: RegExp;
  fairLow: number;
  fairHigh: number;
  advisory?: string;
};

const fixtures: RegPricingFixture[] = [
  {
    slug: 'volkswagen-up',
    reg: 'QQ16QQA',
    askingPrice: 5695,
    make: 'VOLKSWAGEN',
    model: 'UP',
    firstUsedDate: '2016-03-31',
    fuelType: 'Petrol',
    colour: 'WHITE',
    engineCapacity: 999,
    mileage: 60432,
    fairPrice: 5550,
    cachedFairPrice: 4400, // from the saved report, which uses our own estimate
    cachedVerdict: /High listing/,
    fairLow: 5200,
    fairHigh: 5900,
    advisory: 'Front Brake disc worn, pitted or scored, but not seriously weakened',
  },
  {
    slug: 'nissan-juke',
    reg: 'QQ16QQB',
    askingPrice: 5195,
    make: 'NISSAN',
    model: 'JUKE',
    firstUsedDate: '2016-03-31',
    fuelType: 'Petrol',
    colour: 'GREY',
    engineCapacity: 1197,
    mileage: 60200,
    fairPrice: 5050,
    cachedFairPrice: 6700,
    cachedVerdict: /Good listing/,
    fairLow: 4800,
    fairHigh: 5400,
    advisory: 'Nearside Front Suspension arm ball joint has slight play',
  },
  {
    slug: 'hyundai-tucson',
    reg: 'QQ23QQC',
    askingPrice: 16499,
    make: 'HYUNDAI',
    model: 'TUCSON SE CONNECT TGDI MHEV SA',
    firstUsedDate: '2023-03-30',
    fuelType: 'Hybrid Electric (Clean)',
    colour: 'GREY',
    engineCapacity: 1598,
    mileage: 62179,
    fairPrice: 15750,
    fairLow: 14375,
    fairHigh: 16884,
    advisory: 'Rear Brake pad(s) wearing thin Inner pads look low',
  },
  {
    slug: 'lexus-ux',
    reg: 'QQ69QQD',
    askingPrice: 16299,
    make: 'LEXUS',
    model: 'UX',
    firstUsedDate: '2019-12-18',
    fuelType: 'Hybrid Electric (Clean)',
    colour: 'GREY',
    engineCapacity: 1987,
    mileage: 65533,
    fairPrice: 16300,
    fairLow: 15900,
    fairHigh: 16700,
  },
];

const mockMot = async (page: any, fixture: RegPricingFixture) => {
  await page.route('**/mot-history/**', (route: any) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        registration: fixture.reg,
        make: fixture.make,
        model: fixture.model,
        firstUsedDate: fixture.firstUsedDate,
        fuelType: fixture.fuelType,
        colour: fixture.colour,
        engineCapacity: fixture.engineCapacity,
        co2Emissions: 128,
        taxStatus: 'Taxed',
        motStatus: 'Valid',
        distinctMotCentres: 1,
        passRate: 88.9,
        firstTimePassRate: 87.5,
        totalTests: 9,
        failureTypes: { structural: 1, engine: 0, electronics: 0, consumables: 0 },
        commonIssues: [{ issue: fixture.advisory || 'Tyre issues', count: 1, pct: 33 }],
        mileageHistory: [
          {
            date: '2026-02-14T11:17:12.000Z',
            mileage: fixture.mileage,
            result: 'PASSED',
            failureReasons: [],
            advisories: fixture.advisory ? [fixture.advisory] : [],
            retestPassedAfterDays: null,
          },
        ],
        vesDetails: {
          taxDueDate: null,
          motExpiryDate: '2027-02-13',
          co2Emissions: 128,
          engineCapacity: fixture.engineCapacity,
          euroStatus: 'EURO 6',
          dateOfLastV5CIssued: null,
          monthOfFirstRegistration: fixture.firstUsedDate.slice(0, 7),
          markedForExport: null,
        },
        carSlug: fixture.slug,
      }),
    }),
  );
};

const mockSupportingData = async (page: any) => {
  await page.route('**/quick-stats/**', (route: any) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ petrolPerLitre: 1.58, dieselPerLitre: 1.92 }) }),
  );
  await page.route('**/dvsa-mot/**', (route: any) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ found: false }) }),
  );
  await page.route('**/live-price/**', (route: any) =>
    route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ found: false }) }),
  );
  await page.route('**/parkers/**', (route: any) =>
    route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ found: false }) }),
  );
  await page.route('**/api/nhtsa-recalls/**', (route: any) =>
    route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ found: false }) }),
  );
  await page.route('**/uk-recalls/**', (route: any) =>
    route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ found: false }) }),
  );
};

const mockOpenRouter = async (page: any, fixture: RegPricingFixture, prompts: string[]) => {
  await page.route('**/openrouter.ai/api/v1/chat/completions', async (route: any) => {
    const body = route.request().postDataJSON();
    prompts.push(body?.messages?.[0]?.content ?? '');
    const report = {
      makeModel: `${fixture.make[0]}${fixture.make.slice(1).toLowerCase()} ${fixture.model[0]}${fixture.model.slice(1).toLowerCase()}`,
      year: 2021,
      keyStats: { mpg: '45 mpg', horsepower: '110 hp', safetyRating: '5/5', reliabilityScore: 'Good', fuelType: 'Petrol' },
      recommendation: {
        bestValueYear: '2021',
        idealTrim: 'Generic recommended trim',
        idealMileage: '30,000–50,000 miles',
        maxOwners: 3,
        targetPrice: fixture.fairPrice,
        priceComparison: {
          askingPrice: fixture.askingPrice,
          fairPrice: fixture.fairPrice,
          fairLow: fixture.fairLow,
          fairHigh: fixture.fairHigh,
          verdict: 'Fair',
          confidence: 'High',
          source: 'Grok exact-reg valuation',
        },
        modelReasoning: 'This exact car is priced from its year, mileage and MOT record.',
        trimReasoning: 'The trim is less important than condition at this age.',
        commonIssues: fixture.advisory ? [fixture.advisory] : ['No current advisories on the latest MOT'],
        runningCosts: 'Budget-friendly petrol running costs.',
        alternatives: ['Ford Fiesta', 'Toyota Yaris', 'Hyundai i20'],
      },
      trims: [
        { name: 'Exact car', priceNew: 18000, priceUsed: fixture.fairPrice, features: ['VRM priced', 'MOT checked'] },
      ],
      depreciationAnalysis: {
        curve: [
          { year: '2026', value: fixture.fairPrice, percentage: 35 },
          { year: '2027', value: fixture.fairPrice - 450, percentage: 32 },
          { year: '2028', value: fixture.fairPrice - 850, percentage: 29 },
        ],
        totalValueLostPercent: 65,
        annualProjectedLoss: 425,
        sweetSpotReasoning: 'Older small petrol cars now depreciate slowly in pounds.',
      },
    };
    const content = JSON.stringify(report);
    if (body?.stream) {
      const sse = `data: ${JSON.stringify({ choices: [{ delta: { role: 'assistant', content } }] })}\n\ndata: [DONE]\n\n`;
      await route.fulfill({ status: 200, contentType: 'text/event-stream', body: sse });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }] }),
    });
  });
};

test.describe('Reg-specific pricing', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'Desktop Chrome', 'Prompt and price-card assertions are desktop-only');
  });

  for (const fixture of fixtures) {
    test(`${fixture.reg} waits for MOT data and prices the exact vehicle`, async ({ page }) => {
      const prompts: string[] = [];
      let staticCacheRequests = 0;
      let genericBackendRequests = 0;

      await mockMot(page, fixture);
      await mockSupportingData(page);
      await mockOpenRouter(page, fixture, prompts);
      await page.route('**/cache/reports/**', (route: any) => {
        staticCacheRequests++;
        route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
      });
      await page.route('**/car-report/**', (route: any) => {
        genericBackendRequests++;
        route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ success: false }) });
      });

      await page.goto(`/cars/${fixture.slug}?reg=${fixture.reg}&askingPrice=${fixture.askingPrice}&e2eLlm=1`);

      await expect(page.locator('text="Fair value for this car"')).toBeVisible({ timeout: 20000 });
      await expect(page.locator('[data-testid="fair-value-price"]').first()).toContainText(`£${fixture.fairPrice.toLocaleString()}`);
      await expect(page.locator('[data-testid="listing-price-verdict"]').first()).toContainText(/Fair listing/);
      if (fixture.advisory) {
        await expect(page.locator('[data-testid="current-mot-advisories"]').first()).toContainText(fixture.advisory);
      }
      await page.getByRole('button', { name: 'Overview' }).click();
      await expect(page.locator('[data-testid="best-year-card"]').first()).toContainText(fixture.firstUsedDate.slice(0, 4));
      await expect(page.locator('[data-testid="ideal-mileage-card"]').first()).toContainText(`${fixture.mileage.toLocaleString('en-GB')} mi`);

      expect(staticCacheRequests).toBeGreaterThan(0);
      expect(genericBackendRequests).toBeGreaterThan(0);
      expect(prompts).toHaveLength(1);
      expect(prompts[0]).toContain('REG-SPECIFIC PRICING MODE');
      expect(prompts[0]).toContain(`Set recommendation.bestValueYear exactly to "${fixture.firstUsedDate.slice(0, 4)}"`);
      expect(prompts[0]).toContain(`Set recommendation.idealMileage exactly to "${fixture.mileage.toLocaleString('en-GB')} miles"`);
      expect(prompts[0]).toContain(fixture.mileage.toLocaleString('en-GB'));
      expect(prompts[0]).toContain(`${fixture.engineCapacity}cc`);
      expect(prompts[0]).toContain(`£${fixture.askingPrice.toLocaleString()}`);
      if (fixture.advisory) {
        expect(prompts[0]).toContain(fixture.advisory);
      }
    });
  }

  for (const fixture of fixtures.slice(0, 2)) {
    test(`${fixture.reg} uses cached model fallback without overstating the dealer listing`, async ({ page }) => {
      let staticCacheRequests = 0;
      let openRouterCalls = 0;

      await mockMot(page, fixture);
      await mockSupportingData(page);
      await page.route('**/cache/reports/**', (route: any) => {
        staticCacheRequests++;
        route.continue();
      });
      await page.route('**/openrouter.ai/api/v1/chat/completions', (route: any) => {
        openRouterCalls++;
        route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'OpenRouter should not be called' }) });
      });

      await page.goto(`/cars/${fixture.slug}?reg=${fixture.reg}&askingPrice=${fixture.askingPrice}`);

      await expect(page.locator('text="Could not load this car"')).toHaveCount(0);
      await expect(page.locator('text="Fair value for this car"')).toBeVisible({ timeout: 20000 });
      await expect(page.locator('[data-testid="fair-value-price"]').first()).toContainText(`£${(fixture.cachedFairPrice ?? fixture.fairPrice).toLocaleString()}`);
      await expect(page.locator('[data-testid="listing-price-verdict"]').first()).toContainText(fixture.cachedVerdict ?? /Fair listing/);
      await expect(page.locator('[data-testid="current-mot-advisories"]').first()).toContainText(fixture.advisory || '');

      expect(staticCacheRequests).toBeGreaterThan(0);
      expect(openRouterCalls).toBe(0);
    });
  }
});
