import { existsSync, readFileSync, readdirSync, statSync } from 'fs';
import { join, resolve } from 'path';

const ROOT = resolve(process.cwd());
const DIST = join(ROOT, 'dist');
const PUBLIC = join(ROOT, 'public');
const BASE_URL = process.env.SEO_BASE_URL?.replace(/\/$/, '');

type ExpectedPage = {
  path: string;
  file: string;
  titleIncludes: string;
  canonical: string;
  ogType: 'article' | 'website';
};

const pages: ExpectedPage[] = [
  {
    path: '/cars',
    file: 'cars.html',
    titleIncludes: 'All Used Car Buying Guides',
    canonical: 'https://autoscout.fyi/cars',
    ogType: 'website',
  },
  {
    path: '/cars/ford-fiesta',
    file: 'cars/ford-fiesta.html',
    titleIncludes: 'Ford Fiesta',
    canonical: 'https://autoscout.fyi/cars/ford-fiesta',
    ogType: 'article',
  },
  {
    path: '/guides/reliability-data',
    file: 'guides/reliability-data.html',
    titleIncludes: 'Reliability data',
    canonical: 'https://autoscout.fyi/guides/reliability-data',
    ogType: 'article',
  },
  {
    path: '/top-cars',
    file: 'top-cars.html',
    titleIncludes: 'Top Used Cars',
    canonical: 'https://autoscout.fyi/top-cars',
    ogType: 'website',
  },
  {
    path: '/budget-recommendations',
    file: 'budget-recommendations.html',
    titleIncludes: 'Used Car Recommendations by Budget',
    canonical: 'https://autoscout.fyi/budget-recommendations',
    ogType: 'website',
  },
  {
    path: '/budget/5000-7500',
    file: 'budget/5000-7500.html',
    titleIncludes: 'Best Used Cars for £5,000 - £7,500',
    canonical: 'https://autoscout.fyi/budget/5000-7500',
    ogType: 'website',
  },
  {
    path: '/faq',
    file: 'faq.html',
    titleIncludes: 'Used Car Buying FAQ',
    canonical: 'https://autoscout.fyi/faq',
    ogType: 'article',
  },
];

const fail = (message: string): never => {
  throw new Error(message);
};

const assert = (condition: unknown, message: string): void => {
  if (!condition) fail(message);
};

const matchAttr = (html: string, pattern: RegExp, label: string): string => {
  const match = html.match(pattern);
  if (!match?.[1]) fail(`Missing ${label}`);
  return match[1];
};

const readPngDimensions = (bytes: Uint8Array): { width: number; height: number } => {
  const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  pngSignature.forEach((byte, index) => {
    assert(bytes[index] === byte, 'logo.png is not a valid PNG');
  });

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    width: view.getUint32(16, false),
    height: view.getUint32(20, false),
  };
};

const verifyHtml = (html: string, expected: ExpectedPage, source: string): void => {
  const title = matchAttr(html, /<title>([^<]+)<\/title>/, `${source} title`);
  const description = matchAttr(html, /<meta name="description" content="([^"]+)"/, `${source} description`);
  const canonical = matchAttr(html, /<link rel="canonical" href="([^"]+)"/, `${source} canonical`);
  const ogUrl = matchAttr(html, /<meta property="og:url" content="([^"]+)"/, `${source} og:url`);
  const ogType = matchAttr(html, /<meta property="og:type" content="([^"]+)"/, `${source} og:type`);

  assert(title.includes(expected.titleIncludes), `${source} title should include "${expected.titleIncludes}", got "${title}"`);
  assert(description.length > 40, `${source} description is unexpectedly short`);
  assert(canonical === expected.canonical, `${source} canonical should be ${expected.canonical}, got ${canonical}`);
  assert(ogUrl === expected.canonical, `${source} og:url should be ${expected.canonical}, got ${ogUrl}`);
  assert(ogType === expected.ogType, `${source} og:type should be ${expected.ogType}, got ${ogType}`);
  assert(!html.includes('<link rel="canonical" href="https://autoscout.fyi/"'), `${source} still contains homepage canonical`);
  assert(html.includes('data-autoscout-static-fallback'), `${source} should include static fallback body content`);
  // Google retired the sitelinks search box; the old SearchAction pointed at
  // /cars/{search_term_string}, which Googlebot crawled as a 404.
  assert(!html.includes('SearchAction') && !html.includes('search_term_string'), `${source} should not contain a SearchAction`);
};

