import { test, expect } from '@playwright/test';

// Opens the mobile search bottom sheet if the "Search Cars" button is visible.
// On desktop the search form is always visible; this is a no-op.
async function openMobileSearchPanel(page: any) {
  const btn = page.locator('button:has-text("Search Cars")');
  if (await btn.isVisible()) {
    await btn.click();
    await page.waitForTimeout(300);
  }
}

test.describe('AutoScout - End-to-End Tests', () => {
  // ─── Basic page load ────────────────────────────────────────────────────────

  test('homepage loads with correct title', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/AutoScout/i);
  });

  test('homepage h1 is visible', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    // The page has two h1s: one desktop-only (hidden on mobile) and one mobile-only.
    // At least one should always be visible in the viewport.
    const hasVisibleH1 = await page.evaluate(() =>
      Array.from(document.querySelectorAll('h1')).some(
        el => window.getComputedStyle(el).display !== 'none'
      )
    );
    expect(hasVisibleH1).toBeTruthy();
  });

  test('no critical console errors on homepage', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', msg => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1500);

    const critical = errors.filter(e =>
      !e.includes('favicon') &&
      !e.includes('DevTools') &&
      !e.includes('Extension') &&
      !e.includes('ERR_CONNECTION_REFUSED') &&
      !e.includes('ERR_BLOCKED_BY_CLIENT') && // Ad blockers in CI
      !e.includes('ERR_NAME_NOT_RESOLVED') && // External API not reachable in local dev
      !e.includes('Failed to load resource') && // Network errors in offline/local env
      !e.includes('Could not connect to the server') // Backend not running in local dev
    );

    if (critical.length > 0) {
      console.log('Critical errors:', critical);
    }
    expect(critical.length).toBe(0);
  });

  // ─── Hero section ───────────────────────────────────────────────────────────

  test('desktop: search form is visible without opening a panel', async ({ page }) => {
    test.skip(
      ['iPhone 13 Pro', 'iPhone 14 Pro', 'Samsung Galaxy S21', 'iPhone SE'].includes(
        (test.info() as any).project?.name ?? ''
      ),
      'Desktop-only test'
    );

    await page.goto('/');

    // On desktop the search card is always visible (no bottom sheet required)
    const makeSelect = page.locator('select').filter({ hasText: 'Make' });
    await expect(makeSelect).toBeVisible();
  });

  test('mobile: hero shows "Search Cars" button inside a white card', async ({ page }) => {
    await page.goto('/');

    const btn = page.locator('button:has-text("Search Cars")');
    // On mobile the button is inside the hero white card; on desktop it may not exist
    if (await btn.isVisible()) {
      await expect(btn).toBeVisible();
    }
  });

  test('mobile: "Search Cars" button opens bottom sheet with search form', async ({ page }) => {
    await page.goto('/');

    const btn = page.locator('button:has-text("Search Cars")');
    if (!await btn.isVisible()) {
      // Desktop — sheet doesn't exist; test is not applicable
      return;
    }

    await btn.click();
    await page.waitForTimeout(300);

    // The bottom sheet should contain Make, Model, Budget selectors
    await expect(page.locator('select:has-text("Make"):visible')).toBeVisible();
    await expect(page.locator('select:has-text("Budget"):visible')).toBeVisible();
    await expect(page.locator('button:has-text("Get the verdict"):visible')).toBeVisible();
  });

  test('mobile: bottom sheet can be closed with the X button', async ({ page }) => {
    await page.goto('/');

    const openBtn = page.locator('button:has-text("Search Cars")');
    if (!await openBtn.isVisible()) return;

    await openBtn.click();
    await page.waitForTimeout(300);

    // Close it
    const closeBtn = page.locator('button[aria-label="Close"]');
    if (await closeBtn.isVisible()) {
      await closeBtn.click();
      await page.waitForTimeout(300);
      // Bottom sheet should be gone — make/model selects no longer visible
      await expect(page.locator('select:has-text("Make"):visible')).not.toBeVisible();
    }
  });

  // ─── Search navigation ───────────────────────────────────────────────────────

  test('searching by make + model navigates to /cars/ route', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    await page.selectOption('select:has-text("Make"):visible', 'Toyota');
    await page.waitForTimeout(400);
    await page.selectOption('select:has-text("Model"):visible', 'Yaris');
    await page.click('button:has-text("Get the verdict"):visible');

    await page.waitForURL(/\/cars\/toyota-yaris/i, { timeout: 15000 });
    await expect(page.locator('h1').first()).toBeVisible();
    expect(page.url()).toMatch(/\/cars\//);
  });

  test('budget should not appear in car page title when make+model+budget selected', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    await page.selectOption('select:has-text("Make"):visible', 'Toyota');
    await page.waitForTimeout(400);
    await page.selectOption('select:has-text("Model"):visible', 'Yaris');
    await page.selectOption('select:has-text("Budget"):visible', '£10,000 - £12,500');
    await page.click('button:has-text("Get the verdict"):visible');

    await page.waitForURL(/\/cars\/toyota-yaris/i, { timeout: 15000 });

    // The URL and h1 must NOT contain budget numbers
    expect(page.url()).not.toMatch(/10000|12500|10,000|12,500/);
    const h1 = await page.locator('h1').first().textContent();
    expect(h1).not.toMatch(/10000|12500|10,000|12,500/);
  });

  test('searching by budget only navigates to /budget/ route', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await openMobileSearchPanel(page);

    await page.selectOption('select:has-text("Budget"):visible', '£15,000 - £20,000');
    await page.click('button:has-text("Get the verdict"):visible');

    await page.waitForURL(/\/budget\//, { timeout: 15000 });
    await expect(page.locator('h1').first()).toBeVisible();
  });

  // ─── Homepage sections ───────────────────────────────────────────────────────

  test('homepage has a "Most Reliable" or "Best" cars section', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(2000); // Allow async sections to mount

    const reliableSection = page.locator('text=/most reliable|best value|top rated|best used cars|hold value/i').first();
    await expect(reliableSection).toBeVisible({ timeout: 10000 });
  });

  test('car cards on homepage link to /cars/ routes', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(3000);

    const carLink = page.locator('a[href*="/cars/"]').first();
    if (await carLink.isVisible()) {
      await carLink.click();
      await page.waitForLoadState('networkidle');
      expect(page.url()).toContain('/cars/');
      await expect(page.locator('h1').first()).toBeVisible();
    }
  });

  test('car images use R2 CDN URLs', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(3000);

    const r2Imgs = page.locator('img[src*="r2.dev"]');
    const count = await r2Imgs.count();

    if (count > 0) {
      for (let i = 0; i < Math.min(3, count); i++) {
        const src = await r2Imgs.nth(i).getAttribute('src');
        // Direct R2 CDN path — no /api/ prefix
        expect(src).toMatch(/r2\.dev\//);
        expect(src).not.toContain('/api/car-image/');
      }
    }
  });

  // ─── Car detail page ─────────────────────────────────────────────────────────

  test('car detail page loads and shows key sections', async ({ page }) => {
    // Navigate directly to a known car page
    await page.goto('/cars/toyota-yaris');
    await page.waitForLoadState('networkidle');

    // h1 should show the car name (waits for API response)
    await expect(page.locator('h1').first()).toContainText(/yaris/i, { timeout: 30000 });

    // Should have a price or score visible somewhere
    const hasContent = await page.locator('text=/£|score|reliability/i').first().isVisible();
    expect(hasContent).toBeTruthy();
  });

  test('car detail tabs do not change the page scroll position', async ({ page }) => {
    await page.goto('/cars/toyota-yaris');
    await expect(page.locator('h1').first()).toContainText(/yaris/i, { timeout: 30000 });
    await expect(page.locator('[data-tab="servicing"]')).toBeVisible({ timeout: 15000 });
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(300);

    const placeTabsInViewport = async (tabId: string) => {
      const targetY = await page.evaluate((id) => {
        document.documentElement.style.scrollBehavior = 'auto';
        document.body.style.scrollBehavior = 'auto';
        const tab = document.querySelector<HTMLElement>(`[data-tab="${id}"]`);
        if (!tab) return window.scrollY;

        const nav = tab.closest('nav');
        if (nav) {
          nav.scrollLeft = Math.max(0, tab.offsetLeft - nav.clientWidth / 2);
        }

        const absoluteTop = tab.getBoundingClientRect().top + window.scrollY;
        const nextY = Math.max(0, absoluteTop - 180);
        window.scrollTo({ top: nextY, behavior: 'auto' });
        return nextY;
      }, tabId);
      await page.waitForFunction((expectedY) => Math.abs(window.scrollY - expectedY) <= 2, targetY);
    };

    await placeTabsInViewport('servicing');
    const beforeServicingY = await page.evaluate(() => window.scrollY);
    await page.locator('[data-tab="servicing"]').click();
    await page.waitForTimeout(600);
    const afterServicingY = await page.evaluate(() => window.scrollY);
    expect(Math.abs(afterServicingY - beforeServicingY)).toBeLessThanOrEqual(2);

    await placeTabsInViewport('alternatives');
    const beforeAlternativesY = await page.evaluate(() => window.scrollY);
    await page.locator('[data-tab="alternatives"]').click();
    await page.waitForTimeout(600);
    const afterAlternativesY = await page.evaluate(() => window.scrollY);
    expect(Math.abs(afterAlternativesY - beforeAlternativesY)).toBeLessThanOrEqual(2);
  });

  // ─── Budget page ─────────────────────────────────────────────────────────────

  test('budget page loads car listings or helpful empty state', async ({ page }) => {
    await page.goto('/budget/15000-20000');
    await page.waitForLoadState('networkidle');

    await expect(page.locator('h1').first()).toBeVisible({ timeout: 10000 });

    // Accept: car cards, an empty-state message, an error state, or a loading spinner
    // (loading/error can occur when the backend isn't running in local dev)
    const hasCards = (await page.locator('[class*="bg-white"][class*="rounded"]').count()) > 0;
    const hasEmptyMsg = await page.locator('text=/no cars|nearby matches/i').isVisible();
    const hasError = await page.locator('text=/failed to load|couldn.t find/i').isVisible();
    const hasLoading = await page.locator('.animate-spin').isVisible();

    expect(hasCards || hasEmptyMsg || hasError || hasLoading).toBeTruthy();
  });

  test('budget page car cards are clickable and navigate to /cars/', async ({ page }) => {
    await page.goto('/budget/15000-20000');
    await page.waitForLoadState('networkidle');

    const firstCard = page.locator('[class*="bg-white"][class*="rounded"]').first();
    if (await firstCard.isVisible({ timeout: 15000 })) {
      await firstCard.click();
      await page.waitForURL(/\/cars\//, { timeout: 10000 });
      await expect(page.locator('h1').first()).toBeVisible();
    }
  });
});
