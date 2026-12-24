import { createHash } from 'crypto';
import { existsSync, readFileSync } from 'fs';
import { join, resolve } from 'path';

const ROOT = resolve(process.cwd());
const PUBLIC = join(ROOT, 'public');
const WELL_KNOWN = join(PUBLIC, '.well-known');

const fail = (message: string): never => {
  throw new Error(message);
};

const assert = (condition: unknown, message: string): void => {
  if (!condition) fail(message);
};

const readJson = <T>(path: string): T => {
  assert(existsSync(path), `Missing discovery file: ${path}`);
  return JSON.parse(readFileSync(path, 'utf-8')) as T;
};

type ApiCatalog = {
  linkset?: Array<{
    anchor?: string;
    link?: Array<{ href?: string; rel?: string }>;
  }>;
};

type AiCatalog = {
  specVersion?: string;
  host?: { displayName?: string; identifier?: string };
  entries?: Array<{
    identifier?: string;
    displayName?: string;
    type?: string;
    url?: string;
    data?: unknown;
    representativeQueries?: string[];
  }>;
};

type SkillsIndex = {
  $schema?: string;
  skills?: Array<{
    name?: string;
    type?: string;
    description?: string;
    url?: string;
    digest?: string;
  }>;
};

const verifyApiCatalog = (): void => {
  const catalog = readJson<ApiCatalog>(join(WELL_KNOWN, 'api-catalog'));
  assert(catalog.linkset?.length, 'API catalog must contain a linkset entry');

  const entry = catalog.linkset![0];
  assert(entry.anchor?.startsWith('https://'), 'API catalog anchor must be an absolute HTTPS URL');
  const relations = new Set(entry.link?.map((link) => link.rel));
  ['service-desc', 'service-doc', 'status'].forEach((relation) =>
    assert(relations.has(relation), `API catalog must include a ${relation} link relation`),
  );
};

const verifyAiCatalog = (): void => {
  const catalog = readJson<AiCatalog>(join(WELL_KNOWN, 'ai-catalog.json'));
  assert(catalog.specVersion === '1.0', 'AI catalog must declare specVersion 1.0');
  assert(catalog.host?.displayName, 'AI catalog host must include displayName');
  assert(catalog.host?.identifier, 'AI catalog host must include identifier');
  assert(catalog.entries?.length, 'AI catalog must include entries');

  catalog.entries!.forEach((entry, index) => {
    assert(/^urn:air:autoscout\.fyi:[a-z0-9._-]+:[a-z0-9._-]+$/i.test(entry.identifier || ''), `AI catalog entry ${index} has an invalid identifier`);
    assert(Boolean(entry.displayName), `AI catalog entry ${index} is missing displayName`);
    assert(/^[^\s/]+\/[^\s/]+/.test(entry.type || ''), `AI catalog entry ${index} has an invalid media type`);
    assert(Boolean(entry.url) !== Boolean(entry.data), `AI catalog entry ${index} must include exactly one of url or data`);
    assert((entry.representativeQueries?.length || 0) >= 2 && (entry.representativeQueries?.length || 0) <= 5, `AI catalog entry ${index} must include 2-5 representative queries`);
  });
};

const verifySkillsIndex = (): void => {
  const index = readJson<SkillsIndex>(join(WELL_KNOWN, 'agent-skills', 'index.json'));
  assert(index.$schema === 'https://schemas.agentskills.io/discovery/0.2.0/schema.json', 'Skills index must declare the Agent Skills Discovery v0.2.0 schema');
  assert(index.skills?.length, 'Skills index must include at least one skill');

  index.skills!.forEach((skill, index) => {
    assert(/^[a-z0-9-]+$/.test(skill.name || ''), `Skill ${index} has an invalid name`);
    assert(skill.type === 'skill-md', `Skill ${index} must be a skill-md artifact`);
    assert(Boolean(skill.description), `Skill ${index} is missing a description`);
    assert(skill.url?.startsWith('https://autoscout.fyi/'), `Skill ${index} must use an AutoScout HTTPS URL`);
    assert(/^sha256:[a-f0-9]{64}$/.test(skill.digest || ''), `Skill ${index} has an invalid SHA-256 digest`);

    const relativePath = new URL(skill.url!).pathname.replace(/^\//, '');
    const artifact = join(PUBLIC, relativePath);
    assert(existsSync(artifact), `Skill ${index} artifact does not exist: ${relativePath}`);
    const digest = `sha256:${createHash('sha256').update(readFileSync(artifact)).digest('hex')}`;
    assert(skill.digest === digest, `Skill ${index} digest does not match its artifact`);
  });
};

const verifyDiscoveryReferences = (): void => {
  const robots = readFileSync(join(PUBLIC, 'robots.txt'), 'utf-8');
  assert(/Content-Signal:\s*ai-train=no,\s*search=yes,\s*ai-input=no/.test(robots), 'robots.txt must declare Content Signals');
  assert(robots.includes('Agentmap: https://autoscout.fyi/.well-known/ai-catalog.json'), 'robots.txt must advertise the AI catalog');

  const html = readFileSync(join(ROOT, 'index.html'), 'utf-8');
  assert(html.includes('rel="ai-catalog" href="/.well-known/ai-catalog.json"'), 'Homepage must link the AI catalog');
  assert(html.includes('rel="api-catalog" href="/.well-known/api-catalog"'), 'Homepage must link the API catalog');

  const vercel = readJson<{ headers?: Array<{ source?: string; headers?: Array<{ key?: string; value?: string }> }> }>(join(ROOT, 'vercel.json'));
  const homepageHeaders = vercel.headers?.find((entry) => entry.source === '/')?.headers || [];
  const linkHeader = homepageHeaders.find((header) => header.key?.toLowerCase() === 'link')?.value || '';
  ['api-catalog', 'service-desc', 'service-doc', 'describedby'].forEach((relation) =>
    assert(linkHeader.includes(`rel=\"${relation}\"`), `Homepage Link header must include ${relation}`),
  );
  const markdownHeaders = vercel.headers?.find((entry) => entry.source === '/(.*).md')?.headers || [];
  assert(markdownHeaders.some((header) => header.key === 'Content-Type' && header.value?.includes('text/markdown')), 'Markdown files must be served as text/markdown');
  const apiCatalogHeaders = vercel.headers?.find((entry) => entry.source === '/.well-known/api-catalog')?.headers || [];
  assert(apiCatalogHeaders.some((header) => header.key === 'Content-Type' && header.value?.includes('application/linkset+json')), 'API catalog must be served as application/linkset+json');
  const aiCatalogHeaders = vercel.headers?.find((entry) => entry.source === '/.well-known/ai-catalog.json')?.headers || [];
  assert(aiCatalogHeaders.some((header) => header.key === 'Content-Type' && header.value?.includes('application/json')), 'AI catalog must be served as application/json');
  assert(aiCatalogHeaders.some((header) => header.key === 'Access-Control-Allow-Origin' && header.value === '*'), 'AI catalog must allow cross-origin discovery');
};

const main = (): void => {
  verifyApiCatalog();
  verifyAiCatalog();
  verifySkillsIndex();
  verifyDiscoveryReferences();
  console.log('[agent-discovery] verification passed');
};

try {
  main();
} catch (error) {
  console.error(`[agent-discovery] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
