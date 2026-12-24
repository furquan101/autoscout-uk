import { test, expect, type Locator } from '@playwright/test';

const IONIQ_ELECTRIC_IMAGE = 'hyundai_ioniq_electric_parkers.webp';
const IONIQ_GENERIC_IMAGE = 'hyundai_ioniq.webp';
const IONIQ_AE_IMAGE = 'hyundai_ioniq_ae.webp';

const expectIoniqElectricImage = async (img: Locator) => {
  await expect(img).toBeVisible({ timeout: 10_000 });
  await expect.poll(async () => (await img.getAttribute('src')) || '', {
    timeout: 10_000,
  }).toContain(IONIQ_ELECTRIC_IMAGE);

  const src = (await img.getAttribute('src')) || '';
  expect(src).not.toContain(IONIQ_GENERIC_IMAGE);
  expect(src).not.toContain(IONIQ_AE_IMAGE);
  return src;
};

test('Hyundai IONIQ card and detail hero use the electric image', async ({ page }) => {
  await page.goto('/');
  await page.waitForLoadState('networkidle');

  const section = page.locator('#top-used-cars');
  await section.scrollIntoViewIfNeeded();

  const card = section.locator('.cursor-pointer.group').filter({ hasText: 'Hyundai IONIQ' }).first();
  await expect(card).toBeVisible({ timeout: 10_000 });

  const cardSrc = await expectIoniqElectricImage(card.locator('img').first());

  await card.click();
  await page.waitForURL(/\/cars\/hyundai-ioniq/, { timeout: 15_000 });
  await expect(page.locator('h1').first()).toContainText('Hyundai IONIQ Electric', { timeout: 20_000 });

  const heroImage = page.locator('main section').first().locator('img').first();
  const heroSrc = await expectIoniqElectricImage(heroImage);

  expect(heroSrc).toBe(cardSrc);
});
