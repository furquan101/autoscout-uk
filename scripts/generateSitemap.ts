/**
 * Generate sitemap.xml for all car pages
 * Run this script after generating static pages
 */

import { writeFileSync } from 'fs';
import { join } from 'path';
import { GUIDE_CONTENT } from './markdownGuides';
import { CANONICAL_CARS, slugifyCarName } from '../utils/carSeo';

const BASE_URL = process.env.BASE_URL || 'https://autoscout.fyi';

// Popular cars that should have higher priority (top 50)
const POPULAR_CAR_NAMES = [
  'Ford Fiesta', 'Vauxhall Corsa', 'Volkswagen Golf', 'Ford Focus', 'Nissan Qashqai',
  'Vauxhall Astra', 'BMW 3 Series', 'Mercedes C-Class', 'Mini Hatch', 'Audi A3',
  'Volkswagen Polo', 'Peugeot 208', 'Toyota Yaris', 'Kia Sportage', 'Hyundai Tucson',
  'Land Rover Discovery Sport', 'Range Rover Evoque', 'BMW 1 Series', 'Audi A4', 'Mercedes A-Class',
  'Volkswagen Tiguan', 'Nissan Juke', 'Ford Puma', 'Toyota Corolla', 'Honda Civic',
  'Mazda CX-5', 'Volvo XC40', 'Skoda Octavia', 'Seat Leon', 'Peugeot 3008',
  'Tesla Model 3', 'BMW X3', 'Audi Q5', 'Mercedes GLC', 'Range Rover Sport',
  'Porsche 911', 'BMW 5 Series', 'Audi A6', 'Mercedes E-Class', 'Volkswagen Passat',
  'Kia Niro', 'Hyundai Kona', 'Ford Kuga', 'Toyota RAV4', 'Honda CR-V',
  'Skoda Karoq', 'Seat Ateca', 'Peugeot 2008', 'Renault Clio', 'Dacia Sandero'
];

interface SitemapUrl {
  loc: string;
  lastmod: string;
  changefreq: string;
  priority: string;
}

/**
 * Generate sitemap.xml with all car URLs
 */
export const generateSitemap = (outputPath: string = 'public/sitemap.xml') => {
  const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD format
  const urls: SitemapUrl[] = [];

  // Add homepage
  urls.push({
    loc: `${BASE_URL}/`,
    lastmod: today,
    changefreq: 'daily',
    priority: '1.0'
  });

  // Add guide pages and FAQ (static content pages)
  const STATIC_PAGES: Array<{ path: string; priority: string; changefreq: string }> = [
    { path: '/cars',                         priority: '0.9', changefreq: 'weekly' },
    { path: '/guides/reliability-data',      priority: '0.9', changefreq: 'monthly' },
    { path: '/guides/chinese-electric-cars', priority: '0.9', changefreq: 'monthly' },
    { path: '/guides/check-paperwork',       priority: '0.8', changefreq: 'monthly' },
    { path: '/guides/daylight-inspection',   priority: '0.8', changefreq: 'monthly' },
    { path: '/guides/mileage',               priority: '0.8', changefreq: 'monthly' },
    { path: '/guides/service-history',       priority: '0.8', changefreq: 'monthly' },
    { path: '/top-cars',                     priority: '0.8', changefreq: 'weekly' },
    { path: '/worst-cars',                   priority: '0.8', changefreq: 'weekly' },
    { path: '/top-electric',                 priority: '0.8', changefreq: 'weekly' },
    { path: '/best-value-cars',              priority: '0.8', changefreq: 'weekly' },
    { path: '/budget-recommendations',       priority: '0.7', changefreq: 'weekly' },
    { path: '/faq',                          priority: '0.7', changefreq: 'monthly' },
  ];

  // Budget band pages (prerendered with their own canonical in generateRouteHtml.ts)
  for (const band of ['under-2500', '2500-5000', '5000-7500', '7500-10000', '10000-12500', '12500-15000', '15000-20000',
    '20000-25000', '25000-30000', '30000-40000', '40000-50000', '50000-75000', 'over-75000']) {
    STATIC_PAGES.push({ path: `/budget/${band}`, priority: '0.6', changefreq: 'weekly' });
  }

  STATIC_PAGES.forEach(({ path, priority, changefreq }) => {
    urls.push({
      loc: `${BASE_URL}${path}`,
      lastmod: today,
      changefreq,
      priority,
    });
  });

  // Add all car pages (top 500)
  CANONICAL_CARS.forEach((car, index) => {
    const slug = slugifyCarName(car);
    const isPopular = POPULAR_CAR_NAMES.includes(car);
    const isTop100 = index < 100;

    urls.push({
      loc: `${BASE_URL}/cars/${slug}`,
      lastmod: today,
      changefreq: isPopular ? 'weekly' : 'monthly',
      priority: isPopular ? '0.9' : isTop100 ? '0.8' : '0.7'
    });
  });

  // Generate XML
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls.map(url => `  <url>
    <loc>${url.loc}</loc>
    <lastmod>${url.lastmod}</lastmod>
    <changefreq>${url.changefreq}</changefreq>
    <priority>${url.priority}</priority>
  </url>`).join('\n')}
</urlset>`;

  // Write to file
  const fullPath = join(process.cwd(), outputPath);
  writeFileSync(fullPath, sitemap, 'utf-8');
  console.log(`✅ Generated sitemap.xml with ${urls.length} URLs at ${fullPath}`);
  
  return urls.length;
};

export const generateMarkdownSitemap = (outputPath: string = 'public/sitemap-markdown.xml') => {
  const today = new Date().toISOString().split('T')[0];
  const urls: SitemapUrl[] = [
    {
      loc: `${BASE_URL}/faq.md`,
      lastmod: today,
      changefreq: 'monthly',
      priority: '0.6',
    },
    ...Object.keys(GUIDE_CONTENT).map((slug) => ({
      loc: `${BASE_URL}/guides/${slug}.md`,
      lastmod: today,
      changefreq: 'monthly',
      priority: '0.6',
    })),
    ...CANONICAL_CARS.map((car) => ({
      loc: `${BASE_URL}/cars/${slugifyCarName(car)}.md`,
      lastmod: today,
      changefreq: 'monthly',
      priority: '0.5',
    })),
  ];

  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(url => `  <url>
    <loc>${url.loc}</loc>
    <lastmod>${url.lastmod}</lastmod>
    <changefreq>${url.changefreq}</changefreq>
    <priority>${url.priority}</priority>
  </url>`).join('\n')}
</urlset>`;

  const fullPath = join(process.cwd(), outputPath);
  writeFileSync(fullPath, sitemap, 'utf-8');
  console.log(`✅ Generated sitemap-markdown.xml with ${urls.length} URLs at ${fullPath}`);

  return urls.length;
};

// Run if called directly
if (import.meta.url === `file://${process.argv[1]}`) {
  generateSitemap();
  generateMarkdownSitemap();
}
