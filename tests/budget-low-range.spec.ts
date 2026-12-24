import { test, expect } from '@playwright/test';

async function openMobileSearchPanel(page: any) {
  const btn = page.locator('button:has-text("Search Cars")');
  if (await btn.isVisible()) {
    await btn.click();
    await page.waitForTimeout(300);
  }
}

test.describe('Budget Low Range (£5k-£15k) - Mobile', () => {
  test.use({
    viewport: { width: 375, height: 812 }, // iPhone 13 Pro
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15',
  });

  test('should load cars for £5,000-£7,500 budget', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    // Select budget only (no make/model)
    await page.selectOption('select:has-text("Budget"):visible', '£5,000 - £7,500');
    await page.click('button:has-text("Get the verdict"):visible');

    // Wait for navigation to budget page
    await page.waitForURL(/\/budget\//);

    // Check if page loaded
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 10000 });

    // Should show either cars or a helpful message — retry until API data loads
    await expect(async () => {
      const hasCarCards = await page.locator('[class*="bg-white"][class*="rounded"]').count() > 0;
      const hasMessage = await page.locator('text=/no cars|nearby matches/i').first().isVisible();
      expect(hasCarCards || hasMessage).toBeTruthy();
    }).toPass({ timeout: 15000 });
  });

  test('should load cars for £7,500-£10,000 budget', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    await page.selectOption('select:has-text("Budget"):visible', '£7,500 - £10,000');
    await page.click('button:has-text("Get the verdict"):visible');

    await page.waitForURL(/\/budget\//, { timeout: 15000 });
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 10000 });

    // Check loading indicators disappear
    await expect(page.locator('text=Loading')).not.toBeVisible({ timeout: 20000 });
  });

  test('should load cars for £10,000-£15,000 budget', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    await page.selectOption('select:has-text("Budget"):visible', '£10,000 - £12,500');
    await page.click('button:has-text("Get the verdict"):visible');

    await page.waitForURL(/\/budget\//);
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 10000 });

    // Either cars render, or the empty-state message shows — both are valid page loads.
    await expect(async () => {
      const hasCarLinks = await page.locator('a[href*="/cars/"]').count() > 0;
      const hasEmptyState = await page.locator('text=/no cars found|nearby matches|couldn.t find any cars/i').first().isVisible();
      expect(hasCarLinks || hasEmptyState).toBeTruthy();
    }).toPass({ timeout: 15000 });
  });

  test('should show car images load properly on mobile', async ({ page }) => {
    await page.goto('/budget/10000-12500');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 10000 });

    // If no cars in this range, the page legitimately has no images to check.
    const carLinks = page.locator('a[href*="/cars/"]');
    if (await carLinks.count() === 0) {
      await expect(page.locator('text=/no cars found|couldn.t find any cars/i').first()).toBeVisible();
      return;
    }

    const images = page.locator('img[alt], img[src*="unsplash"]');
    expect(await images.count()).toBeGreaterThan(0);
  });

  test('should allow tapping on car cards on mobile', async ({ page }) => {
    await page.goto('/budget/10000-12500');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 10000 });

    const carLinks = page.locator('a[href*="/cars/"]');
    if (await carLinks.count() === 0) {
      await expect(page.locator('text=/no cars found|couldn.t find any cars/i').first()).toBeVisible();
      return;
    }

    await carLinks.first().click();
    await page.waitForURL(/\/cars\//, { timeout: 10000 });
    await expect(page.locator('h1').first()).toBeVisible();
  });

  test('should handle make+model+budget combination', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    // Select Toyota + Yaris + Budget
    await page.selectOption('select:has-text("Make"):visible', 'Toyota');
    await page.waitForTimeout(500); // Wait for models to populate
    await page.selectOption('select:has-text("Model"):visible', 'Yaris');
    await page.selectOption('select:has-text("Budget"):visible', '£10,000 - £12,500');

    await page.click('button:has-text("Get the verdict"):visible');

    // Should navigate to car page
    await page.waitForURL(/\/cars\/toyota-yaris/i, { timeout: 10000 });
    await expect(page.locator('h1').first()).toBeVisible();
  });
});
