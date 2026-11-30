import { randomBytes } from "node:crypto";
import { serverErrorResponse } from "./http.js";
import { logger } from "./logger.js";
import {
  isWebRequest,
  toWebRequest,
  writeFetchResponse,
  type NodeLikeRequest,
  type NodeLikeResponse,
} from "./nodeBridge.js";

type WebHandler = (req: Request) => Promise<Response> | Response;

type DualModeHandler = {
  (req: Request): Promise<Response>;
  (req: NodeLikeRequest, res: NodeLikeResponse): Promise<void>;
};

const generateRequestId = (): string =>
  `req_${Date.now().toString(36)}_${randomBytes(6).toString("hex")}`;

const extractSafeErrorCode = (error: unknown): string | undefined => {
  if (!error || typeof error !== "object") {
    return undefined;
  }
  const code = (error as { code?: unknown }).code;
  if (typeof code === "string" && /^[A-Z0-9_-]{2,48}$/i.test(code)) {
    return code;
  }
  return undefined;
};

const tryReadHeader = (
  req: Request | NodeLikeRequest,
  name: string,
): string | undefined => {
  try {
    if (isWebRequest(req)) {
      return req.headers.get(name)?.trim() || undefined;
    }
    const headers = (req as NodeLikeRequest).headers;
    if (!headers || headers instanceof Headers) {
      return undefined;
    }
    const value = headers[name];
    return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
  } catch {
    return undefined;
  }
};

const withRequestHeaders = (req: Request, requestId: string): Request => {
  try {
    if (req.headers.get("x-request-id")) {
      return req;
    }
    const headers = new Headers(req.headers);
    headers.set("x-request-id", requestId);
    return new Request(req, { headers });
  } catch {
    return req;
  }
};

const attachResponseDiagnostics = (
  response: Response,
  requestId: string,
  durationMs: number,
): Response => {
  try {
    if (!response.headers.get("x-request-id")) {
      response.headers.set("X-Request-Id", requestId);
    }
    response.headers.set("X-Response-Time", `${durationMs}ms`);
    return response;
  } catch {
    const headers = new Headers(response.headers);
    if (!headers.get("x-request-id")) {
      headers.set("X-Request-Id", requestId);
    }
    headers.set("X-Response-Time", `${durationMs}ms`);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
};

const SLOW_REQUEST_THRESHOLD_MS = 1500;

export function withWebHandler(handler: WebHandler): DualModeHandler {
  const dualModeHandler = async (
    req: Request | NodeLikeRequest,
    res?: NodeLikeResponse,
  ): Promise<Response | void> => {
    const requestId = tryReadHeader(req, "x-request-id") || generateRequestId();
    const startTime = Date.now();
    const rawUrl = isWebRequest(req) ? req.url : (req as NodeLikeRequest).url;
    const rawMethod = isWebRequest(req)
      ? req.method
      : (req as NodeLikeRequest).method;

    try {
      const baseRequest = isWebRequest(req)
        ? withRequestHeaders(req, requestId)
        : await toWebRequest({
            ...req,
            headers: {
              ...req.headers,
              "x-request-id": requestId,
            },
          });

      const rawResponse = await handler(baseRequest);
      const durationMs = Date.now() - startTime;
      const response = attachResponseDiagnostics(rawResponse, requestId, durationMs);

      if (response.status >= 500 || durationMs >= SLOW_REQUEST_THRESHOLD_MS) {
        const reqLogger = logger.withContext({
          requestId,
          method: rawMethod || "GET",
          path: rawUrl,
          status: response.status,
          durationMs,
        });
        if (response.status >= 500) {
          reqLogger.warn(
            `${rawMethod || "GET"} ${rawUrl || ""} returned HTTP ${response.status} (${durationMs}ms)`,
          );
        } else {
          reqLogger.warn(
            `Slow API request ${rawMethod || "GET"} ${rawUrl || ""} -> HTTP ${response.status} (${durationMs}ms)`,
          );
        }
      }

      if (!res) {
        return response;
      }

      await writeFetchResponse(res, response);
    } catch (error) {
      const durationMs = Date.now() - startTime;
      const code = extractSafeErrorCode(error);

      const reqLogger = logger.withContext({
        requestId,
        method: rawMethod || "GET",
        path: rawUrl,
        status: 500,
        durationMs,
      });

      reqLogger.error(
        `Fatal error handling ${rawMethod || "GET"} ${rawUrl || ""} (${durationMs}ms):`,
        error,
      );

      const response = attachResponseDiagnostics(
        serverErrorResponse(error, { requestId, code }),
        requestId,
        durationMs,
      );

      if (res) {
        await writeFetchResponse(res, response);
        return;
      }

      return response;
    }
  };

  return dualModeHandler as DualModeHandler;
}

