import { test, expect } from '@playwright/test';

// Every card in every homepage carousel must navigate to a clean model-level
// URL that hits a pre-generated /cache/reports/{slug}.json file.
//
// This is the homepage-level twin of top-electric-cache.spec.ts — that test
// pins /top-electric; this one pins the four homepage carousels so a drift in
// any of them (new card added but cache not pregen'd) fails CI immediately.
//
// Carousels (section ids in pages/HomePage.tsx):
//   #top-used-cars   → "Best used cars to buy"
//   #cars-to-avoid   → "Poor performers"
//   #top-electric    → "Top electric cars to buy"
//   #best-value      → "Used cars that keep their value"

const CAROUSELS: { id: string; label: string; cardSelector: string }[] = [
  { id: 'top-used-cars', label: 'Best used cars',     cardSelector: '[data-recommended="true"], .cursor-pointer' },
  { id: 'cars-to-avoid', label: 'Poor performers',     cardSelector: '.cursor-pointer' },
  { id: 'top-electric',  label: 'Top electric cars',   cardSelector: '.cursor-pointer' },
  { id: 'best-value',    label: 'Used cars that keep value', cardSelector: '.cursor-pointer' },
];

test.describe('homepage carousels all hit pre-generated cache', () => {
  for (const { id, label } of CAROUSELS) {
    test(`${label} — first card hits /cache/reports/*.json`, async ({ page }) => {
      test.setTimeout(60_000);

      const cacheFetches: { url: string; status: number }[] = [];
      const openRouterRequests: string[] = [];
      await page.route('https://openrouter.ai/**', route => {
        openRouterRequests.push(route.request().url());
        return route.abort();
      });

      page.on('response', resp => {
        if (resp.url().includes('/cache/reports/')) {
          cacheFetches.push({ url: resp.url(), status: resp.status() });
        }
      });

      await page.goto('/');
      await page.waitForLoadState('networkidle');

      // Scope to the specific carousel section, then click its first card.
      const section = page.locator(`#${id}`);
      await section.scrollIntoViewIfNeeded();

      // First clickable card inside the carousel (excludes the "See all" tile,
      // which navigates to a list page rather than a car detail page).
      const firstCard = section.locator('[onclick], .cursor-pointer').first();
      await firstCard.click();

      await page.waitForURL(/\/cars\//, { timeout: 15_000 });
      await page.waitForTimeout(1500);

      const url = page.url();
      const slug = url.split('/cars/')[1]?.split('?')[0] ?? '';

      // Slug must not contain generation-suffix garbage.
      expect(slug, `${label}: URL had gen-suffix gunk: ${slug}`)
        .not.toMatch(/gen\d|present/);

      // The 200 must be for THIS card's slug — not an incidental 200 from a
      // different /cache/reports/*.json fetch. Match on prefix so both the
      // model-level file ({slug}.json) and generation variants the service
      // resolves first ({slug}-{gen}.json, e.g. ford-focus-mk4.json) count.
      const expectedPrefix = `/cache/reports/${slug}`;
      const hit = cacheFetches.find(
        f => f.status === 200 && new URL(f.url).pathname.startsWith(expectedPrefix)
      );
      expect(
        hit,
        `${label}: no 200 fetch for ${expectedPrefix}*.json. Attempts: ${JSON.stringify(cacheFetches)}`
      ).toBeTruthy();

      expect(openRouterRequests, `${label}: homepage car click made OpenRouter request(s): ${openRouterRequests.join(', ')}`)
        .toHaveLength(0);
    });
  }

  test('Renault Twingo E-Tech homepage card is static-cache only', async ({ page }) => {
    test.setTimeout(60_000);

    const cacheFetches: { url: string; status: number }[] = [];
    const openRouterRequests: string[] = [];

    await page.route('https://openrouter.ai/**', route => {
      openRouterRequests.push(route.request().url());
      return route.abort();
    });

    page.on('response', resp => {
      if (resp.url().includes('/cache/reports/')) {
        cacheFetches.push({ url: resp.url(), status: resp.status() });
      }
    });

    await page.goto('/');
    await page.waitForLoadState('networkidle');

    const cardText = page.getByText('Renault Twingo E-Tech', { exact: true }).first();
    await cardText.scrollIntoViewIfNeeded();
    await cardText.click();

    await page.waitForURL(/\/cars\/renault-twingo-e-tech/, { timeout: 15_000 });
    await page.waitForTimeout(1500);

    const hit = cacheFetches.find(
      f => f.status === 200 && new URL(f.url).pathname === '/cache/reports/renault-twingo-e-tech.json'
    );

    expect(
      hit,
      `Renault Twingo E-Tech did not load its static report. Attempts: ${JSON.stringify(cacheFetches)}`
    ).toBeTruthy();

    expect(openRouterRequests, `Renault Twingo E-Tech made OpenRouter request(s): ${openRouterRequests.join(', ')}`)
      .toHaveLength(0);
  });
});
