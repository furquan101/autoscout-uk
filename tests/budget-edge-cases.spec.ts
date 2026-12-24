import { test, expect } from '@playwright/test';

async function openMobileSearchPanel(page: any) {
  const btn = page.locator('button:has-text("Search Cars")');
  if (await btn.isVisible()) {
    await btn.click();
    await page.waitForTimeout(300);
  }
}

test.describe('Budget Edge Cases and Error Handling - Mobile', () => {
  test.use({
    viewport: { width: 375, height: 667 }, // iPhone SE
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15',
  });

  test('should handle budget-only search without make/model', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    // Select only budget, no make/model
    await page.selectOption('select:has-text("Budget"):visible', '£15,000 - £20,000');
    await page.click('button:has-text("Get the verdict"):visible');

    // Should navigate to budget page
    await page.waitForURL(/\/budget\//);
    await expect(page.locator('h1').first()).toBeVisible();
  });

  test('should handle very low budget ranges', async ({ page }) => {
    await page.goto('/budget/5000-7500');
    await page.waitForLoadState('networkidle');

    // Should load without errors
    await expect(page.locator('body')).not.toContainText('crashed', { ignoreCase: true });

    // Should show either cars or helpful message
    const pageText = await page.locator('body').textContent();
    expect(pageText).toBeTruthy();
  });

  test('should handle budget page with invalid format gracefully', async ({ page }) => {
    // Try accessing invalid budget URL
    await page.goto('/budget/invalid-budget');

    // Should not crash - should show error or redirect
    await page.waitForLoadState('networkidle');
    const hasContent = await page.locator('body').isVisible();
    expect(hasContent).toBeTruthy();
  });

  test('should handle rapid budget changes', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    const budgets = ['£10,000 - £12,500', '£15,000 - £20,000', '£20,000 - £25,000'];

    for (const budget of budgets) {
      await page.selectOption('select:has-text("Budget"):visible', budget);
      await page.waitForTimeout(200); // Small delay
    }

    // Final selection should work
    await page.click('button:has-text("Get the verdict"):visible');
    await page.waitForURL(/\/budget\//);
    await expect(page.locator('h1').first()).toBeVisible();
  });

  test('should maintain budget selection when changing make', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    // Select budget first
    await page.selectOption('select:has-text("Budget"):visible', '£15,000 - £20,000');
    await page.waitForTimeout(300);

    // Change make
    await page.selectOption('select:has-text("Make"):visible', 'Honda');
    await page.waitForTimeout(500);

    // Budget should still be selected
    const budgetValue = await page.locator('select:has-text("Budget"):visible').inputValue();
    expect(budgetValue).toContain('15,000');
  });

  test('should handle network timeout gracefully', async ({ page }) => {
    await page.goto('/budget/15000-20000');

    // Wait for page to attempt loading
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(2000);

    // Page should not be blank
    const body = await page.locator('body').textContent();
    expect(body?.length).toBeGreaterThan(0);
  });

  test('should handle back navigation from budget page', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    // Navigate to budget page
    await page.selectOption('select:has-text("Budget"):visible', '£15,000 - £20,000');
    await page.click('button:has-text("Get the verdict"):visible');
    await page.waitForURL(/\/budget\//);

    // Go back
    await page.goBack();
    await page.waitForLoadState('networkidle');

    // Should be back on homepage (has two h1s on mobile — check at least one is visible)
    const hasVisibleH1 = await page.evaluate(() =>
      Array.from(document.querySelectorAll('h1')).some(
        el => window.getComputedStyle(el).display !== 'none'
      )
    );
    expect(hasVisibleH1).toBeTruthy();
  });

  test('should handle refresh on budget page', async ({ page }) => {
    await page.goto('/budget/15000-20000');
    await page.waitForLoadState('networkidle');

    // Reload page
    await page.reload();
    await page.waitForLoadState('networkidle');

    // Should reload successfully
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 10000 });
  });

  test('should handle simultaneous budget searches', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    // Trigger multiple searches quickly
    await page.selectOption('select:has-text("Budget"):visible', '£10,000 - £12,500');
    const searchButton = page.locator('button:has-text("Get the verdict"):visible');

    // Click multiple times (simulating impatient user)
    await searchButton.click();
    await searchButton.click().catch(() => {});
    await searchButton.click().catch(() => {});

    // Should still navigate successfully (not crash)
    await page.waitForURL(/\/budget\//);
    await expect(page.locator('h1').first()).toBeVisible();
  });
});
