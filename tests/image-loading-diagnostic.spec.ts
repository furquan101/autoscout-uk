import { test, expect, Page } from '@playwright/test';

/**
 * Image Loading Diagnostic
 * Investigates why car images are not loading consistently.
 * Checks: Supabase URLs, HTTP status codes, fallback cascade, and
 * how many images are actually visible vs showing placeholders.
 */

interface ImageRequest {
  url: string;
  status: number;
  source: 'r2' | 'gemini' | 'unsplash' | 'static' | 'other';
  duration: number;
}

async function collectImageRequests(page: Page, waitMs = 8000): Promise<ImageRequest[]> {
  const requests: ImageRequest[] = [];

  page.on('response', (response) => {
    const url = response.url();
    const contentType = response.headers()['content-type'] || '';
    if (!contentType.startsWith('image/') && !url.match(/\.(jpg|jpeg|png|webp|avif|gif|svg)(\?|$)/i)) return;

    let source: ImageRequest['source'] = 'other';
    if (url.includes('r2.dev')) source = 'r2';
    else if (url.includes('generativelanguage.googleapis.com') || url.includes('gemini')) source = 'gemini';
    else if (url.includes('unsplash.com')) source = 'unsplash';
    else if (url.startsWith('http://localhost') || url.startsWith('https://localhost') || url.includes('vercel.app/')) source = 'static';

    requests.push({
      url,
      status: response.status(),
      source,
      duration: 0,
    });
  });

  await page.waitForTimeout(waitMs);
  return requests;
}

async function countImagesLoaded(page: Page): Promise<{ loaded: number; broken: number; placeholder: number; total: number }> {
  return page.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('img'));
    let loaded = 0, broken = 0;
    imgs.forEach(img => {
      if (img.complete && img.naturalWidth > 0) loaded++;
      else if (img.complete && img.naturalWidth === 0) broken++;
    });
    // Count placeholder divs (gray gradient bg with no real image loaded)
    const placeholders = document.querySelectorAll(
      '.bg-gradient-to-br.from-gray-100.to-gray-200'
    ).length;
    return { loaded, broken, placeholder: placeholders, total: imgs.length };
  });
}

async function getSrcOfAllCarImages(page: Page) {
  return page.evaluate(() => {
    return Array.from(document.querySelectorAll('img')).map(img => ({
      src: img.src,
      naturalWidth: img.naturalWidth,
      naturalHeight: img.naturalHeight,
      complete: img.complete,
      alt: img.alt,
    }));
  });
}

