import type * as React from "react";
import type { Movie, User } from "../shared/types.ts";

// ============================================================================
// Security Constants & Validation
// ============================================================================

export const KNOWN_USERS = ["Aaron", "Electra"] as const;
export const USER_OPTIONS: ReadonlyArray<User> = KNOWN_USERS;

export const isUser = (value: unknown): value is User =>
  USER_OPTIONS.includes(value as User);

export const parseJsonContent = (content: string, context: string): unknown => {
  try {
    return JSON.parse(content);
  } catch (error) {
    throw new Error(`Failed to parse ${context} JSON.`, { cause: error });
  }
};

export const deepClone = <T>(value: T): T => {
  if (typeof structuredClone === "function") {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
};

export const areDeeplyEqual = <T>(left: T, right: T): boolean => {
  if (left === right) return true;
  if (left === null || right === null) return left === right;
  if (typeof left !== "object" || typeof right !== "object") return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;

  if (Array.isArray(left) && Array.isArray(right)) {
    if (left.length !== right.length) return false;
    return left.every((item, index) =>
      areDeeplyEqual(item, (right as unknown[])[index]),
    );
  }

  const leftObj = left as Record<string, unknown>;
  const rightObj = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftObj);
  const rightKeys = Object.keys(rightObj);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(rightObj, key) &&
      areDeeplyEqual(leftObj[key], rightObj[key]),
  );
};

export const compareCreatedAtDesc = (
  left: { createdAt: string },
  right: { createdAt: string },
): number =>
  new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();

export const compareCreatedAtAsc = (
  left: { createdAt: string },
  right: { createdAt: string },
): number => compareCreatedAtDesc(right, left);

const IMDB_ID = /^tt\d{5,}$/;

/** A real IMDb title id (tt + digits). Catalog ids such as TVMaze's `tv-123` are not. */
export function normalizeImdbId(value?: string | null): string | null {
  const clean = value?.trim().toLowerCase() ?? "";
  return IMDB_ID.test(clean) ? clean : null;
}

/**
 * Sanitizes input string by removing control characters and trimming whitespace.
 * This helps prevent injection attacks and storage of malformed data.
 */
export const sanitizeInput = (input: string | null | undefined): string => {
  if (!input) return "";
  // The sanitizer intentionally matches ASCII control characters.
  // eslint-disable-next-line no-control-regex
  return input.replace(/[\x00-\x08\x0B-\x0C\x0E-\x1F\x7F]/g, "").trim();
};

/**
 * Validates if a string is a safe URL (http/https).
 * This prevents javascript: or data: URLs which can be XSS vectors.
 */
export const isValidUrl = (url: string): boolean => {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol);
  } catch {
    return false;
  }
};

/**
 * Encodes data for storage to prevent direct plaintext access in localStorage.
 * Uses a version prefix for future extensibility and Base64 for basic obfuscation.
 */
export const encodeStorageData = (data: string): string => {
  try {
    return `v1:${btoa(data)}`;
  } catch {
    return data;
  }
};

/**
 * Decodes data from storage. Supports both legacy plaintext and versioned encoded formats.
 */
export const decodeStorageData = (data: string): string => {
  if (!data || !data.startsWith("v1:")) {
    return data;
  }

  try {
    const encodedPart = data.substring(3);
    if (!/^[a-zA-Z0-9+/=]*$/.test(encodedPart)) {
      return data;
    }
    return atob(encodedPart);
  } catch {
    return data;
  }
};

export const readStoredString = (key: string): string | null => {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

export const writeStoredString = (key: string, value: string): boolean => {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
};

export const removeStoredKey = (key: string): void => {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage access errors in restricted/private contexts
  }
};

export const readStoredBoolean = (key: string, fallback: boolean): boolean => {
  const stored = readStoredString(key);
  if (stored === "true") return true;
  if (stored === "false") return false;
  return fallback;
};

export const writeStoredBoolean = (key: string, value: boolean): boolean =>
  writeStoredString(key, value ? "true" : "false");

export interface ClientErrorRecord {
  id: string;
  timestamp: string;
  message: string;
  status?: number;
  code?: string;
  requestId?: string;
  endpoint?: string;
  method?: string;
  stack?: string;
  componentStack?: string;
  context?: Record<string, unknown>;
}

