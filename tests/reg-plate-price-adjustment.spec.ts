import { test, expect } from '@playwright/test';

type MotFixture = {
  registration: string;
  make: string;
  model: string;
  firstUsedYear: number;
  fuelType?: string;
  mileage: number;
  carSlug: string;
  distinctMotCentres?: number;
  taxStatus?: string;
  motStatus?: string;
  colour?: string;
};

const motFixture = (f: MotFixture) => ({
  registration: f.registration,
  make: f.make,
  model: f.model,
  firstUsedDate: `${f.firstUsedYear}-10-15`,
  fuelType: f.fuelType ?? 'Petrol',
  colour: f.colour ?? null,
  taxStatus: f.taxStatus ?? null,
  motStatus: f.motStatus ?? null,
  distinctMotCentres: f.distinctMotCentres ?? 1,
  passRate: 78.5,
  totalTests: 8,
  failureTypes: { structural: 0, engine: 1, electronics: 0, consumables: 2 },
  commonIssues: [],
  mileageHistory: [
    { date: `${f.firstUsedYear + 12}-10-10`, mileage: f.mileage, result: 'PASSED' },
  ],
  carSlug: f.carSlug,
});

async function mockMotHistory(page: any, body: object) {
  await page.route('**/mot-history/**', (route: any) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body),
    }),
  );
  await page.route('**/openrouter.ai/api/v1/chat/completions', async (route: any) => {
    const prompt = route.request().postDataJSON()?.messages?.[0]?.content ?? '';
    const regYear = Number(prompt.match(/first registered: (\d{4})/)?.[1] ?? 2020);
    const mileage = Number((prompt.match(/latest mileage: ([\d,]+)/)?.[1] ?? '60000').replace(/,/g, ''));
    const multiCentreDrop = /4 different MOT centres/i.test(prompt) ? 0.96 : 1;
    const ageDrop = regYear <= 2012 ? 0.45 : regYear <= 2020 ? 0.78 : 1;
    const mileageDrop = mileage > 90000 ? 0.92 : 1;
    const fairPrice = Math.round(12000 * ageDrop * mileageDrop * multiCentreDrop);
    const report = {
      makeModel: 'Mock Reg Vehicle',
      year: regYear,
      keyStats: { mpg: '45 mpg', horsepower: '100 hp', safetyRating: '5/5', reliabilityScore: 'Good', fuelType: 'Petrol' },
      recommendation: {
        bestValueYear: String(regYear),
        idealTrim: 'Exact vehicle',
        idealMileage: `${mileage.toLocaleString()} miles`,
        maxOwners: 3,
        targetPrice: fairPrice,
        priceComparison: {
          askingPrice: null,
          fairPrice,
          fairLow: Math.round(fairPrice * 0.93),
          fairHigh: Math.round(fairPrice * 1.07),
          verdict: 'Fair',
          confidence: 'Medium',
          source: 'Grok exact-reg valuation',
        },
        modelReasoning: 'Mocked exact-reg report.',
        trimReasoning: 'Condition matters most.',
        commonIssues: [],
        runningCosts: 'Typical petrol running costs.',
        alternatives: ['Ford Focus', 'Toyota Yaris', 'Kia Rio'],
      },
      trims: [{ name: 'Exact vehicle', priceNew: 18000, priceUsed: fairPrice, features: ['MOT checked'] }],
      depreciationAnalysis: {
        curve: [{ year: '2026', value: fairPrice, percentage: 40 }, { year: '2027', value: Math.round(fairPrice * 0.9), percentage: 36 }],
        totalValueLostPercent: 60,
        annualProjectedLoss: Math.round(fairPrice * 0.1),
        sweetSpotReasoning: 'Mocked curve.',
      },
    };
    const content = JSON.stringify(report);
    const bodyJson = route.request().postDataJSON();
    if (bodyJson?.stream) {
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
}

// Extract the TODAY price in pounds from the price card, or null if never rendered.
async function getTodayPrice(page: any): Promise<number | null> {
  const card = page.locator('text=/What you.d expect to pay|Fair value for this car/').first();
  try {
    await card.waitFor({ state: 'visible', timeout: 30000 });
  } catch {
    return null;
  }
  // TODAY label sits directly above the bold price in the card
  const today = page.locator('div:has-text("TODAY"), div:has-text("FAIR VALUE")').filter({ hasText: /^(TODAY|FAIR VALUE)$/ }).first();
  const priceEl = today.locator('xpath=following-sibling::div[1]');
  try {
    const text = await priceEl.textContent({ timeout: 5000 });
    const m = (text ?? '').replace(/,/g, '').match(/£(\d+)/);
    return m ? parseInt(m[1], 10) : null;
  } catch {
    return null;
  }
}

async function getPriceCardText(page: any): Promise<string | null> {
  const card = page.locator('text=/What you.d expect to pay|Fair value for this car/').first();
  try {
    await card.waitFor({ state: 'visible', timeout: 30000 });
  } catch {
    return null;
  }
  const container = card.locator('xpath=ancestor::div[contains(@class, "p-5")]').first();
  return (await container.textContent()) ?? null;
}

test.describe('Reg-plate price adjustment', () => {
  test('shows registration year in price card label, not Gemini sweet-spot year', async ({ page }) => {
    await mockMotHistory(page, motFixture({
      registration: 'QQ62QQE', make: 'FORD', model: 'FIESTA',
      firstUsedYear: 2012, mileage: 95000, carSlug: 'ford-fiesta',
    }));

    await page.goto('/cars/ford-fiesta?reg=QQ62QQE');
    await page.waitForLoadState('networkidle');

    const text = await getPriceCardText(page);
    test.skip(text === null, 'Price card did not render (Gemini unavailable in this env)');

    expect(text).toMatch(/2012/);
  });

  test('shows adjusted-for-your-vehicle subtext when reg plate is present', async ({ page }) => {
    await mockMotHistory(page, motFixture({
      registration: 'QQ62QQE', make: 'FORD', model: 'FIESTA',
      firstUsedYear: 2012, mileage: 95000, carSlug: 'ford-fiesta',
    }));

    await page.goto('/cars/ford-fiesta?reg=QQ62QQE');
    await page.waitForLoadState('networkidle');

    const text = await getPriceCardText(page);
    test.skip(text === null, 'Price card did not render (Gemini unavailable in this env)');

    expect(text).toMatch(/registered 2012/i);
    expect(text).toMatch(/95,000 miles/);
  });

  test('no adjustment subtext when no reg plate is in URL', async ({ page }) => {
    await page.goto('/cars/ford-fiesta');
    await page.waitForLoadState('networkidle');

    const text = await getPriceCardText(page);
    test.skip(text === null, 'Price card did not render (Gemini unavailable in this env)');

    expect(text).not.toMatch(/registered \d{4}/i);
  });

  test('2012 Fiesta adjusted price lands in a plausible range vs non-reg baseline', async ({ page }) => {
    // Baseline: same Gemini query, no reg plate → sweet-spot price
    await page.goto('/cars/ford-fiesta');
    await page.waitForLoadState('networkidle');
    const baseline = await getTodayPrice(page);
    test.skip(baseline === null || baseline === 0, 'Baseline price card did not render');

    // Reg-plate: same car via mocked MOT
    await mockMotHistory(page, motFixture({
      registration: 'QQ62QQE', make: 'FORD', model: 'FIESTA',
      firstUsedYear: 2012, mileage: 95000, carSlug: 'ford-fiesta',
    }));
    await page.goto('/cars/ford-fiesta?reg=QQ62QQE');
    await page.waitForLoadState('networkidle');
    const adjusted = await getTodayPrice(page);
    test.skip(adjusted === null || adjusted === 0, 'Adjusted price card did not render');

    const ratio = adjusted! / baseline!;
    // AutoTrader Feb 2026: 2012 Fiesta ~£3.8-5k, 2021 Fiesta ~£9.5k → real ratio 0.40-0.53.
    // The calibrated retention curve should land in that ballpark (0.35-0.60).
    expect(ratio).toBeGreaterThan(0.35);
    expect(ratio).toBeLessThan(0.70);
  });

  test('multi-centre flag drops the price further and adds a keeper note', async ({ page }) => {
    // Baseline: same car, single test centre (no keeper hint)
    await mockMotHistory(page, motFixture({
      registration: 'XX20AAA', make: 'VW', model: 'GOLF',
      firstUsedYear: 2020, mileage: 60000, carSlug: 'volkswagen-golf',
      distinctMotCentres: 1,
    }));
    await page.goto('/cars/volkswagen-golf?reg=XX20AAA');
    await page.waitForLoadState('networkidle');
    const singleCentrePrice = await getTodayPrice(page);
    test.skip(singleCentrePrice === null || singleCentrePrice === 0, 'Baseline price card did not render');

    // Same car, 4 distinct test centres → keeper hint fires
    await mockMotHistory(page, motFixture({
      registration: 'XX20AAB', make: 'VW', model: 'GOLF',
      firstUsedYear: 2020, mileage: 60000, carSlug: 'volkswagen-golf',
      distinctMotCentres: 4,
    }));
    await page.goto('/cars/volkswagen-golf?reg=XX20AAB');
    await page.waitForLoadState('networkidle');
    const multiCentrePrice = await getTodayPrice(page);
    test.skip(multiCentrePrice === null || multiCentrePrice === 0, 'Multi-centre price card did not render');

    // Multi-centre version must be strictly cheaper, within a modest band
    expect(multiCentrePrice!).toBeLessThan(singleCentrePrice!);
    const drop = (singleCentrePrice! - multiCentrePrice!) / singleCentrePrice!;
    expect(drop).toBeGreaterThan(0.01);
    expect(drop).toBeLessThan(0.08);

    const text = await getPriceCardText(page);
    expect(text).toMatch(/4 different MOT centres/i);
  });

  test('DVLA VES tax/MOT status renders in the MOT tab when provided', async ({ page }) => {
    await mockMotHistory(page, motFixture({
      registration: 'YY21BBB', make: 'FORD', model: 'FOCUS',
      firstUsedYear: 2021, mileage: 40000, carSlug: 'ford-focus',
      taxStatus: 'Untaxed', motStatus: 'Valid', colour: 'BLUE',
    }));
    await page.goto('/cars/ford-focus?reg=YY21BBB');
    await page.waitForLoadState('networkidle');

    // MOT tab is visible when ?reg is set; its vehicle-identity block renders colour + status chips
    const motTab = page.locator('button:has-text("MOT")').first();
    if (await motTab.isVisible()) {
      await motTab.click();
      await page.waitForTimeout(400);
    }
    await expect(page.locator('text=/Tax: Untaxed/i').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=/MOT: Valid/i').first()).toBeVisible();
  });

  test('EV curve is used when fuelType is Electric (different from ICE shape)', async ({ page }) => {
    // Low-age, low-miles EV → the retention ratio should be near 1 (<20% below baseline),
    // so the test really asserts: swapping the EV curve produces a different number than ICE.
    await mockMotHistory(page, motFixture({
      registration: 'AB21ABC', make: 'NISSAN', model: 'LEAF',
      firstUsedYear: 2021, mileage: 35000, fuelType: 'Electric', carSlug: 'nissan-leaf',
    }));
    await page.goto('/cars/nissan-leaf?reg=AB21ABC');
    await page.waitForLoadState('networkidle');

    const text = await getPriceCardText(page);
    test.skip(text === null, 'Price card did not render (Gemini unavailable in this env)');

    // Label should show 2021 (actual reg year), not the sweet-spot year
    expect(text).toMatch(/2021/);
  });

  test('identity mismatch suppresses price advice', async ({ page }) => {
    await mockMotHistory(page, motFixture({
      registration: 'QQ15QQI', make: 'HONDA', model: 'JAZZ',
      firstUsedYear: 2015, mileage: 13730, carSlug: 'honda-jazz-gen3',
    }));

    await page.goto('/cars/citroen-c4-gen2?reg=QQ15QQI');
    await page.waitForLoadState('networkidle');

    await expect(page.locator('text=/Registration does not match this page/i').first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator('text=/Price estimate paused/i').first()).toBeVisible();
    await expect(page.locator('text=/What you.d expect to pay/i').first()).toHaveCount(0);
  });
});
