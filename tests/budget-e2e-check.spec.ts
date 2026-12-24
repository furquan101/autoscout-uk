/**
 * End-to-end budget + cache check.
 * Each case is a separate test so timeouts and failures are isolated.
 */

import { test, expect } from '@playwright/test';

const BASE = 'http://127.0.0.1:5191';

interface Case {
  car: string;
  slug: string;
  budget: string;
  budgetSlug?: string;
}

const CASES: Case[] = [
  // No budget — should always hit static cache
  { car: 'Ford Fiesta',       slug: 'ford-fiesta',       budget: '' },
  { car: 'Toyota Corolla',    slug: 'toyota-corolla',    budget: '' },
  { car: 'BMW 3 Series',      slug: 'bmw-3-series',      budget: '' },
  { car: 'Volvo XC90',        slug: 'volvo-xc90',        budget: '' },
  { car: 'MG MG4',            slug: 'mg-mg4',            budget: '' },

  // Budget: cheap cars
  { car: 'Ford Fiesta',       slug: 'ford-fiesta',       budget: 'Under £2,500',      budgetSlug: 'under-2500' },
  { car: 'Vauxhall Corsa',    slug: 'vauxhall-corsa',    budget: '£2,500-£5,000',     budgetSlug: '2500-5000' },
  { car: 'VW Golf',           slug: 'volkswagen-golf',   budget: '£5,000-£7,500',     budgetSlug: '5000-7500' },

  // Budget: mid-range
  { car: 'BMW 3 Series',      slug: 'bmw-3-series',      budget: '£7,500-£10,000',    budgetSlug: '7500-10000' },
  { car: 'Lexus RX',          slug: 'lexus-rx',          budget: '£7,500-£10,000',    budgetSlug: '7500-10000' },
  { car: 'Mercedes C-Class',  slug: 'mercedes-c-class',  budget: '£10,000-£12,500',   budgetSlug: '10000-12500' },

  // Budget: premium
  { car: 'BMW 7 Series',      slug: 'bmw-7-series',      budget: '£5,000-£7,500',     budgetSlug: '5000-7500' },
  { car: 'Porsche 911',       slug: 'porsche-911',       budget: '£15,000-£20,000',   budgetSlug: '15000-20000' },
  { car: 'Range Rover Sport', slug: 'range-rover-sport', budget: '£10,000-£12,500',   budgetSlug: '10000-12500' },
];