export class ApiRequestError extends Error {
  status: number;
  code?: string;
  requestId?: string;
  endpoint?: string;
  method?: string;
  serverMessage?: string;
  responseSnippet?: string;

  constructor(
    message: string,
    details: {
      status: number;
      code?: string;
      requestId?: string;
      endpoint?: string;
      method?: string;
      serverMessage?: string;
      responseSnippet?: string;
      cause?: unknown;
    },
  ) {
    super(message, details.cause !== undefined ? { cause: details.cause } : undefined);
    this.name = "ApiRequestError";
    this.status = details.status;
    this.code = details.code;
    this.requestId = details.requestId;
    this.endpoint = details.endpoint;
    this.method = details.method;
    this.serverMessage = details.serverMessage;
    this.responseSnippet = details.responseSnippet;
  }
}

const MAX_ERROR_HISTORY = 30;
const clientErrorHistory: ClientErrorRecord[] = [];
const RECENT_DIAGNOSTIC_WINDOW_MS = 5000;
const recentDiagnosticFingerprints = new Map<string, number>();

const extractPathname = (rawUrl?: string | null): string | undefined => {
  if (!rawUrl || typeof rawUrl !== "string") return undefined;
  try {
    const parsed = new URL(rawUrl, "http://localhost");
    return parsed.pathname || rawUrl;
  } catch {
    return rawUrl;
  }
};

const extractStructuredErrorMetadata = (
  error: unknown,
  seen: Set<unknown> = new Set(),
  depth: number = 0,
): Record<string, unknown> => {
  if (!error || typeof error !== "object" || seen.has(error) || depth > 3) {
    return {};
  }
  seen.add(error);

  const errObj = error as Record<string, unknown>;
  const nestedCause =
    "cause" in errObj && errObj.cause
      ? extractStructuredErrorMetadata(errObj.cause, seen, depth + 1)
      : {};

  const status =
    typeof errObj.status === "number"
      ? errObj.status
      : (nestedCause.status as number | undefined);
  const code =
    typeof errObj.code === "string" && errObj.code
      ? errObj.code
      : (nestedCause.code as string | undefined);
  const requestId =
    typeof errObj.requestId === "string" && errObj.requestId
      ? errObj.requestId
      : (nestedCause.requestId as string | undefined);
  const endpoint =
    typeof errObj.endpoint === "string" && errObj.endpoint
      ? errObj.endpoint
      : (nestedCause.endpoint as string | undefined);
  const method =
    typeof errObj.method === "string" && errObj.method
      ? errObj.method
      : (nestedCause.method as string | undefined);
  const serverMessage =
    typeof errObj.serverMessage === "string" && errObj.serverMessage
      ? errObj.serverMessage
      : (nestedCause.serverMessage as string | undefined);
  const responseSnippet =
    typeof errObj.responseSnippet === "string" && errObj.responseSnippet
      ? errObj.responseSnippet
      : (nestedCause.responseSnippet as string | undefined);

  const result: Record<string, unknown> = {};
  if (error instanceof Error && error.name && error.name !== "Error") {
    result.errorName = error.name;
  }
  if (status !== undefined) result.status = status;
  if (code !== undefined) result.code = code;
  if (requestId !== undefined) result.requestId = requestId;
  if (endpoint !== undefined) result.endpoint = endpoint;
  if (method !== undefined) result.method = method;
  if (errObj.conflict !== undefined) result.conflict = errObj.conflict;
  if (serverMessage !== undefined) result.serverMessage = serverMessage;
  if (responseSnippet !== undefined) result.responseSnippet = responseSnippet;
  if ("cause" in errObj && errObj.cause instanceof Error && errObj.cause.message) {
    result.causeMessage = sanitizeInput(errObj.cause.message);
  }
  return result;
};

const compactDefinedFields = (
  record: Record<string, unknown>,
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined),
  );

