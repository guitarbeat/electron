/**
 * Server-side PIN brute-force tracking backed by Postgres.
 *
 * Replaces the previous cookie-only approach where a client could bypass
 * the lockout by simply deleting the `movie_watch_pin_attempt` cookie.
 * The database row is now the authoritative source of truth; the cookie
 * continues to be issued for client-side countdown UX only.
 */

import type pg from "pg";
import {
  createPostgresPool,
  executePostgresQuery,
  getDatabaseUrl,
} from "./dbCommon.js";

let pool: pg.Pool | null = null;
let poolUrl = "";
let schemaReady: Promise<void> | null = null;

const getPool = (): pg.Pool => {
  const databaseUrl = getDatabaseUrl();
  if (!databaseUrl) throw new Error("DATABASE_URL is not configured.");
  if (!pool || poolUrl !== databaseUrl) {
    if (pool) void pool.end().catch(() => undefined);
    pool = createPostgresPool(databaseUrl);
    poolUrl = databaseUrl;
    schemaReady = null;
  }
  return pool;
};

const query = async <T extends object>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> => executePostgresQuery<T>(getPool(), sql, params);

const ensureSchema = async (): Promise<void> => {
  schemaReady ??= query(`
    CREATE TABLE IF NOT EXISTS pin_attempts (
      user_name    TEXT PRIMARY KEY,
      failures     INTEGER NOT NULL DEFAULT 0,
      locked_until TIMESTAMPTZ,
      updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `)
    .then(() => undefined)
    .catch((error) => {
      schemaReady = null;
      throw error;
    });
  await schemaReady;
};

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface PinAttemptRecord {
  failures: number;
  /** Epoch milliseconds, or null if not currently locked. */
  lockedUntil: number | null;
}

/**
 * Returns the current failure count and lock expiry for a user.
 * Fails silently (returns zeroed record) so a DB outage never blocks login.
 */
export const getPinAttemptRecord = async (
  user: string,
): Promise<PinAttemptRecord> => {
  if (!getDatabaseUrl()) {
    return { failures: 0, lockedUntil: null };
  }
  try {
    await ensureSchema();
    const rows = await query<{ failures: number; locked_until: string | null }>(
      "SELECT failures, locked_until FROM pin_attempts WHERE user_name = $1",
      [user],
    );
    const row = rows[0];
    if (!row) return { failures: 0, lockedUntil: null };
    return {
      failures: row.failures,
      lockedUntil: row.locked_until
        ? new Date(row.locked_until).getTime()
        : null,
    };
  } catch (error) {
    console.error(
      "[pinAttemptStore] Failed to read pin attempt record:",
      error,
    );
    // Fail closed: deny access when we cannot verify the actual lockout state.
    // This prevents an attacker from exploiting transient DB failures to bypass lockout.
    return { failures: Infinity, lockedUntil: Date.now() + 60_000 };
  }
};

/**
 * Atomically upserts the failure count and lock expiry for a user.
 */
export const recordPinFailure = async (
  user: string,
  failures: number,
  lockedUntil: number | null,
): Promise<void> => {
  if (!getDatabaseUrl()) return;

  try {
    await ensureSchema();
    await query(
      `INSERT INTO pin_attempts (user_name, failures, locked_until, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (user_name) DO UPDATE SET
         failures     = EXCLUDED.failures,
         locked_until = EXCLUDED.locked_until,
         updated_at   = now()`,
      [user, failures, lockedUntil ? new Date(lockedUntil) : null],
    );
  } catch (error) {
    console.error("[pinAttemptStore] Failed to record pin failure:", error);
  }
};

export interface PinFailurePolicy {
  maxAttempts: number;
  lockoutMs: number;
  /** Restart the counter when the last failure is older than this (0 = never). */
  decayMs?: number;
}

/** Per-client-IP limit, layered on top of the per-user lockout. */
export const PIN_IP_POLICY: PinFailurePolicy = {
  maxAttempts: 10,
  lockoutMs: 15 * 60 * 1000,
  decayMs: 15 * 60 * 1000,
};

/**
 * Storage key for per-IP PIN attempt tracking. Uses the right-most
 * x-forwarded-for entry (appended by the platform proxy), then x-real-ip.
 */
export const pinAttemptIpKey = (req: Request): string | null => {
  const forwarded = (req.headers.get("x-forwarded-for") || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const ip = forwarded[forwarded.length - 1] || req.headers.get("x-real-ip")?.trim();
  return ip ? `ip:${ip.slice(0, 128)}` : null;
};

/**
 * Atomically increments the failure counter for `key` and applies the lockout
 * in a single statement, so concurrent guesses cannot race past the limit.
 * Fails closed (reports a lockout) if the write fails.
 */
export const registerPinFailure = async (
  key: string,
  policy: PinFailurePolicy,
): Promise<PinAttemptRecord> => {
  if (!getDatabaseUrl()) {
    return { failures: 1, lockedUntil: null };
  }

  const nextFailures = `CASE
      WHEN $4::double precision > 0
        AND pin_attempts.updated_at < now() - ($4::double precision * interval '1 millisecond')
        AND (pin_attempts.locked_until IS NULL OR pin_attempts.locked_until <= now())
      THEN 1
      ELSE pin_attempts.failures + 1
    END`;
  const lockExpr = "now() + ($3::double precision * interval '1 millisecond')";

  try {
    await ensureSchema();
    const rows = await query<{ failures: number; locked_until: string | null }>(
      `INSERT INTO pin_attempts (user_name, failures, locked_until, updated_at)
       VALUES ($1, 1, CASE WHEN 1 >= $2::int THEN ${lockExpr} ELSE NULL END, now())
       ON CONFLICT (user_name) DO UPDATE SET
         failures     = ${nextFailures},
         locked_until = CASE WHEN ${nextFailures} >= $2::int THEN ${lockExpr} ELSE NULL END,
         updated_at   = now()
       RETURNING failures, locked_until`,
      [key, policy.maxAttempts, policy.lockoutMs, policy.decayMs ?? 0],
    );
    const row = rows[0];
    return {
      failures: row ? Number(row.failures) : 1,
      lockedUntil: row?.locked_until ? new Date(row.locked_until).getTime() : null,
    };
  } catch (error) {
    console.error("[pinAttemptStore] Failed to register pin failure:", error);
    return {
      failures: policy.maxAttempts,
      lockedUntil: Date.now() + policy.lockoutMs,
    };
  }
};

/**
 * Resets the failure counter and clears any active lockout for a user.
 * Called after a successful PIN verification.
 */
export const clearPinAttempts = async (user: string): Promise<void> => {
  if (!getDatabaseUrl()) return;

  try {
    await ensureSchema();
    await query(
      `INSERT INTO pin_attempts (user_name, failures, locked_until, updated_at)
       VALUES ($1, 0, NULL, now())
       ON CONFLICT (user_name) DO UPDATE SET
         failures     = 0,
         locked_until = NULL,
         updated_at   = now()`,
      [user],
    );
  } catch (error) {
    console.error("[pinAttemptStore] Failed to clear pin attempts:", error);
  }
};
