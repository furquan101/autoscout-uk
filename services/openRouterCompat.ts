import { envTrim } from "../utils/env";

type GenerateContentArgs = {
  model?: string;
  contents: string | Array<{ role?: string; parts?: Array<{ text?: string }> }> | unknown;
  config?: Record<string, any>;
};

type OpenRouterMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

const OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions";
// Primary workhorse — Grok-4-fast. Fast, cheap, GA, good JSON output.
const DEFAULT_OPENROUTER_MODEL = "x-ai/grok-4-fast";
// Automatic fallback if the primary errors (5xx / rate-limit / provider outage).
// OpenRouter handles the handoff transparently via the `models` request array.
const FALLBACK_MODEL = "google/gemini-2.5-flash";
// Per-call escalation targets: Sonnet for reasoning-heavy asks, Gemini for web
// search (stronger grounding than OpenRouter's generic plugin).
const REASONING_MODEL = "anthropic/claude-sonnet-4.6";
const WEB_SEARCH_MODEL = "google/gemini-3-flash-preview";
const DEFAULT_REFERER = "https://autoscout.fyi";
const DEFAULT_TITLE = "AutoScout";

const readEnv = (key: string): string | undefined => {
  if (typeof window !== "undefined") {
    return envTrim((import.meta as any).env?.[key]) || undefined;
  }

  if (typeof process !== "undefined") {
    return envTrim(process.env?.[key]) || undefined;
  }

  return undefined;
};

const normalizeConfiguredModel = (modelName: string): string => {
  const trimmed = envTrim(modelName);
  if (!trimmed) return DEFAULT_OPENROUTER_MODEL;
  if (trimmed.startsWith("gemini-")) return `google/${trimmed}`;
  return trimmed;
};

const resolveRequestModel = (modelName?: string, config?: Record<string, any>): string => {
  const trimmed = envTrim(modelName);
  const isLegacyGemini = !trimmed || trimmed.startsWith("gemini-");

  // Explicit non-Gemini model from caller — pass through unchanged.
  if (!isLegacyGemini) return normalizeConfiguredModel(trimmed);

  // Web search → Gemini Flash (first-class grounding).
  if (isWebSearchRequest(config)) return WEB_SEARCH_MODEL;

  // Caller asked for reasoning budget → escalate to Sonnet.
  const thinkingBudget = Number(config?.thinkingConfig?.thinkingBudget || 0);
  if (thinkingBudget > 0) return REASONING_MODEL;

  // Default: env override, else Haiku.
  return getOpenRouterModel();
};

export const getOpenRouterApiKey = (): string | undefined =>
  readEnv("OPENROUTER_API_KEY") || readEnv("VITE_OPENROUTER_API_KEY");

export const getOpenRouterModel = (): string =>
  normalizeConfiguredModel(
    readEnv("OPENROUTER_MODEL") ||
    readEnv("VITE_OPENROUTER_MODEL") ||
    DEFAULT_OPENROUTER_MODEL
  );

const schemaType = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const normalized = value.toLowerCase();
  const map: Record<string, string> = {
    object: "object",
    string: "string",
    integer: "integer",
    number: "number",
    array: "array",
    boolean: "boolean",
    null: "null",
  };
  return map[normalized] || normalized;
};

const toJsonSchema = (schema: any): any => {
  if (!schema || typeof schema !== "object") return schema;

  const converted: any = { ...schema };
  const type = schemaType(converted.type);
  if (type) converted.type = type;

  if (converted.properties && typeof converted.properties === "object") {
    converted.properties = Object.fromEntries(
      Object.entries(converted.properties).map(([key, value]) => [key, toJsonSchema(value)])
    );
  }

  if (converted.items) {
    converted.items = toJsonSchema(converted.items);
  }

  return converted;
};