export const recordClientError = (
  error: unknown,
  context?: Record<string, unknown>,
  componentStack?: string,
): ClientErrorRecord => {
  const message = getErrorMessage(error);
  const stack = error instanceof Error ? error.stack : undefined;
  const extracted = extractStructuredErrorMetadata(error);
  const mergedContext = context
    ? compactDefinedFields({ ...extracted, ...context })
    : Object.keys(extracted).length > 0
      ? extracted
      : undefined;

  const record: ClientErrorRecord = {
    id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    message,
    status:
      typeof mergedContext?.status === "number"
        ? mergedContext.status
        : undefined,
    code:
      typeof mergedContext?.code === "string" ? mergedContext.code : undefined,
    requestId:
      typeof mergedContext?.requestId === "string"
        ? mergedContext.requestId
        : undefined,
    endpoint:
      typeof mergedContext?.endpoint === "string"
        ? mergedContext.endpoint
        : undefined,
    method:
      typeof mergedContext?.method === "string"
        ? mergedContext.method
        : undefined,
    stack,
    componentStack,
    context: mergedContext,
  };

  clientErrorHistory.unshift(record);

  if (clientErrorHistory.length > MAX_ERROR_HISTORY) {
    clientErrorHistory.pop();
  }

  if (typeof window !== "undefined") {
    (
      window as unknown as { __appErrorReportHistory?: ClientErrorRecord[] }
    ).__appErrorReportHistory = clientErrorHistory;
  }

  return record;
};

export const getClientErrorReportHistory = (): readonly ClientErrorRecord[] =>
  clientErrorHistory;

export const formatDiagnosticReport = (
  error: unknown,
  info?: { componentStack?: string | null; context?: Record<string, unknown> },
): string => {
  const timestamp = new Date().toISOString();
  const url = typeof window !== "undefined" ? window.location.href : "unknown";
  const userAgent =
    typeof navigator !== "undefined" ? navigator.userAgent : "unknown";
  const screenInfo =
    typeof window !== "undefined"
      ? `${window.innerWidth}x${window.innerHeight} (dpr: ${window.devicePixelRatio || 1})`
      : "unknown";

  const message = getErrorMessage(error);
  const stack = error instanceof Error ? error.stack : String(error);
  const extracted = extractStructuredErrorMetadata(error);
  const mergedContext = compactDefinedFields({
    ...extracted,
    ...(info?.context ?? {}),
  });

  const lines = [
    `# Workspace Crash Diagnostic Report`,
    `**Timestamp:** ${timestamp}`,
    `**URL:** ${url}`,
    `**User Agent:** ${userAgent}`,
    `**Viewport:** ${screenInfo}`,
    ``,
    `## Error Summary`,
    `**Message:** ${message}`,
    ``,
  ];

  if (Object.keys(mergedContext).length > 0) {
    lines.push(`## Context Metadata`);
    lines.push("```json");
    lines.push(JSON.stringify(mergedContext, null, 2));
    lines.push("```");
    lines.push("");
  }

  if (stack) {
    lines.push(`## Stack Trace`);
    lines.push("```");
    lines.push(stack);
    lines.push("```");
    lines.push("");
  }

  if (info?.componentStack) {
    lines.push(`## Component Stack`);
    lines.push("```");
    lines.push(info.componentStack.trim());
    lines.push("```");
    lines.push("");
  }

  if (clientErrorHistory.length > 1) {
    lines.push(`## Recent Errors (${clientErrorHistory.length})`);
    clientErrorHistory.slice(0, 5).forEach((rec, idx) => {
      lines.push(
        `${idx + 1}. [${rec.timestamp}] ${rec.id}: ${rec.message}${rec.requestId ? ` (req: ${rec.requestId})` : ""}`,
      );
    });
    lines.push("");
  }

  return lines.join("\n");
};

export const getErrorMessage = (
  error: unknown,
  fallback: string = "Something went wrong.",
): string => {
  if (!error) return fallback;

  if (error instanceof Error) {
    let message = sanitizeInput(error.message);
    if ("cause" in error && error.cause) {
      const causeMsg = getErrorMessage(error.cause, "");
      if (causeMsg && !message.includes(causeMsg)) {
        message = message ? `${message} (Cause: ${causeMsg})` : causeMsg;
      }
    }
    if (message) {
      return message;
    }
  }

  if (typeof error === "object") {
    const errObj = error as Record<string, unknown>;
    if (typeof errObj.message === "string" && errObj.message) {
      return sanitizeInput(errObj.message) || fallback;
    }
    if (typeof errObj.error === "string" && errObj.error) {
      return sanitizeInput(errObj.error) || fallback;
    }
    if (typeof errObj.detail === "string" && errObj.detail) {
      return sanitizeInput(errObj.detail) || fallback;
    }
    if (Array.isArray(errObj.issues)) {
      const issueSummary = errObj.issues
        .map((iss: { path?: (string | number)[]; message?: string }) =>
          iss.path?.length ? `${iss.path.join(".")}: ${iss.message}` : iss.message,
        )
        .filter(Boolean)
        .join("; ");
      if (issueSummary) {
        return `Validation failed: ${issueSummary}`;
      }
    }
  }

  if (typeof error === "string") {
    const clean = sanitizeInput(error);
    if (clean) return clean;
  }

  return fallback;
};

