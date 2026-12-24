import { test, expect } from '@playwright/test';

test.describe('Worst Cars - expand isolation', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    // Scroll to "Poor performers" section
    await page.locator('h2:has-text("Poor performers")').scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
  });

  test('only the clicked card expands, others stay collapsed', async ({ page }) => {
    const buttons = page.locator('button:has-text("Show what went wrong")');

    // Wait for at least 2 cards to be present
    await expect(buttons.first()).toBeVisible({ timeout: 10000 });
    const count = await buttons.count();
    expect(count).toBeGreaterThanOrEqual(2);

    // Click the first "Show what went wrong" button
    await buttons.first().click();
    await page.waitForTimeout(300);

    // The first card should now show "Hide what went wrong"
    const hideButtons = page.locator('button:has-text("Hide what went wrong")');
    await expect(hideButtons).toHaveCount(1);

    // All remaining cards should still show "Show what went wrong"
    const showButtons = page.locator('button:has-text("Show what went wrong")');
    await expect(showButtons).toHaveCount(count - 1);
  });

  test('clicking a second card collapses nothing — both can be open', async ({ page }) => {
    const buttons = page.locator('button:has-text("Show what went wrong")');
    await expect(buttons.first()).toBeVisible({ timeout: 10000 });
    const count = await buttons.count();

    if (count < 2) {
      test.skip();
      return;
    }

    // Expand first card
    await buttons.first().click();
    await page.waitForTimeout(200);

    // Expand second card (re-query since DOM changed)
    await page.locator('button:has-text("Show what went wrong")').first().click();
    await page.waitForTimeout(200);

    // Both should now be expanded (two "Hide" buttons)
    const hideButtons = page.locator('button:has-text("Hide what went wrong")');
    await expect(hideButtons).toHaveCount(2);
  });

  test('expanded card can be collapsed independently', async ({ page }) => {
    const buttons = page.locator('button:has-text("Show what went wrong")');
    await expect(buttons.first()).toBeVisible({ timeout: 10000 });

    // Expand first card
    await buttons.first().click();
    await page.waitForTimeout(200);

    // Collapse it
    await page.locator('button:has-text("Hide what went wrong")').first().click();
    await page.waitForTimeout(200);

    // All should be collapsed again
    const hideButtons = page.locator('button:has-text("Hide what went wrong")');
    await expect(hideButtons).toHaveCount(0);
  });
});
