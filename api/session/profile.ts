import {
  badRequestResponse,
  jsonResponse,
  methodNotAllowedResponse,
  mergeHeaders,
  serverErrorResponse,
} from "../_lib/http.js";
import {
  buildClearPinAttemptCookie,
  buildClearProfileCookie,
  buildPinAttemptCookie,
  buildProfileCookie,
  createProfileToken,
  getSessionState,
  isSameOriginRequest,
} from "../_lib/session.js";
import {
  getPinCoverageState,
  PinStateUnavailableError,
  verifyProfilePin,
} from "../_lib/state.js";
import {
  clearPinAttempts,
  getPinAttemptRecord,
  PIN_IP_POLICY,
  pinAttemptIpKey,
  registerPinFailure,
  type PinAttemptRecord,
} from "../_lib/pinAttemptStore.js";
import { withWebHandler } from "../_lib/webHandler.js";
import { isUser } from "../_lib/common.js";
import { logger } from "../_lib/logger.js";

const SESSION_SECRET_CONFIG_ERROR = [
  "Profile login is unavailable because SESSION_SIGNING_SECRET is not configured.",
  "",
  "Diagnostic (copy/paste):",
  "code=SESSION_SIGNING_SECRET_MISSING",
  "endpoint=/api/session/profile",
  "method=POST",
  "action=Set SESSION_SIGNING_SECRET in .env.local and restart pnpm dev",
].join("\n");

const isMissingSessionSecretError = (error: unknown): boolean =>
  error instanceof Error &&
  error.message === "SESSION_SIGNING_SECRET is not configured.";

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCKOUT_MS = 5 * 60 * 1000;

export const profilePinRateLimitConfig = {
  maxAttempts: MAX_PIN_ATTEMPTS,
  lockoutMs: PIN_LOCKOUT_MS,
} as const;

const getLockoutRemainingSeconds = (lockedUntil: number, now: number): number =>
  Math.max(1, Math.ceil((lockedUntil - now) / 1000));

export const computeNextPinAttemptState = (
  currentFailures: number,
  now: number,
): { failures: number; lockedUntil: number | null } => {
  const nextFailures = currentFailures + 1;
  return {
    failures: nextFailures,
    lockedUntil: nextFailures >= MAX_PIN_ATTEMPTS ? now + PIN_LOCKOUT_MS : null,
  };
};

export interface ProfileSessionDeps {
  getPinCoverageState: typeof getPinCoverageState;
  verifyProfilePin: typeof verifyProfilePin;
  getPinAttemptRecord: typeof getPinAttemptRecord;
  registerPinFailure: typeof registerPinFailure;
  clearPinAttempts: typeof clearPinAttempts;
}

const defaultDeps: ProfileSessionDeps = {
  getPinCoverageState,
  verifyProfilePin,
  getPinAttemptRecord,
  registerPinFailure,
  clearPinAttempts,
};

const NO_ATTEMPTS: PinAttemptRecord = { failures: 0, lockedUntil: null };

const latestLock = (a: number | null, b: number | null): number | null =>
  a === null ? b : b === null ? a : Math.max(a, b);

const pinStateUnavailableResponse = (requestId?: string): Response =>
  jsonResponse(
    {
      error: "Profile login is temporarily unavailable. Please try again in a moment.",
      code: "PIN_STATE_UNAVAILABLE",
      ...(requestId ? { requestId } : {}),
    },
    { status: 503, headers: { "Retry-After": "30" } },
  );

