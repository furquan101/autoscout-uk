import { parse, Allow } from "partial-json";

/**
 * Parse possibly-truncated JSON from a streaming LLM response into the
 * best-effort partial object.
 *
 * Backed by the `partial-json` npm package — handles partial strings,
 * numbers, arrays, objects, nulls and booleans without surprises.
 *
 * Allow.ALL = permit any incomplete construct (we'll rely on callers
 * checking for field presence before rendering).
 */
export const parsePartialJson = <T = unknown>(raw: string): T | null => {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return null;

  try {
    return parse(trimmed, Allow.ALL) as T;
  } catch {
    return null;
  }
};
