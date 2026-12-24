import { test, expect } from '@playwright/test';

test.describe('Newsletter Modal - CarPage', () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  test.setTimeout(30000);

  const NEWSLETTER_TEST_URL = '/cars/toyota-yaris?newsletter=1';

  test('should not show immediately on page load', async ({ page }) => {
    // Clear flag — wait for networkidle so any redirect effects settle before navigating away
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => localStorage.removeItem('newsletter_shown'));

    await page.goto(NEWSLETTER_TEST_URL);
    // Use 'load' not 'networkidle' — networkidle can take >5s on CarPage (API calls)
    await page.waitForLoadState('load');

    // Check immediately — modal should not yet be visible (15s timer hasn't fired)
    await expect(page.locator('h2:has-text("Stop overpaying")')).not.toBeVisible();
  });

  // Helper: navigate to a car page with the fake clock active and localStorage cleared.
  // Pattern: clock.install → goto('/') → networkidle (lets any redirect settle) → clearLS → goto(carPage)
  // This avoids "navigation interrupted" race conditions caused by React effects on the '/' page.
  async function gotoCarPageWithClock(page: any, url = NEWSLETTER_TEST_URL) {
    await page.clock.install();
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => localStorage.removeItem('newsletter_shown'));
    await page.goto(url);
    await page.waitForLoadState('networkidle');
  }

  test('should appear after 5 seconds', async ({ page }) => {
    await gotoCarPageWithClock(page);

    // Fast-forward past the 15s trigger
    await page.clock.fastForward(16000);

    await expect(page.locator('h2:has-text("Stop overpaying")')).toBeVisible({ timeout: 5000 });
  });

  test('should close when X button is clicked', async ({ page }) => {
    await gotoCarPageWithClock(page);
    await page.clock.fastForward(16000);

    await expect(page.locator('h2:has-text("Stop overpaying")')).toBeVisible({ timeout: 5000 });

    // X button is the first button inside the modal overlay
    const closeBtn = page.locator('.fixed.inset-0 button').first();
    await closeBtn.click();
    await page.waitForTimeout(500);

    await expect(page.locator('h2:has-text("Stop overpaying")')).not.toBeVisible();
  });

  test('should close when clicking the backdrop', async ({ page }) => {
    await gotoCarPageWithClock(page);
    await page.clock.fastForward(16000);

    await expect(page.locator('h2:has-text("Stop overpaying")')).toBeVisible({ timeout: 5000 });

    // Click the backdrop (top-left corner, outside the modal card)
    await page.mouse.click(10, 10);
    await page.waitForTimeout(500);

    await expect(page.locator('h2:has-text("Stop overpaying")')).not.toBeVisible();
  });

  test('should not show again after being closed', async ({ page }) => {
    await gotoCarPageWithClock(page);
    await page.clock.fastForward(16000);

    await expect(page.locator('h2:has-text("Stop overpaying")')).toBeVisible({ timeout: 5000 });

    const closeBtn = page.locator('.fixed.inset-0 button').first();
    await closeBtn.click();
    await page.waitForTimeout(500);

    // Reload and fast-forward again — modal should NOT reappear (localStorage flag set)
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.clock.fastForward(16000);

    await expect(page.locator('h2:has-text("Stop overpaying")')).not.toBeVisible();
  });

  test('should set localStorage flag when closed', async ({ page }) => {
    await gotoCarPageWithClock(page);
    await page.clock.fastForward(16000);

    await expect(page.locator('h2:has-text("Stop overpaying")')).toBeVisible({ timeout: 5000 });

    const closeBtn = page.locator('.fixed.inset-0 button').first();
    await closeBtn.click();
    await page.waitForTimeout(500);

    const flag = await page.evaluate(() => localStorage.getItem('newsletter_shown'));
    expect(flag).toBe('1');
  });
});