const verifySitemap = (xml: string, source: string): void => {
  const locs = extractLocs(xml);
  assert(new Set(locs).size === locs.length, `${source} should not contain duplicate URLs`);
  assert(xml.includes('<loc>https://autoscout.fyi/cars</loc>'), `${source} is missing all-cars index URL`);
  assert(xml.includes('<loc>https://autoscout.fyi/cars/ford-fiesta</loc>'), `${source} is missing Ford Fiesta clean URL`);
  assert(xml.includes('<loc>https://autoscout.fyi/guides/reliability-data</loc>'), `${source} is missing reliability guide clean URL`);
  assert(!xml.includes('.html</loc>'), `${source} should not contain .html URLs`);
};

const extractLocs = (xml: string): string[] =>
  Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g)).map((match) => match[1]);

const verifyMarkdownSitemap = (xml: string, source: string): void => {
  const locs = extractLocs(xml);
  assert(new Set(locs).size === locs.length, `${source} should not contain duplicate URLs`);
  assert(locs.length > 500, `${source} should contain the Markdown URL set`);
  assert(locs.includes('https://autoscout.fyi/cars/ford-fiesta.md'), `${source} is missing Ford Fiesta markdown URL`);
  assert(locs.includes('https://autoscout.fyi/guides/reliability-data.md'), `${source} is missing reliability markdown URL`);
  assert(locs.includes('https://autoscout.fyi/faq.md'), `${source} is missing FAQ markdown URL`);
  locs.forEach((loc) => assert(loc.endsWith('.md'), `${source} contains non-markdown URL ${loc}`));
};

const walkFiles = (dir: string, out: string[] = []): string[] => {
  readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(path, out);
    else out.push(path);
  });
  return out;
};

const verifyMarkdownLinks = (rootDir: string): void => {
  const carsDir = join(rootDir, 'cars');
  const existingCarMarkdown = new Set(
    readdirSync(carsDir)
      .filter((file) => file.endsWith('.md'))
      .map((file) => file.replace(/\.md$/, '')),
  );

  const linkedSlugs = new Set<string>();
  walkFiles(rootDir)
    .filter((file) => file.endsWith('.md') || file.endsWith('llms.txt') || file.endsWith('llms-full.txt'))
    .forEach((file) => {
      const text = readFileSync(file, 'utf-8');
      Array.from(text.matchAll(/https:\/\/autoscout\.fyi\/cars\/([a-z0-9-]+)\.md/g)).forEach((match) => {
        linkedSlugs.add(match[1]);
      });
    });

  const missing = Array.from(linkedSlugs).filter((slug) => !existingCarMarkdown.has(slug));
  assert(missing.length === 0, `Markdown files link to missing car markdown pages: ${missing.slice(0, 10).join(', ')}`);
};

const verifyPngBytes = (bytes: Uint8Array, source: string): void => {
  const { width, height } = readPngDimensions(bytes);
  assert(width >= 112 && height >= 112, `${source} must be at least 112x112, got ${width}x${height}`);
};

const verifyLocal = (): void => {
  const vercelConfig = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf-8'));
  assert(vercelConfig.cleanUrls === true, 'vercel.json must set cleanUrls: true');
  assert(vercelConfig.trailingSlash === false, 'vercel.json must set trailingSlash: false');
  assert(
    vercelConfig.rewrites?.some((rewrite: { source: string; destination: string }) =>
      rewrite.source === '/(.*)' && rewrite.destination === '/index',
    ),
    'vercel.json must keep the SPA fallback rewrite to /index',
  );

  pages.forEach((page) => {
    const path = join(DIST, page.file);
    assert(existsSync(path), `Missing generated route HTML: ${path}`);
    verifyHtml(readFileSync(path, 'utf-8'), page, path);
  });

  ['public', 'dist'].forEach((dirName) => {
    const logoPath = join(dirName === 'public' ? PUBLIC : DIST, 'logo.png');
    assert(existsSync(logoPath), `Missing ${dirName}/logo.png`);
    assert(statSync(logoPath).size > 0, `${dirName}/logo.png is empty`);
    verifyPngBytes(readFileSync(logoPath), logoPath);
  });

  verifySitemap(readFileSync(join(PUBLIC, 'sitemap.xml'), 'utf-8'), 'public/sitemap.xml');
  verifyMarkdownSitemap(readFileSync(join(PUBLIC, 'sitemap-markdown.xml'), 'utf-8'), 'public/sitemap-markdown.xml');
  const homeMarkdown = join(PUBLIC, 'index.md');
  assert(existsSync(homeMarkdown), 'Missing public/index.md homepage markdown');
  assert(readFileSync(homeMarkdown, 'utf-8').startsWith('# AutoScout'), 'Homepage markdown should start with its title');
  verifyMarkdownLinks(PUBLIC);
  if (existsSync(join(DIST, 'sitemap.xml'))) {
    verifySitemap(readFileSync(join(DIST, 'sitemap.xml'), 'utf-8'), 'dist/sitemap.xml');
  }
  if (existsSync(join(DIST, 'sitemap-markdown.xml'))) {
    verifyMarkdownSitemap(readFileSync(join(DIST, 'sitemap-markdown.xml'), 'utf-8'), 'dist/sitemap-markdown.xml');
  }
};

