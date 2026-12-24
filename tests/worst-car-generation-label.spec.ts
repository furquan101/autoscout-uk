import { test, expect } from '@playwright/test';

test.describe('worst-car generation labels', () => {
  test('renders short explicit generation suffixes before fault-year fallback', async ({ page }) => {
    await page.goto('/');

    const section = page.locator('#cars-to-avoid');
    await section.scrollIntoViewIfNeeded();

    await expect(section).toContainText('Renault Clio');
    await expect(section).toContainText('Clio IV 2012\u20132019');
    await expect(section).toContainText('Nissan Qashqai');
    await expect(section).toContainText('J11 2013\u20132021');
    await expect(section).not.toContainText('Clio V 2019\u2013present');
  });
});