const forwardConsoleErrorToDiagnostics = (
  record: ClientErrorRecord,
  context: Record<string, unknown>,
): void => {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    typeof navigator === "undefined" ||
    typeof fetch !== "function"
  ) {
    return;
  }
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  if (proc?.env?.NODE_ENV === "test") {
    return;
  }
  if (navigator.onLine === false) {
    return;
  }
  if (record.endpoint?.includes("/api/diagnostics")) {
    return;
  }
  if (record.status !== undefined && record.status >= 400 && record.status < 500) {
    return;
  }

  const fingerprint = `${record.message}::${record.status ?? ""}::${record.endpoint ?? ""}`;
  const now = Date.now();
  const lastSent = recentDiagnosticFingerprints.get(fingerprint);
  if (lastSent && now - lastSent < RECENT_DIAGNOSTIC_WINDOW_MS) {
    return;
  }
  recentDiagnosticFingerprints.set(fingerprint, now);
  if (recentDiagnosticFingerprints.size > 50) {
    for (const [key, time] of recentDiagnosticFingerprints.entries()) {
      if (now - time > RECENT_DIAGNOSTIC_WINDOW_MS) {
        recentDiagnosticFingerprints.delete(key);
      }
    }
  }

  const body = JSON.stringify({
    level: "error",
    type: "error",
    module: typeof context.module === "string" ? context.module : "ClientConsole",
    message: record.message,
    stack: record.stack,
    timestamp: record.timestamp,
    url: window.location?.href || "unknown",
    userAgent: navigator.userAgent || "unknown",
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    context: {
      recordId: record.id,
      ...context,
    },
  });

  try {
    void fetch("/api/diagnostics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Never throw from diagnostic forwarding
  }
};

/**
 * Log error with rich diagnostic context (status, code, requestId, endpoint, cause)
 * and record to client diagnostics history.
 */
export const consoleError = (
  message: string,
  error: unknown,
  context?: Record<string, unknown>,
): void => {
  const details = compactDefinedFields({
    ...extractStructuredErrorMetadata(error),
    ...(context ?? {}),
  });

  const record = recordClientError(error, { message, ...details });
  const diagParts: string[] = [];
  if (typeof details.status === "number") diagParts.push(`HTTP ${details.status}`);
  if (typeof details.method === "string" || typeof details.endpoint === "string") {
    diagParts.push(
      [details.method, details.endpoint].filter(Boolean).join(" "),
    );
  }
  if (typeof details.code === "string") diagParts.push(`code=${details.code}`);
  if (typeof details.requestId === "string") {
    diagParts.push(`req=${details.requestId}`);
  }

  const prefix = diagParts.length > 0
    ? `[${record.id}] ${message} (${diagParts.join(" · ")})`
    : `[${record.id}] ${message}`;

  if (Object.keys(details).length > 0) {
    console.error(prefix, error, details);
  } else {
    console.error(prefix, error);
  }

  forwardConsoleErrorToDiagnostics(record, details);
};

const isGenericServerErrorMessage = (msg: string): boolean => {
  const normalized = msg.trim().toLowerCase();
  return (
    normalized === "internal server error" ||
    normalized === "internal server error." ||
    normalized === "server error"
  );
};

const extractResponseTextSnippet = async (
  response: Response,
): Promise<string | undefined> => {
  try {
    const rawText = await response.clone().text();
    const cleaned = sanitizeInput(
      rawText
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " "),
    );
    if (!cleaned || cleaned.startsWith("{") || cleaned.startsWith("[")) {
      return undefined;
    }
    return cleaned.length > 140 ? `${cleaned.slice(0, 137)}...` : cleaned;
  } catch {
    return undefined;
  }
};

