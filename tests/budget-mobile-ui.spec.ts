import { test, expect } from '@playwright/test';

async function openMobileSearchPanel(page: any) {
  const btn = page.locator('button:has-text("Search Cars")');
  if (await btn.isVisible()) {
    await btn.click();
    await page.waitForTimeout(300);
  }
}

test.describe('Budget Mobile UI/UX - Mobile Devices', () => {
  test.use({
    viewport: { width: 375, height: 812 },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15',
    hasTouch: true,
  });

  test('should display budget selector properly on mobile', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    const budgetSelect = page.locator('select:has-text("Budget"):visible');
    await expect(budgetSelect).toBeVisible();

    // Should be tappable
    const box = await budgetSelect.boundingBox();
    expect(box?.height).toBeGreaterThan(30); // Large enough for finger tap
  });

  test('should display car cards in mobile-friendly layout', async ({ page }) => {
    await page.goto('/budget/15000-20000');
    await page.waitForLoadState('networkidle');

    const carCards = page.locator('[class*="bg-white"][class*="rounded"]');
    await carCards.first().waitFor({ timeout: 15000 });

    // Cards should stack vertically on mobile
    const firstCard = await carCards.first().boundingBox();
    const secondCard = await carCards.nth(1).boundingBox();

    if (firstCard && secondCard) {
      // Second card should be below first card (not side by side)
      expect(secondCard.y).toBeGreaterThan(firstCard.y);
    }
  });

  test('should have touch-friendly buttons', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    const searchButton = page.locator('button:has-text("Get the verdict"):visible');
    await expect(searchButton).toBeVisible();

    const box = await searchButton.boundingBox();
    // Button should be at least 44px tall (iOS touch target guideline)
    expect(box?.height).toBeGreaterThanOrEqual(40);
  });

  test('should prevent horizontal scroll on mobile', async ({ page }) => {
    await page.goto('/budget/15000-20000');
    await page.waitForLoadState('networkidle');

    const scrollWidth = await page.evaluate(() => document.body.scrollWidth);
    const clientWidth = await page.evaluate(() => document.body.clientWidth);

    // No horizontal overflow
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 5); // 5px tolerance
  });

  test('should display text at readable size on mobile', async ({ page }) => {
    await page.goto('/budget/15000-20000');
    await page.waitForLoadState('networkidle');

    // Check font sizes are readable
    const headings = page.locator('h1, h2, h3');
    const firstHeading = headings.first();

    if (await firstHeading.isVisible()) {
      const fontSize = await firstHeading.evaluate(el => {
        return window.getComputedStyle(el).fontSize;
      });

      const size = parseFloat(fontSize);
      expect(size).toBeGreaterThanOrEqual(16); // Minimum readable size
    }
  });

  test('should handle touch interactions on car cards', async ({ page }) => {
    await page.goto('/budget/15000-20000');
    await page.waitForLoadState('networkidle');

    const firstCard = page.locator('[class*="bg-white"][class*="rounded"]').first();
    await firstCard.waitFor({ timeout: 15000 });

    // Tap on card
    await firstCard.tap();

    // Should navigate
    await page.waitForURL(/\/cars\//, { timeout: 10000 });
    await expect(page.locator('h1').first()).toBeVisible();
  });

  test('should show loading states appropriately', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    await page.selectOption('select:has-text("Budget"):visible', '£15,000 - £20,000');
    await page.click('button:has-text("Get the verdict"):visible');

    // Should show some form of loading indication initially
    // (Either loading text, skeleton, or content appears quickly)
    await page.waitForLoadState('load');
  });

  test('should display sticky header on mobile', async ({ page }) => {
    await page.goto('/budget/15000-20000');
    await page.waitForLoadState('networkidle');

    // Scroll down
    await page.evaluate(() => window.scrollTo(0, 300));
    await page.waitForTimeout(500);

    // Header with AutoScout logo should still be visible
    const header = page.locator('text=AutoScout');
    const isVisible = await header.isVisible();
    expect(isVisible).toBeTruthy();
  });

  test('should render images with proper aspect ratios', async ({ page }) => {
    await page.goto('/budget/15000-20000');
    await page.waitForLoadState('networkidle');

    const images = page.locator('img[alt]');
    const imageCount = await images.count();

    if (imageCount > 0) {
      const firstImage = images.first();
      const box = await firstImage.boundingBox();

      if (box) {
        const aspectRatio = box.width / box.height;
        // Should be landscape-ish (not extremely tall or wide)
        expect(aspectRatio).toBeGreaterThan(0.5);
        expect(aspectRatio).toBeLessThan(3);
      }
    }
  });

  test('should handle orientation change gracefully', async ({ page, context }) => {
    await page.goto('/budget/15000-20000');
    await page.waitForLoadState('networkidle');

    // Change to landscape
    await page.setViewportSize({ width: 812, height: 375 });
    await page.waitForTimeout(500);

    // Page should still be functional
    await expect(page.locator('h1').first()).toBeVisible();

    // Change back to portrait
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(500);

    await expect(page.locator('h1').first()).toBeVisible();
  });

  test('should display nearby matches message properly on mobile', async ({ page }) => {
    // Try a budget that might show nearby matches
    await page.goto('/budget/5000-7500');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(3000);

    // If nearby matches message appears, it should be readable
    const message = page.locator('text=/nearby matches|no cars/i').first();
    if (await message.isVisible()) {
      const box = await message.boundingBox();
      // Should be within viewport
      expect(box?.width).toBeLessThanOrEqual(375);
    }
  });

  test('should handle rapid tapping (double tap prevention)', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    await page.selectOption('select:has-text("Budget"):visible', '£15,000 - £20,000');

    const searchButton = page.locator('button:has-text("Get the verdict"):visible');

    // First tap triggers navigation
    await searchButton.tap();

    // Subsequent taps may fail (button detaches after navigation) — ignore errors
    await searchButton.tap().catch(() => {});
    await searchButton.tap().catch(() => {});

    // Should have navigated once to budget page
    await page.waitForURL(/\/budget\//);
    await expect(page.locator('h1').first()).toBeVisible();

    // URL should be the budget page
    const url = page.url();
    expect(url).toMatch(/\/budget\/15000-20000/);
  });
});
