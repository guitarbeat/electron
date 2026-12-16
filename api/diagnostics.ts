import { randomBytes } from "node:crypto";
import {
  badRequestResponse,
  jsonResponse,
  mergeHeaders,
  methodNotAllowedResponse,
} from "./_lib/http.js";
import {
  getRecentServerLogs,
  logger,
  redactSecrets,
} from "./_lib/logger.js";
import {
  isSharedStateConfigured,
  isSharedStateWriteConfigured,
} from "./_lib/sharedStateStore.js";
import { hasAccessSession } from "./_lib/session.js";
import { withWebHandler } from "./_lib/webHandler.js";

export interface DiagnosticLogPayload {
  level?: "error" | "warn" | "info" | "debug" | "metric";
  type?: "error" | "warn" | "info" | "debug" | "metric";
  message?: string;
  metricName?: string;
  metricValue?: number;
  metricUnit?: string;
  metrics?: Record<string, number | string>;
  stack?: string;
  componentStack?: string;
  module?: string;
  context?: Record<string, unknown>;
  timestamp?: string;
  url?: string;
  userAgent?: string;
  viewport?: string;
  retryCount?: number;
}

const MAX_PAYLOAD_SIZE_BYTES = 65536;
const MAX_FIELD_LENGTH = 2000;
const DIAGNOSTIC_WINDOW_MS = 60_000;
const DIAGNOSTIC_MAX_REQUESTS = 30;
const diagnosticRequests = new Map<string, { count: number; resetAt: number }>();

const SENSITIVE_CONTEXT_KEY =
  /pin|pass(word)?|secret|token|auth(orization)?|cookie|session|credential|database_?url|connection_?string|api_?key/i;

const truncate = (value: unknown, max = MAX_FIELD_LENGTH): string | undefined =>
  typeof value === "string" ? redactSecrets(value).slice(0, max) : undefined;

export const sanitizeDiagnosticContext = (
  value: unknown,
  depth: number = 0,
): unknown => {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value === "string") {
    return redactSecrets(value).slice(0, 400);
  }
  if (depth >= 3) {
    return "[Truncated]";
  }
  if (Array.isArray(value)) {
    return value
      .slice(0, 15)
      .map((item) => sanitizeDiagnosticContext(item, depth + 1))
      .filter((item) => item !== undefined);
  }
  if (typeof value === "object") {
    const entries: Array<[string, unknown]> = [];
    for (const [rawKey, rawVal] of Object.entries(
      value as Record<string, unknown>,
    ).slice(0, 25)) {
      const key = truncate(rawKey, 80);
      if (!key) continue;
      if (SENSITIVE_CONTEXT_KEY.test(key)) {
        entries.push([key, "[REDACTED]"]);
        continue;
      }
      const sanitized = sanitizeDiagnosticContext(rawVal, depth + 1);
      if (sanitized !== undefined) {
        entries.push([key, sanitized]);
      }
    }
    return entries.length > 0 ? Object.fromEntries(entries) : undefined;
  }
  return truncate(String(value), 200);
};

const getClientKey = (request: Request): string =>
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

const isRateLimited = (request: Request): boolean => {
  const now = Date.now();
  const key = getClientKey(request);
  const current = diagnosticRequests.get(key);
  if (!current || current.resetAt <= now) {
    diagnosticRequests.set(key, { count: 1, resetAt: now + DIAGNOSTIC_WINDOW_MS });
    return false;
  }
  current.count += 1;
  return current.count > DIAGNOSTIC_MAX_REQUESTS;
};

