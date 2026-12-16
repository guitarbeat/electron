import type {
  MutationRequest,
  StateScope,
  StateScopeDataMap,
} from "../../apps/web/src/services/state.js";
import {
  badRequestResponse,
  conflictResponse,
  jsonResponse,
  methodNotAllowedResponse,
  normalizeEtag,
  serverErrorResponse,
  toQuotedEtag,
  unauthorizedResponse,
} from "./http.js";
import { patchSharedStateFile } from "./sharedStateStore.js";
import { logger } from "./logger.js";
import { hasAccessSession, requireProfileUser } from "./session.js";
import {
  buildFallbackScopeData,
  computeVersion,
  getScopeDefinition,
  getScopeWarning,
  parseMutationRequest,
  readScopeStoredData,
} from "./state.js";

const extractSafeErrorCode = (error: unknown): string | undefined => {
  if (!error || typeof error !== "object") {
    return undefined;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && /^[A-Z0-9_-]{2,48}$/i.test(code)
    ? code
    : undefined;
};

export const createReadHandler =
  <TScope extends StateScope>(scope: TScope) =>
  async (request: Request): Promise<Response> => {
    let requestId: string | undefined;

    try {
      if (request.method !== "GET") return methodNotAllowedResponse("GET");

      // Every state scope holds household-private data (messages, watchlist,
      // places, quiz answers, PIN state, ...). Nothing here is needed before
      // login: the profile picker reads /api/session instead.
      if (!hasAccessSession(request)) {
        return unauthorizedResponse("Profile session required.");
      }

      requestId = request.headers.get("x-request-id") ?? undefined;
      const reqLogger = logger.withContext({
        requestId,
        scope,
        method: request.method,
        path: request.url,
      });

      let clientData: StateScopeDataMap[TScope];
      let version: string;
      let degraded = false;
      let warning: string | undefined;

      try {
        const stored = await readScopeStoredData(scope, { bypassCache: true });
        clientData = stored.clientData;
        version = stored.version;
        if (stored.usesFallbackStore) {
          degraded = true;
          warning = getScopeWarning(
            new Error("DATABASE_URL is not configured."),
          );
          reqLogger.warn(`Scope "${scope}" using fallback store (DATABASE_URL not configured).`);
        }
      } catch (error) {
        const fallback = buildFallbackScopeData(scope);
        clientData = fallback.clientData;
        version = fallback.version;
        degraded = true;
        warning = getScopeWarning(error);
        reqLogger.warn(`Falling back to default ${scope} state.`, error);
      }

      const incomingEtag = normalizeEtag(request.headers.get("if-none-match"));
      if (
        !degraded &&
        incomingEtag &&
        incomingEtag === normalizeEtag(version)
      ) {
        return new Response(null, {
          status: 304,
          headers: { ETag: toQuotedEtag(version), "Cache-Control": "no-store" },
        });
      }

      return jsonResponse(
        { data: clientData, version, degraded, warning },
        { headers: { ETag: toQuotedEtag(version) } },
      );
    } catch (error) {
      logger
        .withContext({
          requestId,
          scope,
          method: request.method,
          path: request.url,
        })
        .error(
          `Failed to read ${scope} state during ${request.method} ${request.url}:`,
          error,
        );
      const fallback = buildFallbackScopeData(scope);
      return jsonResponse(
        {
          data: fallback.clientData,
          version: fallback.version,
          degraded: true,
          warning: getScopeWarning(error),
        },
        { status: 200 },
      );
    }
  };

export const createMutateHandler =
  <TScope extends StateScope>(scope: TScope) =>
  async (request: Request): Promise<Response> => {
    let requestId: string | undefined;
    let currentUser: ReturnType<typeof requireProfileUser> = null;
    let currentOp: string | undefined;

    try {
      if (request.method !== "POST") return methodNotAllowedResponse("POST");
      requestId = request.headers.get("x-request-id") ?? undefined;

      const definition = getScopeDefinition(scope);
      if (!definition.mutate) {
        return badRequestResponse(`Mutations are not supported for ${scope}.`);
      }

      let mutation: MutationRequest;
      try {
        mutation = await parseMutationRequest(request);
        currentOp = mutation.op;
      } catch (error) {
        return badRequestResponse(
          error instanceof Error ? error.message : "Invalid mutation request.",
        );
      }

      currentUser = requireProfileUser(request);
      const anonymousAllowed =
        !currentUser &&
        Boolean(
          definition.allowAnonymousMutation?.(mutation.op, mutation.payload),
        );
      if (!currentUser && !anonymousAllowed) {
        return unauthorizedResponse("Profile session required.");
      }

      const reqLogger = logger.withContext({
        requestId,
        scope,
        userId: currentUser ?? undefined,
        method: request.method,
        path: request.url,
      });

      const latest = await readScopeStoredData(scope, { bypassCache: true });
      if (mutation.baseVersion !== latest.version) {
        reqLogger.warn(
          `[state] Version divergence on "${scope}" (op: ${mutation.op}): ` +
            `client sent ${mutation.baseVersion.slice(0, 8)}…, ` +
            `server has ${latest.version.slice(0, 8)}…. ` +
            `Proceeding with last-writer-wins merge.`,
        );
      }

      const result = definition.mutate(
        latest.stored,
        mutation.op,
        mutation.payload,
        {
          currentUser,
          now: new Date().toISOString(),
        },
      );
      if (!result.ok) {
        return conflictResponse({
          currentData: latest.clientData,
          currentVersion: latest.version,
          conflict: result.conflict,
        });
      }

      const clientData = definition.toClient(
        result.data,
      ) as StateScopeDataMap[TScope];
      const nextVersion = computeVersion(clientData);
      await patchSharedStateFile(
        definition.filename,
        definition.serialize(result.data),
      );

      return jsonResponse(
        {
          data: clientData,
          version: nextVersion,
          degraded: false,
          applied: true,
        },
        { headers: { ETag: toQuotedEtag(nextVersion) } },
      );
    } catch (error) {
      const reqLogger = logger.withContext({
        requestId,
        scope,
        userId: currentUser ?? undefined,
        method: request.method,
        path: request.url,
        status: 500,
      });
      reqLogger.error(
        `Failed to mutate ${scope} state${currentOp ? ` (op: ${currentOp})` : ""} during ${request.method} ${request.url}:`,
        error,
      );
      return serverErrorResponse(error, {
        requestId,
        code: extractSafeErrorCode(error),
      });
    }
  };
