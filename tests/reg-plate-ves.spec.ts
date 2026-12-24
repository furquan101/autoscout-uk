import { test, expect } from '@playwright/test';

type VesFixture = Partial<{
  taxDueDate: string;
  motExpiryDate: string;
  co2Emissions: number;
  engineCapacity: number;
  euroStatus: string;
  dateOfLastV5CIssued: string;
  monthOfFirstRegistration: string;
  markedForExport: boolean;
}>;

type MotFixture = {
  registration: string;
  make: string;
  model: string;
  firstUsedYear: number;
  fuelType?: string;
  carSlug: string;
  taxStatus?: string;
  motStatus?: string;
  ves?: VesFixture | null;
};

const motFixture = (f: MotFixture) => ({
  registration: f.registration,
  make: f.make,
  model: f.model,
  firstUsedDate: `${f.firstUsedYear}-10-15`,
  fuelType: f.fuelType ?? 'PETROL',
  colour: 'BLUE',
  taxStatus: f.taxStatus ?? 'Taxed',
  motStatus: f.motStatus ?? 'Valid',
  distinctMotCentres: 1,
  passRate: 92,
  totalTests: 5,
  failureTypes: { structural: 0, engine: 0, electronics: 0, consumables: 1 },
  commonIssues: [],
  mileageHistory: [
    { date: `${f.firstUsedYear + 3}-10-10`, mileage: 35000, result: 'PASSED' },
  ],
  carSlug: f.carSlug,
  vesDetails: f.ves === null ? null : {
    taxDueDate: f.ves?.taxDueDate ?? null,
    motExpiryDate: f.ves?.motExpiryDate ?? null,
    co2Emissions: f.ves?.co2Emissions ?? null,
    engineCapacity: f.ves?.engineCapacity ?? null,
    euroStatus: f.ves?.euroStatus ?? null,
    dateOfLastV5CIssued: f.ves?.dateOfLastV5CIssued ?? null,
    monthOfFirstRegistration: f.ves?.monthOfFirstRegistration ?? null,
    markedForExport: f.ves?.markedForExport ?? null,
  },
});

