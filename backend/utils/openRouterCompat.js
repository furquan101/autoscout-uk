const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_OPENROUTER_MODEL = 'x-ai/grok-4-fast';
const REASONING_MODEL = 'anthropic/claude-sonnet-4.6';
const WEB_SEARCH_MODEL = 'google/gemini-3-flash-preview';
const DEFAULT_REFERER = 'https://autoscout.fyi';
const DEFAULT_TITLE = 'AutoScout';

export const getOpenRouterModel = () =>
  normalizeConfiguredModel(process.env.OPENROUTER_MODEL || DEFAULT_OPENROUTER_MODEL);

const normalizeConfiguredModel = (modelName) => {
  const trimmed = (modelName || '').trim();
  if (!trimmed) return DEFAULT_OPENROUTER_MODEL;
  if (trimmed.startsWith('gemini-')) return `google/${trimmed}`;
  return trimmed;
};

const resolveRequestModel = (modelName, config) => {
  const trimmed = (modelName || '').trim();
  const isLegacyGemini = !trimmed || trimmed.startsWith('gemini-');
  if (!isLegacyGemini) return normalizeConfiguredModel(trimmed);
  if (isWebSearchRequest(config)) return WEB_SEARCH_MODEL;
  const thinkingBudget = Number(config?.thinkingConfig?.thinkingBudget || 0);
  if (thinkingBudget > 0) return REASONING_MODEL;
  return getOpenRouterModel();
};

const schemaType = (value) => {
  if (typeof value !== 'string') return undefined;
  const normalized = value.toLowerCase();
  const map = {
    object: 'object',
    string: 'string',
    integer: 'integer',
    number: 'number',
    array: 'array',
    boolean: 'boolean',
    null: 'null',
  };
  return map[normalized] || normalized;
};

const toJsonSchema = (schema) => {
  if (!schema || typeof schema !== 'object') return schema;
  const converted = { ...schema };
  const type = schemaType(converted.type);
  if (type) converted.type = type;

  if (converted.properties && typeof converted.properties === 'object') {
    converted.properties = Object.fromEntries(
      Object.entries(converted.properties).map(([key, value]) => [key, toJsonSchema(value)])
    );
  }

  if (converted.items) converted.items = toJsonSchema(converted.items);
  return converted;
};

const contentsToMessages = (contents) => {
  if (typeof contents === 'string') return [{ role: 'user', content: contents }];
  if (Array.isArray(contents)) {
    const messages = contents
      .map((item) => {
        const role = item?.role === 'model' ? 'assistant' : item?.role || 'user';
        const content = Array.isArray(item?.parts)
          ? item.parts.map((part) => part?.text).filter(Boolean).join('\n')
          : item?.text || item?.content || '';
        return content ? { role, content } : null;
      })
      .filter(Boolean);
    if (messages.length > 0) return messages;
  }
  return [{ role: 'user', content: String(contents ?? '') }];
};

const buildResponseFormat = (config) => {
  if (config?.responseMimeType !== 'application/json') return undefined;
  if (config.responseSchema) {
    return {
      type: 'json_schema',
      json_schema: {
        name: 'autoscout_response',
        strict: false,
        schema: toJsonSchema(config.responseSchema),
      },
    };
  }
  return { type: 'json_object' };
};

const isWebSearchRequest = (config) =>
  Array.isArray(config?.tools) && config.tools.some((tool) => tool?.googleSearch);

const buildReasoning = (config) => {
  if (config?.reasoning) return config.reasoning;
  const thinkingBudget = Number(config?.thinkingConfig?.thinkingBudget || 0);
  if (thinkingBudget > 0) return { max_tokens: thinkingBudget, exclude: true };
  return undefined;
};

const extractCitationChunks = (message) => {
  const annotations = Array.isArray(message?.annotations) ? message.annotations : [];
  const chunks = annotations
    .map((annotation) => {
      const citation = annotation?.url_citation || annotation?.urlCitation || annotation;
      const uri = citation?.url || citation?.uri;
      const title = citation?.title;
      return uri ? { web: { uri, title } } : null;
    })
    .filter(Boolean);
  return chunks.length > 0 ? chunks : undefined;
};

export const createOpenRouterCompatibleClient = (apiKey) => ({
  models: {
    generateContent: async ({ model, contents, config = {} }) => {
      const responseFormat = buildResponseFormat(config);
      const reasoning = buildReasoning(config);
      const body = {
        model: resolveRequestModel(model, config),
        messages: contentsToMessages(contents),
        temperature: config.temperature,
        top_p: config.topP,
        top_k: config.topK,
        max_tokens: config.maxOutputTokens,
        reasoning,
        response_format: responseFormat,
      };

      if (responseFormat) {
        body.plugins = [{ id: 'response-healing' }];
      }

      if (isWebSearchRequest(config)) {
        body.tools = [{
          type: 'openrouter:web_search',
          parameters: { max_results: 5, max_total_results: 5, search_context_size: 'low' },
        }];
      }

      Object.keys(body).forEach((key) => body[key] === undefined && delete body[key]);

      const request = async (requestBody) => {
        const res = await fetch(OPENROUTER_API_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': process.env.OPENROUTER_HTTP_REFERER || DEFAULT_REFERER,
            'X-OpenRouter-Title': process.env.OPENROUTER_APP_TITLE || DEFAULT_TITLE,
          },
          body: JSON.stringify(requestBody),
        });

        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          const error = new Error(payload?.error?.message || payload?.message || `OpenRouter request failed (${res.status})`);
          error.status = res.status;
          error.payload = payload;
          throw error;
        }
        return payload;
      };

      let payload;
      try {
        payload = await request(body);
      } catch (error) {
        const schemaRejected = (error.status === 400 || error.status === 422) && body.response_format?.type === 'json_schema';
        if (!schemaRejected) throw error;
        payload = await request({ ...body, response_format: { type: 'json_object' } });
      }

      const message = payload?.choices?.[0]?.message;
      const text = typeof message?.content === 'string' ? message.content : '';
      const groundingChunks = extractCitationChunks(message);

      return {
        text,
        candidates: groundingChunks ? [{ groundingMetadata: { groundingChunks } }] : [],
        raw: payload,
      };
    },
  },
});
