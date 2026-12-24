import { useEffect } from 'react';
import { VerdictData } from '../types';

interface SEOMetaProps {
  // Generic props — use these for non-car pages
  title?: string;
  description?: string;
  canonical?: string;
  schema?: object | object[];
  // Car-specific props
  carName?: string;
  verdictData?: VerdictData;
  carSlug?: string;
  baseUrl?: string;
  imageUrl?: string;
}

/**
 * SEO Meta Tags Component
 * Dynamically updates meta tags in the document head for SEO.
 * Supports both generic pages (title/description/canonical/schema)
 * and car-specific pages (carName/verdictData/carSlug).
 */
const SEOMeta: React.FC<SEOMetaProps> = ({
  title,
  description,
  canonical,
  schema,
  carName: carNameProp,
  verdictData,
  carSlug,
  baseUrl = 'https://autoscout.fyi',
  imageUrl,
}) => {
  // Normalise carName — guard against any non-string value at runtime
  const carName = (carNameProp && typeof carNameProp === 'string') ? carNameProp : undefined;

  // Resolve title
  const resolvedTitle = title
    ? title
    : carName
    ? `${carName} Buying Guide | AutoScout — UK Used Car Analysis`
    : 'AutoScout | UK AI-Powered Used Car Buying Guide';

  // Resolve description
  const carDescription = carName
    ? verdictData
      ? `Complete ${carName} buying guide: best year ${verdictData.recommendation.bestValueYear}, ideal trim ${verdictData.recommendation.idealTrim}, target price £${verdictData.recommendation.targetPrice?.toLocaleString() || 'N/A'}, depreciation analysis, and common issues to check.`
      : `${carName} analysis and buying guide — expert insights on pricing, depreciation, reliability scores backed by DVSA MOT data, and what to check before buying.`
    : 'AutoScout uses 33 million real DVSA MOT tests to help you find the most reliable used cars, the best price to pay, and what to check before you buy.';
  const resolvedDescription = description || carDescription;
  const truncatedDescription =
    resolvedDescription.length > 160
      ? resolvedDescription.substring(0, 157) + '...'
      : resolvedDescription;

  // Resolve canonical URL
  const resolvedCanonical = canonical
    ? canonical
    : carSlug
    ? `${baseUrl}/cars/${carSlug}`
    : baseUrl;

  const ogImage = imageUrl || `${baseUrl}/og-default.jpg`;

  // Resolve keywords — use optional chaining for safety across all JS engines
  const make = (carName && typeof carName === 'string') ? carName.split(' ')[0] : '';
  const model = (carName && typeof carName === 'string') ? carName.split(' ').slice(1).join(' ') : '';
  const keywords = carName
    ? [
        carName,
        `${carName} review`,
        `${carName} buying guide`,
        `used ${carName}`,
        `${carName} UK`,
        `${carName} price`,
        `${carName} reliability`,
        `${carName} depreciation`,
        make,
        model,
        'used car guide',
        'car buying advice UK',
        'UK used cars',
      ].join(', ')
    : 'used car guide UK, car buying advice, best used cars UK, DVSA MOT data, car reliability UK, used car prices';

  useEffect(() => {
    const updateMeta = (name: string, content: string, isProperty = false) => {
      const attr = isProperty ? 'property' : 'name';
      let el = document.querySelector(`meta[${attr}="${name}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, name);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    // Title
    document.title = resolvedTitle;

    // Basic meta
    updateMeta('description', truncatedDescription);
    updateMeta('keywords', keywords);
    updateMeta('author', 'AutoScout');
    updateMeta('robots', 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1');
    updateMeta('googlebot', 'index, follow');
    updateMeta('language', 'en-GB');
    updateMeta('geo.region', 'GB');
    updateMeta('geo.placename', 'United Kingdom');

    // Open Graph
    updateMeta('og:title', resolvedTitle, true);
    updateMeta('og:description', truncatedDescription, true);
    updateMeta('og:url', resolvedCanonical, true);
    updateMeta('og:type', carName ? 'article' : 'website', true);
    updateMeta('og:site_name', 'AutoScout', true);
    updateMeta('og:locale', 'en_GB', true);
    updateMeta('og:image', ogImage, true);
    updateMeta('og:image:width', '1200', true);
    updateMeta('og:image:height', '630', true);
    updateMeta('og:image:alt', resolvedTitle, true);

    // Twitter Card
    updateMeta('twitter:card', 'summary_large_image');
    updateMeta('twitter:title', resolvedTitle);
    updateMeta('twitter:description', truncatedDescription);
    updateMeta('twitter:image', ogImage);
    updateMeta('twitter:image:alt', resolvedTitle);
    updateMeta('twitter:site', '@AutoScoutUK');

    // Canonical
    let canonicalEl = document.querySelector('link[rel="canonical"]');
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.setAttribute('href', resolvedCanonical);

    // JSON-LD structured data
    // Remove existing script tags we manage
    document.querySelectorAll('script[data-autoscout-schema]').forEach(el => el.remove());

    const schemasToInject: object[] = [];

    if (schema) {
      // Caller-supplied schema takes priority
      const arr = Array.isArray(schema) ? schema : [schema];
      schemasToInject.push(...arr);
    } else if (carName) {
      // Car-page schemas
      // No Vehicle, Offer or Review nodes: this is a buying guide, not a listing.
      // A target price is advice, not an offer, and there are no ratings to mark up.
      const articleSchema: object = {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: resolvedTitle,
        description: truncatedDescription,
        image: ogImage,
        author: { '@type': 'Organization', name: 'AutoScout', url: baseUrl },
        publisher: {
          '@type': 'Organization',
          name: 'AutoScout',
          logo: { '@type': 'ImageObject', url: `${baseUrl}/logo.png` },
        },
        datePublished: '2026-02-22',
        dateModified: new Date().toISOString().split('T')[0],
        mainEntityOfPage: { '@type': 'WebPage', '@id': resolvedCanonical },
        inLanguage: 'en-GB',
        about: { '@type': 'Thing', name: carName },
      };

      schemasToInject.push(articleSchema);
    }

    // Breadcrumb schema — auto-generate for car and guide pages
    const urlPath = resolvedCanonical.replace('https://autoscout.fyi', '');
    const segments = urlPath.split('/').filter(Boolean);

    if (segments.length >= 2) {
      const breadcrumbItems: object[] = [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: 'https://autoscout.fyi/',
        },
      ];

      if (segments[0] === 'cars' && segments[1]) {
        breadcrumbItems.push({
          '@type': 'ListItem',
          position: 2,
          name: 'Car Guides',
          item: 'https://autoscout.fyi/top-cars',
        });
        breadcrumbItems.push({
          '@type': 'ListItem',
          position: 3,
          name: carName || segments[1],
          item: resolvedCanonical,
        });
      } else if (segments[0] === 'guides' && segments[1]) {
        breadcrumbItems.push({
          '@type': 'ListItem',
          position: 2,
          name: 'Guides',
          item: 'https://autoscout.fyi/guides/reliability-data',
        });
        breadcrumbItems.push({
          '@type': 'ListItem',
          position: 3,
          name: resolvedTitle,
          item: resolvedCanonical,
        });
      }

      schemasToInject.push({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: breadcrumbItems,
      });
    }

    // Always inject Organization schema
    schemasToInject.push({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'AutoScout',
      url: baseUrl,
      logo: `${baseUrl}/logo.png`,
      description: 'AI-powered used car buying guide for the UK market',
      sameAs: [
        'https://twitter.com/AutoScoutUK',
        'https://facebook.com/AutoScoutUK',
        'https://reddit.com/r/AutoScoutUK',
        'https://instagram.com/autoscoutuk',
        'https://tiktok.com/@autoscoutuk',
      ],
    });

    schemasToInject.forEach((s, i) => {
      const scriptEl = document.createElement('script');
      scriptEl.setAttribute('type', 'application/ld+json');
      scriptEl.setAttribute('data-autoscout-schema', String(i));
      scriptEl.textContent = JSON.stringify(s);
      document.head.appendChild(scriptEl);
    });
  }, [resolvedTitle, truncatedDescription, resolvedCanonical, carName, verdictData, schema, ogImage, keywords, baseUrl]);

  return null;
};

export default SEOMeta;