export const readApiError = async (
  response: Response,
  fallback: string,
  requestMeta?: { method?: string; endpoint?: string },
): Promise<ApiRequestError> => {
  const endpoint = requestMeta?.endpoint || extractPathname(response.url);
  const headerRequestId = sanitizeInput(
    response.headers?.get?.("x-request-id") ?? undefined,
  );

  let serverMessage: string | undefined;
  let code: string | undefined;
  let requestId: string | undefined = headerRequestId || undefined;
  let responseSnippet: string | undefined;

  try {
    const payload = (await response.clone().json()) as {
      error?: unknown;
      message?: unknown;
      details?: unknown;
      code?: unknown;
      requestId?: unknown;
    };
    if (typeof payload?.requestId === "string") {
      requestId = sanitizeInput(payload.requestId) || requestId;
    }
    if (typeof payload?.code === "string") {
      code = sanitizeInput(payload.code) || undefined;
    }
    const rawMsg =
      typeof payload?.message === "string"
        ? payload.message
        : typeof payload?.error === "string"
          ? payload.error
          : typeof payload?.details === "string"
            ? payload.details
            : undefined;
    if (rawMsg) {
      const cleaned = sanitizeInput(rawMsg);
      if (cleaned) {
        serverMessage = cleaned;
      }
    }
    if (
      typeof payload?.error === "string" &&
      typeof payload?.message === "string" &&
      isGenericServerErrorMessage(payload.message)
    ) {
      const errText = sanitizeInput(payload.error);
      if (errText && !isGenericServerErrorMessage(errText)) {
        serverMessage = errText;
      }
    }
  } catch {
    responseSnippet = await extractResponseTextSnippet(response);
  }

  let formattedMessage: string;
  if (serverMessage && !isGenericServerErrorMessage(serverMessage)) {
    const refParts =
      response.status >= 500
        ? [code, requestId].filter(Boolean)
        : [];
    formattedMessage =
      refParts.length > 0
        ? `${serverMessage} (${refParts.join(" · ")})`
        : serverMessage;
  } else {
    const metaParts: string[] = [];
    if (response.status) {
      metaParts.push(
        `HTTP ${response.status}${response.statusText ? `: ${response.statusText}` : ""}`,
      );
    }
    if (responseSnippet) {
      metaParts.push(responseSnippet);
    }
    if (code) {
      metaParts.push(code);
    }
    if (requestId) {
      metaParts.push(requestId);
    }
    formattedMessage =
      metaParts.length > 0 ? `${fallback} (${metaParts.join(" · ")})` : fallback;
  }

  return new ApiRequestError(formattedMessage, {
    status: response.status || 500,
    code,
    requestId,
    endpoint,
    method: requestMeta?.method,
    serverMessage,
    responseSnippet,
  });
};

export const readApiErrorMessage = async (
  response: Response,
  fallback: string,
): Promise<string> => {
  const apiError = await readApiError(response, fallback);
  return apiError.message;
};

/**
 * Text & Date Formatting Utilities
 */

export const normalizeMovieTitle = (title: string): string =>
  title.trim().toLowerCase().replace(/\s+/g, " ");

export const findMovieByNormalizedTitle = (
  movies: readonly Movie[],
  title: string,
): Movie | undefined => {
  const normalized = normalizeMovieTitle(title);
  return movies.find(
    (movie) => normalizeMovieTitle(movie.title) === normalized,
  );
};

/**
 * Formats a message timestamp as a short time (e.g. "3:45 PM") for messages sent
 * today, or as a short date (e.g. "Jan 5") for older messages.
 */
export const formatMessageTimestamp = (date: string): string => {
  try {
    const timestamp = new Date(date);
    const now = new Date();

    if (Number.isNaN(timestamp.getTime()) || Number.isNaN(now.getTime())) {
      return "";
    }

    const diffSeconds = Math.floor(
      (now.getTime() - timestamp.getTime()) / 1000,
    );

    if (diffSeconds < 0) {
      return "";
    }

    if (diffSeconds < 86400) {
      const hours = timestamp.getHours();
      const minutes = timestamp.getMinutes();
      const ampm = hours >= 12 ? "PM" : "AM";
      const displayHours = hours % 12 || 12;
      return `${displayHours}:${minutes.toString().padStart(2, "0")} ${ampm}`;
    }

    return timestamp.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  } catch {
    return "";
  }
};

