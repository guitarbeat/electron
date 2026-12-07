import { isValidUrl, sanitizeInput } from "../../utils/core.js";
import type { SearchCacheEntry } from "./types.js";

const env = (import.meta.env ?? {}) as ImportMetaEnv & {
  VITE_OMDB_API_URL?: string;
  VITE_OMDB_API_KEY?: string;
  VITE_TVMAZE_API_URL?: string;
};

const clean = (value: string) => value.trim().replace(/^["']|["']$/g, "");

export const OMDB_API_KEY = clean(env.VITE_OMDB_API_KEY || "");
export const OMDB_DEFAULT_BASE_URL = "/api/omdb";
export const TVMAZE_DEFAULT_BASE_URL = "/api/tvmaze";

export const resolveConfig = (value: string | undefined, fallback: string) => {
  const cleanedValue = clean(value || "");
  return cleanedValue.length > 0 ? cleanedValue : fallback;
};

export const OMDB_BASE = resolveConfig(
  env.VITE_OMDB_API_URL,
  OMDB_DEFAULT_BASE_URL,
);
export const TVMAZE_BASE = resolveConfig(
  env.VITE_TVMAZE_API_URL,
  TVMAZE_DEFAULT_BASE_URL,
);

export const METADATA_REQUEST_TIMEOUT_MS = 5000;
export const AUTOCOMPLETE_REQUEST_TIMEOUT_MS = 2500;
export const MOVIE_AUTOCOMPLETE_RESULT_LIMIT = 10;
export const MOVIE_AUTOCOMPLETE_RESULTS_PER_SOURCE_LIMIT = 5;

export const OMDB_AUTH_FAILURE_CODE = "omdb_auth";
export const OMDB_CONFIG_FAILURE_CODE = "omdb_config";

export const MAX_AUTOCOMPLETE_CACHE_SIZE = 300;
export const AUTOCOMPLETE_CACHE_TTL_MS = 20 * 60 * 1000; // 20 minutes

export const evictMapOldest = <T>(
  cache: Map<string, SearchCacheEntry<T>>,
  maxSize: number,
) => {
  while (cache.size > maxSize) {
    const oldestKey = cache.keys().next().value;
    if (!oldestKey) break;
    cache.delete(oldestKey);
  }
};

export const stripHtml = (value?: string | null): string | undefined => {
  if (!value) return undefined;
  return value.replace(/<[^>]*>?/gm, "");
};

export const normalizePosterUrl = (
  value?: string | null,
): string | undefined => {
  if (!value) return undefined;
  const cleanValue = sanitizeInput(value);
  if (!cleanValue || !isValidUrl(cleanValue)) {
    return undefined;
  }

  try {
    const parsedUrl = new URL(cleanValue);
    if (parsedUrl.protocol === "http:") {
      parsedUrl.protocol = "https:";
    }
    return parsedUrl.toString();
  } catch {
    return undefined;
  }
};

export const resolveOriginBase = (): string =>
  typeof window !== "undefined" ? window.location.origin : "http://localhost";

export const safeParseJson = async (response: Response): Promise<unknown> => {
  try {
    return await response.json();
  } catch {
    return null;
  }
};

export const createMergedTimeoutSignal = (
  timeoutMs: number,
  signal?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void } => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  if (signal && typeof AbortSignal.any === "function") {
    return {
      signal: AbortSignal.any([signal, controller.signal]),
      cleanup: () => clearTimeout(timeoutId),
    };
  }

  if (signal) {
    if (signal.aborted) {
      clearTimeout(timeoutId);
      controller.abort(signal.reason);
      return {
        signal: controller.signal,
        cleanup: () => clearTimeout(timeoutId),
      };
    }

    const onExternalAbort = () => controller.abort(signal.reason);
    signal.addEventListener("abort", onExternalAbort, { once: true });
    return {
      signal: controller.signal,
      cleanup: () => {
        clearTimeout(timeoutId);
        signal.removeEventListener("abort", onExternalAbort);
      },
    };
  }

  return {
    signal: controller.signal,
    cleanup: () => clearTimeout(timeoutId),
  };
};