const contentsToMessages = (contents: GenerateContentArgs["contents"]): OpenRouterMessage[] => {
  if (typeof contents === "string") {
    return [{ role: "user", content: contents }];
  }

  if (Array.isArray(contents)) {
    const messages = contents
      .map((item: any): OpenRouterMessage | null => {
        const role = item?.role === "model" ? "assistant" : item?.role || "user";
        const text = Array.isArray(item?.parts)
          ? item.parts.map((part: any) => part?.text).filter(Boolean).join("\n")
          : item?.text || item?.content || "";

        if (!text) return null;
        return { role, content: text };
      })
      .filter(Boolean) as OpenRouterMessage[];

    if (messages.length > 0) return messages;
  }

  return [{ role: "user", content: String(contents ?? "") }];
};

const isWebSearchRequest = (config: Record<string, any> | undefined): boolean =>
  Array.isArray(config?.tools) && config.tools.some((tool: any) => tool?.googleSearch);

const buildReasoning = (config: Record<string, any> | undefined) => {
  if (config?.reasoning) return config.reasoning;

  const thinkingBudget = Number(config?.thinkingConfig?.thinkingBudget || 0);
  if (thinkingBudget > 0) {
    return { max_tokens: thinkingBudget, exclude: true };
  }

  return undefined;
};

const buildResponseFormat = (config: Record<string, any> | undefined) => {
  if (config?.responseMimeType !== "application/json") return undefined;

  if (config.responseSchema) {
    return {
      type: "json_schema",
      json_schema: {
        name: "autoscout_response",
        strict: false,
        schema: toJsonSchema(config.responseSchema),
      },
    };
  }

  return { type: "json_object" };
};

const extractCitationChunks = (message: any) => {
  const annotations = Array.isArray(message?.annotations) ? message.annotations : [];
  const chunks = annotations
    .map((annotation: any) => {
      const citation = annotation?.url_citation || annotation?.urlCitation || annotation;
      const uri = citation?.url || citation?.uri;
      const title = citation?.title;
      return uri ? { web: { uri, title } } : null;
    })
    .filter(Boolean);

  return chunks.length > 0 ? chunks : undefined;
};

// Models with a clean JSON-mode track record in our testing — skip the
// response-healing plugin on these to cut ~500ms-1s per call. Flash/Haiku
// have produced malformed output under our schema, so they keep healing on.
const CLEAN_JSON_MODELS = new Set<string>([
  "x-ai/grok-4-fast",
  "google/gemini-2.5-flash-lite",
  "google/gemini-3-flash-preview",
]);

const needsResponseHealing = (resolvedModel: string): boolean =>
  !CLEAN_JSON_MODELS.has(resolvedModel);

const buildRequestBody = (
  { model, contents, config }: GenerateContentArgs,
  stream = false,
): { body: Record<string, any>; resolvedModel: string } => {
  const responseFormat = buildResponseFormat(config);
  const reasoning = buildReasoning(config);
  const messages = contentsToMessages(contents);
  const resolvedModel = resolveRequestModel(model, config);

  // Automatic fallback: if the primary errors (5xx / rate-limit / outage),
  // OpenRouter transparently routes to the next model in the list.
  const modelChain = resolvedModel === FALLBACK_MODEL
    ? [resolvedModel]
    : [resolvedModel, FALLBACK_MODEL];

  const body: Record<string, any> = {
    models: modelChain,
    messages,
    temperature: config?.temperature,
    top_p: config?.topP,
    top_k: config?.topK,
    max_tokens: config?.maxOutputTokens,
    reasoning,
    response_format: responseFormat,
    provider: { sort: "throughput" },
    ...(stream ? { stream: true } : {}),
  };

  if (responseFormat && needsResponseHealing(resolvedModel)) {
    body.plugins = [{ id: "response-healing" }];
  }

  if (isWebSearchRequest(config)) {
    body.tools = [
      {
        type: "openrouter:web_search",
        parameters: {
          max_results: 5,
          max_total_results: 5,
          search_context_size: "low",
        },
      },
    ];
  }

  Object.keys(body).forEach((key) => body[key] === undefined && delete body[key]);
  return { body, resolvedModel };
};

const buildHeaders = (apiKey: string) => ({
  Authorization: `Bearer ${apiKey}`,
  "Content-Type": "application/json",
  "HTTP-Referer": readEnv("OPENROUTER_HTTP_REFERER") || DEFAULT_REFERER,
  "X-OpenRouter-Title": readEnv("OPENROUTER_APP_TITLE") || DEFAULT_TITLE,
});