export async function diagnosticsHandler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: mergeHeaders({
        Allow: "GET, POST, OPTIONS",
      }),
    });
  }

  if (req.method === "GET") {
    let authenticated = false;
    try {
      authenticated = hasAccessSession(req);
    } catch {
      authenticated = false;
    }
    if (!authenticated) {
      // Unauthenticated callers only get a liveness signal. Runtime details,
      // capability flags and recent server logs are household-only.
      return jsonResponse({
        ok: true,
        service: "diagnostics",
        status: "healthy",
        timestamp: new Date().toISOString(),
      });
    }
    const mem = process.memoryUsage();
    return jsonResponse({
      ok: true,
      service: "diagnostics",
      status: "healthy",
      timestamp: new Date().toISOString(),
      environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "development",
      runtime: {
        nodeVersion: process.version,
        platform: process.platform,
        uptimeSeconds: Math.round(process.uptime()),
        memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
        heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
      },
      capabilities: {
        databaseConfigured: isSharedStateConfigured(),
        databaseWriteConfigured: isSharedStateWriteConfigured(),
        sessionSecretConfigured: Boolean(process.env.SESSION_SIGNING_SECRET?.trim()),
        omdbConfigured: Boolean(process.env.OMDB_API_KEY?.trim()),
      },
      recentServerIssues: getRecentServerLogs(15),
    });
  }

  if (req.method !== "POST") {
    return methodNotAllowedResponse("GET, POST, OPTIONS");
  }

  if (isRateLimited(req)) {
    return new Response(JSON.stringify({ error: "Too many diagnostic reports." }), {
      status: 429,
      headers: { "Content-Type": "application/json", "Retry-After": "60" },
    });
  }

  try {
    const rawBody = await req.text();
    if (!rawBody || rawBody.length > MAX_PAYLOAD_SIZE_BYTES) {
      return badRequestResponse(
        rawBody ? "Payload exceeds maximum allowed size (64KB)." : "Request body is required.",
      );
    }

    let payload: DiagnosticLogPayload;
    try {
      payload = JSON.parse(rawBody) as DiagnosticLogPayload;
    } catch {
      return badRequestResponse("Invalid JSON payload.");
    }

    const isMetric =
      payload.type === "metric" ||
      payload.level === "metric" ||
      Boolean(payload.metricName) ||
      Boolean(payload.metrics);

    let message = payload.message;
    if (!message || typeof message !== "string") {
      if (isMetric) {
        message = payload.metricName
          ? `Performance Metric: ${payload.metricName} = ${payload.metricValue ?? "N/A"}${payload.metricUnit || ""}`
          : `Performance Metrics Batch (${Object.keys(payload.metrics || {}).length} items)`;
      } else {
        return badRequestResponse("Field 'message' (string) is required.");
      }
    }

    const logId = `diag_${Date.now()}_${randomBytes(4).toString("hex")}`;
    const receivedAt = new Date().toISOString();
    const moduleName = truncate(payload.module, 120) || (isMetric ? "PerformanceMetrics" : "UnknownModule");
    const level = isMetric ? "info" : payload.level || "error";
    message = truncate(message) || "Client diagnostic report";

    const sanitizedContext = sanitizeDiagnosticContext(payload.context) as
      | Record<string, unknown>
      | undefined;
    const correlatedRequestId =
      (sanitizedContext && typeof sanitizedContext.requestId === "string"
        ? sanitizedContext.requestId
        : undefined) ||
      req.headers.get("x-request-id") ||
      logId;

    const diagLogger = logger.withContext({
      requestId: correlatedRequestId,
      scope: isMetric ? "client_metrics" : "client_diagnostics",
      module: moduleName,
      path: truncate(payload.url, 300),
      level,
    });

    const details = {
      id: logId,
      receivedAt,
      clientTimestamp: truncate(payload.timestamp, 80),
      module: moduleName,
      message,
      url: truncate(payload.url, 500),
      userAgent: truncate(payload.userAgent, 500),
      viewport: truncate(payload.viewport, 80),
      retryCount: Number.isInteger(payload.retryCount) ? payload.retryCount : undefined,
      stack: truncate(payload.stack),
      componentStack: truncate(payload.componentStack),
      metricName: truncate(payload.metricName, 120),
      metricValue: typeof payload.metricValue === "number" && Number.isFinite(payload.metricValue) ? payload.metricValue : undefined,
      metricUnit: truncate(payload.metricUnit, 40),
      metrics: payload.metrics && typeof payload.metrics === "object" ? Object.fromEntries(Object.entries(payload.metrics).slice(0, 50).map(([key, value]) => [truncate(key, 80), typeof value === "string" ? truncate(value, 120) : value])) : undefined,
      context: sanitizedContext,
    };

    if (isMetric) {
      diagLogger.info(`[Client Metric in <${moduleName}>]: ${message}`, details);
    } else if (level === "warn") {
      diagLogger.warn(`[Client Warning in <${moduleName}>]: ${message}`, details);
    } else if (level === "info" || level === "debug") {
      diagLogger.info(`[Client Info in <${moduleName}>]: ${message}`, details);
    } else {
      diagLogger.error(`[Client Error in <${moduleName}>]: ${message}`, details);
    }

    return jsonResponse({
      ok: true,
      id: logId,
      receivedAt,
    });
  } catch (error) {
    logger.error("Failed to process diagnostic error report:", error);
    return jsonResponse(
      {
        ok: false,
        error: "Failed to process diagnostics report",
      },
      { status: 500 },
    );
  }
}

export default withWebHandler(diagnosticsHandler);
