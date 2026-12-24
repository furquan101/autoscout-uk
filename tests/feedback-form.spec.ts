import { test, expect } from '@playwright/test';

async function openFeedbackModal(page: any) {
  await page.goto('/');
  await page.waitForLoadState('networkidle');

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(300);

  await page.click('button:has-text("Give feedback")');
  await page.waitForTimeout(300);
}

test.describe('Feedback Form Validation', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('should open the feedback modal', async ({ page }) => {
    await openFeedbackModal(page);
    await expect(page.locator('h3:has-text("Give feedback")').first()).toBeVisible({ timeout: 10000 });
  });

  test('should show error for short name', async ({ page }) => {
    await openFeedbackModal(page);

    // All fields must have content for Send to be enabled
    await page.locator('input[placeholder="Your name"]').fill('A');
    await page.locator('input[placeholder="your@email.com"]').fill('test@example.com');
    await page.locator('textarea').fill('This message is long enough to pass validation.');
    await page.waitForTimeout(2100); // clear the 2s anti-spam time check
    await page.click('button:has-text("Send")');

    await expect(page.locator('p:has-text("too short")').first()).toBeVisible({ timeout: 5000 });
  });

  test('should show error for invalid email', async ({ page }) => {
    await openFeedbackModal(page);

    await page.locator('input[placeholder="Your name"]').fill('Test User');
    const emailInput = page.locator('input[placeholder="your@email.com"]');
    await emailInput.fill('notanemail');
    await emailInput.press('Tab');

    await expect(page.locator('text=valid email address').first()).toBeVisible({ timeout: 5000 });
  });

  test('should show error for short message', async ({ page }) => {
    await openFeedbackModal(page);

    await page.locator('input[placeholder="Your name"]').fill('Test User');
    await page.locator('input[placeholder="your@email.com"]').fill('test@example.com');
    await page.locator('textarea').fill('Hi');
    await page.waitForTimeout(2100); // clear the 2s anti-spam time check
    await page.click('button:has-text("Send")');

    await expect(page.locator('p:has-text("too short")').first()).toBeVisible({ timeout: 5000 });
  });

  test('should show character counter', async ({ page }) => {
    await openFeedbackModal(page);

    await page.locator('textarea').fill('Hello, this is some test feedback text.');
    await expect(page.locator('text=/\\/2000/').first()).toBeVisible({ timeout: 5000 });
  });

  test('should block spam content', async ({ page }) => {
    await openFeedbackModal(page);

    await page.locator('input[placeholder="Your name"]').fill('Test User');
    await page.locator('input[placeholder="your@email.com"]').fill('test@example.com');
    await page.locator('textarea').fill('http://spam.com click here for great deals');
    await page.click('button:has-text("Send")');

    await expect(page.locator('text=spam').first()).toBeVisible({ timeout: 5000 });
  });

  test('should submit successfully with valid data', async ({ page }) => {
    await openFeedbackModal(page);

    await page.locator('input[placeholder="Your name"]').fill('Test User');
    await page.locator('input[placeholder="your@email.com"]').fill('test@example.com');
    await page.locator('textarea').fill('This is a test feedback message that is long enough to pass validation.');
    await page.waitForTimeout(2100); // clear the 2s anti-spam time check
    await page.click('button:has-text("Send")');

    await expect(page.locator("text=Thanks — we've got your message").first()).toBeVisible({ timeout: 10000 });
  });

  test('should close when X is clicked', async ({ page }) => {
    await openFeedbackModal(page);

    const heading = page.locator('h3:has-text("Give feedback")').first();
    await expect(heading).toBeVisible({ timeout: 10000 });

    // X button is the only button in the modal header area
    await page.locator('.fixed.inset-0 button').filter({ has: page.locator('svg') }).first().click();
    await page.waitForTimeout(300);

    await expect(heading).not.toBeVisible();
  });
});
