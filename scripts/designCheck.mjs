#!/usr/bin/env node
/**
 * Takes pictures of the app at phone and laptop size, and measures what a
 * picture can't tell you. It reports. It never fails the build.
 *
 * Usage (with the app running):
 *   npm run design:check
 *   npm run design:check -- / /cars/ford-fiesta
 *   npm run design:check -- --url http://localhost:4173 /top-cars
 *
 * Output: .design-check/
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const urlFlag = args.indexOf('--url');
const base = (urlFlag >= 0 ? args.splice(urlFlag, 2)[1] : 'http://localhost:5191').replace(/\/$/, '');
const paths = args.length ? args : ['/', '/cars/ford-fiesta', '/top-cars', '/guides/mileage', '/faq'];
const sizes = [{ name: 'phone', width: 375, height: 812 }, { name: 'laptop', width: 1440, height: 900 }];
const OUT = '.design-check';

const measure = () => {
  const shown = el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const label = el => (el.innerText || el.getAttribute('aria-label') || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
  const unique = list => [...new Set(list)];

  const textEls = [...document.querySelectorAll('body *')].filter(el =>
    !el.closest('svg') && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && shown(el));
  const controls = [...document.querySelectorAll('button, input, select, textarea, a')].filter(shown);

  return {
    'Wider than the screen': document.documentElement.scrollWidth > innerWidth + 1
      ? [`${document.documentElement.scrollWidth}px on a ${innerWidth}px screen`] : [],
    'Main headings (should be one)': (n => (n === 1 ? [] : [`${n} found`]))(
      [...document.querySelectorAll('h1')].filter(shown).length),
    'Text under 12px': unique(textEls.filter(el => parseFloat(getComputedStyle(el).fontSize) < 12)
      .map(el => `${getComputedStyle(el).fontSize} ${label(el)}`)),
    'Controls with no name': unique(controls.filter(el =>
      !label(el).replace(el.tagName, '') && !el.labels?.length && !el.title && !el.querySelector('img[alt]:not([alt=""])'))
      .map(el => el.outerHTML.slice(0, 90))),
    'Pictures that did not load': unique([...document.images].filter(img => shown(img) && img.complete && !img.naturalWidth)
      .map(img => img.alt || img.src)),
  };
};

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const results = await Promise.all(sizes.flatMap(size => paths.map(async path => {
  const page = await browser.newPage({ viewport: size, reducedMotion: 'reduce' });
  const name = `${path.replace(/^\/|\/$/g, '').replace(/[^a-z0-9]+/gi, '-') || 'home'}-${size.name}`;
  try {
    await page.goto(base + path, { waitUntil: 'load', timeout: 30_000 });
    await page.locator('h1').first().waitFor({ timeout: 15_000 }).catch(() => {});
    // Scroll through, so pictures further down load too.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 500) {
        scrollTo(0, y);
        await new Promise(done => setTimeout(done, 100));
      }
      scrollTo(0, 0);
    });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
    return { name, path, size: size.name, found: await page.evaluate(measure) };
  } catch (error) {
    return { name, path, size: size.name, error: error.message.split('\n')[0] };
  } finally {
    await page.close();
  }
})));
await browser.close();

writeFileSync(`${OUT}/findings.json`, `${JSON.stringify(results, null, 2)}\n`);
for (const { name, error, found } of results) {
  console.log(`\n${name}`);
  if (error) { console.log(`  NOT CHECKED: ${error}`); continue; }
  const faults = Object.entries(found).filter(([, list]) => list.length);
  if (!faults.length) console.log('  Nothing found');
  for (const [what, list] of faults) console.log(`  ${what}: ${list.length}, such as ${list.slice(0, 3).join(' | ')}`);
}
console.log(`\nPictures and the full list are in ${OUT}/. Now look at the pictures.`);
if (results.some(result => result.error)) process.exitCode = 1;
