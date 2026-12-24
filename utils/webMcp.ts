import { canonicalizeCarSlug } from './carSeo';
import { slugify } from './slugify';

type WebMcpTool = {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: {
    readOnlyHint: boolean;
    untrustedContentHint: boolean;
  };
  execute: (input: Record<string, unknown>) => Promise<unknown>;
};

type WebMcpModelContext = {
  registerTool: (tool: WebMcpTool, options: { signal: AbortSignal }) => Promise<void>;
};

const getModelContext = (): WebMcpModelContext | undefined =>
  (document as Document & { modelContext?: WebMcpModelContext }).modelContext;

/**
 * Exposes a deliberately read-only lookup to browsers implementing WebMCP.
 * Unsupported browsers simply have no modelContext API, so this is a no-op.
 */
export const registerAutoScoutWebMcpTools = (): void => {
  const modelContext = getModelContext();
  if (!modelContext) return;

  const controller = new AbortController();
  const tool: WebMcpTool = {
    name: 'find_used_car_guide',
    title: 'Find a used-car guide',
    description: 'Find the AutoScout UK used-car guide for a make and model. The tool only returns public guide URLs and never changes site state.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['car'],
      properties: {
        car: {
          type: 'string',
          description: 'A car make and model, for example Ford Fiesta or BMW 3 Series.',
          minLength: 2,
          maxLength: 100,
        },
      },
    },
    annotations: {
      readOnlyHint: true,
      untrustedContentHint: false,
    },
    execute: async (input) => {
      const car = typeof input.car === 'string' ? input.car.trim() : '';
      if (!car) {
        return {
          found: false,
          message: 'Provide a car make and model, for example "Ford Fiesta".',
        };
      }

      const slug = canonicalizeCarSlug(slugify(car));
      if (!slug) {
        return {
          found: false,
          message: `AutoScout does not currently publish a guide for "${car}". Browse https://autoscout.fyi/cars for available models.`,
        };
      }

      return {
        found: true,
        car,
        guideUrl: `https://autoscout.fyi/cars/${slug}`,
        markdownUrl: `https://autoscout.fyi/cars/${slug}.md`,
        contentIndexUrl: 'https://autoscout.fyi/llms.txt',
      };
    },
  };

  modelContext.registerTool(tool, { signal: controller.signal }).catch(() => {
    // A browser may reject duplicate registration after a hot reload. The app
    // continues normally because WebMCP is an optional enhancement.
  });
};
