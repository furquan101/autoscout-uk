import { test, expect } from '@playwright/test';

async function openMobileSearchPanel(page: any) {
  const btn = page.locator('button:has-text("Search Cars")');
  if (await btn.isVisible()) {
    await btn.click();
    await page.waitForTimeout(300);
  }
}

test.describe('Budget Mid Range (£15k-£25k) - Mobile', () => {
  test.use({
    viewport: { width: 390, height: 844 }, // iPhone 14 Pro
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15',
  });

  test('should load cars for £15,000-£20,000 budget', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    await page.selectOption('select:has-text("Budget"):visible', '£15,000 - £20,000');
    await page.click('button:has-text("Get the verdict"):visible');

    await page.waitForURL(/\/budget\//);
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 10000 });

    // Should show cars — not.toHaveCount(0) retries automatically
    const carCards = page.locator('[class*="bg-white"][class*="rounded"]');
    await expect(carCards).not.toHaveCount(0, { timeout: 10000 });
  });

  test('should load cars for £20,000-£25,000 budget', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    await page.selectOption('select:has-text("Budget"):visible', '£20,000 - £25,000');
    await page.click('button:has-text("Get the verdict"):visible');

    await page.waitForURL(/\/budget\//);

    // Verify page loads without errors
    await expect(page.locator('body')).not.toContainText('Error', { timeout: 10000 });
    await expect(page.locator('h1').first()).toBeVisible();
  });

  test('should display car information correctly on mobile', async ({ page }) => {
    await page.goto('/budget/15000-20000');
    await page.waitForLoadState('networkidle');

    const firstCard = page.locator('[class*="bg-white"][class*="rounded"]').first();
    await firstCard.waitFor({ timeout: 15000 });

    // Check if car name is visible
    const carName = firstCard.locator('text=/[A-Z][a-z]+ [A-Z0-9]/'); // Matches "Toyota Yaris", etc.
    await expect(carName.first()).toBeVisible();

    // Check if price area is visible (could be £X,XXX, a range, or "Price on request")
    const priceArea = firstCard.locator('text=/£|Price on request|From/');
    await expect(priceArea.first()).toBeVisible();
  });

  test('should scroll smoothly on mobile', async ({ page }) => {
    await page.goto('/budget/15000-20000');
    await page.waitForLoadState('networkidle');

    // Scroll down
    await page.evaluate(() => window.scrollTo(0, 500));
    await page.waitForTimeout(500);

    // Scroll should work
    const scrollY = await page.evaluate(() => window.scrollY);
    expect(scrollY).toBeGreaterThan(0);
  });

  test('should handle mid-range budget with popular makes', async ({ context }) => {
    const makes = ['Ford', 'Volkswagen', 'BMW'];

    for (const make of makes) {
      const makePage = await context.newPage();
      try {
        await makePage.goto('/', { waitUntil: 'domcontentloaded' });
        await makePage.waitForLoadState('networkidle');
        await openMobileSearchPanel(makePage);

        await makePage.selectOption('select:has-text("Make"):visible', make);
        await makePage.waitForTimeout(500);

        // Get first available model
        const modelSelect = makePage.locator('select:has-text("Model"):visible');
        const models = await modelSelect.locator('option').allTextContents();
        const firstModel = models.find(m => m !== 'Select model');

        if (!firstModel) continue;

        await makePage.selectOption('select:has-text("Model"):visible', firstModel);
        await makePage.selectOption('select:has-text("Budget"):visible', '£15,000 - £20,000');

        await Promise.all([
          makePage.waitForURL(/\/cars\//, { timeout: 15000 }),
          makePage.click('button:has-text("Get the verdict"):visible'),
        ]);

        await expect(makePage.locator('h1').first()).toBeVisible({ timeout: 30000 });
      } finally {
        await makePage.close();
      }
    }
  });

  test('should render responsively on mobile viewport', async ({ page }) => {
    await page.goto('/budget/15000-20000');
    await page.waitForLoadState('networkidle');

    // Check viewport is mobile-friendly
    const width = await page.evaluate(() => window.innerWidth);
    expect(width).toBeLessThanOrEqual(430); // Mobile width

    // Elements should fit within viewport
    const body = await page.locator('body').boundingBox();
    expect(body?.width).toBeLessThanOrEqual(430);
  });
});
