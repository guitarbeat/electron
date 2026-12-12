import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { redactSecrets } from "../../api/_lib/logger.ts";
import {
  toWebRequest,
  writeFetchResponse,
  type NodeLikeRequest,
  type NodeLikeResponse,
} from "../../api/_lib/nodeBridge.ts";

const apiRoot = path.resolve(import.meta.dirname, "../../api");

export interface ServerlessRuntimeAdapterOptions {
  allowedOrigins?: string[] | string;
}

export const resolveApiModulePath = (apiPath: string): string => {
  if (apiPath === "/api/agent/v1" || apiPath.startsWith("/api/agent/v1/")) {
    return path.join(apiRoot, "agent.ts");
  }

  if (apiPath === "/stremio" || apiPath.startsWith("/stremio/")) {
    return path.join(apiRoot, "stremio/addon.ts");
  }

  const segments = apiPath.split("/").filter(Boolean);
  if (segments[0] === "api" && segments[1] === "state") {
    if (segments.length === 3) {
      return path.join(apiRoot, "state/[scope].ts");
    }
    if (segments.length === 4 && segments[3] === "mutate") {
      return path.join(apiRoot, "state/[scope]/mutate.ts");
    }
  }

  return path.join(apiRoot, `${apiPath.replace(/^\/api\//, "")}.ts`);
};

export const parseAllowedOrigins = (
  configuredOrigins?: string[] | string,
): string[] => {
  if (Array.isArray(configuredOrigins)) {
    return configuredOrigins.map((o) => o.trim()).filter(Boolean);
  }
  if (typeof configuredOrigins === "string" && configuredOrigins.trim()) {
    return configuredOrigins
      .split(",")
      .map((o) => o.trim())
      .filter(Boolean);
  }

  const envOrigins =
    process.env.ALLOWED_ORIGINS || process.env.CORS_ALLOWED_ORIGINS;
  if (envOrigins && envOrigins.trim()) {
    return envOrigins
      .split(",")
      .map((o) => o.trim())
      .filter(Boolean);
  }

  return [];
};