/**
 * Formats a memory/record timestamp as a full date-time string
 * (e.g. "Jan 5, 2025, 3:45 PM").
 */
export const formatMemoryTimestamp = (createdAt: string): string => {
  const parsedDate = new Date(createdAt);
  if (Number.isNaN(parsedDate.getTime())) {
    return "Unknown date";
  }

  return parsedDate.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

// ============================================================================
// Validation Constants & Utilities
// ============================================================================

export const MAX_MESSAGE_LENGTH = 500;
export const MAX_AUTHOR_LENGTH = 50;
export const MAX_MOVIE_TITLE_LENGTH = 200;

export interface ValidationRule {
  required?: boolean;
  maxLength?: number;
  minLength?: number;
  pattern?: RegExp;
  custom?: (value: string) => string | null;
  message?: string;
}

export interface ValidationRules {
  [key: string]: ValidationRule;
}

export interface ValidationResult {
  isValid: boolean;
  errors: Record<string, string>;
  fieldErrors: string[];
}

export const createValidator = (rules: ValidationRules) => {
  return (data: Record<string, unknown>): ValidationResult => {
    const errors: Record<string, string> = {};
    const fieldErrors: string[] = [];

    Object.entries(rules).forEach(([field, rule]) => {
      const rawValue = data[field];
      const value =
        typeof rawValue === "string" ? rawValue : String(rawValue || "");
      const trimmedValue = value.trim();

      if (rule.required && !trimmedValue) {
        const error = rule.message || `${field} is required`;
        errors[field] = error;
        fieldErrors.push(error);
        return;
      }

      if (!trimmedValue && !rule.required) {
        return;
      }

      const cleanValue = sanitizeInput(value);

      if (rule.maxLength && cleanValue.length > rule.maxLength) {
        const error =
          rule.message ||
          `${field} exceeds maximum length of ${rule.maxLength} characters`;
        errors[field] = error;
        fieldErrors.push(error);
      }

      if (rule.minLength && cleanValue.length < rule.minLength) {
        const error =
          rule.message ||
          `${field} must be at least ${rule.minLength} characters`;
        errors[field] = error;
        fieldErrors.push(error);
      }

      if (rule.pattern && !rule.pattern.test(cleanValue)) {
        const error = rule.message || `${field} format is invalid`;
        errors[field] = error;
        fieldErrors.push(error);
      }

      if (rule.custom) {
        const customError = rule.custom(cleanValue);
        if (customError) {
          errors[field] = customError;
          fieldErrors.push(customError);
        }
      }
    });

    return {
      isValid: Object.keys(errors).length === 0,
      errors,
      fieldErrors,
    };
  };
};

export const ValidationPatterns = {
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  url: /^https?:\/\/.+/,
  alphanumeric: /^[a-zA-Z0-9]+$/,
  numeric: /^\d+$/,
  phone: /^\+?[\d\s\-()]+$/,
  slug: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
} as const;

export const CommonRules = {
  required: { required: true },
  email: {
    required: true,
    pattern: ValidationPatterns.email,
    message: "Please enter a valid email address",
  },
  url: {
    pattern: ValidationPatterns.url,
    message: "Please enter a valid URL starting with http:// or https://",
  },
  username: {
    required: true,
    minLength: 3,
    maxLength: 20,
    pattern: ValidationPatterns.alphanumeric,
    message: "Username must be 3-20 alphanumeric characters",
  },
  password: {
    required: true,
    minLength: 8,
    message: "Password must be at least 8 characters long",
  },
  movieTitle: {
    required: true,
    maxLength: MAX_MOVIE_TITLE_LENGTH,
    message: `Movie title must be ${MAX_MOVIE_TITLE_LENGTH} characters or less`,
  },
  messageContent: {
    required: true,
    maxLength: MAX_MESSAGE_LENGTH,
    message: `Message must be ${MAX_MESSAGE_LENGTH} characters or less`,
  },
  messageAuthor: {
    required: false,
    maxLength: MAX_AUTHOR_LENGTH,
    message: `Author name must be ${MAX_AUTHOR_LENGTH} characters or less`,
  },
  placeName: {
    required: true,
    maxLength: 100,
    message: "Place name must be 100 characters or less",
  },
  notes: {
    required: false,
    maxLength: 500,
    message: "Notes must be 500 characters or less",
  },
} as const;

export const validatePlace = createValidator({
  name: CommonRules.placeName,
  notes: CommonRules.notes,
});

export const validateMemory = createValidator({
  note: {
    required: true,
    maxLength: 500,
    custom: (value) => {
      const mentions = value.match(/(@\w+)/g);
      if (mentions) {
        const invalidMentions = mentions.filter(
          (mention) => !["@aaron", "@electra"].includes(mention.toLowerCase()),
        );
        if (invalidMentions.length > 0) {
          return `Invalid mentions: ${invalidMentions.join(", ")}. Only @aaron and @electra are allowed.`;
        }
      }
      return null;
    },
  } as ValidationRule,
  movieTitle: {
    required: true,
    maxLength: MAX_MOVIE_TITLE_LENGTH,
  } as ValidationRule,
  author: {
    required: true,
    maxLength: MAX_AUTHOR_LENGTH,
  } as ValidationRule,
});

export const validateAndThrow = (
  validator: (data: Record<string, unknown>) => ValidationResult,
  data: Record<string, unknown>,
): ValidationResult => {
  const result = validator(data);
  if (!result.isValid) {
    const [firstError] = Object.values(result.errors);
    throw new Error(firstError || "Validation failed");
  }
  return result;
};

/**
 * Random & Array Math Utilities
 */

/**
 * Cryptographically secure pseudo-random number generator
 * Returns a floating-point, pseudo-random number between 0 (inclusive) and 1 (exclusive).
 */
export const getSecureRandom = (): number => {
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    const array = new Uint32Array(1);
    crypto.getRandomValues(array);
    return array[0] / (0xffffffff + 1);
  }
  return Math.random();
};

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const shallowCloneArray = <T>(arr: T[]): T[] => [...arr];