// Strip ```json ... ``` fences some models add under the json_object fallback.
const stripFences = (raw: string): string =>
  raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

export type StreamEvent = {
  /** Latest delta of assistant content this event. Empty string means no new content. */
  delta: string;
  /** Accumulated content so far (already fence-stripped at the tail). */
  fullText: string;
  /** Grounding citations, populated only when the stream ends. */
  groundingChunks?: ReturnType<typeof extractCitationChunks>;
  /** Whether the stream has terminated. */
  done: boolean;
};

export const createOpenRouterCompatibleClient = (apiKey: string) => ({
  models: {
    generateContent: async (args: GenerateContentArgs) => {
      const { body } = buildRequestBody(args, false);

      const request = async (requestBody: Record<string, any>) => {
        const res = await fetch(OPENROUTER_API_URL, {
          method: "POST",
          headers: buildHeaders(apiKey),
          body: JSON.stringify(requestBody),
        });

        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          const message = payload?.error?.message || payload?.message || `OpenRouter request failed (${res.status})`;
          const error = new Error(message) as Error & { status?: number; payload?: unknown };
          error.status = res.status;
          error.payload = payload;
          throw error;
        }
        return payload;
      };

      let payload: any;
      try {
        payload = await request(body);
      } catch (error: any) {
        const schemaRejected = (error.status === 400 || error.status === 422) && body.response_format?.type === "json_schema";
        if (!schemaRejected) throw error;
        payload = await request({ ...body, response_format: { type: "json_object" } });
      }

      const message = payload?.choices?.[0]?.message;
      const raw = typeof message?.content === "string" ? message.content : "";
      const text = stripFences(raw);
      const groundingChunks = extractCitationChunks(message);

      return {
        text,
        candidates: groundingChunks ? [{ groundingMetadata: { groundingChunks } }] : [],
        raw: payload,
      };
    },

    /**
     * Streaming variant. Returns an async iterator of StreamEvent objects.
     * Each event contains the latest delta and accumulated fullText. The
     * final event has `done: true` and includes groundingChunks if present.
     *
     * Consumers can feed fullText into a partial-JSON parser to render
     * incomplete JSON progressively.
     */
    generateContentStream: async function* (args: GenerateContentArgs): AsyncGenerator<StreamEvent> {
      const { body } = buildRequestBody(args, true);

      const res = await fetch(OPENROUTER_API_URL, {
        method: "POST",
        headers: buildHeaders(apiKey),
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        const message = payload?.error?.message || payload?.message || `OpenRouter stream request failed (${res.status})`;
        const error = new Error(message) as Error & { status?: number; payload?: unknown };
        error.status = res.status;
        error.payload = payload;
        throw error;
      }

      if (!res.body) {
        throw new Error("Streaming unavailable — no response body");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let rawText = "";
      let lastMessage: any = null;

      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          // SSE frames are separated by double newline; split cautiously so we
          // don't consume a partial frame at the end of the buffer.
          const parts = buffer.split("\n");
          buffer = parts.pop() ?? "";

          for (const line of parts) {
            const trimmed = line.trim();
            if (!trimmed.startsWith("data:")) continue;
            const payloadStr = trimmed.slice(5).trim();
            if (!payloadStr || payloadStr === "[DONE]") continue;

            let chunk: any;
            try {
              chunk = JSON.parse(payloadStr);
            } catch {
              // Partial / malformed frame — skip silently; real content arrives in subsequent frames.
              continue;
            }
            lastMessage = chunk?.choices?.[0]?.message || lastMessage;
            const delta = chunk?.choices?.[0]?.delta?.content;
            if (typeof delta === "string" && delta.length > 0) {
              rawText += delta;
              yield { delta, fullText: stripFences(rawText), done: false };
            }
          }
        }
      } finally {
        reader.releaseLock();
      }

      yield {
        delta: "",
        fullText: stripFences(rawText),
        groundingChunks: extractCitationChunks(lastMessage),
        done: true,
      };
    },
  },
});