export const isOriginAllowed = (
  requestOrigin: string | undefined,
  host: string | undefined,
  allowedOrigins: string[],
): boolean => {
  if (!requestOrigin) return false;

  if (allowedOrigins.length > 0) {
    if (allowedOrigins.includes("*")) return true;
    return allowedOrigins.includes(requestOrigin);
  }

  // Fallback for local development when no explicit ALLOWED_ORIGINS are set:
  // Allow same-origin (http(s)://<host>) and localhost / 127.0.0.1 development origins.
  if (host) {
    if (
      requestOrigin === `http://${host}` ||
      requestOrigin === `https://${host}`
    ) {
      return true;
    }
  }

  try {
    const parsed = new URL(requestOrigin);
    if (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "[::1]"
    ) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
};

export const createServerlessRuntimeAdapter = (
  options: ServerlessRuntimeAdapterOptions = {},
): Plugin => ({
  name: "serverless-runtime-adapter",
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      if (
        req.url?.startsWith("/node_modules/.vite/") ||
        req.url?.startsWith("/src/")
      ) {
        const origSetHeader = res.setHeader.bind(res);
        res.setHeader = ((name: string, value: number | string | readonly string[]) => {
          if (typeof name === "string" && name.toLowerCase() === "cache-control") {
            return origSetHeader(name, "no-store, no-cache, must-revalidate");
          }
          return origSetHeader(name, value);
        }) as typeof res.setHeader;
        origSetHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      }

      if (!req.url?.startsWith("/api/") && !req.url?.startsWith("/stremio/")) {
        return next();
      }

      const rawOrigin = req.headers.origin;
      const requestOrigin = Array.isArray(rawOrigin)
        ? rawOrigin[0]
        : rawOrigin;
      const rawHost = req.headers.host;
      const host = Array.isArray(rawHost) ? rawHost[0] : rawHost;

      const allowedOriginsList = parseAllowedOrigins(options.allowedOrigins);
      const allowed = isOriginAllowed(requestOrigin, host, allowedOriginsList);

      if (allowed && requestOrigin) {
        if (allowedOriginsList.includes("*")) {
          res.setHeader("Access-Control-Allow-Origin", "*");
        } else {
          res.setHeader("Access-Control-Allow-Origin", requestOrigin);
          res.setHeader("Vary", "Origin");
        }
      }

      res.setHeader(
        "Access-Control-Allow-Methods",
        "GET,POST,PUT,DELETE,OPTIONS",
      );
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type,Authorization",
      );

      if (req.method === "OPTIONS") {
        res.statusCode = allowed || !requestOrigin ? 204 : 403;
        return res.end();
      }

      const startTime = Date.now();
      const rawReqId = req.headers["x-request-id"];
      const requestId =
        (Array.isArray(rawReqId) ? rawReqId[0] : rawReqId)?.trim() ||
        `req_${Date.now().toString(36)}_${randomBytes(4).toString("hex")}`;
      let resolvedFilePath: string | undefined;

      const sendJsonFallback = (status: number, body: Record<string, unknown>) => {
        if (res.headersSent || res.writableEnded) return;
        const durationMs = Date.now() - startTime;
        res.statusCode = status;
        res.setHeader("Content-Type", "application/json");
        res.setHeader("X-Request-Id", requestId);
        res.setHeader("X-Response-Time", `${durationMs}ms`);
        res.end(JSON.stringify(body));
      };

      try {
        const candidatePath = path.resolve(
          resolveApiModulePath(req.url.split("?")[0]),
        );
        if (
          !candidatePath.startsWith(`${apiRoot}${path.sep}`) ||
          !fs.existsSync(candidatePath)
        ) {
          return sendJsonFallback(404, { error: "API route not found" });
        }
        resolvedFilePath = candidatePath;

        const module = await server.ssrLoadModule(resolvedFilePath);
        if (typeof module.default !== "function") {
          return sendJsonFallback(404, { error: "API handler not found" });
        }

        const baseReq = req as NodeLikeRequest;
        const request = await toWebRequest(baseReq, {
          "x-request-id": requestId,
        });
        const response = (await module.default(request)) as Response;
        const durationMs = Date.now() - startTime;

        try {
          if (!response.headers.get("x-request-id")) {
            response.headers.set("X-Request-Id", requestId);
          }
          if (!response.headers.get("x-response-time")) {
            response.headers.set("X-Response-Time", `${durationMs}ms`);
          }
        } catch {
          // Ignore immutable header errors in custom Response objects.
        }

        if (response.status >= 500) {
          console.error(
            `[API Error] [req:${requestId}] ${req.method || "GET"} ${req.url} -> HTTP ${response.status} (${durationMs}ms)`,
          );
        } else if (durationMs >= 1500) {
          console.warn(
            `[API Slow] [req:${requestId}] ${req.method || "GET"} ${req.url} -> HTTP ${response.status} (${durationMs}ms)`,
          );
        }

        await writeFetchResponse(res as NodeLikeResponse, response);
      } catch (error) {
        const durationMs = Date.now() - startTime;
        const errorMessage =
          error instanceof Error ? redactSecrets(error.message) : redactSecrets(String(error));
        const errorCode =
          error &&
          typeof error === "object" &&
          typeof (error as { code?: unknown }).code === "string"
            ? (error as { code: string }).code
            : undefined;
        console.error(
          `[API Error] [req:${requestId}] Failed to execute ${req.method || "GET"} ${req.url}` +
            (resolvedFilePath ? ` (${path.relative(apiRoot, resolvedFilePath)})` : "") +
            ` after ${durationMs}ms: ${errorMessage}`,
          {
            requestId,
            method: req.method || "GET",
            url: req.url,
            durationMs,
            code: errorCode,
            stack: error instanceof Error && error.stack ? redactSecrets(error.stack) : undefined,
          },
        );
        sendJsonFallback(500, { error: "Internal Server Error" });
      }
    });
  },
});