export const shuffleArray = <T>(array: T[]): T[] => {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(getSecureRandom() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
};

export const randomUtils = {
  /**
   * Get random item from array using secure random
   */
  randomItem: <T>(array: T[]): T => {
    return array[Math.floor(getSecureRandom() * array.length)];
  },

  /**
   * Get random number in range
   */
  randomRange: (min: number, max: number): number => {
    return min + getSecureRandom() * (max - min);
  },

  /**
   * Get random integer in range
   */
  randomInt: (min: number, max: number): number => {
    return Math.floor(min + getSecureRandom() * (max - min));
  },

  /**
   * Get random boolean
   */
  randomBool: (): boolean => getSecureRandom() > 0.5,

  /**
   * Generate confetti particle properties
   */
  generateConfettiParticle: (id: number, colors: string[]) => ({
    id,
    x: getSecureRandom() * 100,
    color: randomUtils.randomItem(colors),
    delay: getSecureRandom() * 0.5,
    rotation: getSecureRandom() * 360,
    scale: 0.5 + getSecureRandom() * 0.5,
    isRounded: randomUtils.randomBool(),
  }),

  /**
   * Generate star particle for cursor trail
   */
  generateCursorStar: (x: number, y: number, id: number) => ({
    id,
    x,
    y,
    opacity: 1,
    scale: 0.5 + getSecureRandom(),
  }),
};

/**
 * Concurrency & Timing Utilities
 */

/**
 * Helper to control concurrency when processing array items
 * @param items The array of items to process
 * @param concurrency The maximum number of concurrent operations
 * @param fn The async function to execute for each item
 * @returns A promise that resolves to an array of results in the same order as the input items
 */
export const concurrentMap = async <T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> => {
  if (items.length === 0) {
    return [];
  }

  const results = new Array<R>(items.length);
  let currentIndex = 0;
  let hasError = false;

  const worker = async () => {
    while (!hasError) {
      const index = currentIndex++;
      if (index >= items.length) {
        break;
      }
      try {
        results[index] = await fn(items[index]);
      } catch (error) {
        hasError = true;
        throw error;
      }
    }
  };

  // Start workers
  const workers = Array.from(
    { length: Math.min(items.length, concurrency) },
    worker,
  );

  await Promise.all(workers);
  return results;
};

export const throttle = <T extends (...args: unknown[]) => unknown>(
  func: T,
  limit: number,
) => {
  let inThrottle = false;
  return (...args: Parameters<T>) => {
    if (!inThrottle) {
      func(...args);
      inThrottle = true;
      setTimeout(() => {
        inThrottle = false;
      }, limit);
    }
  };
};

export const debounce = <T extends (...args: unknown[]) => unknown>(
  func: T,
  wait: number,
  immediate = false,
) => {
  let timeout: ReturnType<typeof setTimeout> | null = null;

  return function (this: unknown, ...args: Parameters<T>) {
    const later = () => {
      timeout = null;
      if (!immediate) func.apply(this, args);
    };

    const callNow = immediate && !timeout;

    if (timeout) clearTimeout(timeout);
    timeout = setTimeout(later, wait);

    if (callNow) func.apply(this, args);
  };
};

export const scheduleIdleWork = (
  work: () => void,
  timeoutMs = 2000,
): (() => void) => {
  if (typeof window === "undefined") return () => undefined;

  if (typeof window.requestIdleCallback === "function") {
    const idleId = window.requestIdleCallback(work, { timeout: timeoutMs });
    return () => window.cancelIdleCallback(idleId);
  }

  const timerId = globalThis.setTimeout(work, Math.min(timeoutMs, 400));
  return () => globalThis.clearTimeout(timerId);
};

export interface LazyWithRetryOptions {
  /**
   * Maximum number of retry attempts before giving up and propagating the error.
   * Default: 3
   */
  maxRetries?: number;
  /**
   * Initial delay in milliseconds before the first retry.
   * Default: 500ms
   */
  initialDelayMs?: number;
  /**
   * Maximum backoff delay in milliseconds.
   * Default: 4000ms
   */
  maxDelayMs?: number;
  /**
   * Exponential factor to multiply delay on each subsequent attempt.
   * Default: 2
   */
  backoffFactor?: number;
  /**
   * Optional name of the component being loaded, used in log messages and diagnostics.
   */
  componentName?: string;
}

const DEFAULT_OPTIONS: Required<Omit<LazyWithRetryOptions, "componentName">> = {
  maxRetries: 3,
  initialDelayMs: 500,
  maxDelayMs: 4000,
  backoffFactor: 2,
};

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Executes a dynamic component import with exponential backoff retry for transient network / chunk load errors.
 */
export async function importWithExponentialBackoff<
  T extends React.ComponentType<unknown>,
>(
  importFn: () => Promise<{ default: T }>,
  options?: LazyWithRetryOptions,
): Promise<{ default: T }> {
  const maxRetries = options?.maxRetries ?? DEFAULT_OPTIONS.maxRetries;
  const initialDelayMs = options?.initialDelayMs ?? DEFAULT_OPTIONS.initialDelayMs;
  const maxDelayMs = options?.maxDelayMs ?? DEFAULT_OPTIONS.maxDelayMs;
  const backoffFactor = options?.backoffFactor ?? DEFAULT_OPTIONS.backoffFactor;
  const compName = options?.componentName || "AnonymousLazyComponent";

  let attempt = 0;

  while (true) {
    try {
      return await importFn();
    } catch (err) {
      attempt++;
      const errorMessage = getErrorMessage(err);
      const isLastAttempt = attempt > maxRetries;

      if (isLastAttempt) {
        console.error(
          `[lazyWithRetry] Failed to load component <${compName}> after ${attempt} attempts (${maxRetries} retries exhausted): ${errorMessage}`,
          err,
        );

        recordClientError(err, {
          source: "lazyWithRetry",
          component: compName,
          attempt,
          maxRetries,
        });

        throw err;
      }

      // Calculate exponential backoff delay: initialDelay * factor^(attempt - 1)
      const calculatedDelay = initialDelayMs * Math.pow(backoffFactor, attempt - 1);
      const backoffDelayMs = Math.min(calculatedDelay, maxDelayMs);

      console.warn(
        `[lazyWithRetry] Dynamic import failed for <${compName}> (attempt ${attempt}/${maxRetries + 1}). Retrying in ${backoffDelayMs}ms... Error: ${errorMessage}`,
        err,
      );

      await delay(backoffDelayMs);
    }
  }
}