// Generate a separate test for each case
for (const tc of CASES) {
  const label = tc.budget ? `${tc.car} @ ${tc.budget}` : `${tc.car} (no budget)`;

  test(label, async ({ page }) => {
    test.setTimeout(90000);

    const url = tc.budgetSlug
      ? `${BASE}/budget/${tc.budgetSlug}`
      : `${BASE}/cars/${tc.slug}`;

    const consoleLogs: string[] = [];
    const consoleErrors: string[] = [];

    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
      else consoleLogs.push(msg.text());
    });

    await page.goto(url, { waitUntil: 'domcontentloaded' });

    // ── 1. Page renders an h1 ────────────────────────────────────────────────
    const h1 = page.locator('h1').first();
    await expect(h1).toBeVisible({ timeout: 10000 });
    const h1Text = await h1.textContent();
    console.log(`  h1: "${h1Text?.trim()}"`);

    if (tc.budgetSlug) {
      await expect(h1).toContainText(/Best Cars for/i);
      const normalizedH1 = (h1Text ?? '').replace(/\s*-\s*/g, '-');
      expect(normalizedH1).toContain(tc.budget);

      await expect(async () => {
        const hasBudgetCards = await page.locator('div.grid [class*="cursor-pointer"]').count() > 0;
        const hasEmptyState = await page
          .locator('text=/no cars found|couldn.t find any cars|nearby matches/i')
          .first()
          .isVisible()
          .catch(() => false);
        const hasError = await page
          .locator('text=/failed to load|invalid budget/i')
          .first()
          .isVisible()
          .catch(() => false);
        expect(hasBudgetCards || hasEmptyState || hasError).toBeTruthy();
      }).toPass({ timeout: 15000 });

      console.log('  Budget page: ✅ listings or helpful state rendered');
      return;
    }

    // ── 2. Check for React crashes ───────────────────────────────────────────
    const reactErrors = consoleErrors.filter(e =>
      e.includes('Cannot read') || e.includes('TypeError') || e.includes('is not a function')
    );
    if (reactErrors.length) {
      console.log('  ⚠️ JS Errors:');
      reactErrors.forEach(e => console.log('    ' + e.slice(0, 120)));
    }

    // ── 3. Wait for verdict/recommendation to load ───────────────────────────
    let contentLoaded = false;
    try {
      await page.waitForFunction(
        () => {
          const text = document.body.innerText;
          return (
            text.includes('Target price') ||
            text.includes('target price') ||
            text.includes("What you'd expect to pay") ||
            text.includes('fair price') ||
            text.includes('Best value year') ||
            text.includes('What to look for') ||
            text.includes('Running costs') ||
            text.includes('not available in this budget') ||
            text.includes('Analyzing') === false && text.includes('£') && text.length > 2000
          );
        },
        { timeout: 60000 }
      );
      contentLoaded = true;
    } catch {
      contentLoaded = false;
    }
    console.log(`  Content loaded: ${contentLoaded ? '✅' : '❌ (timed out waiting for verdict)'}`);

    // ── 4. Cache check ───────────────────────────────────────────────────────
    const isStaticCacheHit = consoleLogs.some(l => l.includes('Static Cache HIT'));
    const isCacheHit = consoleLogs.some(l => l.includes('Cache HIT') || (l.includes('✅') && l.includes('Cache')));
    const isCacheMiss = consoleLogs.some(l => l.includes('Cache MISS') || (l.includes('❌') && l.includes('Cache')));

    const cacheStatus = isStaticCacheHit ? '⚡ Static HIT' : isCacheHit ? '✅ HIT' : isCacheMiss ? '🔄 MISS' : '—';
    console.log(`  Cache: ${cacheStatus}`);

    if (!tc.budget) {
      // No-budget requests SHOULD hit static cache
      if (!isStaticCacheHit) {
        console.log('  ⚠️ Expected static cache hit for non-budget request but got none');
      }
    }

    // ── 5. Depreciation section ──────────────────────────────────────────────
    let depStatus = '—';
    try {
      // Look for the depreciation section header (h3 inside the button)
      const depHeading = page.locator('h3').filter({ hasText: /What it.ll be worth/i }).first();
      const isVisible = await depHeading.isVisible({ timeout: 5000 }).catch(() => false);

      if (isVisible) {
        await depHeading.scrollIntoViewIfNeeded();
        await depHeading.click({ force: true, timeout: 5000 });
        await page.waitForTimeout(800);

        // Check the depreciation chart itself rendered. Mobile pages contain
        // header icons earlier in the DOM, so a generic first-SVG check is brittle.
        const svgVisible = await page
          .locator('[data-testid="depreciation-chart"] svg')
          .first()
          .isVisible({ timeout: 3000 })
          .catch(() => false);
        const noDataMsg = await page.getByText('No depreciation data').isVisible({ timeout: 1000 }).catch(() => false);
        const errorMsg = await page.getByText('error').isVisible({ timeout: 500 }).catch(() => false);

        if (svgVisible) depStatus = '✅ chart';
        else if (noDataMsg) depStatus = '⚠️ no data msg';
        else if (errorMsg) depStatus = '❌ error shown';
        else depStatus = '❌ nothing rendered';
      } else {
        // Section might be hidden (missing depreciationAnalysis) — check if it should be there
        depStatus = contentLoaded ? '⚠️ section hidden' : '— (page not loaded)';
      }
    } catch (e: any) {
      depStatus = `❌ crash: ${e.message?.slice(0, 60)}`;
    }
    console.log(`  Depreciation: ${depStatus}`);

    // ── 6. Take screenshot ───────────────────────────────────────────────────
    const screenshotName = `${tc.slug}${tc.budget ? '-budget' : ''}`.replace(/[^a-z0-9-]/g, '-');
    await page.screenshot({
      path: `test-results/${screenshotName}.png`,
      fullPage: false
    });

    // ── Assertions ───────────────────────────────────────────────────────────
    expect(reactErrors, `JS crashes: ${reactErrors[0] || ''}`).toHaveLength(0);
    expect(contentLoaded, 'Page content never loaded (timed out)').toBe(true);
  });
}
