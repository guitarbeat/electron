export interface LogContext {
  requestId?: string;
  scope?: string;
  userId?: string;
  path?: string;
  method?: string;
  status?: number;
  durationMs?: number;
  [key: string]: unknown;
}

export interface ServerLogEntry {
  id: string;
  timestamp: string;
  level: "WARN" | "ERROR";
  message: string;
  requestId?: string;
  scope?: string;
  userId?: string;
  method?: string;
  path?: string;
  status?: number;
  durationMs?: number;
  errorName?: string;
  errorCode?: string;
}

const MAX_RECENT_SERVER_LOGS = 50;
const recentServerLogs: ServerLogEntry[] = [];

export const redactSecrets = (input: string): string =>
  input
    // Redact credentials in database/HTTP URLs (e.g. postgres://user:pass@host)
    .replace(
      /(\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|https?):\/\/)([^:@/\s]+):([^@/\s]+)@/gi,
      "$1$2:[REDACTED]@",
    )
    // Redact Bearer / Basic authorization tokens
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, "$1 [REDACTED]")
    // Redact query/key-value secrets
    .replace(
      /([?&](?:api_?key|apikey|token|secret|password|pin|sig|signature)=)[^&\s"']+/gi,
      "$1[REDACTED]",
    );

const EXTRA_ERROR_FIELDS = [
  "errno",
  "syscall",
  "severity",
  "detail",
  "hint",
  "schema",
  "table",
  "constraint",
  "routine",
] as const;

const formatErrorDetails = (
  error: unknown,
  seen: Set<unknown> = new Set(),
  depth: number = 0,
): Record<string, unknown> | string => {
  if (error instanceof Error) {
    if (seen.has(error) || depth > 4) {
      return { name: error.name, message: "[Circular or nested error omitted]" };
    }
    seen.add(error);

    const errorObj: Record<string, unknown> = {
      name: error.name,
      message: redactSecrets(error.message),
      stack: error.stack ? redactSecrets(error.stack) : error.stack,
    };

    const errRecord = error as unknown as Record<string, unknown>;
    if (errRecord.code) {
      errorObj.code = errRecord.code;
    }
    if (errRecord.status) {
      errorObj.status = errRecord.status;
    }
    for (const field of EXTRA_ERROR_FIELDS) {
      const value = errRecord[field];
      if (value !== undefined && value !== null && value !== "") {
        errorObj[field] =
          typeof value === "string" ? redactSecrets(value) : value;
      }
    }
    if (
      "errors" in errRecord &&
      Array.isArray(errRecord.errors) &&
      errRecord.errors.length > 0
    ) {
      errorObj.errors = errRecord.errors
        .slice(0, 5)
        .map((inner) => formatErrorDetails(inner, seen, depth + 1));
    }
    if ("cause" in error && error.cause) {
      errorObj.cause = formatErrorDetails(error.cause, seen, depth + 1);
    }
    return errorObj;
  }
  if (typeof error === "object" && error !== null) {
    return error as Record<string, unknown>;
  }
  return redactSecrets(String(error));
};

const formatPrefix = (level: string, context?: LogContext): string => {
  const timestamp = new Date().toISOString();
  const ctxParts: string[] = [];
  if (context?.requestId) ctxParts.push(`req:${context.requestId}`);
  if (context?.scope) ctxParts.push(`scope:${context.scope}`);
  if (context?.userId) ctxParts.push(`user:${context.userId}`);

  const ctxStr = ctxParts.length > 0 ? ` [${ctxParts.join(" ")}]` : "";
  return `[${timestamp}] [${level}]${ctxStr}`;
};

const recordServerLog = (
  level: "WARN" | "ERROR",
  message: unknown,
  args: unknown[],
  context?: LogContext,
): void => {
  const firstError = args.find((arg) => arg instanceof Error);
  const errorRecord = firstError
    ? (firstError as unknown as Record<string, unknown>)
    : undefined;
  const rawMessage =
    typeof message === "string" ? message : redactSecrets(String(message));

  recentServerLogs.unshift({
    id: `srv_${Date.now().toString(36)}_${recentServerLogs.length}`,
    timestamp: new Date().toISOString(),
    level,
    message: redactSecrets(rawMessage).slice(0, 400),
    requestId: context?.requestId,
    scope: context?.scope,
    userId: context?.userId,
    method: typeof context?.method === "string" ? context.method : undefined,
    path:
      typeof context?.path === "string"
        ? redactSecrets(context.path).slice(0, 200)
        : undefined,
    status: typeof context?.status === "number" ? context.status : undefined,
    durationMs:
      typeof context?.durationMs === "number" ? context.durationMs : undefined,
    errorName: firstError?.name,
    errorCode:
      typeof errorRecord?.code === "string" ? errorRecord.code : undefined,
  });

  if (recentServerLogs.length > MAX_RECENT_SERVER_LOGS) {
    recentServerLogs.pop();
  }
};

export const getRecentServerLogs = (limit: number = 20): ServerLogEntry[] =>
  recentServerLogs.slice(0, Math.max(1, Math.min(limit, MAX_RECENT_SERVER_LOGS)));

export const clearRecentServerLogs = (): void => {
  recentServerLogs.length = 0;
};

export const logger = {
  debug: (message: unknown, ...args: unknown[]) => {
    if (process.env.NODE_ENV !== "production" || process.env.DEBUG) {
      console.debug(formatPrefix("DEBUG"), message, ...args);
    }
  },
  info: (message: unknown, ...args: unknown[]) => {
    console.info(formatPrefix("INFO"), message, ...args);
  },
  warn: (message: unknown, ...args: unknown[]) => {
    recordServerLog("WARN", message, args);
    console.warn(formatPrefix("WARN"), message, ...args);
  },
  error: (message: unknown, ...args: unknown[]) => {
    recordServerLog("ERROR", message, args);
    const formattedArgs = args.map((arg) =>
      arg instanceof Error ? formatErrorDetails(arg) : arg,
    );
    console.error(formatPrefix("ERROR"), message, ...formattedArgs);
  },
  withContext: (context: LogContext) => ({
    debug: (message: unknown, ...args: unknown[]) => {
      if (process.env.NODE_ENV !== "production" || process.env.DEBUG) {
        console.debug(formatPrefix("DEBUG", context), message, ...args);
      }
    },
    info: (message: unknown, ...args: unknown[]) => {
      console.info(formatPrefix("INFO", context), message, ...args);
    },
    warn: (message: unknown, ...args: unknown[]) => {
      recordServerLog("WARN", message, args, context);
      console.warn(formatPrefix("WARN", context), message, ...args);
    },
    error: (message: unknown, ...args: unknown[]) => {
      recordServerLog("ERROR", message, args, context);
      const formattedArgs = args.map((arg) =>
        arg instanceof Error ? formatErrorDetails(arg) : arg,
      );
      console.error(formatPrefix("ERROR", context), message, ...formattedArgs);
    },
  }),
};


