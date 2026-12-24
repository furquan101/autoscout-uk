import { test, expect } from '@playwright/test';

// Every card on /top-electric must navigate to a clean model-level URL
// (no generation-suffix crud) so the client-side fetch to
// /cache/reports/{slug}.json actually hits the pre-generated report.
//
// Before e8b75fb the slugify() ran against the full display name including
// "(Gen1 2023–present)" — URLs came out as /cars/smart-1-1-gen-1-2023present
// and every card missed the cache. This test catches that regression.

test('every card on /top-electric hits the pre-generated cache', async ({ page }) => {
  test.setTimeout(120_000);

  await page.goto('/top-electric');
  await page.waitForLoadState('networkidle');

  // Collect every card title on the page before we start clicking, since
  // the DOM resets each time we navigate back.
  const titles = await page.locator('p.font-bold.text-gray-900').allInnerTexts();
  expect(titles.length, 'no cards found on /top-electric').toBeGreaterThanOrEqual(8);
  const topTitles = titles.slice(0, 8);
  console.log('Testing cache hits for:', topTitles);

  const results: { title: string; url: string; cacheStatus: number | null }[] = [];

  for (const title of topTitles) {
    // Fresh listener per iteration.
    const cacheFetches: { url: string; status: number }[] = [];
    const onResp = (resp: any) => {
      if (resp.url().includes('/cache/reports/')) {
        cacheFetches.push({ url: resp.url(), status: resp.status() });
      }
    };
    page.on('response', onResp);

    await page.goto('/top-electric');
    await page.waitForLoadState('networkidle');

    // Exact-text match so we click THIS card, not a substring match.
    await page.getByText(title, { exact: true }).first().click();
    await page.waitForURL(/\/cars\//, { timeout: 10_000 });
    await page.waitForTimeout(1200);

    const url = page.url();
    const slug = url.split('/cars/')[1]?.split('?')[0] ?? '';
    const successfulHit = cacheFetches.find(f => f.status === 200);

    results.push({ title, url, cacheStatus: successfulHit?.status ?? null });

    // Hard assertions per card.
    expect(slug, `URL contained gen-suffix gunk for ${title}: ${slug}`)
      .not.toMatch(/gen\d|present/);
    expect(successfulHit, `no 200 /cache/reports/*.json fetch for ${title} — got: ${JSON.stringify(cacheFetches)}`)
      .toBeTruthy();

    page.off('response', onResp);
  }

  console.log('\nAll 8 cards verified:');
  for (const r of results) {
    console.log(`  ${r.title.padEnd(28)} → ${r.url.replace(/^https?:\/\/[^/]+/, '')}  (HTTP ${r.cacheStatus})`);
  }
});