const mockMot = async (page: any, body: object) => {
  await page.route('**/mot-history/**', (route: any) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }),
  );
  await page.route('**/openrouter.ai/api/v1/chat/completions', async (route: any) => {
    const report = {
      makeModel: 'Mock Reg Vehicle',
      year: 2021,
      keyStats: { mpg: '45 mpg', horsepower: '120 hp', safetyRating: '5/5', reliabilityScore: 'Good', fuelType: 'Petrol' },
      recommendation: {
        bestValueYear: '2021',
        idealTrim: 'Exact vehicle',
        idealMileage: '30,000-45,000 miles',
        maxOwners: 2,
        targetPrice: 10000,
        priceComparison: {
          askingPrice: null,
          fairPrice: 10000,
          fairLow: 9300,
          fairHigh: 10700,
          verdict: 'Fair',
          confidence: 'Medium',
          source: 'Grok exact-reg valuation',
        },
        modelReasoning: 'Mocked exact-reg report for MOT UI tests.',
        trimReasoning: 'Condition matters most.',
        commonIssues: [],
        runningCosts: 'Typical petrol running costs.',
        alternatives: ['Ford Focus', 'Kia Ceed', 'Toyota Corolla'],
      },
      trims: [{ name: 'Exact vehicle', priceNew: 22000, priceUsed: 10000, features: ['MOT checked'] }],
      depreciationAnalysis: {
        curve: [{ year: '2026', value: 10000, percentage: 45 }, { year: '2027', value: 9200, percentage: 42 }],
        totalValueLostPercent: 55,
        annualProjectedLoss: 800,
        sweetSpotReasoning: 'Mocked curve.',
      },
    };
    const content = JSON.stringify(report);
    const request = route.request().postDataJSON();
    if (request?.stream) {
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

const openMotTab = async (page: any) => {
  const motTab = page.locator('button:has-text("MOT")').first();
  if (await motTab.isVisible().catch(() => false)) {
    await motTab.click();
    await page.waitForTimeout(300);
  }
  await page.locator('[data-testid="mot-tab-content"]').waitFor({ state: 'visible', timeout: 10000 });
};

// Produce an ISO date n days from today
const isoInDays = (n: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

test.describe('Reg-plate VES integration', () => {
  test('tax + MOT countdown cards render with DVLA dates', async ({ page }) => {
    await mockMot(page, motFixture({
      registration: 'AB21ABC', make: 'FORD', model: 'FOCUS', firstUsedYear: 2021,
      carSlug: 'ford-focus',
      ves: {
        taxDueDate: isoInDays(23),
        motExpiryDate: isoInDays(90),
        monthOfFirstRegistration: '2021-03',
        euroStatus: 'EURO 6',
        co2Emissions: 108,
        engineCapacity: 999,
      },
    }));
    await page.goto('/cars/ford-focus?reg=AB21ABC');
    await page.waitForLoadState('domcontentloaded');
    await openMotTab(page);

    const countdown = page.locator('[data-testid="ves-countdown"]');
    await expect(countdown).toBeVisible();
    await expect(countdown).toContainText(/in 23 days/);
    await expect(countdown).toContainText(/in 3 months/);
  });

  test('ULEZ chip: EV is compliant', async ({ page }) => {
    await mockMot(page, motFixture({
      registration: 'EV71AAA', make: 'NISSAN', model: 'LEAF', firstUsedYear: 2021,
      fuelType: 'ELECTRICITY', carSlug: 'nissan-leaf',
      ves: { monthOfFirstRegistration: '2021-05', euroStatus: null as any },
    }));
    await page.goto('/cars/nissan-leaf?reg=EV71AAA');
    await page.waitForLoadState('domcontentloaded');
    await openMotTab(page);

    const chip = page.locator('[data-testid="ulez-chip"]');
    await expect(chip).toBeVisible();
    await expect(chip).toHaveAttribute('data-compliant', 'true');
    await expect(chip).toContainText(/compliant/i);
  });

  test('ULEZ chip: Euro 6 diesel is compliant', async ({ page }) => {
    await mockMot(page, motFixture({
      registration: 'DL18XYZ', make: 'BMW', model: '320D', firstUsedYear: 2018,
      fuelType: 'DIESEL', carSlug: 'bmw-3-series',
      ves: { euroStatus: 'EURO 6', monthOfFirstRegistration: '2018-03' },
    }));
    await page.goto('/cars/bmw-3-series?reg=DL18XYZ');
    await page.waitForLoadState('domcontentloaded');
    await openMotTab(page);

    const chip = page.locator('[data-testid="ulez-chip"]');
    await expect(chip).toBeVisible();
    await expect(chip).toHaveAttribute('data-compliant', 'true');
  });

  test('ULEZ chip: pre-Euro 6 diesel is chargeable', async ({ page }) => {
    await mockMot(page, motFixture({
      registration: 'DL13ABC', make: 'FORD', model: 'MONDEO', firstUsedYear: 2013,
      fuelType: 'DIESEL', carSlug: 'ford-mondeo',
      ves: { euroStatus: 'EURO 5', monthOfFirstRegistration: '2013-06' },
    }));
    await page.goto('/cars/ford-mondeo?reg=DL13ABC');
    await page.waitForLoadState('domcontentloaded');
    await openMotTab(page);

    const chip = page.locator('[data-testid="ulez-chip"]');
    await expect(chip).toBeVisible();
    await expect(chip).toHaveAttribute('data-compliant', 'false');
    await expect(chip).toContainText(/£12.50/);
  });

  test('ULEZ chip: Euro 4 petrol is compliant', async ({ page }) => {
    await mockMot(page, motFixture({
      registration: 'PT07ABC', make: 'HONDA', model: 'CIVIC', firstUsedYear: 2007,
      fuelType: 'PETROL', carSlug: 'honda-civic',
      ves: { euroStatus: 'EURO 4', monthOfFirstRegistration: '2007-04' },
    }));
    await page.goto('/cars/honda-civic?reg=PT07ABC');
    await page.waitForLoadState('domcontentloaded');
    await openMotTab(page);

    const chip = page.locator('[data-testid="ulez-chip"]');
    await expect(chip).toBeVisible();
    await expect(chip).toHaveAttribute('data-compliant', 'true');
  });

  test('risk card appears for marked-for-export', async ({ page }) => {
    await mockMot(page, motFixture({
      registration: 'XP20YYY', make: 'TOYOTA', model: 'YARIS', firstUsedYear: 2020,
      carSlug: 'toyota-yaris',
      ves: { markedForExport: true, euroStatus: 'EURO 6', monthOfFirstRegistration: '2020-04' },
    }));
    await page.goto('/cars/toyota-yaris?reg=XP20YYY');
    await page.waitForLoadState('domcontentloaded');
    await openMotTab(page);

    const flags = page.locator('[data-testid="ves-risk-flags"]');
    await expect(flags).toBeVisible();
    const red = flags.locator('[data-severity="red"]');
    await expect(red.first()).toContainText(/export/i);
  });

  test('risk card appears for expired MOT', async ({ page }) => {
    await mockMot(page, motFixture({
      registration: 'EX18MOT', make: 'FORD', model: 'FOCUS', firstUsedYear: 2018,
      carSlug: 'ford-focus',
      ves: {
        motExpiryDate: isoInDays(-40),
        taxDueDate: isoInDays(100),
        monthOfFirstRegistration: '2018-06', euroStatus: 'EURO 6',
      },
    }));
    await page.goto('/cars/ford-focus?reg=EX18MOT');
    await page.waitForLoadState('domcontentloaded');
    await openMotTab(page);

    const flags = page.locator('[data-testid="ves-risk-flags"]');
    await expect(flags).toBeVisible();
    await expect(flags.locator('[data-severity="red"]')).toContainText(/MOT expired/i);
  });

  test('risk card appears for SORN declaration', async ({ page }) => {
    await mockMot(page, motFixture({
      registration: 'SR19AAA', make: 'VAUXHALL', model: 'CORSA', firstUsedYear: 2019,
      carSlug: 'vauxhall-corsa',
      taxStatus: 'SORN',
      ves: { monthOfFirstRegistration: '2019-07', euroStatus: 'EURO 6' },
    }));
    await page.goto('/cars/vauxhall-corsa?reg=SR19AAA');
    await page.waitForLoadState('domcontentloaded');
    await openMotTab(page);

    const flags = page.locator('[data-testid="ves-risk-flags"]');
    await expect(flags).toBeVisible();
    await expect(flags.locator('[data-severity="red"]').first()).toContainText(/SORN/i);
  });

  test('no risk card when vehicle is clean', async ({ page }) => {
    await mockMot(page, motFixture({
      registration: 'CL22ABC', make: 'KIA', model: 'NIRO', firstUsedYear: 2022,
      carSlug: 'kia-niro',
      ves: {
        taxDueDate: isoInDays(250),
        motExpiryDate: isoInDays(300),
        monthOfFirstRegistration: '2022-02',
        euroStatus: 'EURO 6',
      },
    }));
    await page.goto('/cars/kia-niro?reg=CL22ABC');
    await page.waitForLoadState('domcontentloaded');
    await openMotTab(page);

    await expect(page.locator('[data-testid="ves-risk-flags"]')).toHaveCount(0);
  });

  test('first-time pass rate is headline; raw rate shown as subtext when they differ', async ({ page }) => {
    await mockMot(page, {
      ...motFixture({
        registration: 'FT20PAIR', make: 'TESLA', model: 'MODEL 3', firstUsedYear: 2021,
        fuelType: 'Electric', carSlug: 'tesla-model-3',
        ves: { monthOfFirstRegistration: '2021-06' },
      }),
      passRate: 50,
      firstTimePassRate: 100,
      totalTests: 4,
      mileageHistory: [
        { date: '2025-08-11', mileage: 31973, result: 'PASSED', failureReasons: [], advisories: [], retestPassedAfterDays: null },
        { date: '2025-08-05', mileage: 31805, result: 'FAILED', failureReasons: ['Nearside rear tyre worn below 1.6mm'], advisories: [], retestPassedAfterDays: 6 },
        { date: '2024-08-21', mileage: 26763, result: 'PASSED', failureReasons: [], advisories: [], retestPassedAfterDays: null },
        { date: '2024-08-09', mileage: 26652, result: 'FAILED', failureReasons: ['Brake disc worn'], advisories: [], retestPassedAfterDays: 12 },
      ],
    });
    await page.goto('/cars/tesla-model-3?reg=FT20PAIR');
    await page.waitForLoadState('domcontentloaded');
    await openMotTab(page);

    const rate = page.locator('[data-testid="ves-pass-rate"]');
    await expect(rate).toContainText('100%');
    await expect(rate).toContainText(/raw rate 50% incl\. retests/);
  });

  test('failure reasons render under each FAILED mileage entry', async ({ page }) => {
    await mockMot(page, {
      ...motFixture({
        registration: 'FR20REA', make: 'FORD', model: 'FOCUS', firstUsedYear: 2018,
        carSlug: 'ford-focus',
        ves: { monthOfFirstRegistration: '2018-05', euroStatus: 'EURO 6' },
      }),
      passRate: 66.7,
      firstTimePassRate: 66.7,
      totalTests: 3,
      mileageHistory: [
        { date: '2025-06-10', mileage: 60000, result: 'PASSED', failureReasons: [], advisories: [], retestPassedAfterDays: null },
        { date: '2024-06-15', mileage: 48000, result: 'FAILED', failureReasons: ['Offside front brake pad worn below 1.5mm', 'Nearside headlamp aim too high'], advisories: ['Rear tyres approaching limit'], retestPassedAfterDays: null },
        { date: '2023-06-20', mileage: 36000, result: 'PASSED', failureReasons: [], advisories: [], retestPassedAfterDays: null },
      ],
    });
    await page.goto('/cars/ford-focus?reg=FR20REA');
    await page.waitForLoadState('domcontentloaded');
    await openMotTab(page);

    const history = page.locator('[data-testid="mot-mileage-history"]');
    await expect(history).toContainText(/brake pad worn/i);
    await expect(history).toContainText(/headlamp aim/i);
    await expect(history).toContainText(/no retest within the free-retest window/i);
  });

  test('retest badge appears when failed test had a free retest pass', async ({ page }) => {
    await mockMot(page, {
      ...motFixture({
        registration: 'RT20BAD', make: 'VAUXHALL', model: 'CORSA', firstUsedYear: 2019,
        carSlug: 'vauxhall-corsa',
        ves: { monthOfFirstRegistration: '2019-03', euroStatus: 'EURO 6' },
      }),
      passRate: 50,
      firstTimePassRate: 50,
      totalTests: 2,
      mileageHistory: [
        { date: '2025-05-16', mileage: 52000, result: 'PASSED', failureReasons: [], advisories: [], retestPassedAfterDays: null },
        { date: '2025-05-10', mileage: 51800, result: 'FAILED', failureReasons: ['Wiper blade not clearing screen'], advisories: [], retestPassedAfterDays: 6 },
      ],
    });
    await page.goto('/cars/vauxhall-corsa?reg=RT20BAD');
    await page.waitForLoadState('domcontentloaded');
    await openMotTab(page);

    const history = page.locator('[data-testid="mot-mileage-history"]');
    await expect(history).toContainText(/retest passed 6 days later/i);
    await expect(history).not.toContainText(/no retest within/i);
  });

  test('vehicle identity block surfaces DVLA engine + CO2', async ({ page }) => {
    await mockMot(page, motFixture({
      registration: 'ID21XYZ', make: 'HONDA', model: 'JAZZ', firstUsedYear: 2021,
      carSlug: 'honda-jazz',
      ves: {
        engineCapacity: 1498,
        co2Emissions: 102,
        monthOfFirstRegistration: '2021-06',
        euroStatus: 'EURO 6',
      },
    }));
    await page.goto('/cars/honda-jazz?reg=ID21XYZ');
    await page.waitForLoadState('domcontentloaded');
    await openMotTab(page);

    const tab = page.locator('[data-testid="mot-tab-content"]');
    await expect(tab).toContainText(/1498cc/);
    await expect(tab).toContainText(/102 g\/km/);
  });
});
