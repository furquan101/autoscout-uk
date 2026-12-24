import { test, expect, type Page, type TestInfo } from '@playwright/test';

const desktopOnly = (testInfo: TestInfo) => {
  test.skip(testInfo.project.name !== 'Desktop Chrome', 'Alternative cache fallback tests run once on desktop.');
};

const verdictHeading = (page: Page) => page.locator('[data-testid="verdict-card"] h1').first();

const openRav4Alternatives = async (page: Page) => {
  await page.goto('/cars/toyota-rav4-hybrid');
  await expect(page.locator('[data-testid="verdict-card"]').first()).toBeVisible({ timeout: 10000 });
  await expect(verdictHeading(page)).toContainText(/Toyota RAV4 Hybrid/i);
  await page.locator('[data-tab="alternatives"]').click();
};

const trackGenerationRequests = (page: Page): string[] => {
  const requests: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (url.includes('/generate') || url.includes('openrouter.ai')) {
      requests.push(url);
    }
  });
  return requests;
};

test('Kia Sportage Hybrid alternative keeps hybrid URL but uses cached base report', async ({ page }, testInfo) => {
  desktopOnly(testInfo);
  const generationRequests = trackGenerationRequests(page);

  await openRav4Alternatives(page);
  await page.getByRole('button', { name: /Kia Sportage Hybrid/i }).click();

  await expect(page).toHaveURL(/\/cars\/kia-sportage-hybrid$/);
  await expect(verdictHeading(page)).toContainText(/Kia Sportage/i, { timeout: 10000 });
  await expect(verdictHeading(page)).not.toContainText(/Toyota RAV4/i);
  await page.waitForTimeout(500);

  expect(generationRequests, `Unexpected generation/OpenRouter request(s): ${generationRequests.join(', ')}`).toHaveLength(0);
});

test('Honda CR-V Hybrid alternative keeps hybrid URL but uses cached base report', async ({ page }, testInfo) => {
  desktopOnly(testInfo);
  const generationRequests = trackGenerationRequests(page);

  await openRav4Alternatives(page);
  await page.getByRole('button', { name: /Honda CR-V Hybrid/i }).click();

  await expect(page).toHaveURL(/\/cars\/honda-cr-v-hybrid$/);
  await expect(verdictHeading(page)).toContainText(/Honda CR-V/i, { timeout: 10000 });
  await expect(verdictHeading(page)).not.toContainText(/Toyota RAV4/i);
  await page.waitForTimeout(500);

  expect(generationRequests, `Unexpected generation/OpenRouter request(s): ${generationRequests.join(', ')}`).toHaveLength(0);
});

test('alternative navigation clears the old verdict while fallback cache is pending', async ({ page }, testInfo) => {
  desktopOnly(testInfo);

  await page.route('**/cache/reports/kia-sportage.json', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.fallback();
  });

  await openRav4Alternatives(page);
  await page.getByRole('button', { name: /Kia Sportage Hybrid/i }).click();

  await expect(page).toHaveURL(/\/cars\/kia-sportage-hybrid$/);
  await expect(page.getByRole('heading', { name: /Kia Sportage Hybrid/i })).toBeVisible();
  await expect(page.locator('[data-testid="verdict-card"]')).toHaveCount(0);
  await expect(verdictHeading(page)).toContainText(/Kia Sportage/i, { timeout: 10000 });
});

test('backend car-report API resolves hybrid labels to cached base reports', async ({ request }, testInfo) => {
  desktopOnly(testInfo);

  for (const { lookup, expectedMakeModel, expectedMatchedSlug } of [
    { lookup: 'kia-sportage-hybrid', expectedMakeModel: /Kia Sportage/i, expectedMatchedSlug: 'kia-sportage' },
    { lookup: 'honda-cr-v-hybrid', expectedMakeModel: /Honda CR-V/i, expectedMatchedSlug: 'honda-cr-v' },
    { lookup: 'toyota-rav4-plug-in-hybrid', expectedMakeModel: /Toyota RAV4/i, expectedMatchedSlug: 'toyota-rav4' },
  ]) {
    const response = await request.get(`http://127.0.0.1:3001/api/car-report/${lookup}`);
    expect(response.ok(), `${lookup} should resolve to a cached report`).toBe(true);
    expect(response.headers()['x-cache-hit']).toBe('true');
    expect(response.headers()['x-matched-variation']).toContain(expectedMatchedSlug);

    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.data?.verdict?.makeModel).toMatch(expectedMakeModel);
  }
});

test('backend generate API resolves plug-in hybrid labels before generation', async ({ request }, testInfo) => {
  desktopOnly(testInfo);

  const response = await request.post('http://127.0.0.1:3001/api/car-report/toyota-rav4-plug-in-hybrid/generate');
  expect(response.ok()).toBe(true);
  expect(response.headers()['x-cache-hit']).toBe('true');
  expect(response.headers()['x-matched-variation']).toContain('toyota-rav4');

  const finalLine = (await response.text())
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
    .find((line) => line.type === 'final');

  expect(finalLine?.data?.verdict?.makeModel).toMatch(/Toyota RAV4/i);
});