const fetchText = async (path: string, init?: RequestInit): Promise<{ response: Response; text: string }> => {
  if (!BASE_URL) fail('SEO_BASE_URL is required for live verification');
  const response = await fetch(`${BASE_URL}${path}`, init);
  return { response, text: await response.text() };
};

const verifyRedirect = async (path: string, expectedLocation: string): Promise<void> => {
  const { response } = await fetchText(path, { redirect: 'manual' });
  assert([301, 302, 307, 308].includes(response.status), `${path} should redirect, got ${response.status}`);
  const location = response.headers.get('location') || '';
  assert(location === expectedLocation || location === `${BASE_URL}${expectedLocation}`, `${path} should redirect to ${expectedLocation}, got ${location}`);
};

const verifyLive = async (): Promise<void> => {
  for (const page of pages) {
    const { response, text } = await fetchText(page.path, {
      headers: { accept: 'text/html' },
    });
    assert(response.status === 200, `${page.path} should return 200, got ${response.status}`);
    assert((response.headers.get('content-type') || '').includes('text/html'), `${page.path} should return HTML`);
    verifyHtml(text, page, `${BASE_URL}${page.path}`);
  }

  await verifyRedirect('/cars/ford-fiesta.html', '/cars/ford-fiesta');
  await verifyRedirect('/cars/ford-fiesta/', '/cars/ford-fiesta');
  await verifyRedirect('/cars/vw-id4', '/cars/volkswagen-id4');
  await verifyRedirect('/cars/mercedes-benz-c-class.md', '/cars/mercedes-c-class.md');

  const markdown = await fetchText('/cars/ford-fiesta', {
    headers: { accept: 'text/markdown' },
  });
  assert(markdown.response.status === 200, 'Markdown route should return 200');
  assert(markdown.text.startsWith('# Ford Fiesta'), 'Markdown route should return the Ford Fiesta markdown twin');

  const homepageMarkdown = await fetchText('/', {
    headers: { accept: 'text/markdown' },
  });
  assert(homepageMarkdown.response.status === 200, 'Homepage Markdown route should return 200');
  assert((homepageMarkdown.response.headers.get('content-type') || '').includes('text/markdown'), 'Homepage Markdown route should return text/markdown');
  assert(homepageMarkdown.text.startsWith('# AutoScout'), 'Homepage Markdown route should return the homepage markdown twin');

  const markdownFile = await fetchText('/cars/ford-fiesta.md');
  assert(markdownFile.response.status === 200, 'Existing Markdown file should return 200');
  assert((markdownFile.response.headers.get('content-type') || '').includes('text/markdown'), 'Existing Markdown file should return text/markdown');

  const unknownCar = await fetchText('/cars/not-a-real-car');
  assert(unknownCar.response.status === 404, `Unknown car should return 404, got ${unknownCar.response.status}`);
  const unknownMarkdown = await fetchText('/cars/not-a-real-car.md');
  assert(unknownMarkdown.response.status === 404, `Unknown car markdown should return 404, got ${unknownMarkdown.response.status}`);

  if (!BASE_URL) fail('SEO_BASE_URL is required for live verification');
  const logoResponse = await fetch(`${BASE_URL}/logo.png`);
  assert(logoResponse.status === 200, `/logo.png should return 200, got ${logoResponse.status}`);
  assert((logoResponse.headers.get('content-type') || '').includes('image/png'), '/logo.png should return image/png');
  verifyPngBytes(new Uint8Array(await logoResponse.arrayBuffer()), `${BASE_URL}/logo.png`);

  const sitemap = await fetchText('/sitemap.xml');
  assert(sitemap.response.status === 200, `/sitemap.xml should return 200, got ${sitemap.response.status}`);
  verifySitemap(sitemap.text, `${BASE_URL}/sitemap.xml`);

  const markdownSitemap = await fetchText('/sitemap-markdown.xml');
  assert(markdownSitemap.response.status === 200, `/sitemap-markdown.xml should return 200, got ${markdownSitemap.response.status}`);
  verifyMarkdownSitemap(markdownSitemap.text, `${BASE_URL}/sitemap-markdown.xml`);
};

const main = async (): Promise<void> => {
  if (BASE_URL) {
    await verifyLive();
    console.log(`[seo] live verification passed for ${BASE_URL}`);
    return;
  }

  verifyLocal();
  console.log('[seo] local verification passed');
};

main().catch((error) => {
  console.error(`[seo] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
