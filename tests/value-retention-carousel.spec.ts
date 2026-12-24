import { expect, test } from '@playwright/test';

test.describe('value-retention homepage carousel', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'Desktop Chrome', 'homepage carousel arrows are desktop controls');
  });

  test('hides unusable left arrow and renders restrained retained-value metric', async ({ page }) => {
    await page.goto('/');

    const section = page.locator('#best-value');
    await section.scrollIntoViewIfNeeded();

    await expect(section.getByRole('heading', { name: /used cars that keep their value/i })).toBeVisible();
    await expect(section.getByText('Estimated retained value').first()).toBeVisible();
    await expect(section.getByText(/% estimated retained/i)).toHaveCount(0);
    await expect(section.getByRole('button', { name: 'Scroll value retention left' })).toHaveCount(0);

    const rightArrow = section.getByRole('button', { name: 'Scroll value retention right' });
    await expect(rightArrow).toBeVisible();
    await rightArrow.click();

    await expect(section.getByRole('button', { name: 'Scroll value retention left' })).toBeVisible();
  });
});
