import { test, expect } from '@playwright/test';

/**
 * Tests for "See all" cards added to three homepage sections:
 * - Best used cars to buy → /top-cars
 * - Poor performers → /worst-cars
 * - Top electric cars → /top-electric
 */

test.describe('See All Cards', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
  });

  // ── Best used cars ──────────────────────────────────────────────────────────

  test('best used cars section has a See all card', async ({ page }) => {
    await page.locator('#top-used-cars').scrollIntoViewIfNeeded();
    const card = page.locator('#top-used-cars').getByText('See all →');
    await expect(card).toBeVisible({ timeout: 10000 });
  });

  test('best used cars See all card navigates to /top-cars', async ({ page }) => {
    await page.locator('#top-used-cars').scrollIntoViewIfNeeded();
    await page.getByText('See all →').first().click();
    await page.waitForURL(/\/top-cars/, { timeout: 10000 });
    expect(page.url()).toContain('/top-cars');
  });

  // ── Poor performers ─────────────────────────────────────────────────────────

  test('poor performers section has a See all card', async ({ page }) => {
    await page.locator('#cars-to-avoid').scrollIntoViewIfNeeded();
    // Wait for worstCars to load (section may start loading)
    await page.waitForTimeout(1500);
    const card = page.locator('#cars-to-avoid').getByText('See all →');
    await expect(card).toBeVisible({ timeout: 10000 });
  });

  test('poor performers See all card navigates to /worst-cars', async ({ page }) => {
    await page.locator('#cars-to-avoid').scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    await page.locator('#cars-to-avoid').getByText('See all →').click();
    await page.waitForURL(/\/worst-cars/, { timeout: 10000 });
    expect(page.url()).toContain('/worst-cars');
  });

  // ── Top electric ────────────────────────────────────────────────────────────

  test('top electric section has a See all card', async ({ page }) => {
    await page.locator('#top-electric').scrollIntoViewIfNeeded();
    const card = page.locator('#top-electric').getByText('See all →');
    await expect(card).toBeVisible({ timeout: 10000 });
  });

  test('top electric See all card navigates to /top-electric', async ({ page }) => {
    await page.locator('#top-electric').scrollIntoViewIfNeeded();
    await page.locator('#top-electric').getByText('See all →').click();
    await page.waitForURL(/\/top-electric/, { timeout: 10000 });
    expect(page.url()).toContain('/top-electric');
  });
});

test.describe('Homepage carousel card sizing', () => {
  test('poor performer cards match used and electric card width on desktop', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'Desktop Chrome', 'desktop sizing regression check');

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    const firstCardBox = async (sectionId: string) => {
      const section = page.locator(sectionId);
      await section.scrollIntoViewIfNeeded();
      const card = section.locator('.cursor-pointer.group').first();
      await expect(card).toBeVisible({ timeout: 10000 });
      const box = await card.boundingBox();
      expect(box, `${sectionId} first card should have a bounding box`).not.toBeNull();
      return box!;
    };

    const usedCard = await firstCardBox('#top-used-cars');
    const poorPerformerCard = await firstCardBox('#cars-to-avoid');
    const electricCard = await firstCardBox('#top-electric');

    expect(Math.abs(poorPerformerCard.width - usedCard.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(poorPerformerCard.width - electricCard.width)).toBeLessThanOrEqual(1);
  });
});
