import { test, expect } from '@playwright/test';

test.describe('Top Cars Page', () => {
  test('should load the top cars page', async ({ page }) => {
    await page.goto('/top-cars');
    await page.waitForLoadState('networkidle');

    await expect(page.locator('h1').first()).toContainText('Best used cars to buy', { timeout: 10000 });
  });

  test('should display a grid of car cards', async ({ page }) => {
    await page.goto('/top-cars');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1500);

    // Cards are divs with cursor-pointer in the grid
    const cards = page.locator('.cursor-pointer.group');
    const count = await cards.count();
    expect(count).toBeGreaterThanOrEqual(4);
  });

  test('should show the expanded list by manufacturer, then chronological order', async ({ page }) => {
    await page.goto('/top-cars');
    await page.waitForLoadState('networkidle');

    const cards = page.locator('[data-top-car-card="true"]');
    await expect(cards.first()).toBeVisible({ timeout: 10000 });

    const count = await cards.count();
    expect(count).toBeGreaterThanOrEqual(28);

    const order = await cards.evaluateAll(elements =>
      elements.map(element => ({
        manufacturer: element.getAttribute('data-manufacturer-name') || '',
        year: Number(element.getAttribute('data-year-start')),
      }))
    );

    expect(order).toEqual([...order].sort((a, b) => {
      const manufacturerCmp = a.manufacturer.localeCompare(b.manufacturer);
      if (manufacturerCmp !== 0) return manufacturerCmp;
      return a.year - b.year;
    }));
  });

  test('should prefer curated price ranges over generic model anchors', async ({ page }) => {
    await page.goto('/top-cars');
    await page.waitForLoadState('networkidle');

    const hondaJazzCard = page.locator('[data-top-car-card="true"]').filter({ hasText: 'Honda Jazz' }).first();
    await expect(hondaJazzCard).toBeVisible({ timeout: 10000 });
    await expect(hondaJazzCard).toContainText('£10,000-£12,500');
  });

  test('should navigate to car page when card is clicked', async ({ page }) => {
    await page.goto('/top-cars');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1500);

    // Click the first car card
    const firstCard = page.locator('.cursor-pointer.group').first();
    await expect(firstCard).toBeVisible({ timeout: 10000 });
    await firstCard.click();

    await page.waitForURL(/\/cars\//, { timeout: 15000 });
    await page.waitForLoadState('networkidle');

    await expect(page.locator('h1').first()).toBeVisible({ timeout: 10000 });
    expect(page.url()).toMatch(/\/cars\//);
  });

  test('should have a back to search button', async ({ page }) => {
    await page.goto('/top-cars');
    await page.waitForLoadState('networkidle');

    const backBtn = page.locator('button:has-text("← Back to search"), a:has-text("← Back to search")').first();
    await expect(backBtn).toBeVisible({ timeout: 10000 });

    await backBtn.click();
    await page.waitForURL(/\/$/, { timeout: 10000 });
    expect(page.url()).toMatch(/\//);
  });

  test('should show the site footer', async ({ page }) => {
    await page.goto('/top-cars');
    await page.waitForLoadState('networkidle');

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(500);

    // Footer has copyright text
    const footer = page.locator('text=© 2026 AutoScout');
    await expect(footer).toBeVisible({ timeout: 10000 });
  });
});