export async function profileSessionHandler(
  req: Request,
  deps: ProfileSessionDeps = defaultDeps,
): Promise<Response> {
  const requestId = req.headers.get("x-request-id") ?? undefined;
  const reqLogger = logger.withContext({
    requestId,
    scope: "session_profile",
    method: req.method,
    path: req.url,
  });
  let targetUser: string | undefined;

  try {
    if ((req.method === "POST" || req.method === "DELETE") && !isSameOriginRequest(req)) {
      reqLogger.warn("Blocked cross-origin profile session request", {
        origin: req.headers.get("origin"),
        host: req.headers.get("host"),
        referer: req.headers.get("referer"),
      });
      return new Response(
        JSON.stringify({
          error: "Invalid request origin.",
          code: "INVALID_ORIGIN",
          ...(requestId ? { requestId } : {}),
        }),
        {
          status: 403,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    if (req.method === "DELETE") {
      let pinProtectedUsers: string[] = [];
      let usersMissingPins: string[] = [];
      try {
        const pinCoverage = await deps.getPinCoverageState();
        pinProtectedUsers = pinCoverage.pinProtectedUsers;
        usersMissingPins = pinCoverage.usersMissingPins;
      } catch (error) {
        logger.error("Failed to read PIN coverage during logout.", error);
      }

      const currentSession = getSessionState(req);
      const url = new URL(req.url, "http://localhost");
      let logoutUser: string | null = url.searchParams.get("user");
      if (!logoutUser) {
        try {
          const body = (await req.json()) as { user?: unknown };
          if (typeof body?.user === "string") {
            logoutUser = body.user;
          }
        } catch {
          // No body, standard DELETE
        }
      }

      const remainingUsers =
        logoutUser && isUser(logoutUser)
          ? currentSession.activeUsers.filter((u) => u !== logoutUser)
          : [];

      if (remainingUsers.length > 0) {
        const nextCurrentUser = remainingUsers[0];
        const token = createProfileToken(nextCurrentUser, remainingUsers);
        return jsonResponse(
          {
            hasAccess: true,
            currentUser: nextCurrentUser,
            activeUsers: remainingUsers,
            pinProtectedUsers,
            usersMissingPins,
            token,
          },
          {
            headers: mergeHeaders(
              {
                "Set-Cookie": buildProfileCookie(
                  req,
                  nextCurrentUser,
                  remainingUsers,
                ),
              },
              {
                "Set-Cookie": buildClearPinAttemptCookie(req),
              },
            ),
          },
        );
      }

      return jsonResponse(
        {
          hasAccess: false,
          currentUser: null,
          activeUsers: [],
          pinProtectedUsers,
          usersMissingPins,
          token: null,
        },
        {
          headers: mergeHeaders(
            {
              "Set-Cookie": buildClearProfileCookie(req),
            },
            {
              "Set-Cookie": buildClearPinAttemptCookie(req),
            },
          ),
        },
      );
    }

    if (req.method !== "POST") {
      return methodNotAllowedResponse("POST, DELETE");
    }

    let payload: unknown;
    try {
      payload = await req.json();
    } catch {
      return badRequestResponse("Invalid JSON payload.");
    }

    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return badRequestResponse("Invalid JSON payload.");
    }

    const user = (payload as { user?: unknown }).user;
    const pin =
      typeof (payload as { pin?: unknown }).pin === "string"
        ? (payload as { pin: string }).pin
        : undefined;

    if (!isUser(user)) {
      return badRequestResponse("A valid user is required.");
    }
    targetUser = user;

    let pinProtectedUsers: string[];
    let usersMissingPins: string[];
    try {
      const pinCoverage = await deps.getPinCoverageState();
      pinProtectedUsers = pinCoverage.pinProtectedUsers;
      usersMissingPins = pinCoverage.usersMissingPins;
    } catch (error) {
      // Fail closed: if we cannot tell whether this profile has a PIN we must
      // not issue a session (this used to fall through as "no PIN required").
      reqLogger.error(
        "Failed to read PIN coverage during profile login; refusing to issue a session.",
        error,
      );
      return pinStateUnavailableResponse(requestId);
    }
    const currentSession = getSessionState(req);
    const requiresPin = pinProtectedUsers.includes(user) && !currentSession.activeUsers.includes(user);

    if (requiresPin) {
      const now = Date.now();

      // Authoritative lockout check is server-side (DB). The cookie is only
      // issued for client-side countdown UX and is never trusted as truth.
      const ipKey = pinAttemptIpKey(req);
      const [userAttemptState, ipAttemptState] = await Promise.all([
        deps.getPinAttemptRecord(user),
        ipKey ? deps.getPinAttemptRecord(ipKey) : Promise.resolve(NO_ATTEMPTS),
      ]);
      const lockUntil = latestLock(
        userAttemptState.lockedUntil,
        ipAttemptState.lockedUntil,
      );

      if (lockUntil && lockUntil > now) {
        const retryAfter = getLockoutRemainingSeconds(lockUntil, now);
        reqLogger.warn(`Profile PIN locked out for ${user} (${retryAfter}s remaining).`);
        return jsonResponse(
          {
            error: `Too many incorrect PIN attempts. Try again in ${retryAfter} seconds.`,
            code: "PIN_LOCKED_OUT",
          },
          {
            status: 429,
            headers: {
              "Retry-After": String(retryAfter),
            },
          },
        );
      }

      const isValid = await deps.verifyProfilePin(user, pin);
      if (!isValid) {
        // Atomic DB increment (per user and per client IP) so concurrent guesses
        // cannot race past the limit and lockout survives cookie deletion.
        const [userFailure, ipFailure] = await Promise.all([
          deps.registerPinFailure(user, {
            maxAttempts: MAX_PIN_ATTEMPTS,
            lockoutMs: PIN_LOCKOUT_MS,
          }),
          ipKey
            ? deps.registerPinFailure(ipKey, PIN_IP_POLICY)
            : Promise.resolve(NO_ATTEMPTS),
        ]);
        const failedState = {
          failures: Number.isInteger(userFailure.failures)
            ? userFailure.failures
            : MAX_PIN_ATTEMPTS,
          lockedUntil: latestLock(userFailure.lockedUntil, ipFailure.lockedUntil),
        };

        if (failedState.lockedUntil) {
          const retryAfter = getLockoutRemainingSeconds(
            failedState.lockedUntil,
            now,
          );
          reqLogger.warn(
            `Profile PIN lockout triggered for ${user} after ${failedState.failures} failures.`,
          );
          return jsonResponse(
            {
              error: `Too many incorrect PIN attempts. Try again in ${retryAfter} seconds.`,
              code: "PIN_LOCKED_OUT",
            },
            {
              status: 429,
              headers: mergeHeaders(
                { "Retry-After": String(retryAfter) },
                {
                  // Cookie is a client hint only; lockout is enforced via DB above.
                  "Set-Cookie": buildPinAttemptCookie(req, {
                    user,
                    failures: failedState.failures,
                    lockUntil: failedState.lockedUntil,
                  }),
                },
              ),
            },
          );
        }
        return jsonResponse(
          { error: "Incorrect PIN." },
          {
            status: 401,
            headers: {
              "Set-Cookie": buildPinAttemptCookie(req, {
                user,
                failures: failedState.failures,
                lockUntil: failedState.lockedUntil,
              }),
            },
          },
        );
      }

      // Successful login — reset server-side counter.
      await deps.clearPinAttempts(user);
    }

    const nextActiveUsers = Array.from(
      new Set([...(currentSession.activeUsers || []), user]),
    );
    const token = createProfileToken(user, nextActiveUsers);

    return jsonResponse(
      {
        hasAccess: true,
        currentUser: user,
        activeUsers: nextActiveUsers,
        pinProtectedUsers,
        usersMissingPins,
        token,
      },
      {
        headers: mergeHeaders(
          {
            "Set-Cookie": buildProfileCookie(req, user, nextActiveUsers),
          },
          {
            "Set-Cookie": buildClearPinAttemptCookie(req),
          },
        ),
      },
    );
  } catch (error) {
    if (error instanceof PinStateUnavailableError) {
      reqLogger.error("PIN state unavailable during profile login.", error);
      return pinStateUnavailableResponse(requestId);
    }
    if (isMissingSessionSecretError(error)) {
      reqLogger.error(SESSION_SECRET_CONFIG_ERROR);
      return serverErrorResponse("Profile login is temporarily unavailable.", {
        requestId,
        code: "SESSION_SIGNING_SECRET_MISSING",
      });
    }

    const code =
      error &&
      typeof error === "object" &&
      typeof (error as { code?: unknown }).code === "string" &&
      /^[A-Z0-9_-]{2,48}$/i.test((error as { code: string }).code)
        ? (error as { code: string }).code
        : undefined;

    logger
      .withContext({
        requestId,
        scope: "session_profile",
        userId: targetUser,
        method: req.method,
        path: req.url,
        status: 500,
      })
      .error(
        `Failed to update profile session during ${req.method} ${req.url}:`,
        error,
      );
    return serverErrorResponse(error, { requestId, code });
  }
}

export default withWebHandler((req: Request) => profileSessionHandler(req));
