import { rewrite, next } from '@vercel/edge';
import { canonicalizeCarSlug } from './utils/carSeo';

export const config = {
  matcher: [
    '/cars/(.*)',
    '/((?!api/|cache/|assets/|images/|logos/|_vercel|sitemap\\.xml|sitemap-markdown\\.xml|robots\\.txt|llms\\.txt|llms-full\\.txt|favicon\\.|.*\\.(?:html|png|jpg|jpeg|gif|svg|webp|avif|ico|css|js|map|mp4|webm|woff|woff2|ttf|otf|eot|md|json|txt)).*)',
  ],
};

const BOT_UA = /GPTBot|ChatGPT-User|OAI-SearchBot|ClaudeBot|Claude-Web|anthropic-ai|PerplexityBot|Perplexity-User|YouBot|cohere-ai|Google-Extended|Applebot-Extended|Amazonbot|Bytespider|Meta-ExternalAgent|Meta-ExternalFetcher|MistralAI-User|CCBot/i;

const notFound = () =>
  new Response('Not found', {
    status: 404,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=0, must-revalidate',
    },
  });

const handleCarRoute = (url: URL): Response | undefined => {
  const cleanPath = url.pathname.replace(/\/+$/, '');
  if ((url.pathname === '/cars/' || url.pathname.startsWith('/cars/')) && url.pathname !== cleanPath) {
    const target = new URL(cleanPath || '/cars', url);
    target.search = url.search;
    return Response.redirect(target, 308);
  }

  if (cleanPath === '/cars') return undefined;

  const match = cleanPath.match(/^\/cars\/([^/]+?)(\.md|\.html)?$/);
  if (!match) {
    return url.pathname.startsWith('/cars/') ? notFound() : undefined;
  }

  let requestedSlug: string;
  try {
    requestedSlug = decodeURIComponent(match[1]).toLowerCase();
  } catch {
    return notFound();
  }
  const extension = match[2];
  const isMarkdown = extension === '.md';
  const canonicalSlug = canonicalizeCarSlug(requestedSlug);
  if (!canonicalSlug) return notFound();

  const canonicalPath = `/cars/${canonicalSlug}${isMarkdown ? '.md' : ''}`;
  if (cleanPath !== canonicalPath) {
    const target = new URL(canonicalPath, url);
    target.search = url.search;
    return Response.redirect(target, 308);
  }

  return undefined;
};

export default function middleware(request: Request): Response | undefined {
  const url = new URL(request.url);
  const path = url.pathname;

  // Discovery endpoints carry their own machine-readable representation and
  // content type. Never apply the generic Markdown negotiation to them.
  if (path.startsWith('/.well-known/')) {
    return next();
  }

  const carResponse = handleCarRoute(url);
  if (carResponse) return carResponse;

  if (
    path === '/sitemap.xml' ||
    path === '/sitemap-markdown.xml' ||
    path.endsWith('.md') ||
    path === '/llms.txt' ||
    path === '/llms-full.txt'
  ) {
    return next();
  }

  const accept = request.headers.get('accept') || '';
  const ua = request.headers.get('user-agent') || '';
  const formatParam = url.searchParams.get('format');

  const wantsMarkdown =
    formatParam === 'md' ||
    accept.includes('text/markdown') ||
    BOT_UA.test(ua);

  if (!wantsMarkdown) {
    return next();
  }

  if (path === '/') {
    return rewrite(new URL('/index.md', url));
  }

  const cleanPath = path.replace(/\/$/, '');
  const target = new URL(`${cleanPath}.md`, url);
  target.search = '';
  return rewrite(target);
}
