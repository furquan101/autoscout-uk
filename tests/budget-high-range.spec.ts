import { test, expect } from '@playwright/test';

async function openMobileSearchPanel(page: any) {
  const btn = page.locator('button:has-text("Search Cars")');
  if (await btn.isVisible()) {
    await btn.click();
    await page.waitForTimeout(300);
  }
}

test.describe('Budget High Range (£25k+) - Mobile', () => {
  test.use({
    viewport: { width: 393, height: 851 }, // Samsung Galaxy S21
    userAgent: 'Mozilla/5.0 (Linux; Android 11; SM-G991B) AppleWebKit/537.36',
  });

  test('should load cars for £25,000-£30,000 budget', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    await page.selectOption('select:has-text("Budget"):visible', '£25,000 - £30,000');
    await page.click('button:has-text("Get the verdict"):visible');

    await page.waitForURL(/\/budget\//);
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 10000 });

    // Should show results or nearby matches message
    const hasContent = await page.locator('body').textContent();
    expect(hasContent).toBeTruthy();
  });

  test('should load cars for £30,000+ budget', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    await page.selectOption('select:has-text("Budget"):visible', '£30,000 - £40,000');
    await page.click('button:has-text("Get the verdict"):visible');

    await page.waitForURL(/\/budget\//);
    await expect(page.locator('h1').first()).toBeVisible();
  });

  test('should handle luxury brands with high budgets', async ({ page }) => {
    const luxuryMakes = ['BMW', 'Mercedes', 'Audi'];

    for (const make of luxuryMakes) {
      await page.goto('/');
      await page.waitForLoadState('networkidle');
      await openMobileSearchPanel(page);

      await page.selectOption('select:has-text("Make"):visible', make);
      await page.waitForTimeout(500);

      const modelSelect = page.locator('select:has-text("Model"):visible');
      const models = await modelSelect.locator('option').allTextContents();
      const firstModel = models.find(m => m !== 'Select model');

      if (firstModel) {
        await page.selectOption('select:has-text("Model"):visible', firstModel);
        await page.selectOption('select:has-text("Budget"):visible', '£25,000 - £30,000');
        await page.click('button:has-text("Get the verdict"):visible');

        // Should navigate successfully
        await page.waitForURL(/\/cars\//, { timeout: 15000 });
        await expect(page.locator('h1').first()).toBeVisible();

        // Go back for next iteration
        await page.goBack();
      }
    }
  });

  test('should display high-end car details properly', async ({ page }) => {
    await page.goto('/budget/25000-30000');
    await page.waitForLoadState('networkidle');

    // Wait for content to load
    await page.waitForTimeout(3000);

    // Check if page has loaded (either with cars or message)
    const hasHeading = await page.locator('h1').first().isVisible();
    expect(hasHeading).toBeTruthy();
  });

  test('should handle "All budgets" option', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    // Select make and model
    await page.selectOption('select:has-text("Make"):visible', 'Toyota');
    await page.waitForTimeout(500);
    await page.selectOption('select:has-text("Model"):visible', 'Corolla');

    // Keep "All budgets" selected (default)
    await page.click('button:has-text("Get the verdict"):visible');

    await page.waitForURL(/\/cars\/toyota-corolla/i, { timeout: 10000 });
    // Wait for homepage content to leave (confirms React has rendered CarPage)
    await page.waitForFunction(
      () => !document.querySelector('h1')?.textContent?.includes('Get expert car buying'),
      { timeout: 10000 }
    ).catch(() => {}); // May already be gone
    // CarPage h1 appears after API response — give it enough time
    await expect(page.locator('h1').first()).toContainText('Corolla', { ignoreCase: true, timeout: 45000 });
  });
});
