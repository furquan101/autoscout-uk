import { test, expect } from '@playwright/test';

test.describe('Best used cars rail — make uniqueness and honest copy', () => {
  test('no make appears twice and no card claims "No recorded reliability issues"', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/');

    const section = page.locator('#top-used-cars');
    await section.scrollIntoViewIfNeeded();
    await expect(section.locator('h3').first()).toBeVisible({ timeout: 10_000 });

    // Read every card title in the rail. Card titles are the h3s inside the
    // carousel; the section h2 is intentionally ignored.
    const titles = await section.locator('h3').allInnerTexts();
    expect(titles.length).toBeGreaterThan(0);
    expect(titles).toContain('Honda CR-V');
    expect(titles).toContain('Lexus NX');
    expect(titles).toContain('Skoda Karoq');
    expect(titles).toContain('Volkswagen Golf');
    expect(titles).not.toContain('Audi TT');
    expect(titles).not.toContain('BMW 2 Series');
    expect(titles).not.toContain('BMW 3 Series');

    const MULTI = ['Land Rover', 'Range Rover', 'Mercedes-Benz', 'Alfa Romeo'];
    const makeOf = (s: string) => MULTI.find(m => s.startsWith(m + ' ')) || s.split(' ')[0];
    const makes = titles.map(makeOf);

    const dupes = makes.filter((m, i) => makes.indexOf(m) !== i);
    expect(dupes, `duplicate makes in rail: ${JSON.stringify(dupes)} (titles: ${JSON.stringify(titles)})`).toEqual([]);
    expect(titles, `rail should be ordered by manufacturer: ${JSON.stringify(titles)}`)
      .toEqual([...titles].sort((a, b) => makeOf(a).localeCompare(makeOf(b))));

    const sectionText = await section.innerText();
    expect(sectionText).not.toContain('No recorded reliability issues');
  });
});