// ─────────────────────────────────────────────
// Test 1: Homepage – audit all image requests
// ─────────────────────────────────────────────
test('homepage image audit – status codes and sources', async ({ page }, testInfo) => {
  const requests: ImageRequest[] = [];

  page.on('response', (response) => {
    const url = response.url();
    if (!url.match(/\.(jpg|jpeg|png|webp|avif|gif)(\?|$)/i) &&
        !(response.headers()['content-type'] || '').startsWith('image/')) return;

    let source: ImageRequest['source'] = 'other';
    if (url.includes('r2.dev')) source = 'r2';
    else if (url.includes('unsplash.com')) source = 'unsplash';
    else if (url.includes('localhost') || url.includes('vercel.app')) source = 'static';

    requests.push({ url, status: response.status(), source, duration: 0 });
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  // Wait for car cards to appear and images to settle
  await page.waitForSelector('text=Worth buying right now', { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(6000);

  await page.screenshot({ path: 'test-results/image-audit-homepage.png', fullPage: false });

  const counts = await countImagesLoaded(page);
  const imgDetails = await getSrcOfAllCarImages(page);

  // Summarise by source + status
  const supabase200 = requests.filter(r => r.source === 'r2' && r.status === 200);
  const supabase404 = requests.filter(r => r.source === 'r2' && r.status === 404);
  const supabaseOther = requests.filter(r => r.source === 'r2' && r.status !== 200 && r.status !== 404);
  const unsplash200 = requests.filter(r => r.source === 'unsplash' && r.status === 200);
  const staticReqs = requests.filter(r => r.source === 'static');

  console.log('\n=== IMAGE AUDIT: HOMEPAGE ===');
  console.log(`R2 200 OK:    ${supabase200.length}`);
  console.log(`R2 404:       ${supabase404.length}`);
  console.log(`R2 other:     ${supabaseOther.length}`);
  console.log(`Unsplash (fallback):${unsplash200.length}`);
  console.log(`Static assets:      ${staticReqs.length}`);
  console.log(`\nDOM: loaded=${counts.loaded} broken=${counts.broken} placeholder=${counts.placeholder} total-imgs=${counts.total}`);

  if (supabase404.length > 0) {
    console.log('\n--- R2 404 URLs ---');
    supabase404.forEach(r => console.log(' ', r.url.split('/').slice(-2).join('/')));
  }

  console.log('\n--- All img elements ---');
  imgDetails.forEach(img => {
    const loaded = img.complete && img.naturalWidth > 0;
    console.log(`  [${loaded ? 'OK' : 'FAIL'}] ${img.alt || '(no alt)'} → ${img.src.slice(0, 80)}`);
  });

  // Attach report to test output
  await testInfo.attach('image-audit', {
    body: JSON.stringify({ requests, counts, imgDetails }, null, 2),
    contentType: 'application/json',
  });

  // We expect at least some images to load (not 100% placeholders)
  const carCardImages = imgDetails.filter(i => i.alt && i.alt !== 'Car on scenic road' && i.alt !== 'AutoScout logo');
  const carCardsLoaded = carCardImages.filter(i => i.naturalWidth > 0).length;
  console.log(`\nCar card images loaded: ${carCardsLoaded} / ${carCardImages.length}`);
});

// ─────────────────────────────────────────────
// Test 2: Verify fallback cascade works
// ─────────────────────────────────────────────
test('fallback cascade – R2 404 should trigger unsplash fallback', async ({ page }, testInfo) => {
  const imageRequests: { url: string; status: number }[] = [];

  page.on('response', (response) => {
    const url = response.url();
    if (url.match(/\.(jpg|jpeg|png|webp|avif)(\?|$)/i) ||
        (response.headers()['content-type'] || '').startsWith('image/')) {
      imageRequests.push({ url, status: response.status() });
    }
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text=Worth buying right now', { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(8000);

  const supabase404s = imageRequests.filter(r => r.url.includes('r2.dev') && r.status === 404);
  const unsplashHits = imageRequests.filter(r => r.url.includes('unsplash'));

  console.log(`\nR2 404s: ${supabase404s.length}`);
  console.log(`Unsplash hits (fallback): ${unsplashHits.length}`);

  // If Supabase had 404s, we should see unsplash fallback requests
  if (supabase404s.length > 0) {
    console.log('Supabase had 404s – checking fallback was triggered...');
    // Each 404 should have triggered a fallback
    console.log(`Expected ~${supabase404s.length} fallback requests, got ${unsplashHits.length}`);
  }

  await page.screenshot({ path: 'test-results/image-fallback-test.png', fullPage: false });
  await testInfo.attach('image-requests', {
    body: JSON.stringify(imageRequests, null, 2),
    contentType: 'application/json',
  });
});

// ─────────────────────────────────────────────
// Test 3: Check which Supabase image URLs exist
// ─────────────────────────────────────────────
test('supabase image availability – which car images are missing', async ({ page }, testInfo) => {
  // Intercept what URLs the app generates for Supabase
  const supabaseAttempts: { url: string; status: number; carAlt: string }[] = [];

  page.on('response', (response) => {
    if (response.url().includes('r2.dev') && response.url().includes('car-images')) {
      supabaseAttempts.push({
        url: response.url(),
        status: response.status(),
        carAlt: '',
      });
    }
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text=Worth buying right now', { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(8000);

  const missing = supabaseAttempts.filter(r => r.status === 404);
  const found = supabaseAttempts.filter(r => r.status === 200);

  console.log(`\n=== SUPABASE AVAILABILITY ===`);
  console.log(`Total requests: ${supabaseAttempts.length}`);
  console.log(`Found (200):    ${found.length}`);
  console.log(`Missing (404):  ${missing.length}`);
  console.log(`Hit rate:       ${supabaseAttempts.length > 0 ? Math.round(found.length / supabaseAttempts.length * 100) : 0}%`);

  if (missing.length > 0) {
    console.log('\n--- Missing images (404) ---');
    missing.forEach(r => {
      const filename = r.url.split('/').pop();
      console.log(`  MISSING: ${filename}`);
    });
  }

  if (found.length > 0) {
    console.log('\n--- Found images (200) ---');
    found.forEach(r => {
      const filename = r.url.split('/').pop();
      console.log(`  OK: ${filename}`);
    });
  }

  await testInfo.attach('supabase-audit', {
    body: JSON.stringify({ found, missing }, null, 2),
    contentType: 'application/json',
  });
});

// ─────────────────────────────────────────────
// Test 4: Budget page image loading
// ─────────────────────────────────────────────
test('budget page image loading', async ({ page }, testInfo) => {
  const requests: { url: string; status: number }[] = [];

  page.on('response', (response) => {
    const url = response.url();
    if (url.match(/\.(jpg|jpeg|png|webp|avif)(\?|$)/i)) {
      requests.push({ url, status: response.status() });
    }
  });

  await page.goto('/budget/10000-12500', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(10000);

  const counts = await countImagesLoaded(page);
  await page.screenshot({ path: 'test-results/image-audit-budget.png', fullPage: false });

  const supabase404 = requests.filter(r => r.url.includes('r2.dev') && r.status === 404);
  const supabase200 = requests.filter(r => r.url.includes('r2.dev') && r.status === 200);
  const unsplash = requests.filter(r => r.url.includes('unsplash'));

  console.log(`\n=== BUDGET PAGE IMAGE AUDIT ===`);
  console.log(`R2 200: ${supabase200.length}`);
  console.log(`R2 404: ${supabase404.length}`);
  console.log(`Unsplash fallback: ${unsplash.length}`);
  console.log(`DOM: loaded=${counts.loaded} broken=${counts.broken} placeholder=${counts.placeholder}`);

  await testInfo.attach('budget-image-audit', {
    body: JSON.stringify({ supabase200, supabase404, unsplash, counts }, null, 2),
    contentType: 'application/json',
  });
});

// ─────────────────────────────────────────────
// Test 5: Vehicle / Car detail page
// ─────────────────────────────────────────────
test('vehicle page image loading – honda-jazz', async ({ page }, testInfo) => {
  const requests: { url: string; status: number; timing: number }[] = [];
  const start = Date.now();

  page.on('response', (response) => {
    const url = response.url();
    if (url.match(/\.(jpg|jpeg|png|webp|avif|blob)(\?|$)/i) ||
        (response.headers()['content-type'] || '').startsWith('image/') ||
        url.includes('car-image') || url.includes('scraped-images')) {
      requests.push({ url, status: response.status(), timing: Date.now() - start });
    }
  });

  await page.goto('/cars/honda-jazz', { waitUntil: 'domcontentloaded' });

  // Wait up to 15s for the image to appear (Gemini takes time)
  await page.waitForTimeout(12000);

  const counts = await countImagesLoaded(page);
  const imgDetails = await getSrcOfAllCarImages(page);

  await page.screenshot({ path: 'test-results/image-vehicle-page.png', fullPage: false });

  // Categorise
  const backendCarImage = requests.filter(r => r.url.includes('car-image') || r.url.includes('scraped-images'));
  const supabase = requests.filter(r => r.url.includes('r2.dev'));
  const blob = requests.filter(r => r.url.startsWith('blob:'));
  const unsplash = requests.filter(r => r.url.includes('unsplash'));
  const pexels = requests.filter(r => r.url.includes('pexels'));

  console.log('\n=== VEHICLE PAGE IMAGE AUDIT (honda-jazz) ===');
  console.log(`Backend /car-image/ requests: ${backendCarImage.length}`);
  backendCarImage.forEach(r => console.log(`  [${r.status}] +${r.timing}ms  ${r.url.slice(0, 100)}`));

  console.log(`Supabase storage requests:    ${supabase.length}`);
  supabase.forEach(r => console.log(`  [${r.status}] +${r.timing}ms  ${r.url.split('/').pop()}`));

  console.log(`Blob URLs created:            ${blob.length}`);
  console.log(`Unsplash fallback:            ${unsplash.length}`);
  console.log(`Pexels fallback:              ${pexels.length}`);
  console.log(`\nDOM: loaded=${counts.loaded} broken=${counts.broken} placeholder=${counts.placeholder}`);
  console.log('\n--- img elements ---');
  imgDetails.forEach(img => {
    const ok = img.complete && img.naturalWidth > 0;
    console.log(`  [${ok ? 'OK' : 'FAIL'}] ${img.src.slice(0, 100)}`);
  });

  await testInfo.attach('vehicle-page-audit', {
    body: JSON.stringify({ requests, counts, imgDetails }, null, 2),
    contentType: 'application/json',
  });
});

// ─────────────────────────────────────────────
// Test 6: Vehicle page – track full image journey
// ─────────────────────────────────────────────
test('vehicle page – full image lifecycle (supabase→fallback→gemini)', async ({ page }, testInfo) => {
  const log: string[] = [];
  const start = Date.now();
  const t = () => `+${Date.now() - start}ms`;

  page.on('request', (req) => {
    const url = req.url();
    if (url.includes('car-image') || url.includes('r2.dev') || url.includes('scraped-images') ||
        url.includes('unsplash') || url.includes('pexels') || url.startsWith('blob:')) {
      log.push(`${t()} REQUEST  ${url.slice(0, 120)}`);
    }
  });

  page.on('response', (res) => {
    const url = res.url();
    if (url.includes('car-image') || url.includes('r2.dev') || url.includes('scraped-images') ||
        url.includes('unsplash') || url.includes('pexels')) {
      log.push(`${t()} RESPONSE [${res.status()}] ${url.slice(0, 120)}`);
    }
  });

  // Track console messages from CarImage/imageService
  page.on('console', (msg) => {
    const text = msg.text();
    if (text.includes('[Image]') || text.includes('[ImageService]') || text.includes('image') || text.includes('Image')) {
      log.push(`${t()} CONSOLE  ${text.slice(0, 120)}`);
    }
  });

  await page.goto('/cars/honda-jazz', { waitUntil: 'domcontentloaded' });
  log.push(`${t()} PAGE_LOAD domcontentloaded`);

  await page.waitForTimeout(12000);
  log.push(`${t()} END`);

  const counts = await countImagesLoaded(page);
  await page.screenshot({ path: 'test-results/image-vehicle-lifecycle.png', fullPage: false });

  console.log('\n=== VEHICLE PAGE IMAGE LIFECYCLE ===');
  log.forEach(l => console.log(' ', l));
  console.log(`\nFinal state: loaded=${counts.loaded} broken=${counts.broken} placeholder=${counts.placeholder}`);

  await testInfo.attach('vehicle-lifecycle', {
    body: log.join('\n'),
    contentType: 'text/plain',
  });
});

// ─────────────────────────────────────────────
// Test 7: Timing – how long images take to appear
// ─────────────────────────────────────────────
test('image load timing – measure time to first image visible', async ({ page }) => {
  const timings: { url: string; timing: number }[] = [];
  const start = Date.now();

  page.on('response', async (response) => {
    const url = response.url();
    if ((url.includes('r2.dev') || url.includes('unsplash')) &&
        url.match(/\.(jpg|jpeg|png|webp)(\?|$)/i)) {
      timings.push({ url: url.split('/').pop() || url, timing: Date.now() - start });
    }
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text=Worth buying right now', { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(8000);

  console.log('\n=== IMAGE LOAD TIMINGS (ms after navigation) ===');
  timings.sort((a, b) => a.timing - b.timing);
  timings.forEach(t => console.log(`  ${t.timing}ms  ${t.url}`));

  if (timings.length > 0) {
    const first = timings[0].timing;
    const last = timings[timings.length - 1].timing;
    const avg = Math.round(timings.reduce((s, t) => s + t.timing, 0) / timings.length);
    console.log(`\nFirst image: ${first}ms | Last: ${last}ms | Avg: ${avg}ms`);
  } else {
    console.log('No image requests captured — likely all falling to placeholder');
  }
});
